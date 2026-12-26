/**
 * Amplification: how many units of work one ask becomes, the middle term of the cost model
 * (`demand × amplification × resources per unit × unit price`, docs/foundation/cost-efficient-design.md).
 * Each **amplification example** sets one design that lets an ask grow beside one that bounds it,
 * computes both per ask from bounded inputs, and turns a month of asks into the counters of a walk,
 * so the shared engine (`workload-cost.ts`) prices them like a measurement. Pure: no request, no
 * clock; the `/cost-efficiency` page runs it in the browser.
 *
 * Nothing here is measured or enforced. The inputs are a reader's assumptions, bounded by each
 * example's `inputs`; the limits a design names are the declared ones of this repository only where
 * the page shows them beside it, read from the code at build time.
 */
import type { BuildOutputStats } from './workload-cost.ts';

/**
 * The growth classes of the canonical page's table, in its order: no run-time work, O(1) per
 * request, O(n) in caller input, unbounded address space, amplified on failure. The page reads the
 * names from the canonical page; this is only the position.
 */
export const GROWTH = { none: 0, constant: 1, callerInput: 2, addressSpace: 3, failure: 4 } as const;
export type Growth = (typeof GROWTH)[keyof typeof GROWTH];

/** What one ask costs in one design, on average. */
export interface AskWork {
	/** Function runs (a render, a redirect, a refusal: each is an invocation). */
	invocations: number;
	/** Function CPU time, in milliseconds. */
	cpuMs: number;
	/** Bytes the function sends, in KB. */
	kb: number;
	/** Calls to a dependency (a database, a metered service, a model). The price list has no price for them. */
	calls: number;
}

export interface DesignOutcome {
	work: AskWork;
	growth: Growth;
}

export interface AmplificationInput {
	key: string;
	min: number;
	max: number;
	step: number;
	value: number;
}

export interface AmplificationExample {
	id: AmplificationExampleId;
	/** Its inputs in display order; `asks`, `perMinute` or `perDay` is the demand term (`asksAMonth`). */
	inputs: readonly AmplificationInput[];
	/** The design that lets the ask grow, then the one that bounds it. */
	outcomes: (values: Readonly<Record<string, number>>) => readonly [DesignOutcome, DesignOutcome];
}

export type AmplificationExampleId = 'fan-out' | 'address-space' | 'retries' | 'scale-out' | 'quota';

/** A render's CPU and document, as the delivery scenario's default page (`DEFAULT_SCENARIO`). */
const RENDER = { cpuMs: 90, kb: 25 };
/** A redirect or refusal answered by a function before any work: about a millisecond, measured locally. */
const REFUSAL = { invocations: 1, cpuMs: 1, kb: 0.5, calls: 0 };
const MINUTES_A_MONTH = 30 * 24 * 60;

const input = (key: string, min: number, max: number, step: number, value: number): AmplificationInput => ({
	key,
	min,
	max,
	step,
	value,
});

/** `share` of asks become `a`, the rest `b`. */
function blend(a: AskWork, b: AskWork, share: number): AskWork {
	const mix = (k: keyof AskWork) => a[k] * share + b[k] * (1 - share);
	return { invocations: mix('invocations'), cpuMs: mix('cpuMs'), kb: mix('kb'), calls: mix('calls') };
}

function factorial(n: number): number {
	let product = 1;
	for (let i = 2; i <= n; i++) product *= i;
	return product;
}

function binomial(n: number, k: number): number {
	return factorial(n) / (factorial(k) * factorial(n - k));
}

/**
 * Distinct addresses of one page whose `conditions` each take one of `states` values and are kept
 * in the address in the order they were set (the Explorer's planner conditions before December
 * 2026): every subset of conditions moved off its default, in every order.
 */
export function orderedAddresses(conditions: number, states: number): number {
	let total = 0;
	for (let set = 0; set <= conditions; set++) total += binomial(conditions, set) * (states - 1) ** set * factorial(set);
	return total;
}

/**
 * The examples, each a pair of designs. Every input is bounded; `boundedValues` clamps what a reader
 * typed before an example counts it.
 */
export const AMPLIFICATION_EXAMPLES: readonly AmplificationExample[] = [
	{
		// Constant vs input-dependent work: a request carries a list; each item costs a dependency call.
		id: 'fan-out',
		inputs: [
			input('asks', 1_000, 100_000_000, 1_000, 1_000_000),
			input('items', 1, 100_000, 1, 1_000),
			input('cap', 1, 1_000, 1, 50),
			input('itemCpuMs', 0.1, 100, 0.1, 2),
		],
		outcomes: ({ items, cap, itemCpuMs }) => {
			const work = (n: number): AskWork => ({ invocations: 1, cpuMs: n * itemCpuMs, kb: RENDER.kb, calls: n });
			return [
				{ work: work(items), growth: GROWTH.callerInput },
				{ work: work(Math.min(items, cap)), growth: GROWTH.constant },
			];
		},
	},
	{
		// Crawler address-space expansion: each new address is a render, or a redirect to the one crawlable address.
		id: 'address-space',
		inputs: [
			input('asks', 1_000, 100_000_000, 1_000, 1_000_000),
			input('conditions', 1, 12, 1, 11),
			input('states', 2, 4, 1, 3),
		],
		outcomes: ({ asks, conditions, states }) => {
			// A crawler fetches each address once; past the address space it only refetches.
			const fresh = Math.min(1, orderedAddresses(conditions, states) / asks);
			const render = { invocations: 1, ...RENDER, calls: 0 };
			const file = { invocations: 0, cpuMs: 0, kb: 0, calls: 0 };
			return [
				{ work: blend(render, file, fresh), growth: GROWTH.addressSpace },
				// The bare address is a file; every other address is still linked, and is redirected to it
				// before any work: the redirect bounds rendering, not invocations.
				{ work: blend(REFUSAL, file, fresh), growth: GROWTH.constant },
			];
		},
	},
	{
		// Retries: a failing dependency (an exhausted quota) retried at every layer, or at one layer within a retry budget.
		id: 'retries',
		inputs: [
			input('asks', 1_000, 100_000_000, 1_000, 1_000_000),
			input('failing', 0, 100, 1, 100),
			input('retries', 0, 5, 1, 3),
			input('layers', 1, 5, 1, 3),
			input('retryBudget', 0, 100, 1, 10),
		],
		outcomes: ({ failing, retries, layers, retryBudget }) => {
			const failed = failing / 100;
			const attempt = (calls: number): AskWork => ({ invocations: 1, cpuMs: 5 + calls * 20, kb: 1, calls });
			// Stacked: each layer repeats the whole attempt below it.
			const stacked = (1 - failed) * 1 + failed * (1 + retries) ** layers;
			// One layer retries, and no more retries than the budget's share of all calls.
			const budgeted = 1 + Math.min(failed * retries, retryBudget / 100);
			return [
				{ work: attempt(stacked), growth: failed > 0 && retries > 0 ? GROWTH.failure : GROWTH.constant },
				{ work: attempt(budgeted), growth: GROWTH.constant },
			];
		},
	},
	{
		// Concurrency and scale-out: a limit counted per instance multiplies with instances; a shared one does not.
		id: 'scale-out',
		inputs: [
			input('perMinute', 1, 1_000_000, 1, 10_000),
			input('instances', 1, 1_000, 1, 20),
			input('instanceLimit', 1, 10_000, 1, 60),
			input('sharedLimit', 1, 100_000, 1, 600),
		],
		outcomes: ({ perMinute, instances, instanceLimit, sharedLimit }) => {
			const render = { invocations: 1, ...RENDER, calls: 0 };
			const admitted = (limit: number) => Math.min(1, limit / perMinute);
			return [
				{ work: blend(render, REFUSAL, admitted(instanceLimit * instances)), growth: GROWTH.constant },
				{ work: blend(render, REFUSAL, admitted(sharedLimit)), growth: GROWTH.constant },
			];
		},
	},
	{
		// Quota exhaustion: past a free tier's daily quota, retry per request, or do less (an older result, a refusal).
		id: 'quota',
		inputs: [
			input('perDay', 100, 10_000_000, 100, 100_000),
			input('quota', 100, 1_000_000, 100, 10_000),
			input('retries', 0, 5, 1, 3),
		],
		outcomes: ({ perDay, quota, retries }) => {
			const over = Math.max(0, 1 - quota / perDay);
			const served = { invocations: 1, cpuMs: 25, kb: RENDER.kb, calls: 1 };
			return [
				{
					work: blend({ invocations: 1, cpuMs: 5 + 20 * (1 + retries), kb: 1, calls: 1 + retries }, served, over),
					growth: over > 0 && retries > 0 ? GROWTH.failure : GROWTH.constant,
				},
				// An older result or a local count: the function still runs, the dependency is not called.
				{ work: blend({ invocations: 1, cpuMs: 5, kb: RENDER.kb, calls: 0 }, served, over), growth: GROWTH.constant },
			];
		},
	},
];

/**
 * What bounds each example in this repository: the registry records that describe the bound, and the
 * resource-consumption contract that holds it, named by a word of its "where" cell in the canonical
 * page's contract table; null where no gate holds it. One table for every reader: `/cost-efficiency` checks each
 * record is still a reference of the principle and each contract still in the table, and Architecture
 * Engineering matches a decision's alternatives to an example by these records (`decision-cost.ts`).
 */
export const AMPLIFICATION_BACKING: Record<
	AmplificationExampleId,
	{ records: readonly string[]; contract: string | null }
> = {
	'fan-out': { records: ['query-budget'], contract: null },
	'address-space': { records: ['bounded-address-space', 'static-delivery'], contract: 'CRAWLABLE_QUERY' },
	retries: { records: ['resilience-policy'], contract: null },
	'scale-out': { records: ['rate-limiting', 'static-delivery'], contract: 'RENDER_BUDGET' },
	quota: { records: ['rate-limiting', 'hierarchical-cache'], contract: 'createLimiter' },
};

/** Every input inside its bound; a value that is not a number counts as the input's default. */
export function boundedValues(
	example: AmplificationExample,
	typed: Readonly<Record<string, number>>,
): Record<string, number> {
	return Object.fromEntries(
		example.inputs.map(({ key, min, max, value }) => {
			const raw = typed[key];
			return [key, Number.isFinite(raw) ? Math.min(max, Math.max(min, raw)) : value];
		}),
	);
}

/** Asks a month of an example: `asks` as typed, or a rate per minute or per day scaled to a month. */
export function asksAMonth(values: Readonly<Record<string, number>>): number {
	if (values.perMinute !== undefined) return values.perMinute * MINUTES_A_MONTH;
	if (values.perDay !== undefined) return values.perDay * 30;
	return values.asks ?? 0;
}

/** A month of asks of one design as the counters of a walk, for the shared engine. */
export function walkOfDesign(work: AskWork, asks: number): BuildOutputStats {
	return {
		file: 0,
		function: asks * work.invocations,
		route: 0,
		fileBytes: 0,
		functionBytes: asks * work.kb * 1e3,
		functionCpuMs: asks * work.cpuMs,
	};
}
