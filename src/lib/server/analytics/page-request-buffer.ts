/**
 * The page-request lane: counters for browser-shaped page requests a function rendered, buffered
 * in Redis and drained into `analytics.page_request_counts`.
 *
 * It replaces an event row and a session upsert per render below the `analytics` tier, where most
 * renders are crawlers that copy browser headers and never confirm. The counter holds no
 * identifier; a visitor whose script runs is recorded by the confirm ping instead.
 *
 * Same lifecycle and budget as the bot lane (`list-buffer.ts`): an instance folds requests into
 * one entry per (UTC day, route, country) and writes them with one RPUSH per interval; the list
 * is capped on write; a batch is taken off the list before it is stored, so it never lands twice.
 * What it loses, by design, each counted in the buffer's coverage:
 *
 *  - an instance that ends before its next write loses what it held (at most one interval);
 *  - Redis unconfigured, or unavailable for a second write attempt, drops the entries, and the
 *    page is unaffected;
 *  - new keys past the per-interval cap are dropped;
 *  - a batch whose store and return both fail.
 */

import { addPageRequestCounts } from '#lib/server/db/analytics/page-request-mutations.ts';
import type { PageRequestCountInsert } from '#lib/server/db/schema/analytics/page-request-counts.ts';
import {
	PAGE_REQUEST_BUFFER_CAP,
	PAGE_REQUEST_BUFFER_KEY,
	PAGE_REQUEST_FLUSH_BATCH,
	PAGE_REQUEST_PENDING_CAP,
} from './config';
import { createListBuffer } from './list-buffer';

interface BufferedPageRequests {
	day: string;
	route: string;
	country: string | null;
	requests: number;
}

const MAX_ROUTE_CHARS = 256;

const buffer = createListBuffer<BufferedPageRequests>({
	name: 'page-request buffer',
	key: PAGE_REQUEST_BUFFER_KEY,
	pendingCap: PAGE_REQUEST_PENDING_CAP,
	backlogCap: PAGE_REQUEST_BUFFER_CAP,
	flushBatch: PAGE_REQUEST_FLUSH_BATCH,
	unit: 'requests',
	weight: (entry) => entry.requests,
});

function keyOf(day: string, route: string, country: string | null): string {
	return `${day}|${route}|${country ?? ''}`;
}

export async function countPageRequest(route: string, country: string | undefined): Promise<void> {
	if (buffer.dropsUnconfigured()) return;
	const day = new Date().toISOString().slice(0, 10);
	const bounded = route.slice(0, MAX_ROUTE_CHARS);
	await buffer.hold(
		keyOf(day, bounded, country ?? null),
		() => ({ day, route: bounded, country: country ?? null, requests: 1 }),
		(held) => {
			held.requests++;
		},
	);
}

export function resetPageRequestWriteBudget(): void {
	buffer.reset();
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
	return buffer.flush(async (entries) => {
		const valid = entries.map(toEntry).filter((e): e is BufferedPageRequests => e !== null);
		if (valid.length > 0) await addPageRequestCounts(foldByKey(valid));
		return entries.length - valid.length;
	});
}
