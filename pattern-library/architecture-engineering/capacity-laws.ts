/**
 * Capacity laws: the small, established models the capacity transitions derive their ranges
 * from. Each function is pure arithmetic over stated inputs; none of them knows a provider's
 * throughput, and none returns a user count. Where a result depends on a coefficient nobody has
 * measured for v10r, the caller passes it, and the transition that uses it says so.
 *
 * - Scale-to-zero duty cycle: a compute that sleeps after `idle` minutes without a query is awake
 *   whenever a query arrived in the last `idle` minutes. For queries arriving at random (Poisson)
 *   at rate λ a minute, the awake share is 1 − e^(−λ·idle). Evenly spread traffic is the worst
 *   case for a quota counted in awake time; bursty traffic of the same count sleeps more.
 * - Little's law (L = λW): requests in flight = arrival rate × time each spends in the system.
 * - Utilisation: cores needed = arrival rate × CPU seconds per request / target utilisation.
 * - Universal Scalability Law (Gunther): relative capacity C(N) = N / (1 + σ(N−1) + κN(N−1)),
 *   with contention σ and coherence κ fitted from measurements; with κ > 0 it peaks and falls.
 * - Propagation floor: light in fibre covers about 200 km a millisecond, so a round trip over a
 *   distance d takes at least 2d / 200 ms before any processing or queueing.
 */
import { HOURS_PER_MONTH, SCALE_TO_ZERO } from './capacity-evidence.ts';

const MINUTES_PER_DAY = 1440;

/** Share of time (0–1) a scale-to-zero compute is awake for `perDay` random queries a day. */
export function awakeShare(perDay: number, idleMinutes: number = SCALE_TO_ZERO.idleMinutes): number {
	if (!(perDay > 0) || !(idleMinutes > 0)) return 0;
	return 1 - Math.exp(-(perDay / MINUTES_PER_DAY) * idleMinutes);
}

/** Compute hours a month at the minimum size, for an awake share. */
export function computeHoursAMonth(
	share: number,
	minimumCu: number = SCALE_TO_ZERO.minimumCu,
	hours: number = HOURS_PER_MONTH,
): number {
	return Math.min(1, Math.max(0, share)) * minimumCu * hours;
}

/**
 * Random queries a day at which a compute quota is spent by awake time alone (the inverse of
 * `awakeShare` ∘ `computeHoursAMonth`). Infinity when even an always-awake compute fits the quota.
 */
export function queriesADayAtQuota(
	quotaCuHours: number,
	minimumCu: number = SCALE_TO_ZERO.minimumCu,
	idleMinutes: number = SCALE_TO_ZERO.idleMinutes,
	hours: number = HOURS_PER_MONTH,
): number {
	const share = quotaCuHours / (minimumCu * hours);
	if (share >= 1) return Number.POSITIVE_INFINITY;
	if (share <= 0) return 0;
	return (-Math.log(1 - share) / idleMinutes) * MINUTES_PER_DAY;
}

/** Random queries a day that produce an observed awake share (to back out a background floor). */
export function queriesADayForShare(share: number, idleMinutes: number = SCALE_TO_ZERO.idleMinutes): number {
	if (share <= 0) return 0;
	if (share >= 1) return Number.POSITIVE_INFINITY;
	return (-Math.log(1 - share) / idleMinutes) * MINUTES_PER_DAY;
}

/** Little's law: requests in flight for an arrival rate (per second) and a time in system (ms). */
export function inFlight(perSecond: number, latencyMs: number): number {
	return Math.max(0, perSecond) * (Math.max(0, latencyMs) / 1000);
}

/** Cores needed to serve `perSecond` requests of `cpuMs` each at a target utilisation (0–1). */
export function coresNeeded(perSecond: number, cpuMs: number, targetUtilisation: number): number {
	if (!(targetUtilisation > 0) || targetUtilisation > 1) throw new Error('targetUtilisation must be in (0, 1]');
	return (Math.max(0, perSecond) * Math.max(0, cpuMs)) / 1000 / targetUtilisation;
}

/** Universal Scalability Law: capacity of N units relative to one, for contention σ and coherence κ. */
export function relativeCapacity(units: number, contention: number, coherence: number): number {
	if (!(units >= 1)) return 0;
	return units / (1 + contention * (units - 1) + coherence * units * (units - 1));
}

/** The unit count at which the Universal Scalability Law peaks: √((1 − σ) / κ); Infinity when κ = 0. */
export function peakUnits(contention: number, coherence: number): number {
	if (!(coherence > 0)) return Number.POSITIVE_INFINITY;
	return Math.sqrt(Math.max(0, 1 - contention) / coherence);
}

/** Kilometres light covers in fibre in one millisecond (refractive index ≈ 1.5). */
export const FIBRE_KM_PER_MS = 200;

/** The least round-trip time over a great-circle distance, before routing, processing or queueing. */
export function roundTripFloorMs(distanceKm: number): number {
	return (2 * Math.max(0, distanceKm)) / FIBRE_KM_PER_MS;
}
