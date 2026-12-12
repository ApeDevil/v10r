/**
 * The page-request lane: counters for browser-shaped page requests a function rendered, buffered
 * in Redis and drained into `analytics.page_request_counts`.
 *
 * It replaces an event row and a session upsert per render below the `analytics` tier, where most
 * renders are crawlers that copy browser headers and never confirm. The counter holds no
 * identifier; a visitor whose script runs is recorded by the confirm ping instead.
 *
 * Same shape and budget as the bot lane (`bot-hit-buffer.ts`): an instance folds requests into
 * one entry per (UTC day, route, country) and writes them with one RPUSH per interval; the list
 * is capped on write; the flush is at-least-once. What it loses, by design:
 *
 *  - an instance that ends before its next write loses what it held (at most one interval);
 *  - Redis unconfigured, unavailable or over quota drops the entries, and the page is unaffected;
 *  - new keys past the per-interval cap are dropped and counted in a warning;
 *  - a crash between insert and trim replays that batch, so its counts land twice.
 */

import { redis } from '#lib/server/cache/index.ts';
import { addPageRequestCounts } from '#lib/server/db/analytics/page-request-mutations.ts';
import type { PageRequestCountInsert } from '#lib/server/db/schema/analytics/page-request-counts.ts';
import { describeFailure } from '#lib/server/errors/index.ts';
import {
	BOT_HIT_FULL_BACKLOG_INTERVAL_MS,
	BOT_HIT_WRITE_INTERVAL_MS,
	PAGE_REQUEST_BUFFER_CAP,
	PAGE_REQUEST_BUFFER_KEY,
	PAGE_REQUEST_FLUSH_BATCH,
	PAGE_REQUEST_PENDING_CAP,
} from './config';

interface BufferedPageRequests {
	day: string;
	route: string;
	country: string | null;
	requests: number;
}

const MAX_ROUTE_CHARS = 256;

const pending = new Map<string, BufferedPageRequests>();
let droppedSinceWrite = 0;
let nextWriteAt = 0;
let warnedUnavailable = false;

function keyOf(day: string, route: string, country: string | null): string {
	return `${day}|${route}|${country ?? ''}`;
}

export async function countPageRequest(route: string, country: string | undefined): Promise<void> {
	if (!redis) return;
	const day = new Date().toISOString().slice(0, 10);
	const bounded = route.slice(0, MAX_ROUTE_CHARS);
	const key = keyOf(day, bounded, country ?? null);
	const held = pending.get(key);
	if (held) held.requests++;
	else if (pending.size >= PAGE_REQUEST_PENDING_CAP) droppedSinceWrite++;
	else pending.set(key, { day, route: bounded, country: country ?? null, requests: 1 });
	if (Date.now() < nextWriteAt) return;
	await writePendingPageRequests();
}

async function writePendingPageRequests(): Promise<void> {
	if (!redis) return;
	nextWriteAt = Date.now() + BOT_HIT_WRITE_INTERVAL_MS;
	const batch = [...pending.values()];
	pending.clear();
	const dropped = droppedSinceWrite;
	droppedSinceWrite = 0;
	if (dropped > 0)
		console.warn(`[analytics] page-request lane over its write budget — ${dropped} requests not counted`);
	if (batch.length === 0) return;
	try {
		const length = await redis.rpush(PAGE_REQUEST_BUFFER_KEY, ...batch);
		if (length >= PAGE_REQUEST_BUFFER_CAP) nextWriteAt = Date.now() + BOT_HIT_FULL_BACKLOG_INTERVAL_MS;
		if (length > PAGE_REQUEST_BUFFER_CAP) await redis.ltrim(PAGE_REQUEST_BUFFER_KEY, -PAGE_REQUEST_BUFFER_CAP, -1);
	} catch (err) {
		if (!warnedUnavailable) {
			console.error(`[analytics] page-request counts are dropped — Upstash Redis unavailable ${describeFailure(err)}`);
			warnedUnavailable = true;
			setTimeout(() => {
				warnedUnavailable = false;
			}, 60_000).unref?.();
		}
	}
}

export function resetPageRequestWriteBudget(): void {
	pending.clear();
	droppedSinceWrite = 0;
	nextWriteAt = 0;
}

function toEntry(entry: unknown): BufferedPageRequests | null {
	if (typeof entry !== 'object' || entry === null) return null;
	const e = entry as Partial<BufferedPageRequests>;
	if (typeof e.day !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(e.day)) return null;
	if (typeof e.route !== 'string' || e.route.length === 0 || e.route.length > MAX_ROUTE_CHARS) return null;
	if (e.country !== null && (typeof e.country !== 'string' || !/^[A-Z]{2}$/.test(e.country))) return null;
	if (typeof e.requests !== 'number' || !Number.isInteger(e.requests) || e.requests < 1) return null;
	return { day: e.day, route: e.route, country: e.country, requests: e.requests };
}

/** One row per key: entries from different instances and intervals for the same key are summed. */
function foldByKey(entries: BufferedPageRequests[]): PageRequestCountInsert[] {
	const rows = new Map<string, PageRequestCountInsert>();
	for (const e of entries) {
		const key = keyOf(e.day, e.route, e.country);
		const row = rows.get(key);
		if (row) row.requests += e.requests;
		else rows.set(key, { day: e.day, route: e.route, country: e.country, requests: e.requests });
	}
	return [...rows.values()];
}

/** Move everything buffered into `analytics.page_request_counts`; returns the entries taken off the list. */
export async function flushPageRequests(): Promise<number> {
	if (!redis) return 0;

	const backlog = await redis.llen(PAGE_REQUEST_BUFFER_KEY);
	if (backlog > PAGE_REQUEST_BUFFER_CAP) {
		console.warn(
			`[analytics] page-request backlog ${backlog} over cap — dropping the oldest ${backlog - PAGE_REQUEST_BUFFER_CAP}`,
		);
		await redis.ltrim(PAGE_REQUEST_BUFFER_KEY, backlog - PAGE_REQUEST_BUFFER_CAP, -1);
	}

	let flushed = 0;
	for (;;) {
		const entries = await redis.lrange<unknown>(PAGE_REQUEST_BUFFER_KEY, 0, PAGE_REQUEST_FLUSH_BATCH - 1);
		if (entries.length === 0) break;
		const valid = entries.map(toEntry).filter((e): e is BufferedPageRequests => e !== null);
		await addPageRequestCounts(foldByKey(valid));
		await redis.ltrim(PAGE_REQUEST_BUFFER_KEY, entries.length, -1);
		flushed += entries.length;
		if (entries.length < PAGE_REQUEST_FLUSH_BATCH) break;
	}
	return flushed;
}
