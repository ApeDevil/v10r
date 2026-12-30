/**
 * STEP-UP FRESHNESS — Redis-backed "recently authenticated on this session" gate.
 *
 * Every proof is bound to the session it was made on: `stepup:session:<id>` after a
 * TOTP / backup-code verification, `signin:session:<id>` when an interactive sign-in
 * created that session. Both live STEPUP_TTL seconds (set by the auth after-hook).
 * A proof made on one session never vouches for another, so a session issued to a
 * second device starts with none. Sensitive actions check the key instead of the
 * session: freshness must never ride the cookie cache, and Upstash TTL expiry is
 * unambiguously fail-closed (a missing key can only block, never permit).
 *
 * Every stamp is also kept in process memory with the same expiry. When Redis
 * is unconfigured, out of quota or unreachable, the gate reads that copy: a
 * stamp still only exists after a real verification, so the gate keeps its
 * meaning. It is per-instance, so a request that lands on another instance
 * asks for a re-verification — the safe direction, and one that can succeed,
 * where failing closed would make gated actions impossible for the whole
 * outage. Dev without Redis passes the second-factor gate with a warning
 * (mirrors rate-limit.ts); the fresh-authentication check never passes without a proof.
 *
 * This module must never import the Better Auth instance (cycle risk:
 * auth/index.ts imports from here via its hooks).
 */

import { redis } from '#lib/server/cache/index.ts';
import { describeFailure } from '#lib/server/errors/index.ts';
import { dev } from '$app/env';
import { STEPUP_TTL } from './config';

type Proof = 'stepup' | 'signin' | 'signin-without-email';

const proofKey = (proof: Proof, sessionId: string) => `${proof}:session:${sessionId}`;

const SECOND_FACTOR_PATHS = new Set(['/two-factor/verify-totp', '/two-factor/verify-backup-code']);

const EMAIL_FREE_SIGN_IN_PATHS = new Set(['/callback/:id', '/sign-in/social', '/passkey/verify-authentication']);

const SIGN_IN_PATHS = new Set([
	...EMAIL_FREE_SIGN_IN_PATHS,
	'/magic-link/verify',
	'/sign-in/email-otp',
	...SECOND_FACTOR_PATHS,
]);

/** Proofs with a live local copy; expired ones are swept on write. */
const LOCAL_MAX_STAMPS = 5_000;
/** proof key → epoch ms the local stamp expires. */
const localStamps = new Map<string, number>();

function stampLocally(key: string): void {
	const now = Date.now();
	localStamps.delete(key);
	localStamps.set(key, now + STEPUP_TTL * 1000);
	for (const [id, expiresAt] of localStamps) {
		if (localStamps.size <= LOCAL_MAX_STAMPS && expiresAt > now) break;
		localStamps.delete(id);
	}
}

function isLocallyFresh(keys: readonly string[]): boolean {
	const now = Date.now();
	return keys.some((key) => (localStamps.get(key) ?? 0) > now);
}

async function stamp(key: string): Promise<void> {
	stampLocally(key);
	if (!redis) return;
	try {
		await redis.set(key, Date.now(), { ex: STEPUP_TTL });
	} catch (err) {
		console.error(`[step-up] proof kept locally only ${describeFailure(err)}`);
	}
}

async function isStamped(keys: readonly string[]): Promise<boolean> {
	if (!redis) return isLocallyFresh(keys);
	try {
		return (await redis.exists(...keys)) > 0 || isLocallyFresh(keys);
	} catch (err) {
		console.error(`[step-up] Redis unavailable — checking this instance's proofs ${describeFailure(err)}`);
		return isLocallyFresh(keys);
	}
}

/**
 * Rate-limit key for the second-factor verify endpoints. Keyed on the pending
 * user id when resolvable — so IP rotation can't multiply the attempt budget
 * against a known account's 6-digit TOTP space — falling back to client IP.
 */
export function twoFactorVerifyLimitKey(userId: string | null | undefined, clientIp: string | null): string {
	return userId ?? clientIp ?? 'anon';
}

/** Record a successful second-factor verification on this session for STEPUP_TTL seconds. */
export async function stampStepUp(sessionId: string): Promise<void> {
	await stamp(proofKey('stepup', sessionId));
}

/**
 * Record what a Better Auth endpoint proved about the session it answered with. Only
 * interactive sign-ins that created the session count as a sign-in proof; a session
 * minted any other way (a device sign-in, a refresh) proves nothing.
 */
export async function recordAuthentication(
	path: string | undefined,
	sessionId: string,
	created: boolean,
): Promise<void> {
	if (!path) return;
	if (SECOND_FACTOR_PATHS.has(path)) await stampStepUp(sessionId);
	if (created && SIGN_IN_PATHS.has(path)) await stamp(proofKey('signin', sessionId));
	if (created && EMAIL_FREE_SIGN_IN_PATHS.has(path)) await stamp(proofKey('signin-without-email', sessionId));
}

/** Record that a recovery code created this session: a sign-in and a second factor at once. */
export async function recordAccountRecovery(sessionId: string): Promise<void> {
	await stampStepUp(sessionId);
	await stamp(proofKey('signin', sessionId));
}

/** True when a second factor was verified on this session within the freshness window. */
export async function isStepUpFresh(sessionId: string): Promise<boolean> {
	if (!redis && dev) {
		console.warn('[step-up] Redis unavailable — step-up gate DISABLED (dev passthrough)');
		return true;
	}
	return isStamped([proofKey('stepup', sessionId)]);
}

/** True when this session verified a second factor or was signed in interactively within the window. */
export async function isSessionFreshlyAuthenticated(sessionId: string): Promise<boolean> {
	return isStamped([proofKey('stepup', sessionId), proofKey('signin', sessionId)]);
}

/** True when this session proved, within the window, something an email inbox alone cannot. */
export async function isSessionProvenWithoutEmail(sessionId: string): Promise<boolean> {
	return isStamped([proofKey('stepup', sessionId), proofKey('signin-without-email', sessionId)]);
}

/**
 * Gate check for sensitive actions: passes outright for users without TOTP
 * enrolled (nothing to step up with), otherwise requires a fresh stamp on this session.
 */
export async function requireStepUp(
	user: { id: string; twoFactorEnabled?: boolean | null },
	sessionId: string,
): Promise<boolean> {
	if (!user.twoFactorEnabled) return true;
	return isStepUpFresh(sessionId);
}
