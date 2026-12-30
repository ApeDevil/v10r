import * as v from 'valibot';
import { describe, expect, it } from 'vitest';
import {
	READINESS_CRITERIA,
	type ReadinessCriterion,
	type TrendAssessment,
	type TrendEdition,
	TrendEditionSchema,
	trendReadiness,
} from './trend-assessment.ts';
import { EDITION_DATE, ready, source } from './trend-edition.fixtures.ts';
import { trendHistoryProblems } from './trend-history.ts';

const open = (status: 'unmet' | 'unknown') => ({
	status,
	reason: `The criterion is ${status}.`,
	evidenceNeeded: 'A measurement by someone else.',
	sources: [],
});

const withCriterion = (criterion: ReadinessCriterion, status: 'unmet' | 'unknown'): TrendAssessment => {
	const assessment = ready();
	assessment.criteria[criterion] = open(status);
	return assessment;
};

const parse = (...assessments: unknown[]) =>
	v.safeParse(TrendEditionSchema, { date: EDITION_DATE, assessments, forecastOutcomes: [] });
const messages = (...assessments: unknown[]) => parse(...assessments).issues?.map(({ message }) => message) ?? [];

describe('trend readiness', () => {
	it('is worth a decision when all four criteria are met', () => {
		expect(messages(ready())).toEqual([]);
		expect(trendReadiness(ready())).toEqual({ outcome: 'worth-a-decision' });
	});

	it.each(
		READINESS_CRITERIA.flatMap((criterion) => [
			{ criterion, status: 'unmet' as const },
			{ criterion, status: 'unknown' as const },
		]),
	)('stays on watch while $criterion is $status, and says why and what is missing', ({ criterion, status }) => {
		const assessment = withCriterion(criterion, status);
		expect(messages(assessment)).toEqual([]);
		expect(trendReadiness(assessment)).toEqual({
			outcome: 'watch',
			open: [{ criterion, status, reason: open(status).reason, evidenceNeeded: open(status).evidenceNeeded }],
		});
	});

	it('does not let high attention make up for low readiness', () => {
		const assessment = ready();
		assessment.attention.level = 'high';
		assessment.hype.level = 'high';
		assessment.maturity.level = 'research';
		assessment.availability.level = 'none';
		assessment.forecast.confidence = 'high';
		for (const criterion of READINESS_CRITERIA) assessment.criteria[criterion] = open('unmet');
		expect(messages(assessment)).toEqual([]);

		const readiness = trendReadiness(assessment);
		expect(readiness.outcome).toBe('watch');
		expect(readiness.outcome === 'watch' && readiness.open.map(({ criterion }) => criterion)).toEqual([
			...READINESS_CRITERIA,
		]);
	});
});

describe('trend edition', () => {
	it('refuses an open criterion that does not say what evidence is needed', () => {
		const assessment = withCriterion('concrete-benefit', 'unknown');
		const { evidenceNeeded: _, ...silent } = open('unknown');
		expect(parse({ ...assessment, criteria: { ...assessment.criteria, 'concrete-benefit': silent } }).success).toBe(
			false,
		);
	});

	it('refuses an assessment that leaves out a criterion or states its own outcome', () => {
		const { 'favorable-effort': _, ...three } = ready().criteria;
		expect(parse({ ...ready(), criteria: three }).success).toBe(false);
		expect(parse({ ...ready(), outcome: 'worth-a-decision' }).success).toBe(false);
	});

	it('does not count a maker or a relayed claim as independent evidence', () => {
		for (const standing of ['primary', 'relayed'] as const) {
			const assessment = ready();
			assessment.sources[1].standing = standing;
			expect(messages(assessment)).toEqual(['claims independent evidence without an independent source']);
		}
	});

	it('refuses usable now without a source or while nothing is available', () => {
		const unsourced = ready();
		unsourced.criteria['usable-now'].sources = [];
		expect(messages(unsourced)).toEqual(['is called usable now without a source']);

		const absent = ready();
		absent.availability.level = 'none';
		expect(messages(absent)).toEqual(['is called usable now while nothing is available']);
	});

	it('refuses sources that are missing, unused, doubled or without a primary one', () => {
		const missing = ready();
		missing.maturity.sources = ['nowhere'];
		expect(messages(missing)).toEqual(['cites the unlisted source "nowhere"']);

		const unused = ready();
		unused.sources.push(source('spare', 'relayed'));
		expect(messages(unused)).toEqual(['lists the source "spare" and never cites it']);

		const doubled = ready();
		doubled.sources.push(source('maker', 'primary'));
		expect(messages(doubled)).toEqual(['a source id appears twice']);

		const secondhand = ready();
		secondhand.sources[0].standing = 'relayed';
		expect(messages(secondhand)).toEqual(['has no primary source']);
	});

	it('refuses impossible dates', () => {
		const early = ready();
		early.sources[0].read = '2026-11-30';
		expect(messages(early)).toEqual(['read the source "maker" before it was published']);

		const late = ready();
		late.sources[0].read = '2026-12-31';
		expect(messages(late)).toEqual(['a source was read after the edition date']);

		const over = ready();
		over.forecast.earliest = '2026-01-01';
		over.forecast.latest = '2026-12-29';
		expect(messages(over)).toEqual(['a forecast was already over on the edition date']);

		const backwards = ready();
		backwards.forecast.latest = '2026-12-31';
		expect(messages(backwards)).toEqual(['forecast ends before it starts']);

		const invented = ready();
		invented.forecast.latest = '2027-02-30';
		expect(messages(invented)).toContain('names a day that does not exist');
	});

	it('refuses two assessments with one id', () => {
		expect(messages(ready(), ready())).toEqual(['an assessment id appears twice', 'a forecast id appears twice']);
	});
});

describe('published editions', () => {
	const editions = Object.entries(
		import.meta.glob<TrendEdition>('./editions/*.json', { eager: true, import: 'default' }),
	);

	it('has at least one', () => {
		expect(editions.length).toBeGreaterThan(0);
	});

	it.each(editions)('%s is valid and named for its date', (path, content) => {
		const edition = v.parse(TrendEditionSchema, content);
		expect(path).toBe(`./editions/${edition.date}.json`);
	});

	it('form one history without contradictions', () => {
		expect(trendHistoryProblems(editions.map(([, content]) => v.parse(TrendEditionSchema, content)))).toEqual([]);
	});
});
