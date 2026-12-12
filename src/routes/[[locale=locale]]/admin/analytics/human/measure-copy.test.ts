import { describe, expect, it } from 'vitest';
import { compareMeasures, measureWindow } from '#lib/server/analytics/index.ts';
import { describeMeasureComparison, unreadableMeasureComparison } from './measure-copy';

const window = measureWindow(30, Date.parse('2026-12-12T10:00:00Z'));
const comparison = compareMeasures(window, {
	from: window.from,
	renderedRequests: 0,
	renderedRequestsThrough: null,
	confirmedPageviews: 0,
	confirmedVisitors: 0,
	confirmedSessions: 0,
	consentedPageviews: 0,
	consentedVisitors: 0,
	consentedSessions: 0,
	consentedUnconfirmedPageviews: 0,
	operatorPageviews: 0,
	vitalSamples: 0,
	declaredBotHits: 0,
	declaredBotHitsThrough: null,
});

describe('describeMeasureComparison', () => {
	const copy = describeMeasureComparison(comparison);
	const rows = copy.groups.flatMap((g) => g.rows);

	it('labels and explains every measure and share', () => {
		for (const row of rows) {
			expect(row.label).not.toBe(row.id);
			expect(row.note.length).toBeGreaterThan(0);
		}
		for (const share of copy.shares) expect(share.label).not.toBe(share.id);
	});

	it('names the absence of every value it does not have', () => {
		for (const row of rows) {
			expect(row.value === null).toBe(row.absence !== null);
			if (row.stale !== null) expect(row.stale.length).toBeGreaterThan(0);
		}
	});

	it('states the window in UTC', () => {
		expect(copy.window).toContain(window.from);
		expect(copy.window).toContain('UTC');
	});
});

describe('unreadableMeasureComparison', () => {
	it('says the comparison could not be read instead of showing zeros', () => {
		const copy = unreadableMeasureComparison();
		expect(copy.error).toBeTruthy();
		expect(copy.groups).toEqual([]);
	});
});
