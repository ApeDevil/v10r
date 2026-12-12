/**
 * Reference architecture cost: the six reference architectures at the same useful workload (a
 * number of reading sessions a month), priced by the one Cost-Efficient Design engine and never
 * computed a second time. A profile's `sessionWork` becomes the counters of a walk
 * (`BuildOutputStats`), so `resourcesOfWalk` and `workloadCost` price it exactly as they price a
 * measured walk or a delivery scenario.
 *
 * What the dated price list has no price for is **counted, not priced**: standing host-hours,
 * database compute-hours (always-on, or the scale-to-zero duty cycle of `capacity-laws.ts`),
 * cache commands and inter-region transfer. Allowance shares say how much of each provider
 * allowance a month uses, and `sessionsAtAllowance` where each is reached: the order in which
 * they bind is the profile's degradation order.
 *
 * Illustrative, not a bill: no allowance or credit is subtracted from the priced lines, local
 * CPU is not platform CPU, and every profile but `v10r-hybrid` is hypothetical.
 */
import {
	awakeShare,
	computeHoursAMonth,
	HOURS_PER_MONTH,
	type ProviderAllowanceId,
	providerAllowance,
	type ReferenceArchitecture,
	type SessionWork,
	type UNPRICED_COST_UNITS,
} from '#patterns/architecture-engineering/index.ts';
import {
	type BuildOutputStats,
	type PriceList,
	pricedTotal,
	resourcesOfWalk,
	type WorkloadCostLine,
	workloadCost,
} from './workload-cost.ts';

/** Reading sessions a month the profiles are compared at: four orders of magnitude. */
export const SESSION_LEVELS: readonly number[] = [1e3, 1e4, 1e5, 1e6];

const DAYS_PER_MONTH = HOURS_PER_MONTH / 24;
const KB_PER_GB = 1e6;

/** A month of reading sessions as the counters of a walk. */
export function walkOfSessions(work: SessionWork, sessions: number): BuildOutputStats {
	return {
		file: sessions * work.fileRequests,
		function: sessions * work.invocations,
		route: 0,
		fileBytes: sessions * work.fileKb * 1e3,
		functionBytes: sessions * work.functionKb * 1e3,
		functionCpuMs: sessions * work.functionCpuMs,
	};
}

export type CountedUnit = Exclude<(typeof UNPRICED_COST_UNITS)[number], 'deviceCpu' | 'operatorHours'>;

export interface CountedLine {
	unit: CountedUnit;
	amount: number;
}

/** Database compute-hours a month: always-on computes, or the duty cycle a scale-to-zero one is awake. */
export function databaseComputeHours(architecture: ReferenceArchitecture, sessions: number): number {
	const { standing, sessionWork } = architecture;
	const computes = standing.regions * standing.databaseComputesPerRegion;
	if (standing.database === 'none' || computes === 0) return 0;
	if (standing.database === 'always-on') return computes * standing.databaseCu * HOURS_PER_MONTH;
	const perDay = standing.backgroundQueriesPerDay + (sessions * sessionWork.databaseQueries) / DAYS_PER_MONTH;
	return computes * computeHoursAMonth(awakeShare(perDay), standing.databaseCu);
}

/** What a month uses that the price list cannot price. */
export function countedLines(architecture: ReferenceArchitecture, sessions: number): CountedLine[] {
	const { standing, sessionWork } = architecture;
	return [
		{ unit: 'hostHours', amount: standing.regions * standing.hostsPerRegion * HOURS_PER_MONTH },
		{ unit: 'databaseComputeHours', amount: databaseComputeHours(architecture, sessions) },
		{ unit: 'cacheCommands', amount: sessions * sessionWork.cacheCommands },
		{ unit: 'interRegionTransferGb', amount: (sessions * sessionWork.replicationKb) / KB_PER_GB },
	];
}

/** Share (0–∞) of one allowance a month at `sessions` uses; null when the profile does not meet it. */
export function allowanceShare(
	architecture: ReferenceArchitecture,
	id: ProviderAllowanceId,
	sessions: number,
): number | null {
	if (!architecture.allowances.includes(id)) return null;
	const { amount } = providerAllowance(id);
	const work = architecture.sessionWork;
	switch (id) {
		case 'vercel-cdn-requests':
			return (sessions * (work.fileRequests + work.invocations)) / amount;
		case 'vercel-transfer':
			return (sessions * (work.fileKb + work.functionKb)) / KB_PER_GB / amount;
		case 'neon-free-compute':
			return databaseComputeHours(architecture, sessions) / amount;
		case 'upstash-free-commands':
			return (sessions * work.cacheCommands) / amount;
		default:
			// Storage, duration, credit, tokens: not driven by reading sessions in this model.
			return null;
	}
}

/** Sessions a month at which an allowance is reached: 0 if the background alone spends it, Infinity if never. */
export function sessionsAtAllowance(architecture: ReferenceArchitecture, id: ProviderAllowanceId): number | null {
	if (allowanceShare(architecture, id, 0) === null) return null;
	const share = (sessions: number) => allowanceShare(architecture, id, sessions) ?? 0;
	if (share(0) >= 1) return 0;
	const ceiling = 1e12;
	if (share(ceiling) < 1) return Number.POSITIVE_INFINITY;
	let low = 0;
	let high = ceiling;
	for (let step = 0; step < 200 && high - low > 0.5; step++) {
		const middle = (low + high) / 2;
		if (share(middle) >= 1) high = middle;
		else low = middle;
	}
	return high;
}

export interface AllowanceCrossing {
	allowance: ProviderAllowanceId;
	sessions: number;
}

/** The allowances a profile meets, in the order demand reaches them (its degradation order). */
export function degradationOrder(architecture: ReferenceArchitecture): AllowanceCrossing[] {
	return architecture.allowances
		.map((allowance) => ({ allowance, sessions: sessionsAtAllowance(architecture, allowance) }))
		.filter((entry): entry is AllowanceCrossing => entry.sessions !== null)
		.sort((a, b) => a.sessions - b.sessions);
}

export interface ArchitectureMonth {
	sessions: number;
	/** Priced by the CED engine at list price, before any allowance or credit. */
	lines: WorkloadCostLine[];
	total: number | null;
	counted: CountedLine[];
	/**
	 * `complete` when nothing was counted outside the price list; `partial` when standing hosts,
	 * database hours, cache commands or inter-region transfer were counted but not priced. A partial
	 * total is a floor and must never be compared with a complete one as if it were the whole cost.
	 */
	coverage: 'complete' | 'partial';
	/** Host CPU used ÷ host CPU standing (0 when there are no hosts). */
	hostUtilisation: number;
}

export function architectureMonth(
	architecture: ReferenceArchitecture,
	prices: PriceList,
	sessions: number,
): ArchitectureMonth {
	const lines = workloadCost(resourcesOfWalk(walkOfSessions(architecture.sessionWork, sessions)), prices);
	const hostHours = architecture.standing.regions * architecture.standing.hostsPerRegion * HOURS_PER_MONTH;
	const hostCpuHours = (sessions * architecture.sessionWork.hostCpuMs) / 3_600_000;
	const counted = countedLines(architecture, sessions);
	return {
		sessions,
		lines,
		total: pricedTotal(lines),
		counted,
		coverage: counted.every((line) => line.amount === 0) ? 'complete' : 'partial',
		hostUtilisation: hostHours > 0 ? hostCpuHours / hostHours : 0,
	};
}

export interface ArchitectureAtScale {
	id: ReferenceArchitecture['id'];
	months: ArchitectureMonth[];
	degradation: AllowanceCrossing[];
}

/** Every profile at every session level, priced by the shared engine. */
export function architecturesAtScale(
	architectures: readonly ReferenceArchitecture[],
	prices: PriceList,
	sessions: readonly number[] = SESSION_LEVELS,
): ArchitectureAtScale[] {
	return architectures.map((architecture) => ({
		id: architecture.id,
		months: sessions.map((level) => architectureMonth(architecture, prices, level)),
		degradation: degradationOrder(architecture),
	}));
}

export type SessionInput = Exclude<keyof SessionWork, 'basis' | 'note'>;

export interface SensitivityPoint {
	/** Relative change of the input: −0.3 is 30 % less. */
	delta: number;
	total: number | null;
	cdnRequestAllowanceAt: number | null;
}

/** How one session input moves the priced total and the CDN request crossing. */
export function sessionSensitivity(
	architecture: ReferenceArchitecture,
	prices: PriceList,
	sessions: number,
	input: SessionInput,
	deltas: readonly number[] = [-0.3, 0, 0.3],
): SensitivityPoint[] {
	return deltas.map((delta) => {
		const varied: ReferenceArchitecture = {
			...architecture,
			sessionWork: { ...architecture.sessionWork, [input]: architecture.sessionWork[input] * (1 + delta) },
		};
		return {
			delta,
			total: architectureMonth(varied, prices, sessions).total,
			cdnRequestAllowanceAt: sessionsAtAllowance(varied, 'vercel-cdn-requests'),
		};
	});
}
