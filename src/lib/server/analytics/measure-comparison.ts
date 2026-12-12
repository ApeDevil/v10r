import type { MeasureInputs } from '#lib/server/db/analytics/types.ts';

export const MEASURE_KINDS = ['requests', 'audience', 'unknown', 'machines', 'resources', 'experience'] as const;
export type MeasureKind = (typeof MEASURE_KINDS)[number];

export type AnalyticsMeasureUnit = 'requests' | 'pageviews' | 'visitors' | 'sessions' | 'hits' | 'samples' | 'usage';

export type MeasurePopulation =
	| 'rendered'
	| 'script-confirmed'
	| 'consented'
	| 'consented-unconfirmed'
	| 'unconsented-unconfirmed'
	| 'file-without-script'
	| 'operator'
	| 'declared-bots-rendered'
	| 'crawlers-on-files'
	| 'vercel-consented'
	| 'origin-usage';

export type MeasureState = 'measured' | 'unknown' | 'not-collected' | 'not-imported';

export interface MeasureWindow {
	from: string;
	to: string;
	days: number;
	timeZone: 'UTC';
}

export interface AnalyticsMeasure {
	id: string;
	kind: MeasureKind;
	unit: AnalyticsMeasureUnit;
	population: MeasurePopulation;
	state: MeasureState;
	value: number | null;
	through: string | null;
	stale: boolean;
}

export interface CoverageShare {
	id: string;
	numerator: string;
	denominator: string;
	share: number | null;
}

export interface CrossCheck {
	external: string;
	firstParty: string;
	windowMatch: 'declared' | 'unverified';
}

export interface MeasureComparison {
	window: MeasureWindow;
	measures: AnalyticsMeasure[];
	shares: CoverageShare[];
	crossChecks: CrossCheck[];
}

const DAY_MS = 86_400_000;

const POPULATION_WITHIN: Partial<Record<MeasurePopulation, MeasurePopulation>> = {
	consented: 'script-confirmed',
};

function utcDay(ms: number): string {
	return new Date(ms).toISOString().slice(0, 10);
}

export function measureWindow(days: number, now: number): MeasureWindow {
	return { from: utcDay(now - days * DAY_MS), to: utcDay(now), days, timeZone: 'UTC' };
}

export function shareOf(numerator: number | null, denominator: number | null): number | null {
	if (numerator === null || denominator === null || denominator <= 0) return null;
	return Math.round((numerator / denominator) * 1000) / 10;
}

export function populationWithin(inner: MeasurePopulation, outer: MeasurePopulation): boolean {
	for (let p: MeasurePopulation | undefined = inner; p; p = POPULATION_WITHIN[p]) if (p === outer) return true;
	return false;
}

export function comparable(numerator: AnalyticsMeasure, denominator: AnalyticsMeasure): boolean {
	return numerator.unit === denominator.unit && populationWithin(numerator.population, denominator.population);
}

function isStale(through: string | null, window: MeasureWindow): boolean {
	if (through === null) return true;
	return through < utcDay(Date.parse(`${window.to}T00:00:00Z`) - DAY_MS);
}

function counted(
	id: string,
	kind: MeasureKind,
	unit: AnalyticsMeasureUnit,
	population: MeasurePopulation,
	value: number,
): AnalyticsMeasure {
	return { id, kind, unit, population, state: 'measured', value, through: null, stale: false };
}

function flushed(
	id: string,
	kind: MeasureKind,
	unit: AnalyticsMeasureUnit,
	population: MeasurePopulation,
	value: number,
	through: string | null,
	window: MeasureWindow,
): AnalyticsMeasure {
	return {
		id,
		kind,
		unit,
		population,
		state: through === null ? 'unknown' : 'measured',
		value: through === null ? null : value,
		through,
		stale: isStale(through, window),
	};
}

function absent(
	id: string,
	kind: MeasureKind,
	unit: AnalyticsMeasureUnit,
	population: MeasurePopulation,
	state: 'not-collected' | 'not-imported',
): AnalyticsMeasure {
	return { id, kind, unit, population, state, value: null, through: null, stale: false };
}

const SHARES: readonly Omit<CoverageShare, 'share'>[] = [
	{ id: 'consent-coverage', numerator: 'consented-sessions', denominator: 'confirmed-sessions' },
	{ id: 'consented-pageviews-share', numerator: 'consented-pageviews', denominator: 'confirmed-pageviews' },
];

const CROSS_CHECKS: readonly CrossCheck[] = [
	{ external: 'vercel-pageviews', firstParty: 'consented-pageviews', windowMatch: 'unverified' },
	{ external: 'vercel-visitors', firstParty: 'consented-visitors', windowMatch: 'unverified' },
];

export function compareMeasures(window: MeasureWindow, inputs: MeasureInputs): MeasureComparison {
	if (inputs.from !== window.from) {
		throw new RangeError(`measure inputs read from ${inputs.from}, window starts ${window.from}`);
	}

	const measures: AnalyticsMeasure[] = [
		flushed(
			'rendered-requests',
			'requests',
			'requests',
			'rendered',
			inputs.renderedRequests,
			inputs.renderedRequestsThrough,
			window,
		),
		counted('confirmed-pageviews', 'audience', 'pageviews', 'script-confirmed', inputs.confirmedPageviews),
		counted('confirmed-visitors', 'audience', 'visitors', 'script-confirmed', inputs.confirmedVisitors),
		counted('confirmed-sessions', 'audience', 'sessions', 'script-confirmed', inputs.confirmedSessions),
		counted('consented-pageviews', 'audience', 'pageviews', 'consented', inputs.consentedPageviews),
		counted('consented-visitors', 'audience', 'visitors', 'consented', inputs.consentedVisitors),
		counted('consented-sessions', 'audience', 'sessions', 'consented', inputs.consentedSessions),
		absent('vercel-pageviews', 'audience', 'pageviews', 'vercel-consented', 'not-imported'),
		absent('vercel-visitors', 'audience', 'visitors', 'vercel-consented', 'not-imported'),
		counted('operator-pageviews', 'audience', 'pageviews', 'operator', inputs.operatorPageviews),
		counted(
			'consented-unconfirmed-pageviews',
			'unknown',
			'pageviews',
			'consented-unconfirmed',
			inputs.consentedUnconfirmedPageviews,
		),
		absent('unconsented-unconfirmed-pageviews', 'unknown', 'pageviews', 'unconsented-unconfirmed', 'not-collected'),
		absent('file-views-without-script', 'unknown', 'pageviews', 'file-without-script', 'not-collected'),
		flushed(
			'declared-bot-hits',
			'machines',
			'hits',
			'declared-bots-rendered',
			inputs.declaredBotHits,
			inputs.declaredBotHitsThrough,
			window,
		),
		absent('crawler-fetches-of-files', 'machines', 'hits', 'crawlers-on-files', 'not-collected'),
		absent('origin-usage', 'resources', 'usage', 'origin-usage', 'not-imported'),
		counted('vital-samples', 'experience', 'samples', 'consented', inputs.vitalSamples),
	];

	const byId = new Map(measures.map((m) => [m.id, m]));
	const shares = SHARES.map((s) => {
		const numerator = byId.get(s.numerator);
		const denominator = byId.get(s.denominator);
		if (!numerator || !denominator || !comparable(numerator, denominator)) {
			throw new TypeError(`${s.id}: ${s.numerator} is not a part of ${s.denominator}`);
		}
		return { ...s, share: shareOf(numerator.value, denominator.value) };
	});

	return { window, measures, shares, crossChecks: [...CROSS_CHECKS] };
}
