import type { CensusCount, CrawlerCensusRow } from '#lib/server/db/schema/analytics/crawler-census.ts';
import { OVERFLOW_KEY } from './request-fold';

export const SUMMARY_ROWS = 20;
const CRAWLER_CATEGORIES = new Set([
	'ai_training',
	'ai_search',
	'ai_agent',
	'search',
	'seo',
	'social',
	'monitor',
	'scanner',
]);

export interface CensusShare {
	value: string;
	total: number;
	share: number;
}

export interface CensusDayLine {
	day: string;
	requests: number | null;
	records: number;
	weighted: boolean;
	crawlerShare: number | null;
	browserShapedShare: number | null;
	functionShare: number | null;
	failures: number;
}

export interface CensusSummary {
	days: CensusDayLine[];
	sampled: Record<string, CensusShare[]>;
	topLists: Record<string, CensusShare[]>;
	latest: CrawlerCensusRow | null;
}

function shareOf(table: Record<string, number>, match: (key: string) => boolean): number | null {
	const total = Object.values(table).reduce((sum, count) => sum + count, 0);
	if (total === 0) return null;
	const part = Object.entries(table).reduce((sum, [key, count]) => sum + (match(key) ? count : 0), 0);
	return part / total;
}

function ranked(totals: Map<string, number>): CensusShare[] {
	const all = [...totals.values()].reduce((sum, count) => sum + count, 0);
	return [...totals.entries()]
		.filter(([value]) => value !== OVERFLOW_KEY)
		.sort((a, b) => b[1] - a[1])
		.slice(0, SUMMARY_ROWS)
		.map(([value, total]) => ({ value, total, share: all === 0 ? 0 : total / all }));
}

function accumulate(into: Map<string, Map<string, number>>, name: string, entries: Iterable<[string, number]>): void {
	const totals = into.get(name) ?? new Map<string, number>();
	into.set(name, totals);
	for (const [value, count] of entries) totals.set(value, (totals.get(value) ?? 0) + count);
}

export function isFunctionDelivery(delivery: string): boolean {
	return /func/i.test(delivery);
}

export function summarizeCensus(rows: readonly CrawlerCensusRow[]): CensusSummary {
	const sampled = new Map<string, Map<string, number>>();
	const lists = new Map<string, Map<string, number>>();
	const days = rows.map((row): CensusDayLine => {
		for (const [dimension, table] of Object.entries(row.fold.by)) accumulate(sampled, dimension, Object.entries(table));
		accumulate(sampled, 'combination', Object.entries(row.fold.combinations));
		for (const [name, counts] of Object.entries(row.topLists)) {
			accumulate(
				lists,
				name,
				counts.map((count: CensusCount) => [count.value, count.total]),
			);
		}
		const category = row.fold.by.category ?? {};
		return {
			day: row.day,
			requests: row.requests,
			records: row.fold.records,
			weighted: row.fold.weighted,
			crawlerShare: shareOf(category, (key) => CRAWLER_CATEGORIES.has(key)),
			browserShapedShare: shareOf(category, (key) => key === 'browser-shaped'),
			functionShare: shareOf(row.fold.by.delivery ?? {}, isFunctionDelivery),
			failures: row.health.failures.length,
		};
	});
	return {
		days,
		sampled: Object.fromEntries([...sampled.entries()].map(([name, totals]) => [name, ranked(totals)])),
		topLists: Object.fromEntries([...lists.entries()].map(([name, totals]) => [name, ranked(totals)])),
		latest: rows[0] ?? null,
	};
}
