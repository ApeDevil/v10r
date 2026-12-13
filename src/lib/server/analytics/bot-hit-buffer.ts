/**
 * The bot lane's write path: a Redis list, drained into `analytics.bot_hits` in batches.
 *
 * ## Why not INSERT per hit
 *
 * Crawlers arrive around the clock — 130 to 4,600 hits a day in August 2026, most of
 * them at night — and every INSERT woke the Neon endpoint, which then stayed up for its
 * 5-minute minimum. That was ~30 wakes a night with nobody on the site and a real share
 * of the month's compute quota. The human lanes write directly: a visitor's page load
 * already queries the database, so their writes ride a compute that is awake anyway.
 *
 * ## What is buffered
 *
 * The finished row, aggregated: an instance holds one entry per distinct (family, category,
 * verification, route, stored path, agent surface, status) between writes, with a hit count and
 * the latest hit's time. Verification is computed HERE, at buffer time, against the prefixes
 * the `bot-ranges-refresh` job publishes to Redis (`publishedBotRanges`), so the source
 * IP is compared once and never enters the buffer.
 *
 * ## Draining
 *
 * The list is capped on write (`BOT_HIT_BUFFER_CAP`), so a crawl that outruns the
 * flush loses its oldest hits instead of growing the list and the bandwidth bill.
 *
 * `flushBotHits` runs from the `bot-hits-flush` job (daily, inside the due-jobs cron)
 * and from the admin bots page, so a human looking at the numbers always sees them
 * current. The write and drain lifecycle, shared with the page-request lane, is
 * `list-buffer.ts`: a batch is taken off the list atomically before it is inserted, so a
 * second flush or a retried one never stores it twice.
 */

import { insertBotHits } from '#lib/server/db/analytics/bot-mutations.ts';
import {
	type BotCategory,
	type BotHitInsert,
	type BotVerification,
	botCategoryEnum,
	botVerificationEnum,
} from '#lib/server/db/schema/analytics/bot-hits.ts';
import type { BotIdentity } from './bot-classify';
import { publishedBotRanges } from './bot-ranges';
import { verifyBotIdentity } from './bot-verification';
import {
	BOT_HIT_BUFFER_CAP,
	BOT_HIT_BUFFER_KEY,
	BOT_HIT_FLUSH_BATCH,
	BOT_HIT_PENDING_CAP,
	MAX_BOT_PATH_CHARS,
} from './config';
import { createListBuffer } from './list-buffer';

export interface BotHitInput {
	identity: BotIdentity;
	/** Used only for the containment test. Never buffered, never written. */
	ip: string | null;
	route: string | null;
	path: string | null;
	agentSurface: boolean;
	status: number;
}

/** One hit as it sits in Redis. Plain JSON — the list outlives any single deploy. */
interface BufferedBotHit {
	family: string;
	category: BotCategory;
	verification: BotVerification;
	route: string | null;
	path: string | null;
	agentSurface: boolean;
	status: number;
	hits: number;
	/** ISO-8601 time of the latest hit, so the flushed row keeps real time, not the flush time. */
	timestamp: string;
}

const CATEGORIES = new Set<string>(botCategoryEnum.enumValues);
const VERIFICATIONS = new Set<string>(botVerificationEnum.enumValues);

const buffer = createListBuffer<BufferedBotHit>({
	name: 'bot-hit buffer',
	key: BOT_HIT_BUFFER_KEY,
	pendingCap: BOT_HIT_PENDING_CAP,
	backlogCap: BOT_HIT_BUFFER_CAP,
	flushBatch: BOT_HIT_FLUSH_BATCH,
	unit: 'hits',
	weight: (entry) => entry.hits,
});

export async function bufferBotHit({ identity, ip, route, path, agentSurface, status }: BotHitInput): Promise<void> {
	if (buffer.dropsUnconfigured()) return;

	const verification = await verifyBotIdentity(identity, ip, publishedBotRanges);

	// Mirrors `bot_hit_path_scope`: the raw path is kept only where it is the signal.
	const storedPath = agentSurface || status >= 400 ? (path?.slice(0, MAX_BOT_PATH_CHARS) ?? null) : null;

	const timestamp = new Date().toISOString();
	const key = JSON.stringify([
		identity.family,
		identity.category,
		verification,
		route,
		storedPath,
		agentSurface,
		status,
	]);
	await buffer.hold(
		key,
		() => ({
			family: identity.family,
			category: identity.category,
			verification,
			route,
			path: storedPath,
			agentSurface,
			status,
			hits: 1,
			timestamp,
		}),
		(held) => {
			held.hits++;
			held.timestamp = timestamp;
		},
	);
}

/** Test seam: forget what this instance holds, when it last wrote, and what it dropped. */
export function resetBotHitWriteBudget(): void {
	buffer.reset();
}

function toRow(entry: unknown): BotHitInsert | null {
	if (typeof entry !== 'object' || entry === null) return null;
	const hit = entry as Partial<BufferedBotHit>;
	if (typeof hit.family !== 'string' || hit.family.length === 0 || hit.family.length > 32) return null;
	if (typeof hit.category !== 'string' || !CATEGORIES.has(hit.category)) return null;
	if (typeof hit.verification !== 'string' || !VERIFICATIONS.has(hit.verification)) return null;
	if (typeof hit.status !== 'number' || hit.status < 100 || hit.status > 599) return null;
	const timestamp = typeof hit.timestamp === 'string' ? new Date(hit.timestamp) : new Date(Number.NaN);
	if (Number.isNaN(timestamp.getTime())) return null;
	return {
		family: hit.family,
		category: hit.category,
		verification: hit.verification,
		route: typeof hit.route === 'string' ? hit.route : null,
		path: typeof hit.path === 'string' ? hit.path.slice(0, MAX_BOT_PATH_CHARS) : null,
		agentSurface: hit.agentSurface === true,
		status: hit.status,
		hits: typeof hit.hits === 'number' && Number.isInteger(hit.hits) && hit.hits >= 1 ? hit.hits : 1,
		timestamp,
	};
}

/**
 * Move everything buffered into `analytics.bot_hits`. Returns the number of entries
 * taken off the list (malformed entries are dropped and counted, never re-queued).
 */
export async function flushBotHits(): Promise<number> {
	return buffer.flush(async (entries) => {
		const rows = entries.map(toRow).filter((row): row is BotHitInsert => row !== null);
		if (rows.length > 0) await insertBotHits(rows);
		return entries.length - rows.length;
	});
}
