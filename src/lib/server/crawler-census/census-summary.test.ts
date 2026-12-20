import { describe, expect, it } from 'vitest';
import type { CrawlerCensusRow } from '#lib/server/db/schema/analytics/crawler-census.ts';
import { summarizeCensus } from './census-summary';
import { wavesOn } from './incident-waves';

function row(day: string, by: Record<string, Record<string, number>>, topLists = {}): CrawlerCensusRow {
	return {
		id: 1,
		day,
		windowStart: new Date(`${day}T04:00:00Z`),
		windowEnd: new Date(`${day}T04:00:00Z`),
		requests: 100,
		fold: { records: 10, weighted: true, by, combinations: {} },
		topLists,
		health: { calls: 1, durationMs: 1, sources: {}, failures: [], fullHours: 0, hours: 24 },
		takenAt: new Date(),
	};
}

describe('summarizeCensus', () => {
	it('gives each day its crawler, browser-shaped and function shares', () => {
		const summary = summarizeCensus([
			row('2027-01-02', {
				category: { ai_training: 30, search: 10, 'browser-shaped': 50, tool: 10 },
				delivery: { static: 75, func: 25 },
			}),
		]);
		expect(summary.days[0]).toMatchObject({ crawlerShare: 0.4, browserShapedShare: 0.5, functionShare: 0.25 });
	});

	it('adds the days together and ranks the largest first', () => {
		const summary = summarizeCensus([
			row('2027-01-02', { caller: { gptbot: 5, petalbot: 1 } }, { network: [{ value: 'A', total: 3 }] }),
			row('2027-01-01', { caller: { petalbot: 9 } }, { network: [{ value: 'A', total: 1 }] }),
		]);
		expect(summary.sampled.caller?.map((share) => share.value)).toEqual(['petalbot', 'gptbot']);
		expect(summary.topLists.network).toEqual([{ value: 'A', total: 4, share: 1 }]);
		expect(summary.latest?.day).toBe('2027-01-02');
	});
});

describe('wavesOn', () => {
	it('marks the days of a known wave and leaves open waves open', () => {
		expect(wavesOn('2026-12-03')).toEqual(['declaredBulk']);
		expect(wavesOn('2026-12-16')).toEqual(['readerState', 'conditions']);
		expect(wavesOn('2026-12-08')).toEqual([]);
		expect(wavesOn('2027-02-01')).toEqual(['conditions']);
	});
});
