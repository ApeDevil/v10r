import { describe, expect, it } from 'vitest';
import type { ForecastOutcome, TrendAssessment, TrendEdition } from './trend-assessment.ts';
import { EDITION_DATE, ready, source } from './trend-edition.fixtures.ts';
import { importTrendEdition, trendHistory, trendHistoryProblems } from './trend-history.ts';

const TODAY = '2030-01-01';
const FORECAST = ready().forecast.id;

const edition = (
	date: string,
	{ assessments = [], forecastOutcomes = [] }: Partial<Omit<TrendEdition, 'date'>>,
): TrendEdition => ({ date, assessments, forecastOutcomes });

const first = () => edition(EDITION_DATE, { assessments: [ready()] });

const reassessed = (
	change: (assessment: TrendAssessment) => void,
	cause: 'development' | 'correction' = 'development',
): TrendAssessment => {
	const assessment = ready();
	assessment.reassessment = { cause, explanation: 'The user withdrew the measurement.', sources: ['user'] };
	change(assessment);
	return assessment;
};

const withoutIndependentEvidence = (assessment: TrendAssessment) => {
	assessment.criteria['independent-evidence'] = {
		status: 'unknown',
		reason: 'The measurement was withdrawn.',
		evidenceNeeded: 'A repeated measurement.',
		sources: ['user'],
	};
};

const happened = (happenedOn: string, read = happenedOn): ForecastOutcome => ({
	forecast: FORECAST,
	result: 'happened',
	happenedOn,
	basis: 'The release notes say so.',
	sources: [source('release', 'primary', read)],
});
const didNotHappen = (): ForecastOutcome => ({
	forecast: FORECAST,
	result: 'did-not-happen',
	basis: 'The new version changed the interface.',
	sources: [source('release', 'primary')],
});
const unresolved = (): ForecastOutcome => ({
	forecast: FORECAST,
	result: 'unresolved',
	basis: 'Two reports disagree.',
	evidenceNeeded: 'The published interface of the new version.',
	sources: [],
});

const imported = (...incoming: unknown[]): TrendEdition[] => {
	const published: TrendEdition[] = [];
	for (const next of incoming) {
		const step = importTrendEdition(published, next, TODAY);
		if (step.result === 'refused') throw new Error(step.problems.join('\n'));
		if (step.result === 'added') published.push(step.edition);
	}
	return published;
};

const refusal = (published: TrendEdition[], incoming: unknown, today = TODAY) => {
	const step = importTrendEdition(published, incoming, today);
	return step.result === 'refused' ? step.problems : step.result;
};

const forecastAfter = (asOf: string, ...editions: TrendEdition[]) =>
	trendHistory(imported(first(), ...editions), asOf).forecasts[0];

describe('two editions', () => {
	const second = edition('2027-03-01', { assessments: [reassessed(withoutIndependentEvidence)] });
	const third = edition('2027-06-01', {
		assessments: [reassessed((assessment) => (assessment.attention.level = 'high'))],
	});

	it('explain how an assessment lost and regained its threshold', () => {
		const [{ id, entries }] = trendHistory(imported(first(), second, third), '2027-06-01').trends;
		expect(id).toBe('ready-tool');
		expect(entries.map(({ date, threshold, changes }) => ({ date, threshold, changes }))).toEqual([
			{ date: EDITION_DATE, threshold: 'reached', changes: [] },
			{
				date: '2027-03-01',
				threshold: 'lost',
				changes: [{ aspect: 'independent-evidence', from: 'met', to: 'unknown' }],
			},
			{
				date: '2027-06-01',
				threshold: 'reached',
				changes: [
					{ aspect: 'attention', from: 'low', to: 'high' },
					{ aspect: 'independent-evidence', from: 'unknown', to: 'met' },
				],
			},
		]);
		expect(entries[1].assessment.reassessment?.explanation).toBe('The user withdrew the measurement.');
	});

	it('leave the earlier assessment as it was, and show the past as it was known then', () => {
		const editions = imported(first(), second, third);
		expect(trendHistory(editions, '2027-06-01').trends[0].entries[0].assessment).toEqual(ready());
		expect(trendHistory(editions, '2027-02-28')).toEqual(trendHistory(imported(first()), '2027-02-28'));
	});

	it('keep a trend that the later one does not mention', () => {
		const other = ready();
		other.id = 'other-tool';
		other.forecast.id = 'other-interface-kept';
		const editions = imported(first(), edition('2027-03-01', { assessments: [other] }));
		expect(trendHistory(editions, '2027-03-01').trends.map(({ id }) => id)).toEqual(['ready-tool', 'other-tool']);
	});

	it('are refused when the later one gives no explanation', () => {
		const silent = reassessed(withoutIndependentEvidence);
		delete silent.reassessment;
		expect(refusal([first()], edition('2027-03-01', { assessments: [silent] }))).toEqual([
			'2027-03-01: changes "ready-tool" without an explanation',
		]);
	});
});

describe('a correction', () => {
	it('stands beside the assessment it corrects', () => {
		const correction = reassessed((assessment) => (assessment.maturity.level = 'experimental'), 'correction');
		const editions = imported(first(), edition('2027-01-02', { assessments: [correction] }));
		const [{ entries }] = trendHistory(editions, '2027-01-02').trends;
		expect(entries.map(({ assessment }) => assessment.maturity.level)).toEqual(['released', 'experimental']);
		expect(entries[1].assessment.reassessment?.cause).toBe('correction');
	});

	it('cannot replace a published edition or be slipped in before one', () => {
		const altered = first();
		altered.assessments[0].forecast.latest = '2029-12-31';
		const problem = 'the edition of 2026-12-30 is published; a correction belongs in a later edition';
		expect(refusal([first()], altered)).toEqual([`2026-12-30: ${problem}`]);

		const earlier = edition('2026-12-29', { assessments: [ready()] });
		for (const { sources } of earlier.assessments) for (const read of sources) read.read = '2026-12-29';
		expect(refusal([first()], earlier)).toEqual([`2026-12-29: ${problem}`]);
	});

	it('takes back an outcome that was recorded by mistake', () => {
		const mistaken = edition('2027-03-01', { forecastOutcomes: [happened('2027-02-20')] });
		const takenBack = edition('2027-03-08', { forecastOutcomes: [unresolved()] });
		expect(forecastAfter('2027-03-07', mistaken, takenBack).status).toBe('as-predicted');
		const record = forecastAfter('2027-03-08', mistaken, takenBack);
		expect(record.status).toBe('pending');
		expect(record.outcomes.map(({ outcome }) => outcome.result)).toEqual(['happened', 'unresolved']);
	});
});

describe('a repeated import', () => {
	it('adds nothing, whatever the order of the fields', () => {
		const { date, assessments, forecastOutcomes } = first();
		const reordered = {
			forecastOutcomes,
			assessments: assessments.map((assessment) => Object.fromEntries(Object.entries(assessment).reverse())),
			date,
		};
		expect(refusal([first()], first())).toBe('already-published');
		expect(refusal([first()], reordered)).toBe('already-published');
		expect(imported(first(), first(), reordered)).toEqual([first()]);
	});

	it('recognizes an older edition after a newer one', () => {
		const second = edition('2027-03-01', { assessments: [reassessed(withoutIndependentEvidence)] });
		expect(imported(first(), second, first())).toHaveLength(2);
	});

	it('is refused under a new date when only the reading dates are new', () => {
		const again = reassessed((assessment) => {
			for (const read of assessment.sources) read.read = '2027-01-06';
		});
		expect(refusal([first()], edition('2027-01-06', { assessments: [again] }))).toEqual([
			'2027-01-06: repeats "ready-tool" without a change',
		]);

		const outcome = edition('2027-03-01', { forecastOutcomes: [happened('2027-02-20')] });
		expect(refusal([first(), outcome], { ...outcome, date: '2027-03-08' })).toEqual([
			`2027-03-08: repeats the outcome of the forecast "${FORECAST}"`,
		]);
	});

	it('refuses a broken edition and one from the future', () => {
		expect(refusal([first()], edition('2027-01-06', {}))).toEqual([
			'an edition without an assessment or an outcome says nothing',
		]);
		expect(refusal([], first(), '2026-12-29')).toEqual(['2026-12-30: is after today, 2026-12-29']);
		expect(trendHistoryProblems([first(), first()])).toContain('2026-12-30: two editions have this date');
	});
});

describe('a forecast', () => {
	it.each([
		{ on: '2026-12-01', status: 'already-true' },
		{ on: '2026-12-31', status: 'early' },
		{ on: '2027-01-01', status: 'as-predicted' },
		{ on: '2027-12-31', status: 'as-predicted' },
		{ on: '2028-01-01', status: 'late' },
	])('that came true on $on is $status', ({ on, status }) => {
		const outcome = edition('2028-02-01', { forecastOutcomes: [happened(on, '2028-02-01')] });
		expect(forecastAfter('2028-02-01', outcome).status).toBe(status);
	});

	it('is pending up to its deadline and unresolved after it, until someone records an outcome', () => {
		expect(forecastAfter('2027-12-31').status).toBe('pending');
		expect(forecastAfter('2028-01-01').status).toBe('unresolved');

		const disputed = edition('2028-01-05', { forecastOutcomes: [unresolved()] });
		const missed = edition('2028-02-01', { forecastOutcomes: [didNotHappen()] });
		const record = forecastAfter('2028-02-01', disputed, missed);
		expect(record.status).toBe('missed');
		expect(record.outcomes.map(({ date }) => date)).toEqual(['2028-01-05', '2028-02-01']);
	});

	it('keeps its first deadline when a later edition moves it', () => {
		const moved = reassessed((assessment) => {
			assessment.forecast.latest = '2028-12-31';
			assessment.forecast.confidence = 'low';
		});
		const record = forecastAfter('2028-06-01', edition('2027-11-01', { assessments: [moved] }));
		expect(record.original).toEqual({ date: EDITION_DATE, forecast: ready().forecast });
		expect(record.restatements).toEqual([
			{ date: '2027-11-01', forecast: moved.forecast, explanation: 'The user withdrew the measurement.' },
		]);
		expect(record.status).toBe('unresolved');

		const outcome = edition('2028-07-01', { forecastOutcomes: [happened('2028-06-15')] });
		expect(forecastAfter('2028-07-01', edition('2027-11-01', { assessments: [moved] }), outcome).status).toBe('late');
	});

	it('stays on record when its trend moves on to another one', () => {
		const next = reassessed((assessment) => {
			assessment.forecast = { ...assessment.forecast, id: 'interface-extended', statement: 'It gains a second mode.' };
		});
		const editions = imported(first(), edition('2027-03-01', { assessments: [next] }));
		expect(trendHistory(editions, '2028-01-01').forecasts.map(({ id, status }) => ({ id, status }))).toEqual([
			{ id: FORECAST, status: 'unresolved' },
			{ id: 'interface-extended', status: 'unresolved' },
		]);
	});

	it('cannot be reworded, borrowed or restated after its deadline or outcome', () => {
		const reworded = reassessed((assessment) => (assessment.forecast.statement = 'Something easier happens.'));
		expect(refusal([first()], edition('2027-03-01', { assessments: [reworded] }))).toEqual([
			`2027-03-01: rewords the forecast "${FORECAST}"; a new statement needs a new id`,
		]);

		const borrower = { ...ready(), id: 'other-tool' };
		expect(refusal([first()], edition('2027-03-01', { assessments: [borrower] }))).toEqual([
			`2027-03-01: uses the forecast id "${FORECAST}" of "ready-tool" for "other-tool"`,
		]);

		const extended = reassessed((assessment) => (assessment.forecast.latest = '2029-12-31'));
		const restated = `restates the forecast "${FORECAST}" after its deadline or outcome; a new forecast needs a new id`;
		expect(refusal([first()], edition('2028-01-01', { assessments: [extended] }))).toEqual([`2028-01-01: ${restated}`]);
		const settled = edition('2027-03-01', {
			assessments: [extended],
			forecastOutcomes: [happened('2027-02-20')],
		});
		expect(refusal([first()], settled)).toEqual([`2027-03-01: ${restated}`]);
	});

	it('is settled only once due, by a source that can know, and only if it was made', () => {
		for (const outcome of [didNotHappen(), unresolved()])
			expect(refusal([first()], edition('2027-12-31', { forecastOutcomes: [outcome] }))).toEqual([
				`2027-12-31: gives up on the forecast "${FORECAST}" before its deadline 2027-12-31`,
			]);

		const hearsay = happened('2027-02-20');
		hearsay.sources[0].standing = 'relayed';
		expect(refusal([first()], edition('2027-03-01', { forecastOutcomes: [hearsay] }))).toEqual([
			'forecastOutcomes.0: settles a forecast without a primary or independent source',
		]);

		expect(
			refusal([first()], edition('2027-02-19', { forecastOutcomes: [happened('2027-02-20', '2027-02-19')] })),
		).toEqual(['an outcome happened after the edition date']);

		const invented = { ...happened('2027-02-20'), forecast: 'never-made' };
		expect(refusal([first()], edition('2027-03-01', { forecastOutcomes: [invented] }))).toEqual([
			'2027-03-01: settles the forecast "never-made", which no earlier edition made',
		]);
	});
});
