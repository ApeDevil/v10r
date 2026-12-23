import adoptionRules from './supply-adoption-rules.json';

type Interval = readonly [low: number, high: number];
export type Estimate = number | Interval | null;

export const ADOPTION_DECISIONS = [
	'discovery',
	'code',
	'data',
	'initialization',
	'suspension',
	'memory',
	'storage',
] as const;
export type AdoptionDecision = (typeof ADOPTION_DECISIONS)[number];

interface AdoptionChoices {
	discovery: 'declared-ahead' | 'after-loading';
	code: 'startup' | 'on-demand';
	data: 'startup' | 'on-demand';
	initialization: 'startup' | 'first-use';
	suspension: 'keeps-working' | 'stops';
	memory: 'kept' | 'disposed';
	storage: 'as-is' | 'save-edits' | 'cache-ahead';
}

export interface SupplyGroup {
	name: string;
	units: number;
	usageProbability: Estimate;
	codeKb: Estimate;
	sharedKb: Estimate;
	sharedAtStartup: boolean | null;
	firstUseRoundTrips: Estimate;
	repeatUses: Estimate;
	activationOverheadMs: Estimate;
	initializationMs: Estimate;
	hiddenWorkMsPerMinute: Estimate;
	mustWorkWhileHidden: boolean | null;
	memoryMb: Estimate;
	dataKb: Estimate;
	dataRoundTrips: Estimate;
	editsSurvive: boolean | null;
	visibleBeforeCode: boolean | null;
	failureCanRetry: boolean | null;
	closeStopsWork: boolean | null;
	offline: 'not-needed' | 'needed' | 'cached-ahead' | null;
	regressions: readonly string[];
	today: Omit<AdoptionChoices, 'discovery' | 'storage'>;
}

export interface SupplyConditions {
	roundTripMs: number;
	downloadKbps: number;
	cpuSlowdown: number;
	returnVisitShare: Estimate;
	firstUseBudgetMs: number | null;
	memoryBudgetMb: number | null;
}

export type AdoptionOutcome = 'leave-unchanged' | 'adopt' | 'measure-first';
export type AdoptionRuleId = keyof typeof adoptionRules.rules;

export interface AdoptionAdvice<D extends AdoptionDecision = AdoptionDecision> {
	decision: D;
	outcome: AdoptionOutcome;
	choice: AdoptionChoices[D];
	rule: AdoptionRuleId;
	measure: readonly string[];
	fixFirst: readonly string[];
	obligations: readonly string[];
}

export interface GroupAdvice {
	name: string;
	waitRatio: Interval;
	firstUsePenaltyMs: Interval;
	advice: { [D in AdoptionDecision]: AdoptionAdvice<D> };
}

export type SupplyStrategy = 'eager' | 'lazy' | 'adaptive' | 'hybrid';

export interface StrategyEstimate {
	startupKb: Interval;
	sessionKb: Interval;
	startupWaitMs: Interval;
	firstUseWaitMs: Interval;
	sessionWaitMs: Interval;
	rebuildMs: Interval;
	hiddenWorkMsPerMinute: Interval;
}

export interface PortfolioAdvice {
	groups: readonly GroupAdvice[];
	overall: Record<AdoptionDecision, AdoptionOutcome | 'partial-adoption'>;
	strategies: Record<SupplyStrategy, StrategyEstimate | null>;
	outsideEvidence: readonly string[];
}

const LIMITS = adoptionRules.limits;
const EVIDENCE_RANGE = adoptionRules.evidenceRange;
const ANY_AMOUNT: Interval = [0, Number.POSITIVE_INFINITY];
const ANY_SHARE: Interval = [0, 1];
const [OVERHEAD_LOW, OVERHEAD_HIGH] = LIMITS.unmeasuredActivationOverhead.value;
const UNMEASURED_OVERHEAD: Interval = [OVERHEAD_LOW, OVERHEAD_HIGH];

function interval(estimate: Estimate, whenMissing: Interval = ANY_AMOUNT): Interval {
	if (estimate === null) return whenMissing;
	return typeof estimate === 'number' ? [estimate, estimate] : estimate;
}

function times(...factors: number[]): number {
	return factors.includes(0) ? 0 : factors.reduce((product, factor) => product * factor, 1);
}

function overCorners<K extends string>(
	inputs: Record<K, Interval>,
	compute: (corner: Record<K, number>) => number,
): Interval {
	let corners = [{}] as Partial<Record<K, number>>[];
	for (const [key, [low, high]] of Object.entries(inputs) as [K, Interval][])
		corners = corners.flatMap((corner) =>
			(low === high ? [low] : [low, high]).map((value) => ({ ...corner, [key]: value })),
		);
	const values = corners.map((corner) => compute(corner as Record<K, number>)).filter((value) => !Number.isNaN(value));
	return [Math.min(...values), Math.max(...values)];
}

export function transferMsPerKb(conditions: SupplyConditions): number {
	return 8000 / conditions.downloadKbps;
}

function evaluationMsPerKb(conditions: SupplyConditions): number {
	return LIMITS.evaluationMsPerKb.value * conditions.cpuSlowdown;
}

export function waitRatio(savedMs: number, addedMs: number): number {
	if (Math.abs(savedMs - addedMs) <= LIMITS.smallestWaitDifference.value) return 1;
	return savedMs / addedMs;
}

function sharedInterval(group: SupplyGroup): Interval {
	if (group.sharedAtStartup === true) return [0, 0];
	const [low, high] = interval(group.sharedKb);
	return group.sharedAtStartup === null ? [0, high] : [low, high];
}

function codeInputs(group: SupplyGroup, conditions: SupplyConditions) {
	return {
		usage: interval(group.usageProbability, ANY_SHARE),
		code: interval(group.codeKb),
		shared: sharedInterval(group),
		trips: interval(group.firstUseRoundTrips),
		repeats: interval(group.repeatUses),
		overhead: interval(group.activationOverheadMs, UNMEASURED_OVERHEAD),
		returning: interval(conditions.returnVisitShare, ANY_SHARE),
	};
}

function codeWaitRatio(group: SupplyGroup, conditions: SupplyConditions): Interval {
	return overCorners(codeInputs(group, conditions), ({ usage, code, shared, trips, repeats, overhead, returning }) => {
		const unusedShared = (1 - usage) ** group.units;
		const unusedKb = times(group.units, 1 - usage, code) + times(unusedShared, shared);
		const perKb = (1 - returning) * transferMsPerKb(conditions) + evaluationMsPerKb(conditions);
		const firstUseTrips = times(group.units, usage, trips) + (shared > 0 ? 1 - unusedShared : 0);
		const added =
			times(1 - returning, firstUseTrips, conditions.roundTripMs) +
			times(group.units, usage, 1 + repeats, overhead, conditions.cpuSlowdown);
		return waitRatio(times(unusedKb, perKb), added);
	});
}

export function firstUsePenaltyMs(group: SupplyGroup, conditions: SupplyConditions): Interval {
	const { code, shared, trips, overhead } = codeInputs(group, conditions);
	return overCorners({ code, shared, trips, overhead }, (corner) => {
		const perKb = transferMsPerKb(conditions) + evaluationMsPerKb(conditions);
		return (
			times(corner.trips + (corner.shared > 0 ? 1 : 0), conditions.roundTripMs) +
			times(corner.code + corner.shared, perKb) +
			times(corner.overhead, conditions.cpuSlowdown)
		);
	});
}

function unsettled(source: object, fields: readonly string[]): string[] {
	const values = source as Record<string, unknown>;
	const missing = fields.filter((field) => values[field] === null);
	return missing.length > 0 ? missing : fields.filter((field) => Array.isArray(values[field]));
}

function advise<D extends AdoptionDecision>(
	decision: D,
	outcome: AdoptionOutcome,
	choice: AdoptionChoices[D],
	rule: AdoptionRuleId,
	details: { measure?: readonly string[]; fixFirst?: readonly string[] } = {},
): AdoptionAdvice<D> {
	const byChoice: Record<string, readonly string[]> = adoptionRules.obligations[decision];
	return {
		decision,
		outcome,
		choice,
		rule,
		measure: details.measure ?? [],
		fixFirst: details.fixFirst ?? [],
		obligations: outcome === 'adopt' ? (byChoice[choice] ?? []) : [],
	};
}

function adviseDiscovery(group: SupplyGroup): AdoptionAdvice<'discovery'> {
	if (group.visibleBeforeCode === null)
		return advise('discovery', 'measure-first', 'declared-ahead', 'discovery-unknown', {
			measure: ['visibleBeforeCode'],
		});
	return group.visibleBeforeCode
		? advise('discovery', 'leave-unchanged', 'declared-ahead', 'discovery-visible')
		: advise('discovery', 'adopt', 'declared-ahead', 'discovery-hidden');
}

const CODE_ESTIMATES = [
	'usageProbability',
	'codeKb',
	'sharedKb',
	'sharedAtStartup',
	'firstUseRoundTrips',
	'repeatUses',
	'activationOverheadMs',
];

function unsettledGates(group: SupplyGroup): { failed: string[]; unknown: string[] } {
	const gates: Record<string, boolean | null> = {
		editsSurvive: group.editsSurvive,
		visibleBeforeCode: group.visibleBeforeCode,
		failureCanRetry: group.failureCanRetry,
		closeStopsWork: group.closeStopsWork,
		offline: group.offline === null ? null : group.offline !== 'needed',
	};
	const named = (state: boolean | null) => Object.keys(gates).filter((gate) => gates[gate] === state);
	return { failed: named(false), unknown: named(null) };
}

function adviseCode(
	group: SupplyGroup,
	conditions: SupplyConditions,
	ratio: Interval,
	outsideEvidence: readonly string[],
): AdoptionAdvice<'code'> {
	const today = group.today.code;
	const leave = (rule: AdoptionRuleId, fixFirst: readonly string[] = []) =>
		advise('code', 'leave-unchanged', today, rule, { fixFirst });
	const measure = (measures: readonly string[], rule: AdoptionRuleId = 'code-undecided') =>
		advise('code', 'measure-first', today, rule, { measure: measures });
	const estimates = [...unsettled(group, CODE_ESTIMATES), ...unsettled(conditions, ['returnVisitShare'])];
	const [ratioLow, ratioHigh] = ratio;
	const startupWins = LIMITS.startupWinsUpTo.value;
	const onDemandWins = LIMITS.onDemandWinsFrom.value;

	if (ratioHigh <= startupWins) {
		if (today === 'startup') return leave('code-startup-cheaper');
		return outsideEvidence.length > 0
			? measure(outsideEvidence, 'code-outside-evidence')
			: advise('code', 'adopt', 'startup', 'code-startup-cheaper');
	}
	const penalty = firstUsePenaltyMs(group, conditions);
	const startupSaving = overCorners(
		{ code: interval(group.codeKb), shared: sharedInterval(group) },
		({ code, shared }) => group.units * code + shared,
	);
	if (today === 'startup') {
		if (startupSaving[1] < LIMITS.smallestStartupSaving.value) return leave('code-saving-too-small');
		if (ratioHigh < onDemandWins) return leave('code-near-tie');
		if (group.regressions.length > 0) return leave('code-own-run-regressed', group.regressions);
	} else if (ratioLow > startupWins && ratioLow < onDemandWins) return leave('code-near-tie');
	if (ratioLow < onDemandWins) return measure(estimates);
	if (startupSaving[0] < LIMITS.smallestStartupSaving.value && today === 'startup')
		return measure(unsettled(group, ['codeKb', 'sharedKb', 'sharedAtStartup']));
	const gates = unsettledGates(group);
	if (today === 'on-demand') return leave('code-on-demand-cheaper', gates.failed);
	if (conditions.firstUseBudgetMs === null) return measure(['firstUseBudgetMs']);
	if (penalty[0] > conditions.firstUseBudgetMs) return leave('code-over-budget');
	if (penalty[1] > conditions.firstUseBudgetMs) return measure(unsettled(group, CODE_ESTIMATES));
	if (gates.failed.length > 0) return leave('code-gate-unmet', gates.failed);
	if (gates.unknown.length > 0) return measure(gates.unknown);
	if (outsideEvidence.length > 0) return measure(outsideEvidence, 'code-outside-evidence');
	return advise('code', 'adopt', 'on-demand', 'code-on-demand-cheaper');
}

function adviseData(group: SupplyGroup, conditions: SupplyConditions): AdoptionAdvice<'data'> {
	const today = group.today.data;
	const [, largest] = interval(group.dataKb);
	if (largest === 0) return advise('data', 'leave-unchanged', today, 'data-none');
	const ratio = overCorners(
		{
			usage: interval(group.usageProbability, ANY_SHARE),
			data: interval(group.dataKb),
			trips: interval(group.dataRoundTrips),
		},
		({ usage, data, trips }) =>
			waitRatio(times(1 - usage, data, transferMsPerKb(conditions)), times(usage, trips, conditions.roundTripMs)),
	);
	if (today === 'startup' && largest * group.units < LIMITS.smallestStartupSaving.value)
		return advise('data', 'leave-unchanged', today, 'data-saving-too-small');
	if (today === 'startup' && ratio[1] <= LIMITS.startupWinsUpTo.value)
		return advise('data', 'leave-unchanged', today, 'data-startup-cheaper');
	if (today === 'on-demand' && ratio[0] > LIMITS.startupWinsUpTo.value)
		return advise('data', 'leave-unchanged', today, 'data-startup-not-cheaper');
	return advise('data', 'measure-first', today, 'data-never-measured', {
		measure: [
			...unsettled(group, ['usageProbability', 'dataKb', 'dataRoundTrips']),
			'dataLatency',
			'serverWorkPerRequest',
		],
	});
}

function adviseInitialization(group: SupplyGroup, conditions: SupplyConditions): AdoptionAdvice<'initialization'> {
	const today = group.today.initialization;
	const cost = interval(group.initializationMs);
	if (today === 'first-use') {
		return advise('initialization', 'leave-unchanged', today, 'initialization-already-first-use');
	}
	const wasted = overCorners({ usage: interval(group.usageProbability, ANY_SHARE), cost }, (corner) =>
		times(group.units, 1 - corner.usage, corner.cost, conditions.cpuSlowdown),
	);
	if (wasted[1] < LIMITS.longTask.value)
		return advise('initialization', 'leave-unchanged', today, 'initialization-startup-harmless');
	if (wasted[0] < LIMITS.longTask.value)
		return advise('initialization', 'measure-first', today, 'initialization-undecided', {
			measure: unsettled(group, ['usageProbability', 'initializationMs']),
		});
	if (conditions.firstUseBudgetMs === null)
		return advise('initialization', 'measure-first', today, 'initialization-undecided', {
			measure: ['firstUseBudgetMs'],
		});
	if (cost[1] * conditions.cpuSlowdown > conditions.firstUseBudgetMs)
		return advise('initialization', 'measure-first', today, 'initialization-over-budget', {
			measure: ['initializationMs'],
		});
	return advise('initialization', 'adopt', 'first-use', 'initialization-wasted-at-startup');
}

function adviseSuspension(group: SupplyGroup): AdoptionAdvice<'suspension'> {
	const today = group.today.suspension;
	if (today === 'stops') return advise('suspension', 'leave-unchanged', today, 'suspension-already-stops');
	const work = interval(group.hiddenWorkMsPerMinute);
	if (work[1] <= LIMITS.hiddenWorkNoise.value)
		return advise('suspension', 'leave-unchanged', today, 'suspension-nothing-to-stop');
	if (group.mustWorkWhileHidden === true) return advise('suspension', 'leave-unchanged', today, 'suspension-must-work');
	if (work[0] <= LIMITS.hiddenWorkNoise.value || group.mustWorkWhileHidden === null)
		return advise('suspension', 'measure-first', today, 'suspension-undecided', {
			measure: unsettled(group, ['hiddenWorkMsPerMinute', 'mustWorkWhileHidden']),
		});
	return advise('suspension', 'adopt', 'stops', 'suspension-stops-idle-work');
}

function rebuildMs(group: SupplyGroup, conditions: SupplyConditions): Interval {
	return overCorners(
		{
			usage: interval(group.usageProbability, ANY_SHARE),
			repeats: interval(group.repeatUses),
			cost: interval(group.initializationMs),
		},
		({ usage, repeats, cost }) => times(group.units, usage, repeats, cost, conditions.cpuSlowdown),
	);
}

function adviseMemory(group: SupplyGroup, conditions: SupplyConditions): AdoptionAdvice<'memory'> {
	const today = group.today.memory;
	const leave = (rule: AdoptionRuleId, fixFirst: readonly string[] = []) =>
		advise('memory', 'leave-unchanged', today, rule, { fixFirst });
	const rebuild = rebuildMs(group, conditions);
	const held = interval(group.memoryMb).map((perUnit) => times(perUnit, group.units));
	const rebuildEstimates = unsettled(group, ['usageProbability', 'repeatUses', 'initializationMs']);
	const memoryEstimates = [...unsettled(group, ['memoryMb']), ...unsettled(conditions, ['memoryBudgetMb'])];
	const fits = conditions.memoryBudgetMb !== null && held[1] <= conditions.memoryBudgetMb;
	const exceeds = conditions.memoryBudgetMb !== null && held[0] > conditions.memoryBudgetMb;
	const undecided = (measure: readonly string[]) =>
		advise('memory', 'measure-first', today, 'memory-undecided', { measure });
	const rebuildHurts = rebuild[0] >= LIMITS.rebuildLoss.value;
	const rebuildIsCheap = rebuild[1] < LIMITS.rebuildLoss.value;

	if (today === 'disposed') {
		if (rebuildIsCheap || exceeds) return leave('memory-already-disposed');
		if (!rebuildHurts) return undecided(rebuildEstimates);
		return fits ? advise('memory', 'adopt', 'kept', 'memory-rebuild-costs-more') : undecided(memoryEstimates);
	}
	if (fits) return leave('memory-within-budget');
	if (group.editsSurvive === false) return leave('memory-edits-at-risk', ['editsSurvive']);
	if (rebuildHurts && !exceeds) return leave('memory-rebuild-costs-more');
	if (!exceeds) return undecided(memoryEstimates);
	if (group.editsSurvive === null) return undecided(['editsSurvive']);
	if (rebuildIsCheap) return advise('memory', 'adopt', 'disposed', 'memory-over-budget');
	return undecided(rebuildEstimates.length > 0 ? rebuildEstimates : ['memoryMb', 'initializationMs']);
}

function adviseStorage(group: SupplyGroup): AdoptionAdvice<'storage'> {
	if (group.editsSurvive === false) return advise('storage', 'adopt', 'save-edits', 'storage-save-edits');
	if (group.offline === 'needed' && group.today.code === 'on-demand')
		return advise('storage', 'adopt', 'cache-ahead', 'storage-cache-ahead');
	const unknown = unsettled(group, group.today.code === 'on-demand' ? ['editsSurvive', 'offline'] : ['editsSurvive']);
	return unknown.length > 0
		? advise('storage', 'measure-first', 'as-is', 'storage-undecided', { measure: unknown })
		: advise('storage', 'leave-unchanged', 'as-is', 'storage-as-is');
}

function outsideMeasuredRange(groups: readonly SupplyGroup[], conditions: SupplyConditions): string[] {
	const outside = (estimate: Estimate, [low, high]: readonly number[]) =>
		estimate !== null && (interval(estimate)[0] < low || interval(estimate)[1] > high);
	const checks: Record<string, boolean> = {
		roundTripMs: outside(conditions.roundTripMs, EVIDENCE_RANGE.roundTripMs),
		downloadKbps: outside(conditions.downloadKbps, EVIDENCE_RANGE.downloadKbps),
		cpuSlowdown: outside(conditions.cpuSlowdown, EVIDENCE_RANGE.cpuSlowdown),
		codeKb: groups.some((group) => outside(group.codeKb, EVIDENCE_RANGE.codeKb)),
		totalUnits: outside(
			groups.reduce((sum, group) => sum + group.units, 0),
			EVIDENCE_RANGE.totalUnits,
		),
	};
	return Object.keys(checks).filter((name) => checks[name]);
}

function sumIntervals(intervals: readonly Interval[]): Interval {
	return [intervals.reduce((sum, [low]) => sum + low, 0), intervals.reduce((sum, [, high]) => sum + high, 0)];
}

function estimateStrategy(
	groups: readonly SupplyGroup[],
	conditions: SupplyConditions,
	atStartup: (group: SupplyGroup) => boolean,
	stopsWhenHidden: boolean,
): StrategyEstimate {
	const perKb = transferMsPerKb(conditions) + evaluationMsPerKb(conditions);
	const total = (measure: (group: SupplyGroup, startup: boolean) => Interval) =>
		sumIntervals(groups.map((group) => measure(group, atStartup(group))));
	const transferred = (group: SupplyGroup, startup: boolean) => {
		const { usage, code, shared } = codeInputs(group, conditions);
		return overCorners({ usage, code, shared }, (corner) =>
			startup
				? times(group.units, corner.code) + corner.shared
				: times(group.units, corner.usage, corner.code) + times(1 - (1 - corner.usage) ** group.units, corner.shared),
		);
	};
	const startupKb = total((group, startup) => (startup ? transferred(group, true) : [0, 0]));
	const mixed = groups.some(atStartup) && !groups.every(atStartup);
	const startupWaitMs: Interval = [startupKb[0] * perKb, startupKb[1] * perKb + (mixed ? conditions.roundTripMs : 0)];
	const firstUseWaitMs = total((group, startup) => {
		if (startup) return [0, 0];
		const { usage, code, shared, trips, repeats, overhead } = codeInputs(group, conditions);
		return overCorners({ usage, code, shared, trips, repeats, overhead }, (corner) => {
			const sharedUse = 1 - (1 - corner.usage) ** group.units;
			return (
				times(group.units, corner.usage, corner.trips, conditions.roundTripMs) +
				times(group.units, corner.usage, corner.code, perKb) +
				(corner.shared > 0 ? sharedUse * (conditions.roundTripMs + corner.shared * perKb) : 0) +
				times(group.units, corner.usage, 1 + corner.repeats, corner.overhead, conditions.cpuSlowdown)
			);
		});
	});
	const rebuild = stopsWhenHidden ? total((group) => [0, rebuildMs(group, conditions)[1]]) : ([0, 0] as const);
	return {
		startupKb,
		sessionKb: total(transferred),
		startupWaitMs,
		firstUseWaitMs,
		sessionWaitMs: sumIntervals([startupWaitMs, firstUseWaitMs, rebuild]),
		rebuildMs: rebuild,
		hiddenWorkMsPerMinute: stopsWhenHidden
			? [0, 0]
			: total((group) =>
					overCorners(
						{
							usage: interval(group.usageProbability, ANY_SHARE),
							work: interval(group.hiddenWorkMsPerMinute),
						},
						({ usage, work }) => times(group.units, usage, work),
					),
				),
	};
}

function isCommon(group: SupplyGroup): boolean {
	const [low, high] = interval(group.usageProbability, ANY_SHARE);
	return (low + high) / 2 >= 0.5;
}

const GROUP_ESTIMATES = [
	'usageProbability',
	'codeKb',
	'sharedKb',
	'firstUseRoundTrips',
	'repeatUses',
	'activationOverheadMs',
	'initializationMs',
	'hiddenWorkMsPerMinute',
	'memoryMb',
	'dataKb',
	'dataRoundTrips',
] as const;

function assertPossible(groups: readonly SupplyGroup[], conditions: SupplyConditions): void {
	const demand = (possible: boolean, name: string) => {
		if (!possible) throw new RangeError(`impossible supply input: ${name}`);
	};
	const possibleEstimate = (estimate: Estimate, highest = Number.POSITIVE_INFINITY) => {
		const [low, high] = interval(estimate);
		return low >= 0 && low <= high && (estimate === null || (Number.isFinite(high) && high <= highest));
	};
	demand(groups.length > 0, 'groups');
	for (const group of groups) {
		demand(Number.isInteger(group.units) && group.units > 0, 'units');
		demand(possibleEstimate(group.usageProbability, 1), 'usageProbability');
		for (const name of GROUP_ESTIMATES) demand(possibleEstimate(group[name]), name);
	}
	for (const name of ['downloadKbps', 'cpuSlowdown'] as const)
		demand(Number.isFinite(conditions[name]) && conditions[name] > 0, name);
	demand(possibleEstimate(conditions.roundTripMs), 'roundTripMs');
	demand(possibleEstimate(conditions.returnVisitShare, 1), 'returnVisitShare');
	demand(possibleEstimate(conditions.firstUseBudgetMs), 'firstUseBudgetMs');
	demand(possibleEstimate(conditions.memoryBudgetMb), 'memoryBudgetMb');
}

export function adviseAdoption(groups: readonly SupplyGroup[], conditions: SupplyConditions): PortfolioAdvice {
	assertPossible(groups, conditions);
	const outsideEvidence = outsideMeasuredRange(groups, conditions);
	const advised = groups.map((group): GroupAdvice => {
		const ratio = codeWaitRatio(group, conditions);
		return {
			name: group.name,
			waitRatio: ratio,
			firstUsePenaltyMs: firstUsePenaltyMs(group, conditions),
			advice: {
				discovery: adviseDiscovery(group),
				code: adviseCode(group, conditions, ratio, outsideEvidence),
				data: adviseData(group, conditions),
				initialization: adviseInitialization(group, conditions),
				suspension: adviseSuspension(group),
				memory: adviseMemory(group, conditions),
				storage: adviseStorage(group),
			},
		};
	});
	const overall = Object.fromEntries(
		ADOPTION_DECISIONS.map((decision) => {
			const outcomes = advised.map((group) => group.advice[decision].outcome);
			if (outcomes.every((outcome) => outcome === 'adopt')) return [decision, 'adopt'];
			if (outcomes.includes('adopt')) return [decision, 'partial-adoption'];
			return [decision, outcomes.includes('measure-first') ? 'measure-first' : 'leave-unchanged'];
		}),
	) as PortfolioAdvice['overall'];
	const usageKnown = groups.every((group) => group.usageProbability !== null);
	return {
		groups: advised,
		overall,
		strategies: {
			eager: estimateStrategy(groups, conditions, () => true, false),
			lazy: estimateStrategy(groups, conditions, () => false, false),
			adaptive: estimateStrategy(groups, conditions, () => false, true),
			hybrid: usageKnown ? estimateStrategy(groups, conditions, isCommon, false) : null,
		},
		outsideEvidence,
	};
}
