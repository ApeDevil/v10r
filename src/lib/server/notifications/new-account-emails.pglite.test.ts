import { createHash, generateKeyPairSync, sign } from 'node:crypto';
import { eq } from 'drizzle-orm';
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { user } from '#lib/server/db/schema/auth/_better-auth.ts';
import { passkey } from '#lib/server/db/schema/auth/passkey.ts';
import { makeUser } from '#lib/server/test/fixtures.ts';
import { NOTIFICATION_TYPES } from '#lib/types/db-enums.ts';
import { messageProviders, requestTail } from './outgoing-messages.fixtures';

const ORIGIN = 'https://www.v10r.test';
Object.assign(process.env, {
	BETTER_AUTH_URL: ORIGIN,
	GITHUB_CLIENT_ID: 'test',
	GITHUB_CLIENT_SECRET: 'test',
	GOOGLE_CLIENT_ID: 'test',
	GOOGLE_CLIENT_SECRET: 'test',
	RESEND_API_KEY: 'test',
	VERCEL: '1',
});

const tail = vi.hoisted(() => ({ waitUntil: (_work: Promise<unknown>) => {} }));
vi.mock('@vercel/functions', () => ({ waitUntil: (work: Promise<unknown>) => tail.waitUntil(work) }));
const request = requestTail();
tail.waitUntil = request.waitUntil;

vi.mock('#lib/server/db/index.ts', async () => {
	const { createTestDb } = await import('#lib/server/test/db.ts');
	return { db: (await createTestDb()).db };
});
vi.mock('#lib/server/cache/index.ts', () => ({ redis: null }));
vi.mock('$app/env', () => ({ dev: false, building: false, browser: false }));

const base64url = (value: string | Uint8Array) => Buffer.from(value).toString('base64url');

let email = '';
const providers = messageProviders();
vi.stubGlobal('fetch', async (input: string | URL | Request, init?: RequestInit) => {
	const url = new URL(input instanceof Request ? input.url : input);
	const profile = { name: 'Maki', email };
	if (url.hostname === 'github.com') {
		return Response.json({ access_token: 'token', token_type: 'bearer', scope: 'user:email' });
	}
	if (url.pathname === '/user') return Response.json({ id: email, login: 'maki', ...profile });
	if (url.pathname === '/user/emails') return Response.json([{ email, primary: true, verified: true }]);
	if (url.hostname === 'oauth2.googleapis.com') {
		const claims = base64url(JSON.stringify({ sub: email, email_verified: true, ...profile }));
		return Response.json({ access_token: 'token', id_token: `${base64url('{"alg":"none"}')}.${claims}.x` });
	}
	return providers.fetch(input, init);
});
afterAll(() => {
	vi.unstubAllGlobals();
});

const { auth } = await import('#lib/server/auth/index.ts');
const { db } = await import('#lib/server/db/index.ts');
const { platform } = await import('#lib/server/platform/index.ts');
const { notificationDelivery } = await import('#lib/server/jobs/notification-delivery.ts');
const { runDigest } = await import('./digest');
const { sendNotification } = await import('./send');

const cookiesOf = (response: Response) =>
	response.headers
		.getSetCookie()
		.map((cookie) => cookie.split(';')[0])
		.join('; ');

function call(path: string, body?: unknown, cookie = ''): Promise<Response> {
	return auth.handler(
		new Request(`${ORIGIN}/api/auth${path}`, {
			method: body === undefined ? 'GET' : 'POST',
			headers: { 'content-type': 'application/json', origin: ORIGIN, cookie },
			body: body === undefined ? undefined : JSON.stringify(body),
		}),
	);
}

async function signInWith(provider: 'google' | 'github'): Promise<Response> {
	const started = await call('/sign-in/social', { provider, callbackURL: '/account' });
	const { url } = (await started.json()) as { url: string };
	const state = new URL(url).searchParams.get('state') ?? '';
	return call(`/callback/${provider}?code=code&state=${encodeURIComponent(state)}`, undefined, cookiesOf(started));
}

/** An account whose only way in is a passkey, and the authenticator that holds the private key. */
async function signInWithPasskey(): Promise<Response> {
	const { publicKey, privateKey } = generateKeyPairSync('ec', { namedCurve: 'P-256' });
	const { x, y } = publicKey.export({ format: 'jwk' });
	const coseKey = Buffer.concat([
		Buffer.from('a5010203262001215820', 'hex'),
		Buffer.from(x ?? '', 'base64url'),
		Buffer.from('225820', 'hex'),
		Buffer.from(y ?? '', 'base64url'),
	]);
	const owner = makeUser({ id: crypto.randomUUID(), email, emailVerified: true });
	const credentialID = base64url(crypto.getRandomValues(new Uint8Array(16)));
	await db.insert(user).values(owner);
	await db.insert(passkey).values({
		id: crypto.randomUUID(),
		userId: owner.id,
		credentialID,
		publicKey: coseKey.toString('base64'),
		counter: 0,
		deviceType: 'singleDevice',
		backedUp: false,
	});

	const offered = await call('/passkey/generate-authenticate-options');
	const { challenge } = (await offered.json()) as { challenge: string };
	const clientData = Buffer.from(JSON.stringify({ type: 'webauthn.get', challenge, origin: ORIGIN }));
	const sha256 = (data: Uint8Array) => createHash('sha256').update(data).digest();
	const userPresentAndVerified = Buffer.from([0x05, 0, 0, 0, 1]);
	const authenticatorData = Buffer.concat([sha256(Buffer.from(new URL(ORIGIN).hostname)), userPresentAndVerified]);
	const signature = sign('sha256', Buffer.concat([authenticatorData, sha256(clientData)]), privateKey);
	return call(
		'/passkey/verify-authentication',
		{
			response: {
				id: credentialID,
				rawId: credentialID,
				type: 'public-key',
				clientExtensionResults: {},
				response: {
					clientDataJSON: base64url(clientData),
					authenticatorData: base64url(authenticatorData),
					signature: base64url(signature),
				},
			},
		},
		cookiesOf(offered),
	);
}

const WAYS_IN = {
	Google: () => signInWith('google'),
	GitHub: () => signInWith('github'),
	'a passkey': signInWithPasskey,
};

beforeEach(() => {
	email = `${crypto.randomUUID()}@example.test`;
	providers.clear();
});

describe.each(Object.entries(WAYS_IN))('a new account that signs in with %s', (_way, signIn) => {
	it('is sent no email by signing in or by any notice but a security notice', async () => {
		expect(platform.persistent).toBe(false);
		expect(cookiesOf(await signIn())).toMatch(/session_token=[^;]+/);
		await request.finish();
		const [{ id: userId }] = await db.select({ id: user.id }).from(user).where(eq(user.email, email));

		for (const type of NOTIFICATION_TYPES.filter((type) => type !== 'security')) {
			await sendNotification({ userId, type, messageKey: `notif_${type}` });
		}
		await request.finish();
		await runDigest('daily');
		await runDigest('weekly');
		await notificationDelivery();
		expect(providers.sent).toEqual([]);

		await sendNotification({ userId, type: 'security', messageKey: 'notif_security' });
		await request.finish();
		await notificationDelivery();
		expect(providers.sent).toMatchObject([{ channel: 'email', to: email }]);
	});
});
