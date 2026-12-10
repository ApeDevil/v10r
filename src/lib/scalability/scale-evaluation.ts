/**
 * Scale evaluation: one reference architecture under one demand mix, read in the six
 * perspectives of Scale-Appropriate Architecture: Demand, Flow, Capacity, Economics, Resilience
 * and Evolution. Deterministic, pure and browser-local: no clock, no randomness, no network, a
 * fixed amount of work per call (four classes, at most nine allowances, bisections of at most
 * 200 steps). There is no server endpoint for it, and none is needed.
 *
 * Nothing here is a second model or a second calculator. The architecture, its class work and
 * standing capacity come from the reference architectures (#85); the laws from
 * `capacity-laws.ts`; allowances from `capacity-evidence.ts`; money only from the Cost-Efficient
 * Design engine, through `reference-architecture-cost.ts`, which is handed the mix's month as one
 * unit of session work.
 *
 * What it never does:
 * - report offered load as served: demand beyond a spent or saturated resource is refused,
 *   degraded or unsupported, each counted apart;
 * - return a maximum user count or a guaranteed throughput: a multiplier says how far the
 *   configured demand may grow before a resource binds, under the stated assumptions;
 * - model queueing delay: utilisation above one is saturation, not a latency.
 *
 * Doctrine: `docs/foundation/scale-appropriate-architecture.md`.
 */

import {
	type ArchitectureMonth,
	allowanceShare,
	architectureMonth,
	databaseComputeHours,
	sessionsAtAllowance,
} from '#lib/ced/reference-architecture-cost.ts';
import type { PriceList } from '#lib/ced/workload-cost.ts';
import {
	type AllowanceConsequence,
	type CapacityConstraint,
	type CapacityEvidenceKind,
	type CapacityRange,
	type ClassWorkEntry,
	HOURS_PER_MONTH,
	inFlight,
	type OperationalComplexity,
	operationalComplexity,
	type ProviderAllowanceId,
	providerAllowance,
	REFERENCE_ARCHITECTURE_IDS,
	type ReferenceArchitecture,
	type ReferenceArchitectureId,
	referenceArchitecture,
	type ScalingStrategyId,
	type SessionWork,
	type TransitionMeasure,
	transitionsOf,
} from '#patterns/architecture-engineering/index.ts';
import {
	type ArchitectureVariant,
	DEFAULT_CORES_PER_HOST,
	type DemandMix,
	type DemandProblem,
	demandProblems,
	VARIANT_LEVER_STRATEGIES,
	type VariantLever,
	WORKLOAD_CLASSES,
	type WorkloadClass,
} from './demand-mix.ts';

const SECONDS_PER_MONTH = HOURS_PER_MONTH * 3600;
const DAYS_PER_MONTH = HOURS_PER_MONTH / 24;

/** A number with its unit, where it came from, and its uncertainty band (low ≤ value ≤ high). */
export interface Quantity {
	value: number;
	unit: string;
	kind: CapacityEvidenceKind;
	low: number;
	high: number;
}

/**
 * Relative uncertainty carried by work counters of each basis. Assumptions of this model, stated
 * once: a bounded local measurement ±15 %, a read-only observation ±10 %, a derivation ±30 % (the
 * spread #85's sensitivity tables use). Documented allowances and laws carry none; unknown has no
 * band because it has no value.
 */
export const UNCERTAINTY_BY_KIND: Record<CapacityEvidenceKind, number> = {
	observed: 0.1,
	measured: 0.15,
	documented: 0,
	modelled: 0.3,
	theoretical: 0,
	unknown: 0,
};

/** Strength order of capacity evidence kinds, strongest first; a combination is as weak as its weakest part. */
const KIND_STRENGTH: readonly CapacityEvidenceKind[] = [
	'observed',
	'measured',
	'documented',
	'theoretical',
	'modelled',
	'unknown',
];

export function weakestKind(kinds: readonly CapacityEvidenceKind[]): CapacityEvidenceKind {
	return kinds.reduce<CapacityEvidenceKind>(
		(weakest, kind) => (KIND_STRENGTH.indexOf(kind) > KIND_STRENGTH.indexOf(weakest) ? kind : weakest),
		'observed',
	);
}

/** Results at a what-if demand are projections: never stronger than `modelled`. */
function projected(kind: CapacityEvidenceKind): CapacityEvidenceKind {
	return weakestKind([kind, 'modelled']);
}

function quantity(value: number, unit: string, kind: CapacityEvidenceKind, low = value, high = value): Quantity {
	return { value, unit, kind, low: Math.min(low, value), high: Math.max(high, value) };
}

// ——— work of the month ———

const COUNTERS = [
	'fileRequests',
	'fileKb',
	'invocations',
	'functionCpuMs',
	'functionKb',
	'hostCpuMs',
	'databaseQueries',
	'cacheCommands',
	'replicationKb',
] as const satisfies readonly (keyof SessionWork)[];

function scaleWork(work: SessionWork, factor: number): SessionWork {
	const scaled = { ...work };
	for (const counter of COUNTERS) scaled[counter] = work[counter] * factor;
	return scaled;
}

/** One unit of a class on an architecture after the variant's levers; null when unsupported. */
export interface ClassUnit {
	workloadClass: WorkloadClass;
	work: SessionWork;
	needsDatabase: boolean;
}

function classEntry(architecture: ReferenceArchitecture, workloadClass: WorkloadClass): ClassWorkEntry | null {
	const { classWork } = architecture;
	switch (workloadClass) {
		case 'reading':
			return { work: architecture.sessionWork, needsDatabase: classWork.readingNeedsDatabase };
		case 'write':
			return classWork.write;
		case 'agent-call':
			return classWork.agentCall;
		case 'crawler-fetch':
			return classWork.crawlerFetch;
	}
}

/** Move the cached share of server work to the edge: a cached answer is one CDN request, not a run. */
function withEdgeCache(work: SessionWork, share: number): SessionWork {
	if (share <= 0) return work;
	const kept = 1 - share;
	return {
		...work,
		fileRequests: work.fileRequests + work.invocations * share,
		fileKb: work.fileKb + work.functionKb * share,
		invocations: work.invocations * kept,
		functionCpuMs: work.functionCpuMs * kept,
		functionKb: work.functionKb * kept,
		hostCpuMs: work.hostCpuMs * kept,
		databaseQueries: work.databaseQueries * kept,
	};
}

export function classUnit(
	architecture: ReferenceArchitecture,
	workloadClass: WorkloadClass,
	variant: ArchitectureVariant = {},
): ClassUnit | null {
	const entry = classEntry(architecture, workloadClass);
	if (!entry) return null;
	let work = entry.work;
	if (workloadClass === 'reading' && variant.requestsPerSessionFactor !== undefined) {
		work = { ...work, fileRequests: work.fileRequests * variant.requestsPerSessionFactor };
	}
	if (workloadClass === 'reading' || workloadClass === 'crawler-fetch') {
		work = withEdgeCache(work, (variant.edgeCacheShare ?? 0) * architecture.classWork.cacheableShare);
	}
	return { workloadClass, work, needsDatabase: entry.needsDatabase };
}

/** The architecture with the variant's standing levers applied (background queries, hosts). */
export function variantArchitecture(
	architecture: ReferenceArchitecture,
	variant: ArchitectureVariant = {},
): ReferenceArchitecture {
	return {
		...architecture,
		standing: {
			...architecture.standing,
			backgroundQueriesPerDay: architecture.standing.backgroundQueriesPerDay * (variant.backgroundQueriesFactor ?? 1),
			hostsPerRegion: variant.hostsPerRegion ?? architecture.standing.hostsPerRegion,
		},
	};
}

/** One month of the mix as one unit of session work: the counters of every supported class, times its count. */
export function monthWork(units: readonly ClassUnit[], mix: DemandMix): SessionWork {
	const offered = units.filter((unit) => mix.monthly[unit.workloadClass] > 0);
	const total: SessionWork = {
		fileRequests: 0,
		fileKb: 0,
		invocations: 0,
		functionCpuMs: 0,
		functionKb: 0,
		hostCpuMs: 0,
		databaseQueries: 0,
		cacheCommands: 0,
		replicationKb: 0,
		basis: weakestKind(offered.length ? offered.map((unit) => unit.work.basis) : ['modelled']),
		note: 'One month of the demand mix, as one unit of session work.',
	};
	for (const unit of offered) {
		const count = mix.monthly[unit.workloadClass];
		for (const counter of COUNTERS) total[counter] += unit.work[counter] * count;
	}
	return total;
}

// ——— perspectives ———

export interface ClassDemand {
	workloadClass: WorkloadClass;
	supported: boolean;
	perMonth: number;
	perSecondAverage: number;
	perSecondPeak: number;
	/** Function runs plus host work in flight at the peak (Little's law; CPU time as a lower bound of time in system). */
	inFlightAtPeak: number;
}

export interface DemandPerspective {
	classes: ClassDemand[];
	peakToAverage: number;
	/** Demand of classes the architecture cannot serve, per month, by class. */
	unsupported: WorkloadClass[];
}

export const FLOW_TIERS = ['cdn', 'function', 'host', 'database', 'cache', 'replication'] as const;
export type FlowTier = (typeof FLOW_TIERS)[number];

export const FLOW_TIER_UNITS: Record<FlowTier, string> = {
	cdn: 'CDN requests',
	function: 'function runs',
	host: 'host CPU ms',
	database: 'database queries',
	cache: 'cache commands',
	replication: 'KB replicated',
};

export interface ClassFlow {
	workloadClass: WorkloadClass;
	tier: FlowTier;
	perUnit: number;
	perMonth: number;
}

export interface FlowPerspective {
	flows: ClassFlow[];
	/**
	 * Share of requests answered at the edge (CDN requests ÷ CDN requests and function runs); null
	 * when hosts do work, because host request counts are not modelled.
	 */
	edgeShare: number | null;
}

export type CapacityResourceId =
	| ProviderAllowanceId
	| 'host-cpu-at-peak'
	| 'function-runs-at-peak'
	| 'database-at-peak';

export interface CapacityResource {
	id: CapacityResourceId;
	label: string;
	window: 'month' | 'peak hour';
	constraint: CapacityConstraint;
	used: Quantity;
	/** Null when no limit is known: the platform chooses it, or no source states it. */
	limit: Quantity | null;
	/** used ÷ limit; null without a limit. */
	utilisation: Quantity | null;
	/**
	 * How far the whole demand mix may be multiplied before this resource binds: 0 when the
	 * background alone spends it, Infinity when demand never does, null without a limit. Not a
	 * user count: it is relative to the mix the reader configured.
	 */
	headroomFactor: Quantity | null;
	consequence: AllowanceConsequence | 'saturated' | null;
}

export interface Bottleneck {
	resource: CapacityResourceId;
	headroomFactor: Quantity;
	/** Every resource whose headroom band overlaps the first one's: the uncertainty does not settle which binds first. */
	candidates: CapacityResourceId[];
	/** Already binding at the configured demand. */
	binding: boolean;
}

export interface CapacityPerspective {
	resources: CapacityResource[];
	/** Null when no limited resource meets any demand. */
	bottleneck: Bottleneck | null;
}

export interface EconomicsPerspective {
	/** Priced by the CED engine at list price, before any allowance or credit. */
	month: ArchitectureMonth;
	complexity: OperationalComplexity;
	kind: CapacityEvidenceKind;
}

export interface ClassOutcome {
	workloadClass: WorkloadClass;
	offered: number;
	/** Units served in the month; offered minus refused and unsupported. Degraded units are served. */
	served: Quantity;
	refused: number;
	/** Units the architecture cannot serve at all. */
	unsupported: number;
	/** Allowances whose spending degrades (not refuses) this class. */
	degradedBy: ProviderAllowanceId[];
	/** Share of the class served in the peak hour (1 unless a peak resource saturates). */
	peakServedShare: number;
}

export interface SpentAllowance {
	allowance: ProviderAllowanceId;
	consequence: AllowanceConsequence;
	whenSpent: string;
	/** Share of the month the allowance lasts, assuming even spending: 1 / utilisation. */
	lastsShareOfMonth: number;
	affectedClasses: WorkloadClass[];
}

export const FAILURE_CASES = ['lose-one-host', 'lose-one-region', 'lose-the-database'] as const;
export type FailureCase = (typeof FAILURE_CASES)[number];

export interface FailureCaseOutcome {
	failure: FailureCase;
	/** Host CPU utilisation at the peak with the failure; null when the profile has no hosts. */
	peakHostUtilisation: number | null;
	/** Classes whose useful outcome fails outright. */
	failedClasses: WorkloadClass[];
	note: string;
}

export interface ResiliencePerspective {
	outcomes: ClassOutcome[];
	spent: SpentAllowance[];
	failureCases: FailureCaseOutcome[];
}

export type CriterionPosition = 'below' | 'within' | 'above';

export interface EvaluatedCriterion {
	transition: string;
	to: ReferenceArchitectureId;
	direction: 'expands' | 'simplifies';
	constraint: CapacityConstraint;
	signal: string;
	range: CapacityRange | null;
	measure: TransitionMeasure | null;
	/** The measure at the configured demand; null when the criterion has none or this profile cannot produce it. */
	value: Quantity | null;
	position: CriterionPosition | null;
	criterionKind: CapacityEvidenceKind;
}

export interface EvolutionPerspective {
	/** Criteria of every transition that leaves this architecture, expanding and simplifying alike. */
	criteria: EvaluatedCriterion[];
	/** Reference architectures that can serve every class the mix offers. */
	servingAllClasses: ReferenceArchitectureId[];
	/** The levers the variant pulled and the strategy each stands for. */
	levers: { lever: VariantLever; value: number; strategy: ScalingStrategyId }[];
	measures: Partial<Record<TransitionMeasure, Quantity>>;
}

export interface ScaleEvaluation {
	architecture: ReferenceArchitectureId;
	current: boolean;
	demand: DemandPerspective;
	flow: FlowPerspective;
	capacity: CapacityPerspective;
	economics: EconomicsPerspective;
	resilience: ResiliencePerspective;
	evolution: EvolutionPerspective;
	/** What this evaluation cannot say, always present so no reader mistakes silence for an answer. */
	limits: string[];
}

export type ScaleEvaluationResult =
	| { ok: true; evaluation: ScaleEvaluation }
	| { ok: false; problems: DemandProblem[] };

export const EVALUATION_LIMITS: readonly string[] = [
	'Queueing delay is not modelled: utilisation above one means saturation, and the excess is refused or waits without bound.',
	'Serverless concurrency is not limited here: the platform chooses the instance count, and no source states a ceiling for this plan.',
	'Every profile but current Velociraptor is illustrative; its work counters are modelled, not measured.',
	'Prices are list prices before any allowance or credit; host and database hours are counted, not priced.',
	'Spending is assumed even across the month; a burst spends an allowance sooner.',
	'Local CPU stands in for platform CPU within about ±2×.',
];

// ——— evaluation ———

const WORKLOAD_CLASS_UNIT_SHORT: Record<WorkloadClass, string> = {
	reading: 'sessions',
	write: 'actions',
	'agent-call': 'calls',
	'crawler-fetch': 'fetches',
};

function shareBand(
	archMonth: ReferenceArchitecture,
	id: ProviderAllowanceId,
	spread: number,
): { value: number; low: number; high: number } | null {
	const value = allowanceShare(archMonth, id, 1);
	if (value === null) return null;
	const at = (factor: number) =>
		allowanceShare({ ...archMonth, sessionWork: scaleWork(archMonth.sessionWork, factor) }, id, 1) ?? value;
	return { value, low: at(1 - spread), high: at(1 + spread) };
}

const HEADROOM_RESOLUTION = 1e6;

function headroomBand(
	archMonth: ReferenceArchitecture,
	id: ProviderAllowanceId,
	spread: number,
): { value: number; low: number; high: number } | null {
	// The search counts whole "sessions" to ±0.5; handing it a millionth of the month as one
	// session gives the multiplier to ±5 × 10⁻⁷ (and reads above 10⁶ × as never).
	const at = (factor: number): number | null => {
		const sessions = sessionsAtAllowance(
			{ ...archMonth, sessionWork: scaleWork(archMonth.sessionWork, factor / HEADROOM_RESOLUTION) },
			id,
		);
		return sessions === null ? null : sessions / HEADROOM_RESOLUTION;
	};
	const value = at(1);
	if (value === null) return null;
	// More work per unit of demand leaves less headroom: the low end comes from the high work.
	return { value, low: at(1 + spread) ?? value, high: at(1 - spread) ?? value };
}

function position(value: number, range: CapacityRange): CriterionPosition {
	if (value < range.low) return 'below';
	if (value > range.high) return 'above';
	return 'within';
}

/** Evaluate one reference architecture under one demand mix and variant. Refuses invalid input. */
export function evaluateScale(
	architectureId: ReferenceArchitectureId,
	mix: DemandMix,
	prices: PriceList,
	variant: ArchitectureVariant = {},
): ScaleEvaluationResult {
	const base = referenceArchitecture(architectureId);
	const problems = demandProblems(base, mix, variant);
	if (problems.length > 0) return { ok: false, problems };

	const architecture = variantArchitecture(base, variant);
	const coresPerHost = variant.coresPerHost ?? DEFAULT_CORES_PER_HOST;
	const units = WORKLOAD_CLASSES.map((workloadClass) => classUnit(architecture, workloadClass, variant));
	const supported = units.filter((unit): unit is ClassUnit => unit !== null);
	const unitOf = (workloadClass: WorkloadClass) => supported.find((unit) => unit.workloadClass === workloadClass);
	const work = monthWork(supported, mix);
	const archMonth: ReferenceArchitecture = { ...architecture, sessionWork: work };
	const spread = UNCERTAINTY_BY_KIND[work.basis];
	const kind = projected(work.basis);
	const peak = mix.peakToAverage;

	// Demand
	const classes: ClassDemand[] = WORKLOAD_CLASSES.map((workloadClass) => {
		const unit = unitOf(workloadClass);
		const perMonth = mix.monthly[workloadClass];
		const perSecondAverage = perMonth / SECONDS_PER_MONTH;
		const perSecondPeak = perSecondAverage * peak;
		const cpuMs = unit ? unit.work.functionCpuMs + unit.work.hostCpuMs : 0;
		return {
			workloadClass,
			supported: unit !== undefined,
			perMonth,
			perSecondAverage,
			perSecondPeak,
			inFlightAtPeak: unit ? inFlight(perSecondPeak, cpuMs) : 0,
		};
	});
	const unsupported = classes
		.filter((entry) => !entry.supported && entry.perMonth > 0)
		.map((entry) => entry.workloadClass);

	// Flow
	const tierCount = (unitWork: SessionWork, tier: FlowTier): number => {
		switch (tier) {
			case 'cdn':
				return unitWork.fileRequests;
			case 'function':
				return unitWork.invocations;
			case 'host':
				return unitWork.hostCpuMs;
			case 'database':
				return unitWork.databaseQueries;
			case 'cache':
				return unitWork.cacheCommands;
			case 'replication':
				return unitWork.replicationKb;
		}
	};
	const flows: ClassFlow[] = supported.flatMap((unit) =>
		FLOW_TIERS.map((tier) => ({
			workloadClass: unit.workloadClass,
			tier,
			perUnit: tierCount(unit.work, tier),
			perMonth: tierCount(unit.work, tier) * mix.monthly[unit.workloadClass],
		})).filter((flow) => flow.perUnit > 0),
	);
	const edgeTotal = work.fileRequests + work.invocations;
	const edgeShare = work.hostCpuMs > 0 || edgeTotal === 0 ? null : work.fileRequests / edgeTotal;

	// Capacity: monthly allowances
	const resources: CapacityResource[] = [];
	for (const id of architecture.allowances) {
		const share = shareBand(archMonth, id, spread);
		const headroom = headroomBand(archMonth, id, spread);
		if (!share || !headroom) continue;
		const allowance = providerAllowance(id);
		resources.push({
			id,
			label: allowance.resource,
			window: 'month',
			constraint: 'economic',
			used: quantity(
				share.value * allowance.amount,
				allowance.unit,
				kind,
				share.low * allowance.amount,
				share.high * allowance.amount,
			),
			limit: quantity(allowance.amount, allowance.unit, allowance.kind),
			utilisation: quantity(share.value, 'share of the allowance', kind, share.low, share.high),
			headroomFactor: quantity(headroom.value, '× the configured demand', kind, headroom.low, headroom.high),
			consequence: allowance.consequence,
		});
	}

	// Capacity: peak hour
	const peakHostCoreSeconds = (work.hostCpuMs / 1000 / SECONDS_PER_MONTH) * peak;
	const hostsTotal = architecture.standing.regions * architecture.standing.hostsPerRegion;
	const coresTotal = hostsTotal * coresPerHost;
	let peakHostUtilisation: number | null = null;
	if (hostsTotal > 0) {
		peakHostUtilisation = peakHostCoreSeconds / coresTotal;
		const headroom = peakHostUtilisation > 0 ? 1 / peakHostUtilisation : Number.POSITIVE_INFINITY;
		resources.push({
			id: 'host-cpu-at-peak',
			label: `Host CPU in the peak hour (${hostsTotal} hosts × ${coresPerHost} cores)`,
			window: 'peak hour',
			constraint: 'performance',
			used: quantity(
				peakHostCoreSeconds,
				'cores busy',
				kind,
				peakHostCoreSeconds * (1 - spread),
				peakHostCoreSeconds * (1 + spread),
			),
			limit: quantity(coresTotal, 'cores', 'modelled'),
			utilisation: quantity(
				peakHostUtilisation,
				'share of the cores',
				kind,
				peakHostUtilisation * (1 - spread),
				peakHostUtilisation * (1 + spread),
			),
			headroomFactor: quantity(
				headroom,
				'× the configured demand',
				kind,
				headroom / (1 + spread),
				headroom / (1 - spread),
			),
			consequence: 'saturated',
		});
	}
	const peakRuns = (work.invocations / SECONDS_PER_MONTH) * peak;
	if (work.invocations > 0) {
		resources.push({
			id: 'function-runs-at-peak',
			label: 'Function runs in the peak hour',
			window: 'peak hour',
			constraint: 'performance',
			used: quantity(peakRuns, 'runs/s', kind, peakRuns * (1 - spread), peakRuns * (1 + spread)),
			limit: null,
			utilisation: null,
			headroomFactor: null,
			consequence: null,
		});
	}
	const peakQueries = (work.databaseQueries / SECONDS_PER_MONTH) * peak;
	if (work.databaseQueries > 0) {
		resources.push({
			id: 'database-at-peak',
			label: 'Database queries in the peak hour',
			window: 'peak hour',
			constraint: 'performance',
			used: quantity(peakQueries, 'queries/s', kind, peakQueries * (1 - spread), peakQueries * (1 + spread)),
			limit: null,
			utilisation: null,
			headroomFactor: null,
			consequence: null,
		});
	}

	const limited = resources.filter(
		(resource): resource is CapacityResource & { headroomFactor: Quantity } =>
			resource.headroomFactor !== null && Number.isFinite(resource.headroomFactor.value),
	);
	let bottleneck: Bottleneck | null = null;
	if (limited.length > 0) {
		const first = limited.reduce((best, resource) =>
			resource.headroomFactor.value < best.headroomFactor.value ? resource : best,
		);
		bottleneck = {
			resource: first.id,
			headroomFactor: first.headroomFactor,
			candidates: limited
				.filter((resource) => resource.headroomFactor.low <= first.headroomFactor.high)
				.map((resource) => resource.id),
			binding: first.headroomFactor.value <= 1,
		};
	}

	// Economics
	const month = architectureMonth(archMonth, prices, 1);

	// Resilience
	const spent: SpentAllowance[] = [];
	for (const resource of resources) {
		if (resource.window !== 'month' || !resource.utilisation || resource.utilisation.value < 1) continue;
		const id = resource.id as ProviderAllowanceId;
		const allowance = providerAllowance(id);
		const affected = supported
			.filter((unit) => mix.monthly[unit.workloadClass] > 0)
			.filter((unit) => {
				if (allowance.consequence === 'suspended') return unit.needsDatabase;
				if (allowance.consequence === 'degraded') return unit.work.cacheCommands > 0;
				return false;
			})
			.map((unit) => unit.workloadClass);
		spent.push({
			allowance: id,
			consequence: allowance.consequence,
			whenSpent: allowance.whenSpent,
			lastsShareOfMonth: 1 / resource.utilisation.value,
			affectedClasses: affected,
		});
	}
	const databaseLasts = (band: 'value' | 'low' | 'high'): number => {
		const resource = resources.find((entry) => entry.id === 'neon-free-compute');
		const utilisation = resource?.utilisation?.[band] ?? 0;
		return utilisation > 1 ? 1 / utilisation : 1;
	};
	const peakSaturation = peakHostUtilisation !== null && peakHostUtilisation > 1 ? 1 / peakHostUtilisation : 1;
	const outcomes: ClassOutcome[] = WORKLOAD_CLASSES.map((workloadClass) => {
		const offered = mix.monthly[workloadClass];
		const unit = unitOf(workloadClass);
		if (!unit) {
			return {
				workloadClass,
				offered,
				served: quantity(0, WORKLOAD_CLASS_UNIT_SHORT[workloadClass], kind),
				refused: 0,
				unsupported: offered,
				degradedBy: [],
				peakServedShare: 0,
			};
		}
		const lasts = unit.needsDatabase ? databaseLasts('value') : 1;
		const served = offered * lasts;
		return {
			workloadClass,
			offered,
			served: quantity(
				served,
				WORKLOAD_CLASS_UNIT_SHORT[workloadClass],
				kind,
				unit.needsDatabase ? offered * databaseLasts('high') : served,
				unit.needsDatabase ? offered * databaseLasts('low') : served,
			),
			refused: offered - served,
			unsupported: 0,
			degradedBy: spent
				.filter((entry) => entry.consequence === 'degraded' && entry.affectedClasses.includes(workloadClass))
				.map((entry) => entry.allowance),
			peakServedShare: unit.work.hostCpuMs > 0 ? peakSaturation : 1,
		};
	});
	const hostClasses = supported.filter((unit) => unit.work.hostCpuMs > 0).map((unit) => unit.workloadClass);
	const databaseClasses = supported.filter((unit) => unit.needsDatabase).map((unit) => unit.workloadClass);
	const failureCases: FailureCaseOutcome[] = [];
	if (hostsTotal > 0) {
		const left = hostsTotal - 1;
		failureCases.push({
			failure: 'lose-one-host',
			peakHostUtilisation: left > 0 ? peakHostCoreSeconds / (left * coresPerHost) : null,
			failedClasses: left > 0 ? [] : hostClasses,
			note:
				left > 0
					? `The remaining ${left} hosts carry the peak; above 1 the excess is refused or waits.`
					: 'The only host is gone: host-served work fails until it returns.',
		});
	}
	if (architecture.standing.regions > 1) {
		const regionsLeft = architecture.standing.regions - 1;
		failureCases.push({
			failure: 'lose-one-region',
			peakHostUtilisation: peakHostCoreSeconds / (regionsLeft * architecture.standing.hostsPerRegion * coresPerHost),
			failedClasses: [],
			note: 'The surviving region takes all traffic; writes within the replication lag may be lost.',
		});
	}
	if (architecture.standing.database !== 'none') {
		failureCases.push({
			failure: 'lose-the-database',
			peakHostUtilisation,
			failedClasses: databaseClasses.filter((workloadClass) => mix.monthly[workloadClass] > 0),
			note: 'Classes whose useful outcome needs the database fail; file pages keep working.',
		});
	}

	// Evolution
	const queriesPerDay = architecture.standing.backgroundQueriesPerDay + work.databaseQueries / DAYS_PER_MONTH;
	const measures: Partial<Record<TransitionMeasure, Quantity>> = {
		'reading-sessions-per-month': quantity(mix.monthly.reading, 'sessions/month', 'modelled'),
		'peak-renders-per-second': quantity(peakRuns, 'renders/s', kind, peakRuns * (1 - spread), peakRuns * (1 + spread)),
	};
	if (architecture.standing.database === 'scale-to-zero') {
		measures['database-queries-per-day'] = quantity(queriesPerDay, 'random queries/day', kind);
		const hours = databaseComputeHours(archMonth, 1);
		const computes = architecture.standing.regions * architecture.standing.databaseComputesPerRegion;
		const awake = (hours / (computes * architecture.standing.databaseCu * HOURS_PER_MONTH)) * 100;
		measures['database-awake-percent'] = quantity(awake, '% of the month awake', kind);
	} else if (architecture.standing.database === 'always-on') {
		measures['database-awake-percent'] = quantity(100, '% of the month awake', 'documented');
	}
	const order = (id: ReferenceArchitectureId) => REFERENCE_ARCHITECTURE_IDS.indexOf(id);
	const criteria: EvaluatedCriterion[] = transitionsOf(architectureId).leaving.flatMap((transition) =>
		transition.criteria.map((criterion) => {
			const value = criterion.measure ? (measures[criterion.measure] ?? null) : null;
			return {
				transition: transition.id,
				to: transition.to,
				direction: order(transition.to) > order(architectureId) ? ('expands' as const) : ('simplifies' as const),
				constraint: criterion.constraint,
				signal: criterion.signal,
				range: criterion.range ?? null,
				measure: criterion.measure ?? null,
				value,
				position: value && criterion.range ? position(value.value, criterion.range) : null,
				criterionKind: criterion.kind,
			};
		}),
	);
	const offeredClasses = WORKLOAD_CLASSES.filter((workloadClass) => mix.monthly[workloadClass] > 0);
	const servingAllClasses = REFERENCE_ARCHITECTURE_IDS.filter((id) => {
		const candidate = referenceArchitecture(id);
		return offeredClasses.every((workloadClass) => classEntry(candidate, workloadClass) !== null);
	});
	const levers = (Object.keys(variant) as VariantLever[])
		.filter((lever) => variant[lever] !== undefined)
		.map((lever) => ({ lever, value: variant[lever] as number, strategy: VARIANT_LEVER_STRATEGIES[lever] }));

	return {
		ok: true,
		evaluation: {
			architecture: architectureId,
			current: architecture.current,
			demand: { classes, peakToAverage: peak, unsupported },
			flow: { flows, edgeShare },
			capacity: { resources, bottleneck },
			economics: { month, complexity: operationalComplexity(architecture), kind },
			resilience: { outcomes, spent, failureCases },
			evolution: { criteria, servingAllClasses, levers, measures },
			limits: [...EVALUATION_LIMITS],
		},
	};
}
