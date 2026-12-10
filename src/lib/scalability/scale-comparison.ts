/**
 * Scale comparison: the same demand mix across the reference architectures, across variants of
 * one architecture, and the demand at which two architectures cost the same once standing
 * capacity is given an hourly price.
 *
 * The CED price list has no price for host-hours or database compute-hours (#85), so a priced
 * total of a profile with standing capacity is a floor. A break-even here therefore needs the
 * reader's own hourly prices, which are labelled illustrative and never stored as facts; without
 * them the comparison says the crossover is unknown instead of drawing one. Cache commands and
 * inter-region transfer stay unpriced either way.
 *
 * Doctrine: `docs/foundation/scale-appropriate-architecture.md`.
 */
import { architectureMonth, countedLines } from '#lib/ced/reference-architecture-cost.ts';
import type { PriceList } from '#lib/ced/workload-cost.ts';
import {
	REFERENCE_ARCHITECTURE_IDS,
	type ReferenceArchitectureId,
	referenceArchitecture,
} from '#patterns/architecture-engineering/index.ts';
import { type ArchitectureVariant, type DemandMix, WORKLOAD_CLASSES } from './demand-mix.ts';
import {
	type ClassUnit,
	classUnit,
	evaluateScale,
	monthWork,
	type ScaleEvaluationResult,
	variantArchitecture,
} from './scale-evaluation.ts';

/** Every reference architecture under one mix. A lever a profile cannot take is left out for it, and listed. */
export function evaluateAcrossArchitectures(
	mix: DemandMix,
	prices: PriceList,
	variant: ArchitectureVariant = {},
): { architecture: ReferenceArchitectureId; result: ScaleEvaluationResult; leversLeftOut: string[] }[] {
	return REFERENCE_ARCHITECTURE_IDS.map((id) => {
		const hasHosts = referenceArchitecture(id).standing.hostsPerRegion > 0;
		const own: ArchitectureVariant = { ...variant };
		const leftOut: string[] = [];
		if (!hasHosts) {
			for (const lever of ['hostsPerRegion', 'coresPerHost'] as const) {
				if (own[lever] !== undefined) {
					delete own[lever];
					leftOut.push(lever);
				}
			}
		}
		return { architecture: id, result: evaluateScale(id, mix, prices, own), leversLeftOut: leftOut };
	});
}

/** One architecture under one mix with each variant: the bottleneck laboratory's comparison. */
export function compareVariants(
	id: ReferenceArchitectureId,
	mix: DemandMix,
	prices: PriceList,
	variants: readonly { label: string; variant: ArchitectureVariant }[],
): { label: string; result: ScaleEvaluationResult }[] {
	return variants.map(({ label, variant }) => ({ label, result: evaluateScale(id, mix, prices, variant) }));
}

/** Hourly prices the reader supplies for what the dated list cannot price. Never a fact. */
export interface StandingHourPrices {
	/** Per always-on host-hour. */
	hostHour: number;
	/** Per database compute-unit-hour (always-on, or awake time of a scale-to-zero compute). */
	databaseCuHour: number;
	basis: 'illustrative';
}

/** Priced total plus standing hours at the reader's hourly prices, for the mix multiplied by `factor`. */
export function costWithStanding(
	id: ReferenceArchitectureId,
	mix: DemandMix,
	prices: PriceList,
	hourly: StandingHourPrices,
	factor = 1,
	variant: ArchitectureVariant = {},
): number {
	const architecture = variantArchitecture(referenceArchitecture(id), variant);
	const units = WORKLOAD_CLASSES.map((workloadClass) => classUnit(architecture, workloadClass, variant)).filter(
		(unit): unit is ClassUnit => unit !== null,
	);
	const scaled: DemandMix = {
		...mix,
		monthly: Object.fromEntries(
			WORKLOAD_CLASSES.map((workloadClass) => [workloadClass, mix.monthly[workloadClass] * factor]),
		) as DemandMix['monthly'],
	};
	const work = monthWork(units, scaled);
	const month = { ...architecture, sessionWork: work };
	const priced = architectureMonth(month, prices, 1).total ?? 0;
	const counted = countedLines(month, 1);
	const amount = (unit: string) => counted.find((line) => line.unit === unit)?.amount ?? 0;
	return priced + amount('hostHours') * hourly.hostHour + amount('databaseComputeHours') * hourly.databaseCuHour;
}

export type BreakEven =
	| { status: 'crosses'; factor: number }
	| { status: 'never'; cheaper: ReferenceArchitectureId }
	| { status: 'unsupported'; reason: string };

const FACTOR_RANGE = { low: 1e-3, high: 1e6 } as const;

/**
 * The multiple of the configured mix at which `a` and `b` cost the same with standing hours at
 * the reader's prices, searched over 10⁻³ … 10⁶ × the mix. Unsupported when either profile cannot
 * serve a class the mix offers: a cheaper profile that cannot do the work is not cheaper.
 */
export function breakEven(
	a: ReferenceArchitectureId,
	b: ReferenceArchitectureId,
	mix: DemandMix,
	prices: PriceList,
	hourly: StandingHourPrices,
): BreakEven {
	for (const id of [a, b]) {
		const architecture = referenceArchitecture(id);
		const missing = WORKLOAD_CLASSES.filter(
			(workloadClass) => mix.monthly[workloadClass] > 0 && classUnit(architecture, workloadClass) === null,
		);
		if (missing.length > 0) return { status: 'unsupported', reason: `${id} cannot serve ${missing.join(', ')}` };
	}
	const gap = (factor: number) =>
		costWithStanding(a, mix, prices, hourly, factor) - costWithStanding(b, mix, prices, hourly, factor);
	// Bisection over log(factor): 200 steps at most, a fixed amount of work.
	let low = Math.log(FACTOR_RANGE.low);
	let high = Math.log(FACTOR_RANGE.high);
	const signLow = Math.sign(gap(Math.exp(low)));
	const signHigh = Math.sign(gap(Math.exp(high)));
	if (signLow === signHigh) return { status: 'never', cheaper: signLow > 0 ? b : a };
	for (let step = 0; step < 200 && high - low > 1e-9; step++) {
		const middle = (low + high) / 2;
		if (Math.sign(gap(Math.exp(middle))) === signLow) low = middle;
		else high = middle;
	}
	return { status: 'crosses', factor: Math.exp((low + high) / 2) };
}
