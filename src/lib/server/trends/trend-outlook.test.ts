import { describe, expect, it } from 'vitest';
import type { TrendAssessment, TrendEdition } from '#lib/trends/trend-assessment.ts';
import { ready, source } from '#lib/trends/trend-edition.fixtures.ts';
import { trendHistoryProblems } from '#lib/trends/trend-history.ts';
import { editionReport, publishedEditions, trendOutlook } from './trend-outlook.ts';

const edition = (date: string, assessments: TrendAssessment[], outcomes: TrendEdition['forecastOutcomes'] = []) => ({
	date,
	assessments,
	forecastOutcomes: outcomes,
});

const watched: TrendAssessment = {
	...ready(),
	id: 'watched-tool',
	title: 'Watched tool',
	forecast: { ...ready().forecast, id: 'watched-tool-released', earliest: '2026-12-31', latest: '2027-03-31' },
	criteria: {
		...ready().criteria,
		'usable-now': { status: 'unmet', reason: 'Not released.', evidenceNeeded: 'A release.', sources: [] },
	},
};
const withdrawn: TrendAssessment = {
	...ready(),
	forecast: { ...ready().forecast, latest: '2028-06-30' },
	criteria: {
		...ready().criteria,
		'independent-evidence': { status: 'unknown', reason: 'Retracted.', evidenceNeeded: 'A repeat.', sources: [] },
	},
	hype: { ...ready().hype, sources: ['maker', 'user'] },
	reassessment: { cause: 'correction', explanation: 'The measurement was retracted.', sources: [] },
};

const EDITIONS: TrendEdition[] = [
	edition('2026-12-30', [watched, ready()]),
	edition(
		'2027-01-04',
		[withdrawn],
		[
			{
				forecast: 'watched-tool-released',
				result: 'happened',
				happenedOn: '2027-01-02',
				basis: 'It was released.',
				sources: [source('release', 'primary')],
			},
		],
	),
];

describe('the trend outlook', () => {
	it('is built from a history without contradictions', () => {
		expect(trendHistoryProblems(EDITIONS)).toEqual([]);
	});

	it('shows the newest assessment of each technology and where it was assessed', () => {
		const outlook = trendOutlook(EDITIONS);
		expect(outlook?.newest).toBe('2027-01-04');
		expect(outlook?.editions.map(({ date }) => date)).toEqual(['2027-01-04', '2026-12-30']);
		expect(outlook?.trends.find(({ id }) => id === 'ready-tool')).toMatchObject({
			assessedOn: ['2026-12-30', '2027-01-04'],
			entry: { threshold: 'lost', readiness: { outcome: 'watch' } },
		});
	});

	it('names what changed and why, with the forecasts that came due', () => {
		const news = trendOutlook(EDITIONS)?.newsOfTheWeek;
		expect(news?.map(({ date }) => date)).toEqual(['2027-01-04', '2026-12-30']);
		expect(news?.[0].assessments).toEqual([
			{
				id: 'ready-tool',
				title: 'Ready tool',
				cause: 'correction',
				explanation: 'The measurement was retracted.',
				readiness: 'watch',
				threshold: 'lost',
				changes: [
					{ aspect: 'independent-evidence', from: 'met', to: 'unknown' },
					{ aspect: 'forecast-latest', from: '2027-12-31', to: '2028-06-30' },
				],
			},
		]);
		expect(news?.[0].outcomes).toMatchObject([{ forecast: 'watched-tool-released', status: 'as-predicted' }]);
	});

	it('keeps the first window of a moved forecast beside the current one', () => {
		const moved = trendOutlook(EDITIONS)?.forecasts.find(({ id }) => id === 'interface-kept');
		expect(moved?.original.forecast.latest).toBe('2027-12-31');
		expect(moved?.latest.latest).toBe('2028-06-30');
	});

	it('leaves an edition older than a week out of the news of the week', () => {
		const [first, second] = EDITIONS;
		const later = trendOutlook([first, { ...second, date: '2027-01-06' }]);
		expect(later?.newsOfTheWeek.map(({ date }) => date)).toEqual(['2027-01-06']);
	});

	it('says nothing without an edition', () => {
		expect(trendOutlook([])).toBeNull();
	});
});

describe('an edition report', () => {
	it('stays as published when a later edition says otherwise', () => {
		const report = editionReport('2026-12-30', EDITIONS);
		expect(report).toEqual(editionReport('2026-12-30', EDITIONS.slice(0, 1)));
		expect(report?.trends.map(({ id, entry }) => [id, entry.readiness.outcome])).toEqual([
			['ready-tool', 'worth-a-decision'],
			['watched-tool', 'watch'],
		]);
	});

	it('holds only what is new in its edition', () => {
		expect(editionReport('2027-01-04', EDITIONS)?.trends.map(({ id }) => id)).toEqual(['ready-tool']);
	});

	it('does not exist for a day without an edition', () => {
		expect(editionReport('2026-12-31', EDITIONS)).toBeNull();
	});
});

it('reads every published edition from the folder', () => {
	expect(publishedEditions.length).toBeGreaterThan(0);
	expect(publishedEditions.every(({ date }) => editionReport(date))).toBe(true);
});
