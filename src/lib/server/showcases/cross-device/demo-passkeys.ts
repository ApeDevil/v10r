import {
	type AuthenticationResponseJSON,
	type AuthenticatorTransportFuture,
	generateAuthenticationOptions,
	generateRegistrationOptions,
	type PublicKeyCredentialCreationOptionsJSON,
	type PublicKeyCredentialRequestOptionsJSON,
	type RegistrationResponseJSON,
	verifyAuthenticationResponse,
	verifyRegistrationResponse,
} from '@simplewebauthn/server';
import { and, eq, gt, sql } from 'drizzle-orm';
import { db } from '#lib/server/db/index.ts';
import { crossDeviceAccount, crossDeviceChallenge, crossDevicePasskey } from '#lib/server/db/schema/index.ts';
import type { PasskeyPlacement } from '#lib/showcases/cross-device/cross-device-view.ts';
import { claimFreeSlot } from './capacity-slots.ts';
import { CHALLENGE_TTL_MS, MAX_PASSKEYS_PER_ACCOUNT } from './config.ts';
import { newDemoId } from './demo-secret.ts';
import { type IssuedSession, issueSession, type ResolvedSession } from './demo-sessions.ts';

export interface DemoRelyingParty {
	id: string;
	name: string;
	origin: string;
}

export function demoRelyingParty(siteUrl: URL): DemoRelyingParty {
	const host = siteUrl.hostname;
	return {
		id: host.startsWith('www.') ? host.slice(4) : host,
		name: 'Velociraptor cross-device demo',
		origin: siteUrl.origin,
	};
}

type CeremonyRefusal = 'unavailable' | 'passkey-limit' | 'unknown-passkey' | 'not-verified' | 'session-limit';

export type RegistrationCeremony =
	| { ok: true; challengeId: string; options: PublicKeyCredentialCreationOptionsJSON }
	| { ok: false; reason: CeremonyRefusal };

export type AuthenticationCeremony = {
	challengeId: string;
	options: PublicKeyCredentialRequestOptionsJSON & { hints?: string[] };
};

export type PasskeySignIn =
	| { ok: true; session: IssuedSession; accountLabel: string; authenticatorAttachment: string | null }
	| { ok: false; reason: CeremonyRefusal };

async function takenPasskeySlots(accountId: string): Promise<number[]> {
	const rows = await db
		.select({ slot: crossDevicePasskey.slot })
		.from(crossDevicePasskey)
		.where(eq(crossDevicePasskey.accountId, accountId));
	return rows.map((row) => row.slot);
}

async function storeChallenge(
	ceremony: 'registration' | 'authentication',
	challenge: string,
	accountId: string | null,
	now: Date,
): Promise<string> {
	const id = newDemoId('xdc');
	await db
		.insert(crossDeviceChallenge)
		.values({ id, ceremony, challenge, accountId, expiresAt: new Date(now.getTime() + CHALLENGE_TTL_MS) });
	return id;
}

async function consumeChallenge(
	challengeId: unknown,
	ceremony: 'registration' | 'authentication',
	accountId: string | null,
	now: Date,
): Promise<string | null> {
	if (typeof challengeId !== 'string' || !/^xdc_[0-9a-f]{24}$/.test(challengeId)) return null;
	const [consumed] = await db
		.delete(crossDeviceChallenge)
		.where(
			and(
				eq(crossDeviceChallenge.id, challengeId),
				eq(crossDeviceChallenge.ceremony, ceremony),
				gt(crossDeviceChallenge.expiresAt, now),
				accountId === null
					? sql`${crossDeviceChallenge.accountId} IS NULL`
					: eq(crossDeviceChallenge.accountId, accountId),
			),
		)
		.returning({ challenge: crossDeviceChallenge.challenge });
	return consumed?.challenge ?? null;
}

export async function beginPasskeyRegistration(
	session: ResolvedSession,
	placement: PasskeyPlacement,
	relyingParty: DemoRelyingParty,
	now = new Date(),
): Promise<RegistrationCeremony> {
	if ((await takenPasskeySlots(session.accountId)).length >= MAX_PASSKEYS_PER_ACCOUNT) {
		return { ok: false, reason: 'passkey-limit' };
	}
	const existing = await db
		.select({ id: crossDevicePasskey.credentialId, transports: crossDevicePasskey.transports })
		.from(crossDevicePasskey)
		.where(eq(crossDevicePasskey.accountId, session.accountId));
	const options = await generateRegistrationOptions({
		rpName: relyingParty.name,
		rpID: relyingParty.id,
		userName: `${session.accountLabel} (demo)`,
		userDisplayName: `${session.accountLabel} · cross-device demo`,
		userID: new TextEncoder().encode(session.accountId),
		attestationType: 'none',
		excludeCredentials: existing.map((row) => ({
			id: row.id,
			transports: row.transports as AuthenticatorTransportFuture[],
		})),
		authenticatorSelection: { residentKey: 'required', userVerification: 'required' },
		preferredAuthenticatorType: placement === 'phone' ? 'remoteDevice' : 'localDevice',
	});
	const challengeId = await storeChallenge('registration', options.challenge, session.accountId, now);
	return { ok: true, challengeId, options };
}

export async function finishPasskeyRegistration(
	session: ResolvedSession,
	challengeId: unknown,
	response: RegistrationResponseJSON,
	relyingParty: DemoRelyingParty,
	now = new Date(),
): Promise<{ ok: true } | { ok: false; reason: CeremonyRefusal }> {
	const challenge = await consumeChallenge(challengeId, 'registration', session.accountId, now);
	if (!challenge) return { ok: false, reason: 'unavailable' };
	const verification = await verifyRegistrationResponse({
		response,
		expectedChallenge: challenge,
		expectedOrigin: relyingParty.origin,
		expectedRPID: relyingParty.id,
		requireUserVerification: true,
	}).catch(() => null);
	if (!verification?.verified || !verification.registrationInfo?.userVerified) {
		return { ok: false, reason: 'not-verified' };
	}
	const { credential, credentialDeviceType, credentialBackedUp } = verification.registrationInfo;
	const stored = await claimFreeSlot(
		() => takenPasskeySlots(session.accountId),
		MAX_PASSKEYS_PER_ACCOUNT,
		(slot) =>
			db
				.insert(crossDevicePasskey)
				.values({
					credentialId: credential.id,
					accountId: session.accountId,
					publicKey: Buffer.from(credential.publicKey).toString('base64url'),
					counter: credential.counter,
					transports: credential.transports ?? [],
					deviceType: credentialDeviceType,
					backedUp: credentialBackedUp,
					slot,
				})
				.onConflictDoNothing({ target: crossDevicePasskey.credentialId }),
	);
	return stored.ok ? { ok: true } : { ok: false, reason: 'passkey-limit' };
}

export async function beginPasskeySignIn(
	placement: PasskeyPlacement | null,
	relyingParty: DemoRelyingParty,
	now = new Date(),
): Promise<AuthenticationCeremony> {
	const options = await generateAuthenticationOptions({ rpID: relyingParty.id, userVerification: 'required' });
	const challengeId = await storeChallenge('authentication', options.challenge, null, now);
	return { challengeId, options: placement === 'phone' ? { ...options, hints: ['hybrid'] } : options };
}

export async function finishPasskeySignIn(
	challengeId: unknown,
	response: AuthenticationResponseJSON,
	relyingParty: DemoRelyingParty,
	deviceHint: string,
	now = new Date(),
): Promise<PasskeySignIn> {
	const challenge = await consumeChallenge(challengeId, 'authentication', null, now);
	if (!challenge) return { ok: false, reason: 'unavailable' };
	const [stored] = await db
		.select({
			credentialId: crossDevicePasskey.credentialId,
			accountId: crossDevicePasskey.accountId,
			publicKey: crossDevicePasskey.publicKey,
			counter: crossDevicePasskey.counter,
			transports: crossDevicePasskey.transports,
			label: crossDeviceAccount.label,
			accountExpiresAt: crossDeviceAccount.expiresAt,
		})
		.from(crossDevicePasskey)
		.innerJoin(crossDeviceAccount, eq(crossDeviceAccount.id, crossDevicePasskey.accountId))
		.where(and(eq(crossDevicePasskey.credentialId, String(response.id)), gt(crossDeviceAccount.expiresAt, now)))
		.limit(1);
	if (!stored) return { ok: false, reason: 'unknown-passkey' };
	const verification = await verifyAuthenticationResponse({
		response,
		expectedChallenge: challenge,
		expectedOrigin: relyingParty.origin,
		expectedRPID: relyingParty.id,
		credential: {
			id: stored.credentialId,
			publicKey: new Uint8Array(Buffer.from(stored.publicKey, 'base64url')),
			counter: stored.counter,
			transports: stored.transports as AuthenticatorTransportFuture[],
		},
		requireUserVerification: true,
	}).catch(() => null);
	if (!verification?.verified || !verification.authenticationInfo.userVerified) {
		return { ok: false, reason: 'not-verified' };
	}
	await db
		.update(crossDevicePasskey)
		.set({ counter: verification.authenticationInfo.newCounter, lastUsedAt: now })
		.where(eq(crossDevicePasskey.credentialId, stored.credentialId));
	const issued = await issueSession(
		{ accountId: stored.accountId, accountExpiresAt: stored.accountExpiresAt },
		'passkey',
		deviceHint,
		now,
	);
	if (!issued.ok) return { ok: false, reason: 'session-limit' };
	return {
		ok: true,
		session: issued.session,
		accountLabel: stored.label,
		authenticatorAttachment: response.authenticatorAttachment ?? null,
	};
}
