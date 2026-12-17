/**
 * Analytics policy — cookie identity, session windowing, and confirmation-token lifetime.
 * Retention windows live in `retention/schedule.ts`.
 */

import type { ReserveLevel } from '#lib/server/reserve/index.ts';

export const SESSION_TIMEOUT_MS = 30 * 60 * 1000;

/**
 * Only ever set at `analytics` consent or above —
 * it writes to terminal equipment and is not strictly necessary (TDDDG §25 /
 * ePrivacy Art 5(3)). Read by both the collector hook and the SPA beacon
 * endpoint, which is why it lives here rather than as a literal in either.
 */
/**
 * Distinct from CONSENT_COOKIE by design: sharing one name would make clearing
 * consent also kill the session.
 */
export const SESSION_COOKIE = '_v10r_sid';

/**
 * Lifetime of the human-confirmation token (ms, 10 min). One token is minted
 * per document load and the ping fires ~1.5s in, so the window only has to
 * survive a slow connection plus clock drift — a long TTL just widens the
 * replay window of a stateless token for no benefit.
 */
export const CONFIRM_TOKEN_TTL_MS = 10 * 60 * 1000;

/**
 * Re-exported, not redeclared: the browser writes this cookie and the hook reads it, so
 * its identity lives in the client-safe `#lib/analytics/consent-cookie.ts` leaf.
 */
export { CONSENT_COOKIE, CONSENT_MAX_AGE } from '#lib/analytics/consent-cookie.ts';

/** Matches the CHECK on `bot_hits.path`. Truncating here keeps the flush from failing. */
export const MAX_BOT_PATH_CHARS = 128;

/** Redis list holding hits that have not reached Postgres yet. */
export const BOT_HIT_BUFFER_KEY = 'analytics:bot-hits:pending';

/**
 * Backlog ceiling, enforced on WRITE. A flood past this loses its OLDEST hits — a
 * scanner storm is exactly the traffic that should not be allowed to grow a list
 * without bound. The daily flush drains ~5k rows on a normal day, so 20k is four days
 * of headroom; it also bounds what one flush reads back (~5 MB), because Upstash's free
 * tier meters bandwidth and a 100k backlog read daily spent most of the month's quota.
 */
export const BOT_HIT_BUFFER_CAP = 20_000;

/**
 * How often one function instance may write its pending hits to the buffer, and how many distinct
 * keys it holds between writes. Hits are folded into counted entries in the instance and written
 * with one RPUSH, so a crawl of any size costs the same two commands a minute per instance; a hit
 * per command spent the free tier's whole monthly allowance in a few hours of the December 2026
 * crawl (docs/stack/ops/cost-safety.md). A hit on a key the instance already holds is always
 * counted; hits on new keys past the cap inside one interval are dropped and counted.
 */
export const BOT_HIT_WRITE_INTERVAL_MS = 30_000;
export const BOT_HIT_PENDING_CAP = 100;

/** After a write that finds the backlog at its ceiling, nobody is draining it: write rarely. */
export const BOT_HIT_FULL_BACKLOG_INTERVAL_MS = 600_000;

/**
 * How many write intervals apart a buffer writes at each level of the Upstash command reserve.
 * Infinity writes nothing: held units are dropped and counted as `reserve`.
 */
export const ANALYTICS_WRITE_SPACING: Readonly<Record<ReserveLevel, number>> = {
	normal: 1,
	economy: 4,
	restricted: 16,
	essential: Number.POSITIVE_INFINITY,
	exhausted: Number.POSITIVE_INFINITY,
};

/** Rows per INSERT while flushing (9 columns × 500 sits well under the 65,535-parameter ceiling). */
export const BOT_HIT_FLUSH_BATCH = 500;

/** Redis key per operator holding the published prefixes the request path verifies against. */
export const BOT_RANGES_PROJECTION_KEY_PREFIX = 'analytics:bot-ranges:';

/**
 * How long a process keeps an operator's prefixes before re-reading Redis (ms, 6 h).
 * The feeds change on the order of weeks and the refresh job runs daily; a crawler
 * hitting a warm instance therefore costs no Redis read at all. Google's list alone is
 * tens of kilobytes, so re-reading it every few minutes was real metered bandwidth.
 */
export const BOT_RANGES_CACHE_TTL_MS = 6 * 60 * 60 * 1000;

/** Redis list holding rendered page-request counts that have not reached Postgres yet. */
export const PAGE_REQUEST_BUFFER_KEY = 'analytics:page-requests:pending';

/**
 * The page-request lane rides the bot lane's budget: one RPUSH per interval per instance, at most
 * this many distinct (UTC day, route, country) keys held between writes, and a backlog ceiling
 * enforced on write. Entries are already counts, so the ceiling holds days of a crawl.
 */
export const PAGE_REQUEST_PENDING_CAP = 200;
export const PAGE_REQUEST_BUFFER_CAP = 20_000;
export const PAGE_REQUEST_FLUSH_BATCH = 500;

/** How long one flush of a buffer may keep taking batches; the due-jobs sweep shares a 60 s function. */
export const ANALYTICS_BUFFER_FLUSH_DEADLINE_MS = 20_000;
