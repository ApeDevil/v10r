import { createHash, generateKeyPairSync, type KeyObject, randomBytes, sign } from 'node:crypto';
import { isoCBOR } from '@simplewebauthn/server/helpers';
import { describe, expect, it, vi } from 'vitest';

/**
 * Passkey registration and sign-in for demo accounts, driven by a software authenticator that
 * produces real WebAuthn responses (ES256, "none" attestation). It proves the server half —
 * challenge single use, relying-party binding, unknown-credential refusal, counter update — and
 * nothing about a browser's hybrid (phone) transport, which only a two-device run shows.
 */
vi.mock('#lib/server/db/index.ts', async () => {
	const { createTestDb } = await import('#lib/server/test/db.ts');
	const { db } = await createTestDb();
	return { db };
});

const passkeys = await import('./demo-passkeys.ts');
const sessions = await import('./demo-sessions.ts');
const { MAX_PASSKEYS_PER_ACCOUNT } = await import('./config.ts');

const SITE = new URL('https://www.v10r.dev');
const RP = passkeys.demoRelyingParty(SITE);

const b64url = (bytes: Uint8Array | Buffer) => Buffer.from(bytes).toString('base64url');
const sha256 = (data: Uint8Array | string) => createHash('sha256').update(data).digest();

interface SoftwareAuthenticator {
	credentialId: Buffer;
	privateKey: KeyObject;
	cose: Uint8Array;
	signCount: number;
	userHandle: string | null;
}

function newAuthenticator(): SoftwareAuthenticator {
	const { privateKey, publicKey } = generateKeyPairSync('ec', { namedCurve: 'P-256' });
	const jwk = publicKey.export({ format: 'jwk' });
	const cose = isoCBOR.encode(
		new Map<number, number | Uint8Array>([
			[1, 2],
			[3, -7],
			[-1, 1],
			[-2, Buffer.from(jwk.x as string, 'base64url')],
			[-3, Buffer.from(jwk.y as string, 'base64url')],
		]),
	);
	return { credentialId: randomBytes(16), privateKey, cose, signCount: 0, userHandle: null };
}

function clientData(type: string, challenge: string, origin: string): Buffer {
	return Buffer.from(JSON.stringify({ type, challenge, origin, crossOrigin: false }));
}

function register(
	authenticator: SoftwareAuthenticator,
	options: { challenge: string; user: { id: string } },
	rpId: string,
	origin = SITE.origin,
	userVerified = true,
) {
	authenticator.userHandle = options.user.id;
	const idLength = Buffer.alloc(2);
	idLength.writeUInt16BE(authenticator.credentialId.length);
	const authData = Buffer.concat([
		sha256(rpId),
		Buffer.from([userVerified ? 0x45 : 0x41]),
		Buffer.alloc(4),
		Buffer.alloc(16),
		idLength,
		authenticator.credentialId,
		Buffer.from(authenticator.cose),
	]);
	const attestationObject = isoCBOR.encode(
		new Map<string, unknown>([
			['fmt', 'none'],
			['attStmt', new Map()],
			['authData', new Uint8Array(authData)],
		]) as never,
	);
	return {
		id: b64url(authenticator.credentialId),
		rawId: b64url(authenticator.credentialId),
		type: 'public-key' as const,
		response: {
			clientDataJSON: b64url(clientData('webauthn.create', options.challenge, origin)),
			attestationObject: b64url(attestationObject),
			transports: ['hybrid' as const, 'internal' as const],
		},
		clientExtensionResults: {},
		authenticatorAttachment: 'cross-platform' as const,
	};
}

function assert(
	authenticator: SoftwareAuthenticator,
	challenge: string,
	rpId: string,
	origin = SITE.origin,
	userVerified = true,
) {
	authenticator.signCount += 1;
	const counter = Buffer.alloc(4);
	counter.writeUInt32BE(authenticator.signCount);
	const authData = Buffer.concat([sha256(rpId), Buffer.from([userVerified ? 0x05 : 0x01]), counter]);
	const clientDataJSON = clientData('webauthn.get', challenge, origin);
	const signature = sign('sha256', Buffer.concat([authData, sha256(clientDataJSON)]), authenticator.privateKey);
	return {
		id: b64url(authenticator.credentialId),
		rawId: b64url(authenticator.credentialId),
		type: 'public-key' as const,
		response: {
			clientDataJSON: b64url(clientDataJSON),
			authenticatorData: b64url(authData),
			signature: b64url(signature),
			userHandle: authenticator.userHandle ?? undefined,
		},
		clientExtensionResults: {},
		authenticatorAttachment: 'cross-platform' as const,
	};
}

async function accountWithPasskey() {
	const started = await sessions.startDemoAccount('Chrome on Windows');
	if (!started.ok) throw new Error('demo account refused');
	const session = await sessions.resolveSession(started.session.token);
	if (!session) throw new Error('session did not resolve');
	const ceremony = await passkeys.beginPasskeyRegistration(session, 'phone', RP);
	if (!ceremony.ok) throw new Error('registration refused');
	const authenticator = newAuthenticator();
	const finished = await passkeys.finishPasskeyRegistration(
		session,
		ceremony.challengeId,
		register(authenticator, ceremony.options, RP.id),
		RP,
	);
	expect(finished).toEqual({ ok: true });
	return { session, authenticator, ceremony };
}

describe('demo relying party', () => {
	it('registers demo passkeys for the registrable domain, never the site’s own relying-party id', () => {
		expect(RP).toMatchObject({ id: 'v10r.dev', origin: 'https://www.v10r.dev' });
		expect(passkeys.demoRelyingParty(new URL('http://localhost:5173')).id).toBe('localhost');
	});
});

describe('demo passkeys', () => {
	it('asks the browser to prefer a phone when the passkey should live there', async () => {
		const { ceremony } = await accountWithPasskey();
		if (!ceremony.ok) return;
		expect(ceremony.options.hints).toEqual(['hybrid']);
		expect(ceremony.options.authenticatorSelection).toMatchObject({ residentKey: 'required' });
		expect(ceremony.options.rp.id).toBe('v10r.dev');

		const signIn = await passkeys.beginPasskeySignIn('phone', RP);
		expect(signIn.options.hints).toEqual(['hybrid']);
		expect(signIn.options.allowCredentials ?? []).toHaveLength(0);
		expect((await passkeys.beginPasskeySignIn(null, RP)).options.hints).toBeUndefined();
	});

	it('signs in with a registered passkey into a new, independent session', async () => {
		const { session, authenticator } = await accountWithPasskey();
		const ceremony = await passkeys.beginPasskeySignIn('phone', RP);
		const result = await passkeys.finishPasskeySignIn(
			ceremony.challengeId,
			assert(authenticator, ceremony.options.challenge, RP.id),
			RP,
			'Chrome on Windows',
		);
		if (!result.ok) throw new Error(`sign-in refused: ${result.reason}`);
		expect(result.authenticatorAttachment).toBe('cross-platform');
		const signedIn = await sessions.resolveSession(result.session.token);
		expect(signedIn?.accountId).toBe(session.accountId);
		expect(signedIn?.sessionId).not.toBe(session.sessionId);
		const record = await sessions.describeDemoAccount(session);
		expect(record.passkeys[0]?.lastUsedAt).not.toBeNull();
	});

	it('uses a challenge once', async () => {
		const { authenticator } = await accountWithPasskey();
		const ceremony = await passkeys.beginPasskeySignIn(null, RP);
		const response = assert(authenticator, ceremony.options.challenge, RP.id);
		expect((await passkeys.finishPasskeySignIn(ceremony.challengeId, response, RP, 'x')).ok).toBe(true);
		expect(await passkeys.finishPasskeySignIn(ceremony.challengeId, response, RP, 'x')).toEqual({
			ok: false,
			reason: 'unavailable',
		});
	});

	it('refuses an assertion made for another relying party or origin', async () => {
		const { authenticator } = await accountWithPasskey();
		const wrongRp = await passkeys.beginPasskeySignIn(null, RP);
		expect(
			await passkeys.finishPasskeySignIn(
				wrongRp.challengeId,
				assert(authenticator, wrongRp.options.challenge, 'www.v10r.dev'),
				RP,
				'x',
			),
		).toEqual({ ok: false, reason: 'not-verified' });
		const wrongOrigin = await passkeys.beginPasskeySignIn(null, RP);
		expect(
			await passkeys.finishPasskeySignIn(
				wrongOrigin.challengeId,
				assert(authenticator, wrongOrigin.options.challenge, RP.id, 'https://v10r-dev.example'),
				RP,
				'x',
			),
		).toEqual({ ok: false, reason: 'not-verified' });
	});

	it('refuses a passkey that is not a demo passkey', async () => {
		const ceremony = await passkeys.beginPasskeySignIn(null, RP);
		const stranger = newAuthenticator();
		expect(
			await passkeys.finishPasskeySignIn(
				ceremony.challengeId,
				assert(stranger, ceremony.options.challenge, RP.id),
				RP,
				'x',
			),
		).toEqual({ ok: false, reason: 'unknown-passkey' });
	});

	it('does not let one account finish another account’s registration ceremony', async () => {
		const { ceremony } = await accountWithPasskey();
		const other = await sessions.startDemoAccount('Firefox on Linux');
		if (!other.ok || !ceremony.ok) throw new Error('setup failed');
		const otherSession = await sessions.resolveSession(other.session.token);
		if (!otherSession) throw new Error('setup failed');
		const fresh = await passkeys.beginPasskeyRegistration(otherSession, 'this-device', RP);
		if (!fresh.ok) throw new Error('setup failed');
		const replay = await passkeys.finishPasskeyRegistration(
			otherSession,
			ceremony.challengeId,
			register(newAuthenticator(), ceremony.options, RP.id),
			RP,
		);
		expect(replay).toEqual({ ok: false, reason: 'unavailable' });
	});
});

describe('user verification', () => {
	it('requires user verification in both ceremonies', async () => {
		const { ceremony } = await accountWithPasskey();
		if (!ceremony.ok) return;
		expect(ceremony.options.authenticatorSelection?.userVerification).toBe('required');
		expect((await passkeys.beginPasskeySignIn(null, RP)).options.userVerification).toBe('required');
	});

	it('refuses a registration made without user verification and stores no passkey', async () => {
		const started = await sessions.startDemoAccount('Chrome on Windows');
		if (!started.ok) throw new Error('setup failed');
		const session = await sessions.resolveSession(started.session.token);
		if (!session) throw new Error('setup failed');
		const ceremony = await passkeys.beginPasskeyRegistration(session, 'phone', RP);
		if (!ceremony.ok) throw new Error('setup failed');
		const unverified = register(newAuthenticator(), ceremony.options, RP.id, SITE.origin, false);
		expect(await passkeys.finishPasskeyRegistration(session, ceremony.challengeId, unverified, RP)).toEqual({
			ok: false,
			reason: 'not-verified',
		});
		expect((await sessions.describeDemoAccount(session)).passkeys).toHaveLength(0);
	});

	it('refuses a sign-in without user verification, issues no session and leaves ordinary sign-in working', async () => {
		const { session, authenticator } = await accountWithPasskey();
		const before = (await sessions.describeDemoAccount(session)).sessions.length;
		const ceremony = await passkeys.beginPasskeySignIn('phone', RP);
		const unverified = assert(authenticator, ceremony.options.challenge, RP.id, SITE.origin, false);
		expect(await passkeys.finishPasskeySignIn(ceremony.challengeId, unverified, RP, 'Chrome on Windows')).toEqual({
			ok: false,
			reason: 'not-verified',
		});
		expect((await sessions.describeDemoAccount(session)).sessions).toHaveLength(before);
		expect(await sessions.resolveSession(undefined)).toBeNull();
		expect((await sessions.startDemoAccount('Chrome on Windows')).ok).toBe(true);
	});
});

describe('passkey capacity', () => {
	it('stores exactly the cap when more registrations finish at once than there is room for', async () => {
		const started = await sessions.startDemoAccount('Chrome on Windows');
		if (!started.ok) throw new Error('setup failed');
		const session = await sessions.resolveSession(started.session.token);
		if (!session) throw new Error('setup failed');
		const ceremonies = [];
		for (let i = 0; i < MAX_PASSKEYS_PER_ACCOUNT + 2; i++) {
			const ceremony = await passkeys.beginPasskeyRegistration(session, 'phone', RP);
			if (!ceremony.ok) throw new Error('setup failed');
			ceremonies.push(ceremony);
		}
		const results = await Promise.all(
			ceremonies.map((ceremony) =>
				passkeys.finishPasskeyRegistration(
					session,
					ceremony.challengeId,
					register(newAuthenticator(), ceremony.options, RP.id),
					RP,
				),
			),
		);
		expect(results.filter((result) => result.ok)).toHaveLength(MAX_PASSKEYS_PER_ACCOUNT);
		expect(results.filter((result) => !result.ok)).toEqual([
			{ ok: false, reason: 'passkey-limit' },
			{ ok: false, reason: 'passkey-limit' },
		]);
		expect((await sessions.describeDemoAccount(session)).passkeys).toHaveLength(MAX_PASSKEYS_PER_ACCOUNT);
		expect(await passkeys.beginPasskeyRegistration(session, 'phone', RP)).toEqual({
			ok: false,
			reason: 'passkey-limit',
		});
	});
});
