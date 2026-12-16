/** How much of a resource's period allowance is left for the rest of the period, least constrained first. */
export type ReserveLevel = 'normal' | 'economy' | 'restricted' | 'essential' | 'exhausted';

export const RESERVE_LEVELS: readonly ReserveLevel[] = ['normal', 'economy', 'restricted', 'essential', 'exhausted'];

const rank = (level: ReserveLevel) => RESERVE_LEVELS.indexOf(level);

/** One reading of a metered allowance, all times in epoch milliseconds. */
export interface ReserveReading {
	used: number;
	limit: number;
	periodStartsAt: number;
	resetsAt: number;
	observedAt: number;
}

/** What a gauge learns at one evaluation, from state already in the process. */
export interface ReserveSignal {
	reading: ReserveReading | null;
	/** The provider has refused work for this allowance and no request has succeeded since. */
	refused: boolean;
}

export interface ReservePolicy {
	/** Off: the level is `normal` and no signal is read. Turning it on is an owner decision. */
	enabled: boolean;
	/** Projected share of the allowance at reset where each level is entered. */
	enterEconomy: number;
	enterRestricted: number;
	enterEssential: number;
	/** A level is kept until the projection falls this far below where it is entered. */
	leaveMargin: number;
	/** Rising is immediate; stepping down goes one level at a time, each held at least this long. */
	holdMs: number;
	/** A reading older than this, or one whose period has reset, no longer counts. */
	staleAfterMs: number;
	/** Where the level settles while no reading counts and nothing is refused. */
	unknownLevel: ReserveLevel;
	/** The shortest span a rate is measured over. */
	minRateSpanMs: number;
	/**
	 * How long a rate measured at a level is remembered. A level is left only when the rate last
	 * seen one level down would also fit, so less work at this level cannot by itself lower it.
	 */
	rateMemoryMs: number;
}

interface RememberedRate {
	rate: number;
	at: number;
}

export interface ReserveState {
	level: ReserveLevel;
	since: number;
	anchor: ReserveReading | null;
	recentRate: number;
	rateAt: Partial<Record<ReserveLevel, RememberedRate>>;
	projectedShare: number | null;
}

export function initialReserve(policy: ReservePolicy, now: number): ReserveState {
	return { level: policy.unknownLevel, since: now, anchor: null, recentRate: 0, rateAt: {}, projectedShare: null };
}

function counts(reading: ReserveReading | null, policy: ReservePolicy, now: number): reading is ReserveReading {
	return (
		reading !== null &&
		reading.limit > 0 &&
		Number.isFinite(reading.used) &&
		now < reading.resetsAt &&
		now - reading.observedAt <= policy.staleAfterMs
	);
}

function levelForShare(share: number, policy: ReservePolicy): ReserveLevel {
	if (share >= policy.enterEssential) return 'essential';
	if (share >= policy.enterRestricted) return 'restricted';
	if (share >= policy.enterEconomy) return 'economy';
	return 'normal';
}

/**
 * The share of the allowance used by the reset if the faster of two rates holds: the average since
 * the period began and the rate over the last measured span. Early in a period, before either span
 * is long enough, the projection is the share already used.
 */
export function projectedShare(reading: ReserveReading, recentRate: number, minRateSpanMs: number): number {
	const elapsed = reading.observedAt - reading.periodStartsAt;
	const periodRate = elapsed >= minRateSpanMs ? reading.used / elapsed : 0;
	const remaining = Math.max(0, reading.resetsAt - reading.observedAt);
	return (reading.used + Math.max(periodRate, recentRate) * remaining) / reading.limit;
}

type Measured = Pick<ReserveState, 'anchor' | 'recentRate' | 'rateAt'>;

function measureRate(state: ReserveState, reading: ReserveReading, policy: ReservePolicy, now: number): Measured {
	const anchor = state.anchor;
	if (!anchor || anchor.periodStartsAt !== reading.periodStartsAt || reading.observedAt < anchor.observedAt) {
		return {
			anchor: reading,
			recentRate: 0,
			rateAt: anchor?.periodStartsAt === reading.periodStartsAt ? state.rateAt : {},
		};
	}
	const span = reading.observedAt - anchor.observedAt;
	if (span < policy.minRateSpanMs) return { anchor, recentRate: state.recentRate, rateAt: state.rateAt };
	const recentRate = Math.max(0, (reading.used - anchor.used) / span);
	return { anchor: reading, recentRate, rateAt: { ...state.rateAt, [state.level]: { rate: recentRate, at: now } } };
}

function rateBelow(level: ReserveLevel, rateAt: Measured['rateAt'], policy: ReservePolicy, now: number): number {
	if (rank(level) === 0) return 0;
	const remembered = rateAt[RESERVE_LEVELS[rank(level) - 1]];
	return remembered && now - remembered.at <= policy.rateMemoryMs ? remembered.rate : 0;
}

function settle(state: ReserveState, rising: ReserveLevel, staying: ReserveLevel, now: number, policy: ReservePolicy) {
	if (rank(rising) > rank(state.level)) return { level: rising, since: now };
	if (rank(staying) >= rank(state.level)) return { level: state.level, since: state.since };
	if (now - state.since < policy.holdMs) return { level: state.level, since: state.since };
	return { level: RESERVE_LEVELS[rank(state.level) - 1], since: now };
}

/**
 * One evaluation. A refusal is `exhausted` at once; a counting reading rises to its level at once
 * and falls one level per `holdMs` once the projection, at the faster of the current rate and the
 * one last seen a level down, is `leaveMargin` below the current level;
 * without a counting reading the level moves toward `unknownLevel` the same way.
 */
export function nextReserve(
	state: ReserveState,
	signal: ReserveSignal,
	policy: ReservePolicy,
	now: number,
): ReserveState {
	const reading = counts(signal.reading, policy, now) ? signal.reading : null;
	const rate: Measured = reading
		? measureRate(state, reading, policy, now)
		: { anchor: state.anchor, recentRate: state.recentRate, rateAt: state.rateAt };
	const share = reading ? projectedShare(reading, rate.recentRate, policy.minRateSpanMs) : null;
	const settledShare = reading
		? projectedShare(
				reading,
				Math.max(rate.recentRate, rateBelow(state.level, rate.rateAt, policy, now)),
				policy.minRateSpanMs,
			)
		: null;

	let rising: ReserveLevel;
	let staying: ReserveLevel;
	if (signal.refused || (reading && reading.used >= reading.limit)) {
		rising = 'exhausted';
		staying = 'exhausted';
	} else if (share !== null && settledShare !== null) {
		rising = levelForShare(share, policy);
		staying = levelForShare(settledShare + policy.leaveMargin, policy);
	} else {
		rising = policy.unknownLevel;
		staying = policy.unknownLevel;
	}

	return { ...settle(state, rising, staying, now, policy), ...rate, projectedShare: share };
}

export interface ReserveGauge {
	level(): ReserveLevel;
	transitions(): number;
}

export interface ReserveGaugeOptions {
	policy: ReservePolicy;
	signal: () => ReserveSignal;
	now?: () => number;
}

/** One instance's level for one allowance, evaluated on read from in-process signals only. */
export function createReserveGauge({ policy, signal, now = () => Date.now() }: ReserveGaugeOptions): ReserveGauge {
	let state: ReserveState | null = null;
	let transitions = 0;
	return {
		level() {
			if (!policy.enabled) return 'normal';
			const at = now();
			const previous = state ?? initialReserve(policy, at);
			state = nextReserve(previous, signal(), policy, at);
			if (state.level !== previous.level) transitions++;
			return state.level;
		},
		transitions: () => transitions,
	};
}
