import * as v from 'valibot';
import {
	type ForecastOutcome,
	READINESS_CRITERIA,
	type ReadinessCriterion,
	type TrendAssessment,
	type TrendEdition,
	TrendEditionSchema,
	type TrendReadiness,
	trendReadiness,
} from './trend-assessment.ts';

type Forecast = TrendAssessment['forecast'];

export interface TrendChange {
	aspect:
		| 'attention'
		| 'maturity'
		| 'availability'
		| 'hype'
		| ReadinessCriterion
		| 'forecast-statement'
		| 'forecast-earliest'
		| 'forecast-latest'
		| 'forecast-confidence';
	from: string;
	to: string;
}

export interface TrendEntry {
	date: string;
	assessment: TrendAssessment;
	readiness: TrendReadiness;
	threshold: 'reached' | 'lost' | null;
	changes: TrendChange[];
}

export type ForecastStatus = 'pending' | 'unresolved' | 'already-true' | 'early' | 'as-predicted' | 'late' | 'missed';

export interface ForecastRecord {
	id: string;
	trend: string;
	original: { date: string; forecast: Forecast };
	restatements: { date: string; forecast: Forecast; explanation: string | null }[];
	outcomes: { date: string; outcome: ForecastOutcome }[];
	status: ForecastStatus;
}

export interface TrendHistory {
	trends: { id: string; entries: TrendEntry[] }[];
	forecasts: ForecastRecord[];
}

export type TrendImport =
	| { result: 'added'; edition: TrendEdition }
	| { result: 'already-published' }
	| { result: 'refused'; problems: string[] };

export function trendHistory(editions: readonly TrendEdition[], asOf: string): TrendHistory {
	const trends = new Map<string, TrendEntry[]>();
	const forecasts = new Map<string, Omit<ForecastRecord, 'status'>>();

	for (const { date, assessments, forecastOutcomes } of inOrder(editions).filter((edition) => edition.date <= asOf)) {
		for (const outcome of forecastOutcomes) forecasts.get(outcome.forecast)?.outcomes.push({ date, outcome });
		for (const assessment of assessments) {
			const entries = trends.get(assessment.id) ?? [];
			entries.push(trendEntry(date, assessment, entries.at(-1)));
			trends.set(assessment.id, entries);

			const { forecast, reassessment } = assessment;
			const known = forecasts.get(forecast.id);
			if (!known) {
				forecasts.set(forecast.id, {
					id: forecast.id,
					trend: assessment.id,
					original: { date, forecast },
					restatements: [],
					outcomes: [],
				});
			} else if (!sameContent(forecast, (known.restatements.at(-1) ?? known.original).forecast)) {
				known.restatements.push({ date, forecast, explanation: reassessment?.explanation ?? null });
			}
		}
	}

	return {
		trends: [...trends].map(([id, entries]) => ({ id, entries })),
		forecasts: [...forecasts.values()].map((record) => ({ ...record, status: forecastStatus(record, asOf) })),
	};
}

export function trendHistoryProblems(editions: readonly TrendEdition[]): string[] {
	const problems: string[] = [];
	const latest = new Map<string, TrendAssessment>();
	const stated = new Map<string, { trend: string; forecast: Forecast }>();
	const outcomes = new Map<string, ForecastOutcome>();
	let previousDate = '';

	for (const { date, assessments, forecastOutcomes } of inOrder(editions)) {
		const refuse = (message: string) => problems.push(`${date}: ${message}`);
		if (date === previousDate) refuse('two editions have this date');
		previousDate = date;

		for (const outcome of forecastOutcomes) {
			const original = stated.get(outcome.forecast)?.forecast;
			const earlier = outcomes.get(outcome.forecast);
			if (!original) refuse(`settles the forecast "${outcome.forecast}", which no earlier edition made`);
			else if (date <= original.latest && !(outcome.result === 'happened' || withdraws(outcome, earlier)))
				refuse(`gives up on the forecast "${outcome.forecast}" before its deadline ${original.latest}`);
			if (earlier && outcomeKey(earlier) === outcomeKey(outcome))
				refuse(`repeats the outcome of the forecast "${outcome.forecast}"`);
			outcomes.set(outcome.forecast, outcome);
		}

		for (const assessment of assessments) {
			const { id, forecast, reassessment } = assessment;
			const before = latest.get(id);
			if (!before && reassessment) refuse(`reassesses "${id}", which no earlier edition assessed`);
			if (before && !reassessment) refuse(`changes "${id}" without an explanation`);
			if (before && sameContent(findings(before), findings(assessment))) refuse(`repeats "${id}" without a change`);
			latest.set(id, assessment);

			const known = stated.get(forecast.id);
			if (!known) {
				stated.set(forecast.id, { trend: id, forecast });
				continue;
			}
			if (known.trend !== id) refuse(`uses the forecast id "${forecast.id}" of "${known.trend}" for "${id}"`);
			if (known.forecast.statement !== forecast.statement)
				refuse(`rewords the forecast "${forecast.id}"; a new statement needs a new id`);
			if (date > known.forecast.latest || isSettled(outcomes.get(forecast.id)))
				refuse(`restates the forecast "${forecast.id}" after its deadline or outcome; a new forecast needs a new id`);
		}
	}
	return problems;
}

export function importTrendEdition(published: readonly TrendEdition[], incoming: unknown, today: string): TrendImport {
	const parsed = v.safeParse(TrendEditionSchema, incoming);
	if (!parsed.success) return { result: 'refused', problems: parsed.issues.map(describeIssue) };

	const edition = parsed.output;
	const sameDate = published.find(({ date }) => date === edition.date);
	if (sameDate && sameContent(sameDate, edition)) return { result: 'already-published' };

	const newest = inOrder(published).at(-1)?.date ?? '';
	if (edition.date <= newest)
		return {
			result: 'refused',
			problems: [`${edition.date}: the edition of ${newest} is published; a correction belongs in a later edition`],
		};
	if (edition.date > today) return { result: 'refused', problems: [`${edition.date}: is after today, ${today}`] };

	const problems = trendHistoryProblems([...published, edition]);
	return problems.length > 0 ? { result: 'refused', problems } : { result: 'added', edition };
}

function trendEntry(date: string, assessment: TrendAssessment, previous: TrendEntry | undefined): TrendEntry {
	const readiness = trendReadiness(assessment);
	const ready = readiness.outcome === 'worth-a-decision';
	const wasReady = previous?.readiness.outcome === 'worth-a-decision';
	return {
		date,
		assessment,
		readiness,
		threshold: ready === wasReady ? null : ready ? 'reached' : 'lost',
		changes: previous ? trendChanges(previous.assessment, assessment) : [],
	};
}

function trendChanges(before: TrendAssessment, after: TrendAssessment): TrendChange[] {
	const compared: [TrendChange['aspect'], string, string][] = [
		['attention', before.attention.level, after.attention.level],
		['maturity', before.maturity.level, after.maturity.level],
		['availability', before.availability.level, after.availability.level],
		['hype', before.hype.level, after.hype.level],
		...READINESS_CRITERIA.map((criterion): [ReadinessCriterion, string, string] => [
			criterion,
			before.criteria[criterion].status,
			after.criteria[criterion].status,
		]),
		['forecast-statement', before.forecast.statement, after.forecast.statement],
		['forecast-earliest', before.forecast.earliest, after.forecast.earliest],
		['forecast-latest', before.forecast.latest, after.forecast.latest],
		['forecast-confidence', before.forecast.confidence, after.forecast.confidence],
	];
	return compared.filter(([, from, to]) => from !== to).map(([aspect, from, to]) => ({ aspect, from, to }));
}

function forecastStatus({ original, outcomes }: Omit<ForecastRecord, 'status'>, asOf: string): ForecastStatus {
	const { earliest, latest } = original.forecast;
	const outcome = outcomes.at(-1)?.outcome;
	if (!outcome || outcome.result === 'unresolved') return asOf > latest ? 'unresolved' : 'pending';
	if (outcome.result === 'did-not-happen') return 'missed';
	if (outcome.happenedOn < original.date) return 'already-true';
	if (outcome.happenedOn < earliest) return 'early';
	return outcome.happenedOn > latest ? 'late' : 'as-predicted';
}

function findings({ reassessment: _, sources, ...assessment }: TrendAssessment) {
	return { ...assessment, sources: sources.map(({ read: _read, ...source }) => source) };
}

function isSettled(outcome: ForecastOutcome | undefined): boolean {
	return outcome !== undefined && outcome.result !== 'unresolved';
}

function withdraws(outcome: ForecastOutcome, earlier: ForecastOutcome | undefined): boolean {
	return outcome.result === 'unresolved' && isSettled(earlier);
}

function outcomeKey(outcome: ForecastOutcome): string {
	return outcome.result === 'happened' ? `happened ${outcome.happenedOn}` : outcome.result;
}

function describeIssue(issue: v.BaseIssue<unknown>): string {
	const path = v.getDotPath(issue);
	return path ? `${path}: ${issue.message}` : issue.message;
}

function inOrder(editions: readonly TrendEdition[]): TrendEdition[] {
	return editions.toSorted((a, b) => a.date.localeCompare(b.date));
}

function sameContent(a: unknown, b: unknown): boolean {
	return JSON.stringify(a) === JSON.stringify(b);
}
