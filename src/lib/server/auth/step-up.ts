/**
 * STEP-UP FRESHNESS — Redis-backed "recently re-verified" gate.
 *
 * A successful TOTP / backup-code verification stamps `stepup:<userId>` with a
 * STEPUP_TTL expiry (set by the auth after-hook). Sensitive actions check the
 * key instead of the session: freshness must never ride the cookie cache, and
 * Upstash TTL expiry is unambiguously fail-closed (a missing key can only
 * block, never permit).
 *
 * Every stamp is also kept in process memory with the same expiry. When Redis
 * is unconfigured, out of quota or unreachable, the gate reads that copy: a
 * stamp still only exists after a real verification, so the gate keeps its
 * meaning. It is per-instance, so a request that lands on another instance
 * asks for a re-verification — the safe direction, and one that can succeed,
 * where failing closed would make gated actions impossible for the whole
 * outage. Dev without Redis passes with a warning (mirrors rate-limit.ts).
 *
 * This module must never import the Better Auth instance (cycle risk:
 * auth/index.ts imports from here via its hooks).
 */

import { redis } from '#lib/server/cache/index.ts';
import { describeFailure } from '#lib/server/errors/index.ts';
import { dev } from '$app/env';
import { STEPUP_TTL } from './config';

const key = (userId: string) => `stepup:${userId}`;

/** Users with a live local stamp; expired ones are swept on write. */
const LOCAL_MAX_STAMPS = 5_000;
/** userId → epoch ms the local stamp expires. */
const localStamps = new Map<string, number>();

function stampLocally(userId: string): void {
	const now = Date.now();
	localStamps.delete(userId);
	localStamps.set(userId, now + STEPUP_TTL * 1000);
	for (const [id, expiresAt] of localStamps) {
		if (localStamps.size <= LOCAL_MAX_STAMPS && expiresAt > now) break;
		localStamps.delete(id);
	}
}

function isLocallyFresh(userId: string): boolean {
	return (localStamps.get(userId) ?? 0) > Date.now();
}

/**
 * Rate-limit key for the second-factor verify endpoints. Keyed on the pending
 * user id when resolvable — so IP rotation can't multiply the attempt budget
 * against a known account's 6-digit TOTP space — falling back to client IP.
 */
export function twoFactorVerifyLimitKey(userId: string | null | undefined, clientIp: string | null): string {
	return userId ?? clientIp ?? 'anon';
}

/** Record a successful second-factor verification for STEPUP_TTL seconds. */
export async function stampStepUp(userId: string): Promise<void> {
	stampLocally(userId);
	if (!redis) return;
	try {
		await redis.set(key(userId), Date.now(), { ex: STEPUP_TTL });
	} catch (err) {
		console.error(`[step-up] stamp kept locally only ${describeFailure(err)}`);
	}
}

export async function clearStepUp(userId: string): Promise<void> {
	localStamps.delete(userId);
	if (!redis) return;
	try {
		await redis.del(key(userId));
	} catch (err) {
		console.error(`[step-up] stamp not withdrawn, Redis unavailable ${describeFailure(err)}`);
	}
}

/** True when the user verified a second factor within the freshness window. */
export async function isStepUpFresh(userId: string): Promise<boolean> {
	if (!redis) {
		if (dev) {
			console.warn('[step-up] Redis unavailable — step-up gate DISABLED (dev passthrough)');
			return true;
		}
		return isLocallyFresh(userId);
	}
	try {
		return (await redis.exists(key(userId))) === 1 || isLocallyFresh(userId);
	} catch (err) {
		console.error(`[step-up] Redis unavailable — checking this instance's stamps ${describeFailure(err)}`);
		return isLocallyFresh(userId);
	}
}

/**
 * Gate check for sensitive actions: passes outright for users without TOTP
 * enrolled (nothing to step up with), otherwise requires a fresh stamp.
 */
export async function requireStepUp(user: { id: string; twoFactorEnabled?: boolean | null }): Promise<boolean> {
	if (!user.twoFactorEnabled) return true;
	return isStepUpFresh(user.id);
}
