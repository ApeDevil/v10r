import { describe, expect, it } from 'vitest';
import type { MeasureInputs } from '#lib/server/db/analytics/types.ts';
import {
	type AnalyticsMeasure,
	comparable,
	compareMeasures,
	measureWindow,
	populationWithin,
	shareOf,
} from './measure-comparison';

const NOW = Date.parse('2026-12-12T10:30:00Z');
const WINDOW = measureWindow(7, NOW);

function inputs(overrides: Partial<MeasureInputs> = {}): MeasureInputs {
	return {
		from: WINDOW.from,
		renderedRequests: 1200,
		renderedRequestsThrough: '2026-12-11',
		confirmedPageviews: 300,
		confirmedVisitors: 80,
		confirmedSessions: 120,
		consentedPageviews: 90,
		consentedVisitors: 20,
		consentedSessions: 30,
		consentedUnconfirmedPageviews: 4,
		operatorPageviews: 12,
		vitalSamples: 60,
		declaredBotHits: 500,
		declaredBotHitsThrough: '2026-12-11',
		...overrides,
	};
}

function measure(comparison: ReturnType<typeof compareMeasures>, id: string): AnalyticsMeasure {
	const found = comparison.measures.find((m) => m.id === id);
	if (!found) throw new Error(id);
	return found;
}

describe('measureWindow', () => {
	it('names UTC calendar days, the last one partial', () => {
		expect(WINDOW).toEqual({ from: '2026-12-05', to: '2026-12-12', days: 7, timeZone: 'UTC' });
	});

	it('does not follow the host time zone', () => {
		expect(measureWindow(1, Date.parse('2026-12-12T23:30:00-05:00')).to).toBe('2026-12-13');
	});
});

describe('compareMeasures', () => {
	it('refuses inputs read for another window', () => {
		expect(() => compareMeasures(WINDOW, inputs({ from: '2026-11-12' }))).toThrow(RangeError);
	});

	it('keeps requests, audience, unknown, machines, resources and experience apart', () => {
		const kinds = new Set(compareMeasures(WINDOW, inputs()).measures.map((m) => m.kind));
		expect([...kinds].sort()).toEqual(['audience', 'experience', 'machines', 'requests', 'resources', 'unknown']);
	});

	it('says what is not collected or not imported instead of showing zero', () => {
		const c = compareMeasures(WINDOW, inputs());
		for (const id of ['unconsented-unconfirmed-pageviews', 'file-views-without-script', 'crawler-fetches-of-files']) {
			expect(measure(c, id)).toMatchObject({ state: 'not-collected', value: null });
		}
		for (const id of ['vercel-pageviews', 'vercel-visitors', 'origin-usage']) {
			expect(measure(c, id)).toMatchObject({ state: 'not-imported', value: null });
		}
	});

	it('reports a buffered lane that never reached the database as unknown, not zero', () => {
		const c = compareMeasures(
			WINDOW,
			inputs({ renderedRequests: 0, renderedRequestsThrough: null, declaredBotHits: 0, declaredBotHitsThrough: null }),
		);
		expect(measure(c, 'rendered-requests')).toMatchObject({ state: 'unknown', value: null, stale: true });
		expect(measure(c, 'declared-bot-hits')).toMatchObject({ state: 'unknown', value: null, stale: true });
	});

	it('marks a lane stale once its newest day is older than yesterday', () => {
		const c = compareMeasures(WINDOW, inputs({ declaredBotHitsThrough: '2026-12-01' }));
		expect(measure(c, 'declared-bot-hits')).toMatchObject({ state: 'measured', value: 500, stale: true });
		expect(measure(c, 'rendered-requests').stale).toBe(false);
	});

	it('gives no share when the denominator is zero', () => {
		const c = compareMeasures(
			WINDOW,
			inputs({ confirmedSessions: 0, consentedSessions: 0, confirmedPageviews: 0, consentedPageviews: 0 }),
		);
		expect(c.shares.map((s) => s.share)).toEqual([null, null]);
	});

	it('computes consent coverage over script-confirmed sessions', () => {
		const c = compareMeasures(WINDOW, inputs());
		expect(c.shares.find((s) => s.id === 'consent-coverage')?.share).toBe(25);
	});

	it('pairs Vercel only with the consented cohort and leaves the window match unverified', () => {
		const { crossChecks } = compareMeasures(WINDOW, inputs());
		expect(crossChecks.map((x) => [x.external, x.firstParty, x.windowMatch])).toEqual([
			['vercel-pageviews', 'consented-pageviews', 'unverified'],
			['vercel-visitors', 'consented-visitors', 'unverified'],
		]);
	});

	it('carries only counts, dates and closed labels', () => {
		const c = compareMeasures(WINDOW, inputs());
		const strings = JSON.stringify(c).match(/"[^"]*"/g) ?? [];
		for (const s of strings) expect(s).toMatch(/^"([a-zA-Z-]+|\d{4}-\d{2}-\d{2})"$/);
	});
});

describe('comparable denominators', () => {
	const pv = (population: AnalyticsMeasure['population']): AnalyticsMeasure => ({
		id: population,
		kind: 'audience',
		unit: 'pageviews',
		population,
		state: 'measured',
		value: 1,
		through: null,
		stale: false,
	});

	it('accepts a part over its whole', () => {
		expect(populationWithin('consented', 'script-confirmed')).toBe(true);
		expect(comparable(pv('consented'), pv('script-confirmed'))).toBe(true);
	});

	it('refuses requests over pageviews, rendered over confirmed, and Vercel over first-party', () => {
		expect(comparable({ ...pv('rendered'), unit: 'requests' }, pv('script-confirmed'))).toBe(false);
		expect(comparable(pv('script-confirmed'), pv('rendered'))).toBe(false);
		expect(comparable(pv('vercel-consented'), pv('consented'))).toBe(false);
	});

	it('rounds a share to one decimal and returns null for missing parts', () => {
		expect(shareOf(1, 3)).toBe(33.3);
		expect(shareOf(null, 3)).toBeNull();
		expect(shareOf(1, null)).toBeNull();
	});
});
