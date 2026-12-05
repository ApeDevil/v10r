import type { Decision } from '#lib/server/abuse/index.ts';
import { allowed } from '#lib/server/abuse/index.ts';
import { redis } from '#lib/server/cache/index.ts';
import { describeFailure, logRepeatedFailure } from '#lib/server/errors/index.ts';
import { DAILY_TOKEN_CAP, SITE_DAILY_TOKEN_CAP } from './config';

/**
 * Daily AI token budgets: one per account (`DAILY_TOKEN_CAP`) and one for the whole site
 * (`SITE_DAILY_TOKEN_CAP`), which every charge also counts against.
 *
 * Two ways to spend them:
 *
 * - **Reserve, then settle** (`reserveTokens`). A metered call whose size is known before it
 *   runs (an embedding, a capped generation) charges its estimate first, atomically, and is
 *   refused if that would pass either cap. Afterwards it settles the difference to the
 *   provider's reported usage. Parallel calls cannot overshoot: each one's INCRBY sees the
 *   others'.
 * - **Check, then charge** (`checkUserBudget` + `chargeTokens`). Chat, whose size is unknown
 *   until it ends, is admitted while today's spend is under the caps and charged its actuals
 *   afterwards. A burst of N parallel requests can each pass the gate before any has charged,
 *   so the total can overshoot by up to N × the per-request output cap before the gate closes.
 *
 * ## Without Redis
 *
 * Every charge is also counted in process memory, and the gate reads that count whenever Redis
 * is unconfigured, out of quota or unreachable. Per-instance, so a caller spread across
 * instances can spend more than the cap, but the cap still binds and chat keeps working.
 * Optional metered work (a showcase embedding, an ingest enrichment) does not accept that
 * weaker bound: when a configured Redis cannot be reached it is refused instead.
 */
const KEY_PREFIX = 'ai:budget:';
const SITE_KEY_PREFIX = 'ai:budget-site:';
const TTL_SECONDS = 25 * 60 * 60;
/** Budgets the local tally remembers; the oldest is forgotten first. */
const LOCAL_MAX_USERS = 5_000;
/** How long a caller refused because the budget could not be read waits before trying again. */
const UNAVAILABLE_RETRY_MS = 60_000;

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

function today(): string {
	return new Date().toISOString().slice(0, 10);
}

function dayKey(budgetId: string): string {
	return `${KEY_PREFIX}${budgetId}:${today()}`;
}

function siteKey(): string {
	return `${SITE_KEY_PREFIX}${today()}`;
}

/**
 * A conservative token count for text sent to a model, before the provider reports one: one
 * token per three characters (English runs nearer four; other scripts run denser).
 */
export function estimateTextTokens(text: string): number {
	return Math.ceil(text.length / 3);
}

/** Today's spend of one budget and of the site, the larger of the shared and the local count. */
async function spentToday(key: string, site: string): Promise<[number, number]> {
	const local: [number, number] = [localSpend.get(key) ?? 0, localSpend.get(site) ?? 0];
	if (!redis) return local;
	try {
		// The shared count includes this instance's charges; the local one only
		// matters when the shared one is missing.
		const [user, all] = await redis.mget<[number | null, number | null]>(key, site);
		return [Math.max(Number(user ?? 0), local[0]), Math.max(Number(all ?? 0), local[1])];
	} catch (err) {
		logRepeatedFailure(
			'ai:budget:read',
			() => `[ai:budget] Redis unavailable — gating on this instance's count ${describeFailure(err)}`,
		);
		return local;
	}
}

/** A refusal: the half of `Decision` that carries a reason and a status. */
export type BudgetRefusal = Extract<Decision, { allowed: false }>;

function refusal(reason: string, retryAfterMs: number): BudgetRefusal {
	return { allowed: false, layer: 'rate-limit', reason, status: 429, retryAfterMs };
}

function exhausted(siteWide: boolean): BudgetRefusal {
	return refusal(
		siteWide
			? 'The site has reached its daily AI budget. Try again tomorrow.'
			: 'Daily AI usage budget reached. Try again tomorrow.',
		msUntilUtcMidnight(),
	);
}

export async function checkUserBudget(userId: string): Promise<Decision> {
	const [used, site] = await spentToday(dayKey(userId), siteKey());
	if (site >= SITE_DAILY_TOKEN_CAP) return exhausted(true);
	if (used >= DAILY_TOKEN_CAP) return exhausted(false);
	return allowed;
}

export async function chargeTokens(userId: string, tokens: number): Promise<void> {
	if (tokens <= 0) return;
	const key = dayKey(userId);
	const site = siteKey();
	chargeLocally(key, tokens);
	chargeLocally(site, tokens);
	if (!redis) return;
	try {
		// One round trip for both increments and the TTLs that retire the keys with their day —
		// this runs on the answer path, between the last token and `finish`.
		await redis
			.pipeline()
			.incrby(key, tokens)
			.expire(key, TTL_SECONDS)
			.incrby(site, tokens)
			.expire(site, TTL_SECONDS)
			.exec();
	} catch (err) {
		logRepeatedFailure(
			'ai:budget:charge',
			() => `[ai:budget] charge not recorded in Redis, kept locally ${describeFailure(err)}`,
		);
	}
}

/** A reserved estimate. `settle` moves the charge to what the provider reported. */
export interface TokenReservation {
	readonly tokens: number;
	/** Charge the actual usage instead of the estimate; unknown usage keeps the estimate. */
	settle(actualTokens: number | null | undefined): Promise<void>;
}

export type TokenAdmission =
	| { admitted: true; reservation: TokenReservation }
	| { admitted: false; decision: BudgetRefusal };

export interface ReserveOptions {
	/**
	 * Optional work: refused, not admitted on this instance's own count, when a configured Redis
	 * cannot be reached. Required work (an ingest's embeddings, a chat turn's grounding) keeps
	 * working on the local count, as chat does.
	 */
	optional?: boolean;
}

/**
 * Charge `estimate` tokens to `budgetId` and to the site before a metered call, or refuse it.
 * Admitted only if both totals stay within their caps after the charge.
 */
export async function reserveTokens(
	budgetId: string,
	estimate: number,
	options: ReserveOptions = {},
): Promise<TokenAdmission> {
	const tokens = Math.max(1, Math.ceil(estimate));
	const key = dayKey(budgetId);
	const site = siteKey();

	if (redis) {
		try {
			const [userTotal, , siteTotal] = await redis
				.pipeline()
				.incrby(key, tokens)
				.expire(key, TTL_SECONDS)
				.incrby(site, tokens)
				.expire(site, TTL_SECONDS)
				.exec<[number, number, number, number]>();
			const overSite = Number(siteTotal) > SITE_DAILY_TOKEN_CAP;
			if (overSite || Number(userTotal) > DAILY_TOKEN_CAP) {
				await redis.pipeline().decrby(key, tokens).decrby(site, tokens).exec();
				return { admitted: false, decision: exhausted(overSite) };
			}
			chargeLocally(key, tokens);
			chargeLocally(site, tokens);
			return { admitted: true, reservation: sharedReservation(key, site, tokens) };
		} catch (err) {
			logRepeatedFailure(
				'ai:budget:reserve',
				() =>
					`[ai:budget] reservation not recorded in Redis, ${options.optional ? 'refusing optional work' : "gating on this instance's count"} ${describeFailure(err)}`,
			);
			if (options.optional) {
				return {
					admitted: false,
					decision: refusal('The AI budget cannot be checked right now. Try again shortly.', UNAVAILABLE_RETRY_MS),
				};
			}
		}
	}

	const [used, all] = [localSpend.get(key) ?? 0, localSpend.get(site) ?? 0];
	if (all + tokens > SITE_DAILY_TOKEN_CAP) return { admitted: false, decision: exhausted(true) };
	if (used + tokens > DAILY_TOKEN_CAP) return { admitted: false, decision: exhausted(false) };
	chargeLocally(key, tokens);
	chargeLocally(site, tokens);
	return { admitted: true, reservation: localReservation(key, site, tokens) };
}

/**
 * Reserve a capped generation: its prompt's estimate plus every output token it may write.
 * `settle` it with the reported input + output tokens.
 */
export function reserveGeneration(
	budgetId: string,
	prompt: string,
	maxOutputTokens: number,
	options?: ReserveOptions,
): Promise<TokenAdmission> {
	return reserveTokens(budgetId, estimateTextTokens(prompt) + maxOutputTokens, options);
}

/** The tokens a finished generation reported, or undefined when the provider reported none. */
export function reportedUsage(
	usage: { inputTokens?: number | undefined; outputTokens?: number | undefined } | undefined,
): number | undefined {
	if (usage?.inputTokens === undefined && usage?.outputTokens === undefined) return undefined;
	return (usage.inputTokens ?? 0) + (usage.outputTokens ?? 0);
}

function settledDelta(reserved: number, actual: number | null | undefined): number {
	if (typeof actual !== 'number' || !Number.isFinite(actual) || actual < 0) return 0;
	return Math.ceil(actual) - reserved;
}

function localReservation(key: string, site: string, tokens: number): TokenReservation {
	return {
		tokens,
		async settle(actual) {
			const delta = settledDelta(tokens, actual);
			if (delta === 0) return;
			chargeLocally(key, delta);
			chargeLocally(site, delta);
		},
	};
}

function sharedReservation(key: string, site: string, tokens: number): TokenReservation {
	return {
		tokens,
		async settle(actual) {
			const delta = settledDelta(tokens, actual);
			if (delta === 0) return;
			chargeLocally(key, delta);
			chargeLocally(site, delta);
			if (!redis) return;
			try {
				await redis.pipeline().incrby(key, delta).incrby(site, delta).exec();
			} catch (err) {
				logRepeatedFailure(
					'ai:budget:settle',
					() => `[ai:budget] settlement not recorded in Redis, kept locally ${describeFailure(err)}`,
				);
			}
		},
	};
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
