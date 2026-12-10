/**
 * Capacity transitions: when moving from one reference architecture to another is justified,
 * what it costs, and when to move back. A transition is an edge between two alternatives, not
 * a step up a ladder; every edge has a reverse (a simplification path), and the criteria are
 * conditions on observable signals, never a user count.
 *
 * Each criterion names the constraint it answers (performance, safety, economic, capability),
 * the signal to watch, and — where one can be derived — a range with its evidence kind and the
 * derivation (`capacity-laws.ts`, `capacity-evidence.ts`, #84's measurements). A range is the
 * point where a cost step or a failure mode begins under stated assumptions, not a guarantee of
 * provider throughput and not a target. `sensitivity` says which input moves it most.
 */

import type { CapacityEvidenceKind } from './capacity-evidence.ts';
import { HOURS_PER_MONTH, providerAllowance, SCALE_TO_ZERO } from './capacity-evidence.ts';
import { awakeShare, computeHoursAMonth, queriesADayAtQuota, roundTripFloorMs } from './capacity-laws.ts';
import type { ReferenceArchitectureId } from './reference-architectures.ts';
import type { CapacityConstraint, ScalingStrategyId } from './scaling-strategies.ts';

export interface CapacityRange {
	low: number;
	high: number;
	unit: string;
}

/**
 * A quantity the scale evaluation (`#lib/scalability/scale-evaluation.ts`) computes for a demand
 * mix, in the unit of a criterion's range, so the criterion can be read against a configured
 * workload instead of only in words.
 */
export const TRANSITION_MEASURES = [
	'database-queries-per-day',
	'database-awake-percent',
	'peak-renders-per-second',
	'reading-sessions-per-month',
] as const;
export type TransitionMeasure = (typeof TRANSITION_MEASURES)[number];

export interface TransitionCriterion {
	constraint: CapacityConstraint;
	/** The observable signal, in words. */
	signal: string;
	/** The computed quantity the range is read against, when a demand mix can produce one. */
	measure?: TransitionMeasure;
	/** Where a cost step or failure mode begins, when it can be derived; absent for a yes/no capability. */
	range?: CapacityRange;
	kind: CapacityEvidenceKind;
	/** How the range was derived, or why there is none. */
	derivation: string;
	/** Which input moves the range most, and by how much. */
	sensitivity: string;
}

export interface CapacityTransition {
	id: string;
	from: ReferenceArchitectureId;
	to: ReferenceArchitectureId;
	/** Strategies the move applies. */
	strategies: ScalingStrategyId[];
	/** Any one of these, sustained, justifies considering the move. */
	criteria: TransitionCriterion[];
	/** What the move adds. */
	costs: string[];
	risks: string[];
	/** When moving back is the better answer. */
	reverseWhen: string[];
}

// Everything below is computed on call, never at module load: Studio imports this barrel in the
// browser, and a top-level computation would keep the whole catalogue in its bundle.

const neonQuota = () => providerAllowance('neon-free-compute').amount;

/** Random database queries a day that spend the Neon Free compute quota by awake time alone. */
export function neonQuotaQueriesADay(): number {
	return queriesADayAtQuota(neonQuota());
}

/** Awake share (0–1) a Free project can afford: 100 / (0.25 × 730) ≈ 0.55. */
export function neonAffordableAwakeShare(): number {
	return neonQuota() / (SCALE_TO_ZERO.minimumCu * HOURS_PER_MONTH);
}

/** Reading sessions a month at which a CDN request allowance is reached, for `requestsPerSession`. */
export function sessionsAtRequestAllowance(
	requestsPerSession: number,
	allowance: number = providerAllowance('vercel-cdn-requests').amount,
): number {
	return requestsPerSession > 0 ? allowance / requestsPerSession : Number.POSITIVE_INFINITY;
}

const round = (value: number) => Math.round(value);

/** The transitions, built on call. */
export function capacityTransitions(): CapacityTransition[] {
	const NEON_QUOTA = neonQuota();
	const MAX_DURATION_S = providerAllowance('vercel-function-duration').amount;
	return [
		{
			id: 'static-to-interactive',
			from: 'minimal-static',
			to: 'browser-interactive',
			strategies: ['remove-work'],
			criteria: [
				{
					constraint: 'capability',
					signal:
						'Readers need to compute, configure or explore something that differs per reader, and the inputs are public.',
					kind: 'documented',
					derivation:
						'A capability, not a load: decision record compute-placement (device first when data is on the device and public).',
					sensitivity: 'None: the answer is yes or no.',
				},
			],
			costs: [
				'Larger downloads (bundle budget).',
				'Device CPU, which readers pay for.',
				'A fallback for devices without the feature.',
			],
			risks: ['Main-thread jank on slow devices.', 'Bundle growth that also raises CDN requests per session.'],
			reverseWhen: ['The interaction is unused, or its download costs more readers than it serves.'],
		},
		{
			id: 'interactive-to-full-stack',
			from: 'browser-interactive',
			to: 'full-stack',
			strategies: ['decomposition'],
			criteria: [
				{
					constraint: 'safety',
					signal: 'The work needs a secret, an authorization decision or data the reader may not see.',
					kind: 'documented',
					derivation: 'Check secret.client-exposed: everything shipped to a browser can be read by its user.',
					sensitivity: 'None: a security boundary, not a quantity.',
				},
				{
					constraint: 'capability',
					signal: 'Readers share mutable data (accounts, comments, writes).',
					kind: 'documented',
					derivation: 'Shared state needs an authority outside every device.',
					sensitivity: 'None.',
				},
			],
			costs: ['A render or API call per dynamic request.', 'A database and its quota.', 'Authentication.'],
			risks: ['Public pages drift into per-request renders.'],
			reverseWhen: ['The shared data turns out to be publishable as files at build time.'],
		},
		{
			id: 'full-stack-to-hybrid',
			from: 'full-stack',
			to: 'v10r-hybrid',
			strategies: ['remove-work', 'bound-work', 'cache'],
			criteria: [
				{
					constraint: 'economic',
					signal: 'Pages that are the same for every reader are rendered per view.',
					kind: 'modelled',
					derivation:
						'CED engine: a render per view costs invocations, CPU and origin transfer that a file does not (reference-architecture-cost compares both at equal sessions).',
					sensitivity: 'Render CPU and document size; the cache hit ratio if cached instead.',
				},
				{
					constraint: 'economic',
					signal: 'Database queries spread across the day keep a scale-to-zero compute awake.',
					measure: 'database-queries-per-day',
					range: {
						low: round(queriesADayAtQuota(NEON_QUOTA, 0.25, 5, 744)),
						high: round(neonQuotaQueriesADay()),
						unit: 'random queries/day',
					},
					kind: 'modelled',
					derivation: `Duty cycle 1 − e^(−λ·${SCALE_TO_ZERO.idleMinutes} min) × ${SCALE_TO_ZERO.minimumCu} CU × hours in the month reaches ${NEON_QUOTA} CU-h (744-hour and 730-hour months).`,
					sensitivity:
						'Arrival pattern dominates: the same count in bursts keeps the compute awake far less. Query count beyond this barely matters until the compute scales above its minimum.',
				},
				{
					constraint: 'safety',
					signal: 'Crawlers or agents can reach renders; spend follows traffic nobody controls.',
					kind: 'observed',
					derivation: '#84 and the 2–5 December incident: ≈200,000 invocations an hour at the peak.',
					sensitivity: 'Instance count, which the platform chooses.',
				},
			],
			costs: ['Build time and build output.', 'Render budgets and crawlable-address rules to maintain.'],
			risks: ['Stale public content between builds.', 'Per-instance budgets multiply by an unknown instance count.'],
			reverseWhen: ['Most pages become per-reader, and the file share falls below the render share.'],
		},
		{
			id: 'hybrid-to-independently-scaled',
			from: 'v10r-hybrid',
			to: 'independently-scaled',
			strategies: ['horizontal-scaling', 'async-queue', 'decomposition', 'read-replicas'],
			criteria: [
				{
					constraint: 'economic',
					signal:
						'The database is awake most of the month anyway: a scale-to-zero plan no longer saves its idle time, and an always-on compute becomes the honest price.',
					measure: 'database-awake-percent',
					range: { low: neonAffordableAwakeShare() * 100, high: 100, unit: '% of the month awake' },
					kind: 'modelled',
					derivation: `${NEON_QUOTA} CU-h ÷ (${SCALE_TO_ZERO.minimumCu} CU × ${HOURS_PER_MONTH} h). v10r today: 59 % observed (#84), already above.`,
					sensitivity:
						'Background writes (page-view rows, telemetry, crons): batching or deferring them lowers the duty cycle without a plan change (#84 §8.1).',
				},
				{
					constraint: 'capability',
					signal: 'A unit of work must run longer than a function may.',
					range: { low: 300, high: MAX_DURATION_S, unit: 'seconds per job' },
					kind: 'documented',
					derivation: 'Vercel Pro: 300 s default, 800 s maximum duration (limitations page, 2026-12-10).',
					sensitivity: 'None below the limit; a queue and worker is also possible inside the hybrid.',
				},
				{
					constraint: 'performance',
					signal: 'Sustained request-state rendering above what render budgets admit, with demand that is legitimate.',
					measure: 'peak-renders-per-second',
					range: { low: 20, high: 90, unit: 'renders/s per core (measured)' },
					kind: 'measured',
					derivation:
						'#84: one core renders 20–90 pages a second (11–48 ms CPU) while RENDER_BUDGET admits 1 a second per instance. Raising the budget is the first move; standing hosts only when utilisation stays high all day.',
					sensitivity: 'Local CPU vs platform vCPU (±2×); render size (Atlas 459 KB).',
				},
				{
					constraint: 'economic',
					signal: 'Standing hosts cost less than serverless at the same sustained utilisation.',
					kind: 'unknown',
					derivation:
						'No host price is in the dated CED price list; the crossover cannot be priced without adding one. Counted in host-hours by reference-architecture-cost.',
					sensitivity: 'Average utilisation over the day; a fleet idle at night loses.',
				},
			],
			costs: [
				'Standing hosts and an always-on database whether or not anyone visits.',
				'A queue, workers, replicas and their monitoring.',
				'On-call for a solo operator.',
			],
			risks: ['Shared database ownership across services.', 'Operational complexity becomes the main failure source.'],
			reverseWhen: [
				'Demand falls back to small or spiky: standing capacity sits idle.',
				'Duty cycle can be brought under the affordable share by batching writes.',
			],
		},
		{
			id: 'independently-scaled-to-multi-region',
			from: 'independently-scaled',
			to: 'multi-region',
			strategies: ['regional-distribution', 'partitioning', 'orchestration'],
			criteria: [
				{
					constraint: 'safety',
					signal: 'The recovery objective for a whole-region outage is minutes, not hours.',
					kind: 'documented',
					derivation:
						'AWS Well-Architected REL13: backup and restore (hours), pilot light (tens of minutes), warm standby (minutes), active–active (near zero).',
					sensitivity: 'The objective itself; it is a business decision, not a measurement.',
				},
				{
					constraint: 'performance',
					signal:
						'Readers are far enough away that the propagation floor alone exceeds the dynamic-request latency objective.',
					range: {
						low: roundTripFloorMs(6_000),
						high: roundTripFloorMs(16_500),
						unit: 'ms round-trip floor (6,000–16,500 km)',
					},
					kind: 'theoretical',
					derivation:
						'Light in fibre ≈ 200 km/ms: 2d / 200. Static content does not count; the CDN already serves it near readers.',
					sensitivity: 'Distance and the share of requests that are dynamic and uncacheable.',
				},
				{
					constraint: 'capability',
					signal: 'Data must stay in a jurisdiction (residency).',
					kind: 'documented',
					derivation: 'A legal constraint; partitioning by region (Z-axis) answers it.',
					sensitivity: 'None.',
				},
			],
			costs: ['Standing capacity × regions.', 'Inter-region replication transfer.', 'Failover drills.'],
			risks: [
				'Lost writes within the replication lag on failover.',
				'Split-brain if writes are accepted in two regions.',
			],
			reverseWhen: ['The recovery objective relaxes to hours: one region with tested backups.'],
		},
		{
			id: 'hybrid-to-static',
			from: 'v10r-hybrid',
			to: 'minimal-static',
			strategies: ['remove-work'],
			criteria: [
				{
					constraint: 'economic',
					signal: 'Dynamic features are unused, or their quotas are spent while their readers are few.',
					kind: 'observed',
					derivation: '#84: Neon and Upstash quotas are exceeded while Web Analytics counts 10–100 events a day.',
					sensitivity: 'Which features readers actually use; unknown without usage by path (#84 §6.1).',
				},
				{
					constraint: 'economic',
					signal: 'CDN requests per session drive the first cost step.',
					measure: 'reading-sessions-per-month',
					range: {
						low: round(sessionsAtRequestAllowance(151 * 1.3)),
						high: round(sessionsAtRequestAllowance(151 * 0.7)),
						unit: 'sessions/month at the 1 M request allowance (v10r ±30 %)',
					},
					kind: 'modelled',
					derivation:
						'1,000,000 ÷ 151 requests per session ≈ 6,600 (#84). A minimal static session of ≈8 requests reaches it at ≈125,000.',
					sensitivity: 'Requests per cold load (127, mostly script chunks): the lever is bundling, not traffic.',
				},
			],
			costs: ['Losing sign-in, writes, agents and AI features.'],
			risks: ['Removing a capability someone depends on.'],
			reverseWhen: ['Readers need per-reader or shared data again.'],
		},
		{
			id: 'multi-region-to-independently-scaled',
			from: 'multi-region',
			to: 'independently-scaled',
			strategies: ['remove-work'],
			criteria: [
				{
					constraint: 'economic',
					signal: 'The second region’s standing capacity buys a recovery objective nobody needs.',
					kind: 'modelled',
					derivation:
						'Standing units double (reference-architecture-cost counts them); the benefit is only during a region outage.',
					sensitivity: 'The value of minutes vs hours of recovery.',
				},
			],
			costs: ['Longer recovery from a region outage.'],
			risks: ['Restore drills lapse once nothing forces them.'],
			reverseWhen: ['A regional outage or residency rule makes the second region necessary again.'],
		},
	];
}

/** Every transition that leaves or enters a profile. */
export function transitionsOf(id: ReferenceArchitectureId): {
	leaving: CapacityTransition[];
	entering: CapacityTransition[];
} {
	const transitions = capacityTransitions();
	return {
		leaving: transitions.filter((transition) => transition.from === id),
		entering: transitions.filter((transition) => transition.to === id),
	};
}

/** The awake share and compute hours a profile's background floor alone produces (no visitors). */
export function backgroundComputeHours(backgroundQueriesPerDay: number): { share: number; cuHours: number } {
	const share = awakeShare(backgroundQueriesPerDay);
	return { share, cuHours: computeHoursAMonth(share) };
}
