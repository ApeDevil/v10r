/**
 * Decision cost: the economic side of an Architecture Engineering decision, read from the
 * Cost-Efficient Design engine and never computed a second time. Each alternative of the decision
 * catalogue is matched to the comparisons that already exist on `/cost-efficiency`:
 *
 * - a **delivery** of the Cost Engineering Lab (`delivery-scenario.ts`), by where the alternative runs:
 *   on the device it reaches the device as files (`static`), in a server request it is a render per
 *   ask (`dynamic`), and an alternative that puts a cache in front of the work (`hierarchical-cache`)
 *   is a cached render (`cached`);
 * - the **amplification examples** (`amplification.ts`) whose backing records the alternative applies,
 *   matched through the registry ids both already name.
 *
 * An alternative that matches neither is left uncompared, and the reader is told so: its resources
 * (hosts, workers, connections, storage) are not in the price list. Both sides are priced by the one
 * engine (`workload-cost.ts`) at the one dated price list. Pure: no file, network or clock; Studio
 * runs it in the build, so the page is a file and its visitors run none of it.
 *
 * Illustrative, not measured: the inputs are the lab's defaults. It compares designs as demand
 * grows; it is not a bill, a forecast or a cap.
 */
import type { DecisionAlternative } from '#patterns/architecture-engineering/index.ts';
import {
	AMPLIFICATION_BACKING,
	AMPLIFICATION_EXAMPLES,
	type AmplificationExampleId,
	type AskWork,
	asksAMonth,
	boundedValues,
	GROWTH,
	type Growth,
	walkOfDesign,
} from './amplification.ts';
import { DEFAULT_SCENARIO, DELIVERIES, type Delivery, walkOfScenario } from './delivery-scenario.ts';
import { type PriceList, pricedTotal, resourcesOfWalk, type WorkloadCostLine, workloadCost } from './workload-cost.ts';

/** The demand a delivery is compared at, in asks (page views) a month: three orders of magnitude apart. */
export const DEMAND_LEVELS: readonly number[] = [1e4, 1e6, 1e8];

/** How a delivery's cost grows with demand, as a class of the canonical page's table. */
export const DELIVERY_GROWTH: Record<Delivery, Growth> = {
	static: GROWTH.none,
	cached: GROWTH.constant,
	dynamic: GROWTH.constant,
};

/** The registry record that makes an alternative a cached render. */
const CACHE_RECORD = 'hierarchical-cache';

/** The delivery an alternative stands for, or null when where it runs is not a delivery of the lab. */
export function deliveryOf(alternative: Pick<DecisionAlternative, 'placement' | 'patterns'>): Delivery | null {
	if (alternative.patterns.includes(CACHE_RECORD)) return 'cached';
	switch (alternative.placement) {
		case 'browser-main-thread':
		case 'browser-worker':
			return 'static';
		case 'server-request':
			return 'dynamic';
		default:
			return null;
	}
}

/** The amplification examples whose backing records the alternative applies, in the examples' order. */
export function examplesOf(alternative: Pick<DecisionAlternative, 'patterns'>): AmplificationExampleId[] {
	return AMPLIFICATION_EXAMPLES.filter((example) =>
		AMPLIFICATION_BACKING[example.id].records.some((record) => alternative.patterns.includes(record)),
	).map((example) => example.id);
}

export interface AlternativeCost {
	alternative: string;
	delivery: Delivery | null;
	examples: AmplificationExampleId[];
}

export interface DecisionCost {
	decision: string;
	alternatives: AlternativeCost[];
}

/** Every alternative of every decision with the comparisons that stand for it, in catalogue order. */
export function decisionCosts(
	decisions: readonly { id: string; alternatives: readonly DecisionAlternative[] }[],
): DecisionCost[] {
	return decisions.map((decision) => ({
		decision: decision.id,
		alternatives: decision.alternatives.map((alternative) => ({
			alternative: alternative.id,
			delivery: deliveryOf(alternative),
			examples: examplesOf(alternative),
		})),
	}));
}

export interface PricedMonth {
	/** Asks a month. */
	demand: number;
	lines: WorkloadCostLine[];
	/** The priced lines' sum before any allowance or credit; null when nothing is priced. */
	total: number | null;
}

export interface DeliveryAtScale {
	delivery: Delivery;
	growth: Growth;
	months: PricedMonth[];
}

/** The lab's default page delivered each way, at each demand level, priced by the shared engine. */
export function deliveriesAtScale(prices: PriceList, demand: readonly number[] = DEMAND_LEVELS): DeliveryAtScale[] {
	return DELIVERIES.map((delivery) => ({
		delivery,
		growth: DELIVERY_GROWTH[delivery],
		months: demand.map((pageViews) => {
			const walk = walkOfScenario({ ...DEFAULT_SCENARIO, pageViews }, delivery);
			const lines = workloadCost(resourcesOfWalk(walk), prices);
			return { demand: pageViews, lines, total: pricedTotal(lines) };
		}),
	}));
}

export interface DesignAtDefaults {
	growth: Growth;
	work: AskWork;
	month: PricedMonth;
}

export interface ExampleAtDefaults {
	id: AmplificationExampleId;
	/** The design that lets the ask grow, then the one that bounds it. */
	designs: [DesignAtDefaults, DesignAtDefaults];
}

/** An amplification example at its default inputs: both designs per ask and for a month, priced. */
export function exampleAtDefaults(id: AmplificationExampleId, prices: PriceList): ExampleAtDefaults {
	const example = AMPLIFICATION_EXAMPLES.find((entry) => entry.id === id);
	if (!example) throw new Error(`No amplification example "${id}"`);
	const values = boundedValues(example, {});
	const asks = asksAMonth(values);
	const design = ({ work, growth }: { work: AskWork; growth: Growth }): DesignAtDefaults => {
		const lines = workloadCost(resourcesOfWalk(walkOfDesign(work, asks)), prices);
		return { growth, work, month: { demand: asks, lines, total: pricedTotal(lines) } };
	};
	const [grows, bounds] = example.outcomes(values);
	return { id, designs: [design(grows), design(bounds)] };
}
