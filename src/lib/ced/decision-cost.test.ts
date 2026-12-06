import { describe, expect, it } from 'vitest';
import { DECISION_CATALOG } from '#patterns/architecture-engineering/index.ts';
import { AMPLIFICATION_EXAMPLES, GROWTH } from './amplification.ts';
import {
	DEMAND_LEVELS,
	decisionCosts,
	deliveriesAtScale,
	deliveryOf,
	exampleAtDefaults,
	examplesOf,
} from './decision-cost.ts';
import { DEFAULT_SCENARIO, walkOfScenario } from './delivery-scenario.ts';
import prices from './prices.json' with { type: 'json' };
import { type PriceList, pricedTotal, resourcesOfWalk, workloadCost } from './workload-cost.ts';

const list = prices as PriceList;
const costs = decisionCosts(DECISION_CATALOG.decisions);
const link = (decision: string, alternative: string) => {
	const found = costs
		.find((entry) => entry.decision === decision)
		?.alternatives.find((a) => a.alternative === alternative);
	if (!found) throw new Error(`${decision}/${alternative}`);
	return found;
};

describe('decision cost', () => {
	it('covers every alternative of every decision, in catalogue order', () => {
		expect(costs.map((entry) => entry.decision)).toEqual(DECISION_CATALOG.decisions.map((d) => d.id));
		for (const decision of DECISION_CATALOG.decisions) {
			const entry = costs.find((candidate) => candidate.decision === decision.id);
			expect(entry?.alternatives.map((a) => a.alternative)).toEqual(decision.alternatives.map((a) => a.id));
		}
	});

	it('matches placement to delivery: device = file, server request = render per ask, a cache = cached render', () => {
		expect(link('compute-placement', 'browser-main-thread').delivery).toBe('static');
		expect(link('compute-placement', 'browser-worker').delivery).toBe('static');
		expect(link('compute-placement', 'server-request').delivery).toBe('dynamic');
		expect(link('compute-acceleration', 'cache-results').delivery).toBe('cached');
		expect(deliveryOf({ placement: 'separate-service', patterns: [] })).toBeNull();
	});

	it('matches amplification examples through the registry records both name', () => {
		expect(link('compute-placement', 'separate-service').examples).toEqual(['retries']);
		expect(link('processing-locality', 'sql-in-database').examples).toEqual(['fan-out']);
		expect(link('compute-acceleration', 'cache-results').examples).toEqual(['quota']);
		expect(examplesOf({ patterns: ['no-such-record'] })).toEqual([]);
	});

	it('leaves an alternative uncompared rather than guessing', () => {
		const background = link('compute-placement', 'background-job');
		expect(background.delivery).toBeNull();
		expect(background.examples).toEqual([]);
	});

	it('prices deliveries with the shared engine, so the numbers equal the lab’s for the same inputs', () => {
		const scale = deliveriesAtScale(list);
		expect(scale.map((entry) => entry.delivery)).toEqual(['static', 'cached', 'dynamic']);
		for (const entry of scale) {
			expect(entry.months.map((month) => month.demand)).toEqual([...DEMAND_LEVELS]);
			for (const month of entry.months) {
				const lines = workloadCost(
					resourcesOfWalk(walkOfScenario({ ...DEFAULT_SCENARIO, pageViews: month.demand }, entry.delivery)),
					list,
				);
				expect(month.lines).toEqual(lines);
				expect(month.total).toBe(pricedTotal(lines));
			}
		}
		const fileInvocations = scale[0].months.map((month) => month.lines.find((l) => l.unit === 'invocations')?.amount);
		expect(fileInvocations).toEqual([0, 0, 0]);
		expect(scale[0].growth).toBe(GROWTH.none);
	});

	it('grows linearly with demand: a hundred times the asks is a hundred times the total', () => {
		for (const entry of deliveriesAtScale(list)) {
			const [low, mid] = entry.months;
			expect((mid.total ?? 0) / (low.total ?? 1)).toBeCloseTo(100, 6);
		}
	});

	it('prices both designs of every example at its defaults; the bounding design never grows in a defect class', () => {
		for (const example of AMPLIFICATION_EXAMPLES) {
			const { designs } = exampleAtDefaults(example.id, list);
			expect(designs).toHaveLength(2);
			expect(designs[1].growth).toBeLessThanOrEqual(GROWTH.constant);
			expect(designs[1].month.demand).toBe(designs[0].month.demand);
			expect(designs[1].work.calls).toBeLessThanOrEqual(designs[0].work.calls);
		}
	});

	it('shows that bounding is not always cheaper in priced resources: doing less past a quota sends more bytes', () => {
		const [retry, less] = exampleAtDefaults('quota', list).designs;
		expect(less.work.calls).toBeLessThan(retry.work.calls);
		expect(less.month.total ?? 0).toBeGreaterThan(retry.month.total ?? 0);
	});
});
