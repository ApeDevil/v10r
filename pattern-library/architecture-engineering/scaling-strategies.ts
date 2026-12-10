/**
 * Scaling strategies: the established ways to give a system more useful capacity, each with
 * what triggers it, what it costs, what it risks, when it is the wrong answer, what to try
 * instead and how to undo it. Ordered from the cheapest to reverse to the dearest: removing work
 * comes first because every later strategy multiplies whatever work is left.
 *
 * Vocabulary is the field's own: the AKF scale cube's three axes (X = clone, Y = split by
 * function, Z = split by data), Google SRE's load shedding and graceful degradation, AWS
 * Well-Architected's recovery strategies, Fowler's MonolithFirst and Strangler Fig. Sources:
 * `docs/blueprint/architecture-engineering/reference-architectures.md`.
 *
 * Patterns are registry ids (checked by the tests): a strategy says *when*; the pattern says *how*.
 */
import type { CapacityEvidenceKind } from './capacity-evidence.ts';

export const SCALING_STRATEGY_IDS = [
	'remove-work',
	'bound-work',
	'cache',
	'vertical-scaling',
	'horizontal-scaling',
	'autoscaling',
	'async-queue',
	'decomposition',
	'read-replicas',
	'partitioning',
	'regional-distribution',
	'orchestration',
] as const;
export type ScalingStrategyId = (typeof SCALING_STRATEGY_IDS)[number];

/** The constraint a strategy or a transition answers. Kept apart: one never stands in for another. */
export const CAPACITY_CONSTRAINTS = ['performance', 'safety', 'economic', 'capability'] as const;
export type CapacityConstraint = (typeof CAPACITY_CONSTRAINTS)[number];

export interface ScalingStrategy {
	id: ScalingStrategyId;
	title: string;
	/** The established name in the literature, where one exists. */
	knownAs: string;
	/** What it does to the system, in one sentence. */
	mechanism: string;
	answers: CapacityConstraint[];
	/** Observable conditions that make it worth considering. */
	triggers: string[];
	/** What it adds: resources, money, people's time. */
	costs: string[];
	risks: string[];
	/** Situations where it does not help or makes things worse. */
	counterexamples: string[];
	/** Strategies to try first or instead. */
	alternatives: ScalingStrategyId[];
	/** How to undo it when the trigger goes away. */
	reverse: string;
	patterns: string[];
	/** Where the claim that it helps comes from. */
	basis: CapacityEvidenceKind;
}

export const SCALING_STRATEGIES: readonly ScalingStrategy[] = [
	{
		id: 'remove-work',
		title: 'Remove work',
		knownAs: 'Static generation, precomputation, eliminating work (Cost-Efficient Design rule 1)',
		mechanism:
			'Answer a request with a file written at build time, or not at all, instead of computing it per request.',
		answers: ['economic', 'performance', 'safety'],
		triggers: [
			'The same response is computed for many readers (content does not depend on the reader).',
			'A render per view shows up as the largest line of a workload cost.',
			'Crawlers can reach an address space larger than the content.',
		],
		costs: ['Build time and build storage grow with the number of pages.', 'Content changes wait for a build.'],
		risks: ['Stale content between builds.', 'Large build outputs (#84: 5,745 static files, 192 s build).'],
		counterexamples: [
			'Per-reader or per-request data (an account page, a search result for any query).',
			'Content that changes faster than a build can run.',
		],
		alternatives: ['cache', 'bound-work'],
		reverse: 'Declare the page dynamic again; the render path still exists.',
		patterns: ['static-delivery', 'cost-efficient-design', 'bounded-address-space'],
		basis: 'measured',
	},
	{
		id: 'bound-work',
		title: 'Bound and shed work',
		knownAs: 'Load shedding, admission control, graceful degradation (Google SRE, Handling Overload)',
		mechanism: 'Admit a declared amount of expensive work per window and refuse or degrade the rest cheaply.',
		answers: ['safety', 'economic'],
		triggers: [
			'Demand is not under your control (crawlers, agents, abuse).',
			'An unbounded path can turn traffic into spend with no hard stop.',
		],
		costs: ['Each refusal is still an invocation (#84: 1.6–2.9 ms CPU, about $0.7–0.9 per million).'],
		risks: [
			'A per-instance bound multiplies by an instance count you do not choose.',
			'Legitimate demand is refused at a spike.',
		],
		counterexamples: ['Work that must complete (a payment, a write the user waits for): queue it instead.'],
		alternatives: ['remove-work', 'async-queue'],
		reverse: 'Raise the bound, measured against the cost it admits.',
		patterns: ['rate-limiting', 'query-budget', 'bounded-work-coalescing', 'ai-token-budget'],
		basis: 'measured',
	},
	{
		id: 'cache',
		title: 'Cache',
		knownAs: 'CDN caching, cache-aside, hierarchical caching',
		mechanism: 'Keep a computed answer close to the reader and serve repeats from it.',
		answers: ['performance', 'economic'],
		triggers: [
			'Repeated identical reads with a tolerable staleness window.',
			'A slow or metered dependency on the read path.',
		],
		costs: ['A cache store (commands, memory) or CDN requests.', 'Invalidation logic.'],
		risks: [
			'Stale or wrong data served at scale.',
			'Cold-cache stampede after an eviction or deploy.',
			'A cache counted per request can spend a free quota in one burst (#84: Upstash 617k of 500k).',
		],
		counterexamples: [
			'Low reuse (every key read once): the cache only adds a hop.',
			'Data that must be read-your-writes consistent.',
		],
		alternatives: ['remove-work', 'read-replicas'],
		reverse: 'Remove the cache layer; reads fall through to the origin, which must have headroom.',
		patterns: ['hierarchical-cache'],
		basis: 'documented',
	},
	{
		id: 'vertical-scaling',
		title: 'Scale up (vertical)',
		knownAs: 'Vertical scaling, scale up',
		mechanism: 'Give the same unit more CPU, memory or I/O.',
		answers: ['performance'],
		triggers: [
			'One unit is saturated on one resource and the work does not split easily.',
			'A database whose working set no longer fits memory.',
		],
		costs: ['Price per unit grows, often faster than linearly at the top sizes.'],
		risks: ['A hard ceiling (the largest size offered).', 'One unit stays one failure domain.'],
		counterexamples: [
			'Work bound by a lock or a single thread: more cores do not help (USL contention).',
			'Spend caused by idle time, not load (a scale-to-zero quota counts awake hours).',
		],
		alternatives: ['remove-work', 'cache', 'horizontal-scaling'],
		reverse: 'Resize down; usually a restart or a short failover.',
		patterns: ['postgres-connection'],
		basis: 'documented',
	},
	{
		id: 'horizontal-scaling',
		title: 'Clone (horizontal)',
		knownAs: 'Horizontal scaling, AKF X-axis',
		mechanism: 'Run more identical stateless units behind a load balancer.',
		answers: ['performance', 'safety'],
		triggers: [
			'Stateless request handling saturates its units on CPU.',
			'One unit is a single point of failure for a service-level objective.',
		],
		costs: ['More units; a load balancer; shared state moves out of the units.'],
		risks: [
			'Shared dependencies (database connections) saturate instead.',
			'Per-unit limits multiply (rate limits, budgets).',
			'Diminishing returns past the USL peak.',
		],
		counterexamples: ['A bottleneck in a shared store: more clones add contention.'],
		alternatives: ['cache', 'vertical-scaling'],
		reverse: 'Reduce the unit count; keep at least the redundancy the objective needs.',
		patterns: ['multi-client-core'],
		basis: 'theoretical',
	},
	{
		id: 'autoscaling',
		title: 'Autoscale',
		knownAs: 'Target-tracking autoscaling, serverless scale-to-zero',
		mechanism: 'Let the platform add and remove units as demand moves.',
		answers: ['economic', 'performance'],
		triggers: ['Demand varies widely over a day or week.', 'Idle capacity is a large share of cost.'],
		costs: ['Cold starts (#75: first request 10–40× warm).', 'Less predictable bills.'],
		risks: [
			'Unbounded scale-out turns an attack into spend (no numeric instance cap documented on Vercel).',
			'Scale-to-zero quotas counted in awake time are spent by evenly spread traffic.',
		],
		counterexamples: [
			'Steady, high utilisation: an always-on unit is cheaper.',
			'Latency objectives that cannot absorb a cold start.',
		],
		alternatives: ['bound-work', 'horizontal-scaling'],
		reverse: 'Pin a minimum and maximum count; at the extreme, a fixed fleet.',
		patterns: ['rate-limiting'],
		basis: 'observed',
	},
	{
		id: 'async-queue',
		title: 'Queue the work',
		knownAs: 'Asynchronous processing, queue-based load levelling, outbox',
		mechanism: 'Accept the request, record the work, and do it in a worker at its own pace.',
		answers: ['performance', 'capability', 'safety'],
		triggers: [
			'Work longer than a request may run (Vercel Pro: 800 s maximum).',
			'Bursts larger than steady processing capacity.',
			'Work that must survive the caller going away.',
		],
		costs: ['A worker and a queue (or claimed rows); status for the user.'],
		risks: ['Duplicates on redelivery: handlers must be idempotent.', 'Queues hide overload until they are deep.'],
		counterexamples: ['The user needs the answer now and it is fast: a queue only adds latency.'],
		alternatives: ['bound-work', 'remove-work'],
		reverse: 'Run the handler inline again once it fits the request budget.',
		patterns: ['job-scheduling', 'notification-outbox'],
		basis: 'documented',
	},
	{
		id: 'decomposition',
		title: 'Split by function',
		knownAs: 'Service decomposition, AKF Y-axis, Strangler Fig (Fowler)',
		mechanism: 'Move one capability into its own deployable unit that scales and fails on its own.',
		answers: ['capability', 'performance', 'safety'],
		triggers: [
			'A part needs a different runtime or resource profile (CPU-heavy, long-running, stateful).',
			'Teams block each other on one deployable.',
			'One part’s failure must not take down the rest.',
		],
		costs: [
			'A deployment unit, a network boundary, its authentication and failure handling.',
			'Distributed tracing and versioned interfaces.',
		],
		risks: ['A distributed monolith: the parts still change together.', 'Shared database ownership.'],
		counterexamples: [
			'A small team with one product: MonolithFirst (Fowler).',
			'Split for “scale” when the bottleneck is the shared database.',
		],
		alternatives: ['async-queue', 'vertical-scaling'],
		reverse: 'Fold the service back into the app behind the same interface.',
		patterns: ['external-service-runtime', 'resilience-policy'],
		basis: 'documented',
	},
	{
		id: 'read-replicas',
		title: 'Read replicas',
		knownAs: 'Primary–replica replication',
		mechanism: 'Serve reads from copies of the database; writes stay on one primary.',
		answers: ['performance', 'safety'],
		triggers: ['Reads dominate and saturate the primary.', 'Recovery needs a warm copy.'],
		costs: ['One always-on compute per replica.', 'Replication transfer.'],
		risks: ['Replication lag: a read after a write may miss it.'],
		counterexamples: ['Write-bound workloads.', 'Reads a cache would answer.'],
		alternatives: ['cache', 'vertical-scaling'],
		reverse: 'Drop the replica and route reads to the primary.',
		patterns: ['queries-mutations-split', 'postgres-connection'],
		basis: 'documented',
	},
	{
		id: 'partitioning',
		title: 'Partition data',
		knownAs: 'Sharding, AKF Z-axis',
		mechanism: 'Split data by a key so each partition holds and serves part of it.',
		answers: ['performance', 'capability'],
		triggers: [
			'Data or write volume exceeds the largest single node.',
			'Tenants or regions must be isolated (residency).',
		],
		costs: ['Routing by key; rebalancing; cross-partition queries become fan-out.'],
		risks: ['Hot partitions.', 'Cross-shard transactions and joins.', 'Hard to undo.'],
		counterexamples: ['Data that fits one node with headroom: partitioning only adds failure modes.'],
		alternatives: ['vertical-scaling', 'read-replicas', 'cache'],
		reverse: 'Merge partitions back: a migration, not a switch.',
		patterns: ['queries-mutations-split'],
		basis: 'documented',
	},
	{
		id: 'regional-distribution',
		title: 'Distribute across regions',
		knownAs: 'Multi-region: backup and restore, pilot light, warm standby, active–active (AWS Well-Architected REL13)',
		mechanism: 'Run copies of the system in several regions, for latency, recovery or residency.',
		answers: ['safety', 'performance', 'capability'],
		triggers: [
			'A recovery objective (RTO/RPO) shorter than restoring one region allows.',
			'Readers far enough away that the propagation floor alone exceeds the latency objective.',
			'Data residency rules.',
		],
		costs: [
			'Each region’s standing capacity (× regions).',
			'Inter-region replication transfer.',
			'Failover runbooks and drills.',
		],
		risks: [
			'Split-brain and conflicting writes in active–active.',
			'Failover that was never tested.',
			'Consistency vs latency (PACELC).',
		],
		counterexamples: [
			'Static content: a CDN already serves it from every region.',
			'A recovery objective of hours: backup and restore in one region meets it.',
		],
		alternatives: ['cache', 'remove-work'],
		reverse: 'Fall back to one region with backups; keep the restore drill.',
		patterns: ['resilience-policy'],
		basis: 'documented',
	},
	{
		id: 'orchestration',
		title: 'Orchestrate',
		knownAs: 'Container orchestration, infrastructure as code',
		mechanism: 'Hand placement, restarts, rollout and scaling of many units to a scheduler.',
		answers: ['capability', 'safety'],
		triggers: [
			'More units than people can deploy and watch by hand.',
			'Rolling deploys, health checks and bin packing across hosts.',
		],
		costs: ['A control plane and the skills to run it; an on-call rotation.'],
		risks: ['Operational complexity becomes the dominant failure source.'],
		counterexamples: ['A handful of units a platform already deploys and scales (serverless).'],
		alternatives: ['autoscaling'],
		reverse: 'Move units back onto a managed platform; delete the control plane.',
		patterns: ['job-scheduling'],
		basis: 'documented',
	},
];

export function scalingStrategy(id: ScalingStrategyId): ScalingStrategy {
	const found = SCALING_STRATEGIES.find((strategy) => strategy.id === id);
	if (!found) throw new Error(`No scaling strategy "${id}"`);
	return found;
}
