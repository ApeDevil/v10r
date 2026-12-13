import { SITE_DAILY_TOKEN_CAP } from '#lib/server/ai/config.ts';
import { readSiteSpend } from '#lib/server/ai/index.ts';
import { describeFailure, logRepeatedFailure } from '#lib/server/errors/index.ts';
import type { CallerClass, ResourceOperation } from './resource-allowances';

/** How close the site is to a hard cap; `unknown` when the shared count cannot be read. */
export type ResourcePressure = 'normal' | 'constrained' | 'critical' | 'unknown';

type KnownPressure = Exclude<ResourcePressure, 'unknown'>;

export const RESOURCE_PRESSURES: readonly ResourcePressure[] = ['normal', 'constrained', 'critical', 'unknown'];

/**
 * Shares of the hard cap where a level is entered and, lower, where it is left again
 * (hysteresis); how long a reading stays valid; how long an unreadable count is held as
 * `unknown` before the next attempt, doubling per consecutive failure up to the maximum.
 */
export interface PressurePolicy {
	enterConstrained: number;
	leaveConstrained: number;
	enterCritical: number;
	leaveCritical: number;
	freshForMs: number;
	unreadableHoldMs: number;
	unreadableHoldMaxMs: number;
}

export const SITE_PRESSURE_POLICY: PressurePolicy = {
	enterConstrained: 0.7,
	leaveConstrained: 0.6,
	enterCritical: 0.9,
	leaveCritical: 0.85,
	freshForMs: 30_000,
	unreadableHoldMs: 30_000,
	unreadableHoldMaxMs: 300_000,
};

export function nextPressure(previous: KnownPressure, share: number, policy: PressurePolicy): KnownPressure {
	if (share >= policy.enterCritical) return 'critical';
	if (previous === 'critical' && share >= policy.leaveCritical) return 'critical';
	if (share >= policy.enterConstrained) return 'constrained';
	if (previous !== 'normal' && share >= policy.leaveConstrained) return 'constrained';
	return 'normal';
}

export interface PressureReading {
	pressure: ResourcePressure;
	/** Spent share of the hard cap, null while unknown. */
	share: number | null;
}

export interface PressureSensorOptions {
	readSpend: () => Promise<number>;
	cap: number;
	policy?: PressurePolicy;
	now?: () => number;
	random?: () => number;
}

export interface PressureSensor {
	read(): Promise<PressureReading>;
}

/**
 * One reading per instance per validity window, taken on demand by the operation that needs it:
 * concurrent callers share the read in flight, and an unreadable count is held with jittered
 * backoff, so neither a burst nor a sustained outage multiplies reads.
 */
export function createPressureSensor({
	readSpend,
	cap,
	policy = SITE_PRESSURE_POLICY,
	now = Date.now,
	random = Math.random,
}: PressureSensorOptions): PressureSensor {
	let settled: KnownPressure = 'normal';
	let current: PressureReading = { pressure: 'unknown', share: null };
	let validUntil = Number.NEGATIVE_INFINITY;
	let failures = 0;
	let pending: Promise<PressureReading> | null = null;

	async function refresh(): Promise<PressureReading> {
		try {
			const share = (await readSpend()) / cap;
			if (!Number.isFinite(share)) throw new Error('spend is not a number');
			settled = nextPressure(settled, share, policy);
			failures = 0;
			current = { pressure: settled, share };
			validUntil = now() + policy.freshForMs;
		} catch (err) {
			failures += 1;
			const hold = Math.min(policy.unreadableHoldMaxMs, policy.unreadableHoldMs * 2 ** (failures - 1));
			current = { pressure: 'unknown', share: null };
			validUntil = now() + hold * (0.5 + random() / 2);
			logRepeatedFailure(
				'entitlement:pressure',
				() => `[entitlement:pressure] spend unreadable, optional work prepared ${describeFailure(err)}`,
			);
		}
		return current;
	}

	return {
		read() {
			if (now() < validUntil) return Promise.resolve(current);
			pending ??= refresh().finally(() => {
				pending = null;
			});
			return pending;
		},
	};
}

/** Whether running out of a resource may change how an operation is served. */
export type ResourceCriticality = 'essential' | 'required' | 'optional';

/**
 * `essential` never reads pressure; `required` keeps running inside its hard caps and outage
 * allowance; `optional` is served prepared instead of live while pressure is not normal.
 */
export const OPERATION_CRITICALITY: Readonly<Record<ResourceOperation, ResourceCriticality>> = {
	'public-reading': 'essential',
	'public-render': 'essential',
	'personal-render': 'essential',
	'assistant-conversation': 'required',
	'model-inference-showcase': 'optional',
};

/** `prepared`: answered from what was made in advance, spending no metered resource. */
export type ServiceMode = 'live' | 'prepared';

const ACCOUNT_CLASSES: ReadonlySet<CallerClass> = new Set(['registered', 'entitled']);

/** Constrained keeps live optional work for accounts only; critical and unknown prepare it for everyone. */
export function serviceModeFor(
	operation: ResourceOperation,
	callerClass: CallerClass,
	pressure: ResourcePressure,
): ServiceMode {
	if (OPERATION_CRITICALITY[operation] !== 'optional') return 'live';
	if (pressure === 'normal') return 'live';
	if (pressure === 'constrained' && ACCOUNT_CLASSES.has(callerClass)) return 'live';
	return 'prepared';
}

const sitePressure = createPressureSensor({ readSpend: readSiteSpend, cap: SITE_DAILY_TOKEN_CAP });

/** The site's AI pressure: today's site-wide token spend against `SITE_DAILY_TOKEN_CAP`. */
export function readSitePressure(): Promise<PressureReading> {
	return sitePressure.read();
}
