import type { CensusCount, CensusFold, CensusHealth } from '#lib/server/db/schema/analytics/crawler-census.ts';
import { describeFailure } from '#lib/server/errors/index.ts';
import { type Deadline, startDeadline } from '#lib/server/http/deadline.ts';
import { emptyFold, foldReading, REQUEST_FIELDS, readRequest, roundFold, scrubAddressText } from './request-fold';

export interface InsightsScope {
	ownerId: string;
	projectId: string;
}

export interface InsightsAnswer {
	status: number;
	body: unknown;
}

export type InsightsRead = (path: string, body: unknown, signal: AbortSignal) => Promise<InsightsAnswer>;

export interface CensusTaking {
	day: string;
	windowStart: Date;
	windowEnd: Date;
	requests: number | null;
	fold: CensusFold;
	topLists: Record<string, CensusCount[]>;
	health: CensusHealth;
}

const HOUR_MS = 3_600_000;
export const CENSUS_HOURS = 24;
export const CENSUS_BUDGET_MS = 45_000;
const CALL_TIMEOUT_MS = 15_000;
const WRITE_RESERVE_MS = 5_000;
export const MAX_CALLS = 40;
const CONCURRENCY = 4;
export const RECORDS_PER_HOUR = 1_000;
export const TOP_LIST_ROWS = 50;
const VALUE_LENGTH = 300;
const EVENTS_PATH = '/v1/observability/events';
const METRICS_PATH = '/metrics/v1';
const REQUEST_EVENT = 'vercel.proxy_response';
const REQUEST_FILTER = 'NOT pathType:"background_func"';
const REQUEST_METRIC = 'vercel.request.count';
const FIREWALL_METRIC = 'vercel.firewall_action.count';
const HOURLY_TOTALS = 'hourlyTotals';
const REQUEST_RECORDS = 'requestRecords';
const REFUSED = new Set([401, 402, 403]);

interface TopListQuery {
	name: string;
	groupBy: string[];
	metric?: string;
	filter?: string;
}

export const TOP_LISTS: readonly TopListQuery[] = [
	{ name: 'path', groupBy: ['requestPath'] },
	{ name: 'userAgent', groupBy: ['clientUserAgent'] },
	{ name: 'network', groupBy: ['asnName'] },
	{ name: 'country', groupBy: ['clientIpCountry'] },
	{ name: 'tlsFingerprint', groupBy: ['clientJa4Digest'] },
	{ name: 'verifiedBot', groupBy: ['botName'] },
	{ name: 'unverifiedBot', groupBy: ['botCategory'], filter: 'botVerified!="pass"' },
	{ name: 'firewallAction', groupBy: ['wafAction'], metric: FIREWALL_METRIC },
];

export function censusWindow(now: Date): { start: Date; end: Date; day: string } {
	const end = new Date(Math.floor(now.getTime() / HOUR_MS) * HOUR_MS);
	const start = new Date(end.getTime() - CENSUS_HOURS * HOUR_MS);
	return { start, end, day: start.toISOString().slice(0, 10) };
}

function nonEmpty(field: string): string {
	return `${field}!=""`;
}

function countOf(row: Record<string, unknown>): number {
	const raw = (row.values as Record<string, unknown> | undefined)?.value;
	const count = typeof raw === 'number' ? raw : Number(raw);
	return Number.isFinite(count) ? count : 0;
}

function rowsOf(body: unknown, key: 'summary' | 'series' | 'events'): Record<string, unknown>[] {
	const rows = (body as Record<string, unknown> | null)?.[key];
	return Array.isArray(rows)
		? rows.filter((row): row is Record<string, unknown> => !!row && typeof row === 'object')
		: [];
}

async function pooled<T>(items: readonly T[], work: (item: T) => Promise<void>): Promise<void> {
	let next = 0;
	const lane = async () => {
		while (next < items.length) {
			const item = items[next++] as T;
			await work(item);
		}
	};
	await Promise.all(Array.from({ length: Math.min(CONCURRENCY, items.length) }, lane));
}

export async function takeCrawlerCensus(
	read: InsightsRead,
	scope: InsightsScope,
	now: Date = new Date(),
	deadline: Deadline = startDeadline(CENSUS_BUDGET_MS),
): Promise<CensusTaking> {
	const started = Date.now();
	const window = censusWindow(now);
	const health: CensusHealth = { calls: 0, durationMs: 0, sources: {}, failures: [], fullHours: 0, hours: 0 };
	const refused = { metrics: false, events: false };

	const ask = async (source: string, path: string, body: unknown): Promise<InsightsAnswer | null> => {
		if (health.calls >= MAX_CALLS || deadline.expired()) {
			health.sources[source] ??= 'skipped';
			return null;
		}
		health.calls += 1;
		try {
			const answer = await deadline
				.child(CALL_TIMEOUT_MS, { reserveMs: WRITE_RESERVE_MS })
				.run((signal) => read(path, body, signal));
			if (answer.status >= 200 && answer.status < 300) return answer;
			if (REFUSED.has(answer.status)) {
				health.sources[source] = 'refused';
				health.failures.push(`${source}: HTTP ${answer.status}`);
				return answer;
			}
			health.sources[source] = 'failed';
			health.failures.push(`${source}: HTTP ${answer.status}`);
			return answer;
		} catch (err) {
			health.sources[source] = 'failed';
			health.failures.push(`${source}: ${describeFailure(err)}`);
			return null;
		}
	};

	const metricsBody = (query: Omit<TopListQuery, 'name'>, bucketed: boolean) => {
		const filters = [...query.groupBy.map(nonEmpty), ...(query.filter ? [query.filter] : [])];
		return {
			scope: { ownerId: scope.ownerId, projectIds: [scope.projectId] },
			timeRange: { start: window.start.toISOString(), end: window.end.toISOString() },
			metrics: { value: { metric: query.metric ?? REQUEST_METRIC, aggregation: 'count' } },
			outputs: ['value'],
			...(bucketed ? { bucketSeconds: HOUR_MS / 1000 } : {}),
			...(query.groupBy.length > 0 ? { groupBy: query.groupBy } : {}),
			...(filters.length > 0 ? { filter: filters.map((part) => `(${part})`).join(' AND ') } : {}),
			...(query.groupBy.length > 0
				? { rowLimit: TOP_LIST_ROWS, orderBy: [{ metric: 'value', direction: 'desc' }] }
				: {}),
		};
	};

	const hourTotals = new Map<number, number>();
	const totals = await ask(HOURLY_TOTALS, METRICS_PATH, metricsBody({ groupBy: [] }, true));
	if (totals?.status === 200) {
		health.sources[HOURLY_TOTALS] = 'read';
		for (const row of rowsOf(totals.body, 'series')) {
			const at = Date.parse(String(row.timestamp ?? ''));
			if (Number.isFinite(at)) hourTotals.set(Math.floor(at / HOUR_MS) * HOUR_MS, countOf(row));
		}
	} else if (totals && REFUSED.has(totals.status)) {
		refused.metrics = true;
	}

	const topLists: Record<string, CensusCount[]> = {};
	const hours = Array.from({ length: CENSUS_HOURS }, (_, index) => window.start.getTime() + index * HOUR_MS);
	const fold = emptyFold();
	health.hours = hours.length;

	const readTopList = async (query: TopListQuery) => {
		if (refused.metrics) {
			health.sources[query.name] = 'skipped';
			return;
		}
		const answer = await ask(query.name, METRICS_PATH, metricsBody(query, false));
		if (answer?.status !== 200) {
			if (answer && REFUSED.has(answer.status)) refused.metrics = true;
			return;
		}
		health.sources[query.name] = 'read';
		topLists[query.name] = rowsOf(answer.body, 'summary')
			.map((row) => {
				const dimensions = (row.dimensions as Record<string, unknown> | undefined) ?? {};
				const value = query.groupBy.map((field) => String(dimensions[field] ?? '')).join(' · ');
				return { value: scrubAddressText(value).slice(0, VALUE_LENGTH), total: countOf(row) };
			})
			.sort((a, b) => b.total - a.total)
			.slice(0, TOP_LIST_ROWS);
	};

	const readHour = async (hourStart: number) => {
		if (refused.events) return;
		const request = (limit: number) => ({
			event: REQUEST_EVENT,
			scope: { ownerId: scope.ownerId, projectIds: [scope.projectId] },
			timeRange: { start: new Date(hourStart).toISOString(), end: new Date(hourStart + HOUR_MS).toISOString() },
			select: [...REQUEST_FIELDS],
			order: 'desc',
			limit,
			filter: REQUEST_FILTER,
		});
		let answer = await ask(REQUEST_RECORDS, EVENTS_PATH, request(RECORDS_PER_HOUR));
		if (answer?.status === 413) answer = await ask(REQUEST_RECORDS, EVENTS_PATH, request(RECORDS_PER_HOUR / 2));
		if (answer?.status !== 200) {
			if (answer && REFUSED.has(answer.status)) refused.events = true;
			return;
		}
		if (health.sources[REQUEST_RECORDS] !== 'failed') health.sources[REQUEST_RECORDS] = 'read';
		const records = rowsOf(answer.body, 'events');
		const more = (answer.body as { pagination?: { hasMore?: boolean } }).pagination?.hasMore === true;
		const total = hourTotals.get(hourStart);
		if (!more) health.fullHours += 1;
		const weight = more && total && records.length > 0 ? Math.max(1, total / records.length) : 1;
		if (more && !total) fold.weighted = false;
		for (const record of records) foldReading(fold, readRequest(record), weight);
	};

	await pooled(
		[...TOP_LISTS.map((query) => () => readTopList(query)), ...hours.map((hour) => () => readHour(hour))],
		(task) => task(),
	);
	if (refused.events) {
		health.sources[REQUEST_RECORDS] = 'refused';
		fold.weighted = false;
	}

	health.durationMs = Date.now() - started;
	return {
		day: window.day,
		windowStart: window.start,
		windowEnd: window.end,
		requests: health.sources[HOURLY_TOTALS] === 'read' ? [...hourTotals.values()].reduce((sum, n) => sum + n, 0) : null,
		fold: roundFold(fold),
		topLists,
		health,
	};
}
