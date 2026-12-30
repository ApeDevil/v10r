import * as v from 'valibot';
import { type TrendEdition, TrendEditionSchema, type TrendReadiness } from '#lib/trends/trend-assessment.ts';
import {
	type ForecastRecord,
	type ForecastStatus,
	type TrendChange,
	type TrendEntry,
	trendHistory,
} from '#lib/trends/trend-history.ts';
import { withinAWeek } from '#lib/trends/trend-horizon.ts';

const editionFiles = import.meta.glob('/src/lib/trends/editions/*.json', { eager: true, import: 'default' });

export const publishedEditions: readonly TrendEdition[] = Object.values(editionFiles)
	.map((file) => v.parse(TrendEditionSchema, file))
	.toSorted((a, b) => a.date.localeCompare(b.date));

export interface AssessedTrend {
	id: string;
	entry: TrendEntry;
	assessedOn: string[];
}

export interface EditionNews {
	date: string;
	assessments: {
		id: string;
		title: string;
		cause: 'new' | 'development' | 'correction';
		explanation: string | null;
		readiness: TrendReadiness['outcome'];
		threshold: TrendEntry['threshold'];
		changes: TrendChange[];
	}[];
	outcomes: { forecast: string; statement: string; trend: string; status: ForecastStatus; basis: string }[];
}

export interface TrendForecast extends ForecastRecord {
	title: string;
	latest: ForecastRecord['original']['forecast'];
}

export interface TrendOutlook {
	newest: string;
	editions: { date: string; assessments: number; outcomes: number }[];
	newsOfTheWeek: EditionNews[];
	trends: AssessedTrend[];
	forecasts: TrendForecast[];
}

export interface EditionReport {
	date: string;
	news: EditionNews;
	trends: AssessedTrend[];
}

export function trendOutlook(editions: readonly TrendEdition[] = publishedEditions): TrendOutlook | null {
	const newest = editions.at(-1)?.date;
	if (!newest) return null;
	const { trends, forecasts } = trendHistory(editions, newest);
	const titles = new Map(trends.map(({ id, entries }) => [id, entries.at(-1)?.assessment.title ?? id]));
	return {
		newest,
		editions: editions
			.map(({ date, assessments, forecastOutcomes }) => ({
				date,
				assessments: assessments.length,
				outcomes: forecastOutcomes.length,
			}))
			.reverse(),
		newsOfTheWeek: editions
			.filter(({ date }) => withinAWeek(date, newest))
			.map((edition) => editionNews(editions, edition))
			.reverse(),
		trends: byReadiness(
			trends.flatMap(({ id, entries }) => {
				const entry = entries.at(-1);
				return entry ? [{ id, entry, assessedOn: entries.map(({ date }) => date) }] : [];
			}),
		),
		forecasts: forecasts
			.map((record) => ({
				...record,
				title: titles.get(record.trend) ?? record.trend,
				latest: (record.restatements.at(-1) ?? record.original).forecast,
			}))
			.toSorted((a, b) => a.latest.earliest.localeCompare(b.latest.earliest)),
	};
}

export function editionReport(
	date: string,
	editions: readonly TrendEdition[] = publishedEditions,
): EditionReport | null {
	const edition = editions.find((it) => it.date === date);
	if (!edition) return null;
	return {
		date,
		news: editionNews(editions, edition),
		trends: byReadiness(
			trendHistory(editions, date).trends.flatMap(({ id, entries }) => {
				const entry = entries.at(-1);
				return entry?.date === date ? [{ id, entry, assessedOn: entries.map((it) => it.date) }] : [];
			}),
		),
	};
}

function editionNews(editions: readonly TrendEdition[], { date, forecastOutcomes }: TrendEdition): EditionNews {
	const { trends, forecasts } = trendHistory(editions, date);
	return {
		date,
		assessments: trends.flatMap(({ id, entries }) => {
			const entry = entries.at(-1);
			if (entry?.date !== date) return [];
			const { title, reassessment } = entry.assessment;
			return [
				{
					id,
					title,
					cause: reassessment?.cause ?? 'new',
					explanation: reassessment?.explanation ?? null,
					readiness: entry.readiness.outcome,
					threshold: entry.threshold,
					changes: entry.changes,
				},
			];
		}),
		outcomes: forecastOutcomes.flatMap(({ forecast, basis }) => {
			const record = forecasts.find(({ id }) => id === forecast);
			if (!record) return [];
			const { trend, status, original } = record;
			return [{ forecast, statement: original.forecast.statement, trend, status, basis }];
		}),
	};
}

function byReadiness(trends: AssessedTrend[]): AssessedTrend[] {
	const open = ({ entry: { readiness } }: AssessedTrend) => (readiness.outcome === 'watch' ? readiness.open.length : 0);
	return trends.toSorted((a, b) => open(a) - open(b));
}
