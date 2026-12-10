/**
 * Demand mix: the workload a scale evaluation is asked about. How many units of each workload
 * class a month brings, how much busier the peak hour is than the average one, and the
 * architecture variant to evaluate (the levers a scaling strategy pulls on a reference
 * architecture without changing its topology).
 *
 * A demand mix is a what-if input, never a measurement: whatever the reader sets, every result
 * computed from it is `modelled` at best. Bounds are checked before anything is computed; an
 * out-of-range or non-finite input is refused with a named problem, never clamped in silence.
 *
 * Doctrine: `docs/foundation/scale-appropriate-architecture.md`.
 */
import {
	HOURS_PER_MONTH,
	type ReferenceArchitecture,
	type ScalingStrategyId,
} from '#patterns/architecture-engineering/index.ts';

/** The workload classes, in the order every perspective lists them. */
export const WORKLOAD_CLASSES = ['reading', 'write', 'agent-call', 'crawler-fetch'] as const;
export type WorkloadClass = (typeof WORKLOAD_CLASSES)[number];

/** The unit one count of a class stands for. */
export const WORKLOAD_CLASS_UNITS: Record<WorkloadClass, string> = {
	reading: 'reading sessions (one cold load and three navigations)',
	write: 'write actions (form posts, sign-ins, comments)',
	'agent-call': 'agent tool calls (MCP)',
	'crawler-fetch': 'crawler page fetches (document only, no script)',
};

export interface DemandMix {
	/** Units a month per class. */
	monthly: Record<WorkloadClass, number>;
	/** Mean rate in the busiest hour ÷ mean rate over the month (1 = perfectly even). */
	peakToAverage: number;
}

/**
 * Levers a scaling strategy pulls on a reference architecture without changing its topology.
 * Every lever is optional; an absent lever leaves the profile as #85 modelled it.
 */
export interface ArchitectureVariant {
	/** Share (0–1) of the cacheable server work a shared edge cache answers (strategy `cache`). */
	edgeCacheShare?: number;
	/** Factor on CDN requests per reading session: bundling below 1, bloat above (strategy `remove-work`). */
	requestsPerSessionFactor?: number;
	/** Factor on background database queries: batching or deferring writes below 1 (strategy `remove-work`). */
	backgroundQueriesFactor?: number;
	/** Always-on hosts per region (strategy `horizontal-scaling`); only for a profile that has hosts. */
	hostsPerRegion?: number;
	/** Cores per host (strategy `vertical-scaling`); only for a profile that has hosts. */
	coresPerHost?: number;
}

export type VariantLever = keyof ArchitectureVariant;

/** The strategy each lever stands for, so the Evolution perspective can name it. */
export const VARIANT_LEVER_STRATEGIES: Record<VariantLever, ScalingStrategyId> = {
	edgeCacheShare: 'cache',
	requestsPerSessionFactor: 'remove-work',
	backgroundQueriesFactor: 'remove-work',
	hostsPerRegion: 'horizontal-scaling',
	coresPerHost: 'vertical-scaling',
};

/**
 * Cores per host when no lever sets it. An assumption, not a fact: the reference architectures
 * leave host size illustrative (`standing.note`).
 */
export const DEFAULT_CORES_PER_HOST = 1;

interface Bound {
	min: number;
	max: number;
}

/** The accepted range of every input. Wide enough for teaching, small enough to stay bounded. */
export const DEMAND_BOUNDS = {
	monthly: { min: 0, max: 1e9 },
	peakToAverage: { min: 1, max: HOURS_PER_MONTH },
	edgeCacheShare: { min: 0, max: 1 },
	requestsPerSessionFactor: { min: 0.1, max: 3 },
	backgroundQueriesFactor: { min: 0, max: 10 },
	hostsPerRegion: { min: 1, max: 100 },
	coresPerHost: { min: 1, max: 64 },
} as const satisfies Record<string, Bound>;

export type DemandProblemCode = 'not-finite' | 'out-of-range' | 'unsupported';

export interface DemandProblem {
	field: string;
	code: DemandProblemCode;
	message: string;
}

function checkNumber(field: string, value: number, bound: Bound, problems: DemandProblem[]): void {
	if (typeof value !== 'number' || !Number.isFinite(value)) {
		problems.push({ field, code: 'not-finite', message: `${field} must be a finite number` });
	} else if (value < bound.min || value > bound.max) {
		problems.push({ field, code: 'out-of-range', message: `${field} must be within ${bound.min}–${bound.max}` });
	}
}

/**
 * Every problem with a demand mix and variant for one reference architecture; empty when it can
 * be evaluated. A class the architecture cannot serve is not a problem: it is reported as
 * unsupported demand by the evaluation.
 */
export function demandProblems(
	architecture: ReferenceArchitecture,
	mix: DemandMix,
	variant: ArchitectureVariant = {},
): DemandProblem[] {
	const problems: DemandProblem[] = [];
	for (const workloadClass of WORKLOAD_CLASSES) {
		checkNumber(`monthly.${workloadClass}`, mix.monthly?.[workloadClass], DEMAND_BOUNDS.monthly, problems);
	}
	checkNumber('peakToAverage', mix.peakToAverage, DEMAND_BOUNDS.peakToAverage, problems);
	for (const lever of Object.keys(variant) as VariantLever[]) {
		const value = variant[lever];
		if (value === undefined) continue;
		if (!(lever in DEMAND_BOUNDS)) {
			problems.push({ field: lever, code: 'unsupported', message: `${lever} is not a lever` });
			continue;
		}
		checkNumber(lever, value, DEMAND_BOUNDS[lever], problems);
		if ((lever === 'hostsPerRegion' || lever === 'coresPerHost') && architecture.standing.hostsPerRegion === 0) {
			problems.push({
				field: lever,
				code: 'unsupported',
				message: `${architecture.id} has no standing hosts: adding them changes the topology; evaluate a reference architecture that has hosts instead`,
			});
		}
	}
	return problems;
}

/**
 * Illustrative demand mixes, labelled as such: none is a measurement of v10r's traffic, which no
 * session telemetry could read (#84 §6). The figures are chosen to cross the allowances the
 * reference architectures meet, not to describe a real site.
 */
export const DEMAND_MIX_EXAMPLES: readonly { id: string; label: string; mix: DemandMix }[] = [
	{
		id: 'quiet-site',
		label: 'Quiet site (illustrative): a few readers a day, steady crawlers',
		mix: { monthly: { reading: 1_000, write: 50, 'agent-call': 500, 'crawler-fetch': 20_000 }, peakToAverage: 4 },
	},
	{
		id: 'growing-audience',
		label: 'Growing audience (illustrative): a hundred thousand sessions a month',
		mix: {
			monthly: { reading: 100_000, write: 5_000, 'agent-call': 20_000, 'crawler-fetch': 200_000 },
			peakToAverage: 6,
		},
	},
	{
		id: 'launch-spike',
		label: 'Launch spike (illustrative): one busy day carries a large share of the month',
		mix: {
			monthly: { reading: 300_000, write: 10_000, 'agent-call': 50_000, 'crawler-fetch': 300_000 },
			peakToAverage: 60,
		},
	},
];
