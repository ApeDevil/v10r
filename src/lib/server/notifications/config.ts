/**
 * Notification policy — page size, SSE limits, and the delivery worker's claim/backoff
 * schedule. Retention windows live in `retention/schedule.ts`.
 */

export const PAGE_SIZE = 20;

export const SSE_HEARTBEAT_MS = 25_000;

export const SSE_MAX_PER_USER = 3;

/**
 * Where Discord returns the user after OAuth consent. The redirect URI is this path on the site
 * URL (`auth/site-url.ts`), so it is never configured by hand — the Discord developer portal
 * must list exactly `${BETTER_AUTH_URL}${DISCORD_OAUTH_CALLBACK_PATH}` for each deployment.
 */
export const DISCORD_OAUTH_CALLBACK_PATH = '/account/notifications/settings/discord/callback';

const DISCORD_RETURN_PATHS = {
	settings: '/account/notifications/settings',
	setup: '/account/overview',
} as const;

/** The page that linking started on travels in the state, which Discord hands back unchanged. */
export function discordOAuthState(from: keyof typeof DISCORD_RETURN_PATHS): string {
	return `${from}.${crypto.randomUUID()}`;
}

export function discordReturnPath(state: string | null): string {
	return state?.startsWith('setup.') ? DISCORD_RETURN_PATHS.setup : DISCORD_RETURN_PATHS.settings;
}

export const DEFAULT_DELIVERY_INTERVAL_MS = 15_000;

/**
 * Max delivery attempts before the row is dead-lettered.
 *
 * 5 rather than 3 because attempts are spaced by exponential backoff: 3 covers
 * only ~2.5 minutes of channel downtime, 5 covers ~42 minutes.
 */
export const DELIVERY_MAX_ATTEMPTS = 5;

/** Deliveries claimed at a time; a drain keeps claiming until the queue is empty or its budget is spent. */
export const DELIVERY_BATCH_SIZE = 5;

/** Upper bound on one provider send. The outcome of a send cut off here is unknown: the provider may still deliver it. */
export const DELIVERY_SEND_TIMEOUT_MS = 5_000;

/** After this long a drain claims no further batch: the daily sweep shares one 60 s function with every other job. */
export const DELIVERY_DRAIN_BUDGET_MS = 20_000;

/**
 * First retry delay (ms). MUST exceed DEFAULT_DELIVERY_INTERVAL_MS — a backoff
 * shorter than the poll interval is not a backoff, it is a rounding error.
 */
export const DELIVERY_RETRY_BASE_MS = 30_000;

/** Exponential growth factor per attempt: 30s → 2m → 8m → 32m. */
export const DELIVERY_RETRY_FACTOR = 4;

export const DELIVERY_RETRY_MAX_MS = 60 * 60_000;

/** Retry-delay jitter band (±fraction) so a recovered channel isn't hit by a herd. */
export const DELIVERY_RETRY_JITTER = 0.15;

/**
 * How long a claim is valid before the reaper may reclaim it.
 *
 * INVARIANT: must exceed the worst-case time to send a whole claimed batch
 * (DELIVERY_BATCH_SIZE × DELIVERY_SEND_TIMEOUT_MS): `attempted_at` is stamped once
 * for the batch, so the last row's lease runs while the others are sent.
 */
export const DELIVERY_CLAIM_LEASE_MS = 5 * 60_000;

/** Notification mark-as-read rate limit: requests per window */
export const RATE_LIMIT_MAX = 60;

/** Notification mark-as-read rate limit: window duration */
export const RATE_LIMIT_WINDOW = '60 s';

/** SSE connection attempt rate limit: requests per window */
export const SSE_RATE_LIMIT_MAX = 10;

/** SSE connection attempt rate limit: window duration */
export const SSE_RATE_LIMIT_WINDOW = '60 s';
