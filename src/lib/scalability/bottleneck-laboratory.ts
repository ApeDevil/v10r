/**
 * The bottleneck laboratory: one laboratory setting (a reference architecture, an illustrative
 * demand mix grown by a factor, and the levers of an architecture variant) read as one scale
 * evaluation, the same mix under the mitigations a reader would try next, and the same mix on
 * every other reference architecture. The /scalability page runs it in the browser on each change
 * and in the build for its first picture; there is no endpoint and nothing is sent anywhere.
 *
 * It adds no model of its own: every number comes from `evaluateScale`, `compareVariants` and
 * `evaluateAcrossArchitectures`, which read the reference architectures and price only through the
 * Cost-Efficient Design engine. A mitigation is a lever setting, never a new formula. Out-of-range
 * input is not clamped here either: the evaluation refuses it with a named problem, and the page
 * shows the problem instead of a number.
 *
 * Bounded: one call does 1 + at most 5 + 6 evaluations, each of fixed work (`scale-evaluation.ts`).
 *
 * Doctrine: `docs/foundation/scale-appropriate-architecture.md`.
 */
import type { PriceList } from '#lib/ced/workload-cost.ts';
import {
	type ReferenceArchitectureId,
	referenceArchitecture,
	type ScalingStrategyId,
} from '#patterns/architecture-engineering/index.ts';
import {
	type ArchitectureVariant,
	DEFAULT_CORES_PER_HOST,
	DEMAND_BOUNDS,
	DEMAND_MIX_EXAMPLES,
	type DemandMix,
	type DemandProblem,
	WORKLOAD_CLASSES,
} from './demand-mix.ts';
import { compareVariants, evaluateAcrossArchitectures } from './scale-comparison.ts';
import { type CapacityResourceId, evaluateScale, type Quantity, type ScaleEvaluation } from './scale-evaluation.ts';

/** What the reader set. Every field is a what-if; nothing here is a measurement. */
export interface LaboratorySetting {
	architecture: ReferenceArchitectureId;
	/** One of `DEMAND_MIX_EXAMPLES`. */
	example: string;
	/** Factor on every class of the example's month: the virtual overload. */
	growth: number;
	peakToAverage: number;
	/** Share of the cacheable server work a shared edge cache answers, in percent (0–100). */
	edgeCachePercent: number;
	/** Factor on CDN requests per reading session (1 leaves the profile as modelled). */
	requestsFactor: number;
	/** Factor on background database queries (1 leaves the profile as modelled). */
	backgroundFactor: number;
	/** Always-on hosts per region; ignored for a profile without standing hosts, and left as modelled when equal. */
	hosts: number;
	/** Cores per host; ignored for a profile without standing hosts. */
	cores: number;
}

/** The first picture: current Velociraptor under the growing-audience example, levers untouched. */
export function defaultSetting(): LaboratorySetting {
	const architecture = referenceArchitecture('v10r-hybrid');
	return {
		architecture: architecture.id,
		example: 'growing-audience',
		growth: 1,
		peakToAverage: exampleMix('growing-audience').peakToAverage,
		edgeCachePercent: 0,
		requestsFactor: 1,
		backgroundFactor: 1,
		hosts: architecture.standing.hostsPerRegion,
		cores: DEFAULT_CORES_PER_HOST,
	};
}

/** The growth factors the page offers as one-press overloads. */
export const GROWTH_STEPS = [0.1, 1, 3, 10, 30, 100] as const;

function exampleMix(id: string): DemandMix {
	return (DEMAND_MIX_EXAMPLES.find((example) => example.id === id) ?? DEMAND_MIX_EXAMPLES[0]).mix;
}

/** The example's month times `growth`, at the setting's peak-to-average ratio. */
export function mixOf(setting: LaboratorySetting): DemandMix {
	const base = exampleMix(setting.example);
	return {
		monthly: Object.fromEntries(
			WORKLOAD_CLASSES.map((workloadClass) => [workloadClass, base.monthly[workloadClass] * setting.growth]),
		) as DemandMix['monthly'],
		peakToAverage: setting.peakToAverage,
	};
}

export function hasHosts(id: ReferenceArchitectureId): boolean {
	return referenceArchitecture(id).standing.hostsPerRegion > 0;
}

/** The levers the setting pulls; a lever at its neutral value is left out, so the profile stays as modelled. */
export function settingVariant(setting: LaboratorySetting): ArchitectureVariant {
	const variant: ArchitectureVariant = {};
	if (setting.edgeCachePercent !== 0) variant.edgeCacheShare = setting.edgeCachePercent / 100;
	if (setting.requestsFactor !== 1) variant.requestsPerSessionFactor = setting.requestsFactor;
	if (setting.backgroundFactor !== 1) variant.backgroundQueriesFactor = setting.backgroundFactor;
	const modelledHosts = referenceArchitecture(setting.architecture).standing.hostsPerRegion;
	if (modelledHosts > 0) {
		if (setting.hosts !== modelledHosts) variant.hostsPerRegion = setting.hosts;
		if (setting.cores !== DEFAULT_CORES_PER_HOST) variant.coresPerHost = setting.cores;
	}
	return variant;
}

/** The mitigations the laboratory tries on the configured setting, in the doctrine's order of preference. */
export const MITIGATIONS = ['configured', 'remove-work', 'cache', 'vertical-scaling', 'horizontal-scaling'] as const;
export type Mitigation = (typeof MITIGATIONS)[number];

/** The strategy a mitigation stands for (`configured` is the reader's own setting). */
export const MITIGATION_STRATEGIES: Record<Exclude<Mitigation, 'configured'>, ScalingStrategyId> = {
	'remove-work': 'remove-work',
	cache: 'cache',
	'vertical-scaling': 'vertical-scaling',
	'horizontal-scaling': 'horizontal-scaling',
};

const within = (value: number, bound: { min: number; max: number }) => Math.min(bound.max, Math.max(bound.min, value));

/**
 * Each mitigation as a lever setting on top of the reader's: half the requests per session and a
 * quarter of the background queries; nine tenths of the cacheable work at the edge; four times the
 * cores; twice the hosts. Null when the profile cannot take it, with the reason named by the page.
 * The step sizes are teaching choices, kept inside the evaluation's bounds.
 */
export function mitigationVariant(
	mitigation: Mitigation,
	setting: LaboratorySetting,
): { variant: ArchitectureVariant } | { unavailable: 'no-hosts' | 'nothing-cacheable' } {
	const variant = settingVariant(setting);
	const architecture = referenceArchitecture(setting.architecture);
	switch (mitigation) {
		case 'configured':
			return { variant };
		case 'remove-work':
			return {
				variant: {
					...variant,
					requestsPerSessionFactor: within(
						(variant.requestsPerSessionFactor ?? 1) * 0.5,
						DEMAND_BOUNDS.requestsPerSessionFactor,
					),
					backgroundQueriesFactor: within(
						(variant.backgroundQueriesFactor ?? 1) * 0.25,
						DEMAND_BOUNDS.backgroundQueriesFactor,
					),
				},
			};
		case 'cache':
			if (architecture.classWork.cacheableShare === 0) return { unavailable: 'nothing-cacheable' };
			return { variant: { ...variant, edgeCacheShare: Math.max(variant.edgeCacheShare ?? 0, 0.9) } };
		case 'vertical-scaling':
			if (!hasHosts(setting.architecture)) return { unavailable: 'no-hosts' };
			return { variant: { ...variant, coresPerHost: within(setting.cores * 4, DEMAND_BOUNDS.coresPerHost) } };
		case 'horizontal-scaling':
			if (!hasHosts(setting.architecture)) return { unavailable: 'no-hosts' };
			return { variant: { ...variant, hostsPerRegion: within(setting.hosts * 2, DEMAND_BOUNDS.hostsPerRegion) } };
	}
}

/** One evaluation folded to what a comparison row shows. */
export interface OutcomeSummary {
	bottleneck: { resource: CapacityResourceId; label: string; headroomFactor: Quantity; binding: boolean } | null;
	/** Served ÷ offered over every class, month (degraded units count as served). */
	servedShare: number;
	refused: number;
	unsupported: number;
	/** List-priced month before any allowance or credit; a partial total is a floor. */
	total: number | null;
	coverage: 'complete' | 'partial';
	standingUnits: number;
}

export function outcomeSummary(evaluation: ScaleEvaluation): OutcomeSummary {
	const { capacity, resilience, economics } = evaluation;
	const offered = resilience.outcomes.reduce((sum, outcome) => sum + outcome.offered, 0);
	const served = resilience.outcomes.reduce((sum, outcome) => sum + outcome.served.value, 0);
	const found = capacity.bottleneck;
	const resource = found ? capacity.resources.find((entry) => entry.id === found.resource) : undefined;
	return {
		bottleneck: found
			? {
					resource: found.resource,
					label: resource?.label ?? found.resource,
					headroomFactor: found.headroomFactor,
					binding: found.binding,
				}
			: null,
		servedShare: offered > 0 ? served / offered : 1,
		refused: resilience.outcomes.reduce((sum, outcome) => sum + outcome.refused, 0),
		unsupported: resilience.outcomes.reduce((sum, outcome) => sum + outcome.unsupported, 0),
		total: economics.month.total,
		coverage: economics.month.coverage,
		standingUnits: economics.complexity.standingUnits,
	};
}

export type LaboratoryRow<Id extends string> =
	| { id: Id; summary: OutcomeSummary }
	| { id: Id; problems: DemandProblem[] }
	| { id: Id; unavailable: 'no-hosts' | 'nothing-cacheable' };

export interface LaboratoryReading {
	setting: LaboratorySetting;
	mix: DemandMix;
	/** The configured setting, all six perspectives; null when the setting is refused. */
	evaluation: ScaleEvaluation | null;
	problems: DemandProblem[];
	mitigations: LaboratoryRow<Mitigation>[];
	/** The same mix and levers on every reference architecture (host levers only where there are hosts). */
	alternatives: LaboratoryRow<ReferenceArchitectureId>[];
}

/** Read one laboratory setting. Deterministic and bounded; the same call in the build and in the browser. */
export function readSetting(setting: LaboratorySetting, prices: PriceList): LaboratoryReading {
	const mix = mixOf(setting);
	const configured = evaluateScale(setting.architecture, mix, prices, settingVariant(setting));

	const tried = MITIGATIONS.map((mitigation) => ({ mitigation, outcome: mitigationVariant(mitigation, setting) }));
	const runnable = tried.flatMap(({ mitigation, outcome }) =>
		'variant' in outcome ? [{ label: mitigation, variant: outcome.variant }] : [],
	);
	const compared = new Map(
		compareVariants(setting.architecture, mix, prices, runnable).map((entry) => [entry.label, entry.result]),
	);
	const mitigations = tried.map(({ mitigation, outcome }): LaboratoryRow<Mitigation> => {
		if ('unavailable' in outcome) return { id: mitigation, unavailable: outcome.unavailable };
		const result = compared.get(mitigation);
		if (!result || !result.ok) return { id: mitigation, problems: result && !result.ok ? result.problems : [] };
		return { id: mitigation, summary: outcomeSummary(result.evaluation) };
	});

	const shared = settingVariant({ ...setting, architecture: 'v10r-hybrid' });
	const alternatives = evaluateAcrossArchitectures(mix, prices, shared).map(
		({ architecture, result }): LaboratoryRow<ReferenceArchitectureId> =>
			result.ok
				? { id: architecture, summary: outcomeSummary(result.evaluation) }
				: { id: architecture, problems: result.problems },
	);

	return {
		setting,
		mix,
		evaluation: configured.ok ? configured.evaluation : null,
		problems: configured.ok ? [] : configured.problems,
		mitigations,
		alternatives,
	};
}
