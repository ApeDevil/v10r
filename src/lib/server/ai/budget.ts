import type { Decision } from '#lib/server/abuse/index.ts';
import { allowed, denied } from '#lib/server/abuse/index.ts';
import { redis } from '#lib/server/cache/index.ts';
import { describeFailure, logRepeatedFailure } from '#lib/server/errors/index.ts';
import { DAILY_TOKEN_CAP } from './config';

/**
 * Per-user daily AI token budget.
 *
 * `checkUserBudget` runs at request entry (cheap GET); rejects if today's
 * spend already exceeds the cap. `chargeTokens` runs once the model is done
 * (the orchestrator's post-text stage) to record actuals.
 *
 * v1 caveat: this is a check-then-charge pattern, not pre-charge-then-reconcile.
 * A burst of N parallel requests can each pass the gate before any has
 * charged, so the daily total can overshoot by up to N × MAX_TOKENS before
 * the cap engages. Worst-case overshoot is ~$0.20-0.50 (≪ daily-cap dollars),
 * acceptable for v1. Upgrade to atomic pre-charge if abuse data warrants.
 *
 * ## Without Redis
 *
 * Every charge is also counted in process memory, and the gate reads that count
 * whenever Redis is unconfigured, out of quota or unreachable. Per-instance, so a
 * user spread across instances can spend more than the cap — but the cap still
 * binds, and chat keeps working. Refusing every AI request because the free
 * Upstash quota ran out would protect the provider bill by deleting the feature.
 */
const KEY_PREFIX = 'ai:budget:';
const TTL_SECONDS = 25 * 60 * 60;
/** Users the local tally remembers; the oldest is forgotten first. */
const LOCAL_MAX_USERS = 5_000;

/** Today's spend per day key, in this process. The fallback gate reads it. */
const localSpend = new Map<string, number>();

function chargeLocally(key: string, tokens: number): void {
	const spent = (localSpend.get(key) ?? 0) + tokens;
	localSpend.delete(key);
	localSpend.set(key, spent);
	while (localSpend.size > LOCAL_MAX_USERS) {
		const oldest = localSpend.keys().next();
		if (oldest.done) break;
		localSpend.delete(oldest.value);
	}
}

function dayKey(userId: string): string {
	const day = new Date().toISOString().slice(0, 10);
	return `${KEY_PREFIX}${userId}:${day}`;
}

async function spentToday(key: string): Promise<number> {
	const local = localSpend.get(key) ?? 0;
	if (!redis) return local;
	try {
		// The shared count includes this instance's charges; the local one only
		// matters when the shared one is missing.
		return Math.max((await redis.get<number>(key)) ?? 0, local);
	} catch (err) {
		logRepeatedFailure(
			'ai:budget:read',
			() => `[ai:budget] Redis unavailable — gating on this instance's count ${describeFailure(err)}`,
		);
		return local;
	}
}

export async function checkUserBudget(userId: string): Promise<Decision> {
	const used = await spentToday(dayKey(userId));
	if (used >= DAILY_TOKEN_CAP) {
		return denied('rate-limit', 'Daily AI usage budget reached. Try again tomorrow.', 429, msUntilUtcMidnight());
	}
	return allowed;
}

export async function chargeTokens(userId: string, tokens: number): Promise<void> {
	if (tokens <= 0) return;
	const key = dayKey(userId);
	chargeLocally(key, tokens);
	if (!redis) return;
	try {
		// One round trip for the increment and the TTL that retires the key with its day —
		// this runs on the answer path, between the last token and `finish`.
		await redis.pipeline().incrby(key, tokens).expire(key, TTL_SECONDS).exec();
	} catch (err) {
		logRepeatedFailure(
			'ai:budget:charge',
			() => `[ai:budget] charge not recorded in Redis, kept locally ${describeFailure(err)}`,
		);
	}
}

/** Forget the local tally. Tests only. */
export function clearLocalSpend(): void {
	localSpend.clear();
}

function msUntilUtcMidnight(): number {
	const now = new Date();
	const tomorrow = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + 1));
	return tomorrow.getTime() - now.getTime();
}
