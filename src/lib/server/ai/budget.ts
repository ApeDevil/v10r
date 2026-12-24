import { randomUUID } from 'node:crypto';
import type { Decision } from '#lib/server/abuse/index.ts';
import { allowed } from '#lib/server/abuse/index.ts';
import { redis } from '#lib/server/cache/index.ts';
import { describeFailure, logRepeatedFailure } from '#lib/server/errors/index.ts';
import { chargeCounters } from '#lib/server/http/allowance-ledger.ts';
import { DAILY_TOKEN_CAP, OUTAGE_INSTANCE_TOKEN_CAP, SITE_DAILY_TOKEN_CAP } from './config';

/**
 * Daily AI token budgets: one per account (`DAILY_TOKEN_CAP`) and one for the whole site
 * (`SITE_DAILY_TOKEN_CAP`), which every charge also counts against.
 *
 * Every metered call is admitted the same way: **reserve, then settle** (`reserveTokens`). One
 * script checks a conservative estimate against both caps and charges both or neither, so
 * parallel calls cannot overshoot and a refused one leaves no trace for others to be refused by.
 * Afterwards the call settles the difference to the provider's reported usage, applied once
 * however often the client resends it. A call whose usage is never
 * reported (a provider failure, a cut stream) keeps its estimate: unknown is charged as the
 * most it could have been, never as nothing.
 *
 * Chat, whose size is unknown until it ends, reserves one step at a time (`step-admission.ts`):
 * each model call of a turn is admitted before it runs and settled when it ends.
 * `checkUserBudget` is only the door's cheap early refusal; it admits nothing.
 *
 * ## Without Redis
 *
 * Every charge is also counted in process memory. When Redis is not configured (local
 * development) that count is the gate. When a configured Redis cannot be reached:
 *
 * - **Optional** metered work (showcases, image analysis, ingest enrichments) is refused: a
 *   per-instance count would multiply its budget by the number of instances.
 * - **Required** work (chat steps, a turn's grounding embedding, an ingest's embeddings) is
 *   admitted on this instance's count, but only up to `OUTAGE_INSTANCE_TOKEN_CAP` per instance
 *   per day: during an outage the site spends at most that much per running instance.
 *
 * ## After an outage
 *
 * What an instance charged while Redis failed (outage reservations, their settlements, and
 * settlements of shared reservations that Redis refused) is remembered as **unsynced** until it
 * reaches the shared counts. The next reservation that reaches Redis first adds every unsynced
 * amount of today to the shared account and site counts, in one round trip ahead of its own
 * charge, so shared admission resumes on the combined totals.
 *
 * - **Idempotent and race-free:** an amount is taken out of the unsynced tally before the round
 *   trip, so two reservations never both carry it; it is put back if the round trip fails.
 * - **Conservative on doubt:** a round trip that failed after Redis applied it (a lost reply)
 *   leaves the amount to be added again: the totals then count it twice, never zero times. A net
 *   negative amount (a settlement below an estimate) is dropped, not refunded.
 * - **Day boundary:** an amount from an earlier UTC day is dropped; it no longer gates anything.
 * - **Bounded:** at most `UNSYNCED_MAX_BUDGETS` budgets wait; a further outage reservation for a
 *   new budget is refused rather than let the tally forget a charge.
 * - **Limit:** the tally lives in process memory. An instance that stops before Redis returns
 *   takes its unsynced spend with it; that spend is still bounded by `OUTAGE_INSTANCE_TOKEN_CAP`
 *   per instance, and instances do not see each other's outage spend until it is reconciled.
 */
const KEY_PREFIX = 'ai:budget:';
const SITE_KEY_PREFIX = 'ai:budget-site:';
const SETTLED_KEY_PREFIX = 'ai:budget-settled:';
const TTL_SECONDS = 25 * 60 * 60;
/** Outlives every resend of one settlement: the client's request limit and its one retry. */
const SETTLED_MARK_SECONDS = 60;
const SETTLE_ONCE_SCRIPT = `
if redis.call('SET', KEYS[3], '1', 'NX', 'EX', ARGV[2]) then
  redis.call('INCRBY', KEYS[1], ARGV[1])
  redis.call('INCRBY', KEYS[2], ARGV[1])
end
return 0
`;
/** Budgets the local tally remembers; the oldest is forgotten first. */
const LOCAL_MAX_USERS = 5_000;
/** How long a caller refused because the budget could not be read waits before trying again. */
const UNAVAILABLE_RETRY_MS = 60_000;
/** Budgets (accounts plus the site) whose outage spend may wait to reach Redis at once. */
const UNSYNCED_MAX_BUDGETS = 1_000;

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

/**
 * Charges this process made that the shared Redis counts do not hold yet, per day key: outage
 * reservations and settlements, and settlements Redis refused. Only kept when Redis is configured.
 */
const unsynced = new Map<string, number>();

function holdUnsynced(key: string, tokens: number): void {
	unsynced.set(key, (unsynced.get(key) ?? 0) + tokens);
}

/** Whether an outage charge to `key` and `site` can be remembered until Redis returns. */
function unsyncedHasRoom(key: string, site: string): boolean {
	const fresh = (unsynced.has(key) ? 0 : 1) + (unsynced.has(site) ? 0 : 1);
	return unsynced.size + fresh <= UNSYNCED_MAX_BUDGETS;
}

/**
 * Take today's positive unsynced amounts out of the tally for one round trip. Earlier days and
 * net refunds are dropped (see "After an outage").
 */
function takeUnsynced(): Array<[string, number]> {
	const day = today();
	const taken: Array<[string, number]> = [];
	for (const [key, tokens] of unsynced) {
		if (key.endsWith(day) && tokens > 0) taken.push([key, tokens]);
	}
	unsynced.clear();
	return taken;
}

/** Put amounts back after a round trip that may not have carried them. */
function restoreUnsynced(taken: Array<[string, number]>): void {
	for (const [key, tokens] of taken) holdUnsynced(key, tokens);
}

/** Outage spend reaches the shared counts first, so the next admission sees the combined totals. */
async function reconcileOutageSpend(store: NonNullable<typeof redis>): Promise<void> {
	const reconciling = takeUnsynced();
	if (reconciling.length === 0) return;
	try {
		const pipeline = store.pipeline();
		for (const [key, tokens] of reconciling) pipeline.incrby(key, tokens).expire(key, TTL_SECONDS);
		await pipeline.exec();
	} catch (err) {
		restoreUnsynced(reconciling);
		throw err;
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
		// The shared count includes this instance's synced charges, not its unsynced ones; the
		// local one only matters when the shared one is missing.
		const [user, all] = await redis.mget<[number | null, number | null]>(key, site);
		return [
			Math.max(Number(user ?? 0) + Math.max(0, unsynced.get(key) ?? 0), local[0]),
			Math.max(Number(all ?? 0) + Math.max(0, unsynced.get(site) ?? 0), local[1]),
		];
	} catch (err) {
		logRepeatedFailure(
			'ai:budget:read',
			() => `[ai:budget] Redis unavailable — gating on this instance's count ${describeFailure(err)}`,
		);
		return local;
	}
}

/**
 * Today's site-wide spend as the shared count holds it, plus this instance's unsynced charges.
 * Throws when a configured Redis cannot be read: an unreadable count is not a zero.
 */
export async function readSiteSpend(): Promise<number> {
	const site = siteKey();
	const local = localSpend.get(site) ?? 0;
	if (!redis) return local;
	const shared = await redis.get<number>(site);
	return Math.max(Number(shared ?? 0) + Math.max(0, unsynced.get(site) ?? 0), local);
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
	 * cannot be reached. Required work (a chat step, an ingest's embeddings, a chat turn's
	 * grounding) keeps working on the local count, within `OUTAGE_INSTANCE_TOKEN_CAP`.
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
	let outage = false;

	if (redis) {
		try {
			await reconcileOutageSpend(redis);
			const expiresInMs = TTL_SECONDS * 1000;
			const full = await chargeCounters(
				redis,
				[
					{ key: site, limit: SITE_DAILY_TOKEN_CAP, expiresInMs },
					{ key, limit: DAILY_TOKEN_CAP, expiresInMs },
				],
				tokens,
			);
			if (full) return { admitted: false, decision: exhausted(full.key === site) };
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
			outage = true;
		}
	}

	// Gated on this instance's count: the whole budget without Redis, the outage allowance when
	// a configured Redis failed (`outage` is only set on that path).
	const [used, all] = [localSpend.get(key) ?? 0, localSpend.get(site) ?? 0];
	const siteCap = outage ? Math.min(SITE_DAILY_TOKEN_CAP, OUTAGE_INSTANCE_TOKEN_CAP) : SITE_DAILY_TOKEN_CAP;
	if (all + tokens > siteCap) return { admitted: false, decision: exhausted(true) };
	if (used + tokens > DAILY_TOKEN_CAP) return { admitted: false, decision: exhausted(false) };
	if (outage && !unsyncedHasRoom(key, site)) {
		return {
			admitted: false,
			decision: refusal('The AI budget cannot be checked right now. Try again shortly.', UNAVAILABLE_RETRY_MS),
		};
	}
	chargeLocally(key, tokens);
	chargeLocally(site, tokens);
	if (outage) {
		holdUnsynced(key, tokens);
		holdUnsynced(site, tokens);
	}
	return { admitted: true, reservation: localReservation(key, site, tokens, outage) };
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

/** A reservation on this instance's count; `unsyncedToRedis` while an outage keeps it from Redis. */
function localReservation(key: string, site: string, tokens: number, unsyncedToRedis: boolean): TokenReservation {
	return {
		tokens,
		async settle(actual) {
			const delta = settledDelta(tokens, actual);
			if (delta === 0) return;
			chargeLocally(key, delta);
			chargeLocally(site, delta);
			if (unsyncedToRedis) {
				holdUnsynced(key, delta);
				holdUnsynced(site, delta);
			}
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
				await redis.eval(
					SETTLE_ONCE_SCRIPT,
					[key, site, `${SETTLED_KEY_PREFIX}${randomUUID()}`],
					[delta, SETTLED_MARK_SECONDS],
				);
			} catch (err) {
				if (delta > 0) {
					holdUnsynced(key, delta);
					holdUnsynced(site, delta);
				}
				logRepeatedFailure(
					'ai:budget:settle',
					() =>
						`[ai:budget] settlement not confirmed by Redis; ${delta > 0 ? 'held until it can be' : 'the estimate stays charged'} ${describeFailure(err)}`,
				);
			}
		},
	};
}

/** Forget the local tally. Tests only. */
export function clearLocalSpend(): void {
	localSpend.clear();
	unsynced.clear();
}

function msUntilUtcMidnight(): number {
	const now = new Date();
	const tomorrow = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + 1));
	return tomorrow.getTime() - now.getTime();
}
