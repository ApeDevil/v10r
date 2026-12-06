import { describe, expect, it } from 'vitest';
import {
	AMPLIFICATION_EXAMPLES,
	type AmplificationExampleId,
	asksAMonth,
	boundedValues,
	GROWTH,
	orderedAddresses,
	walkOfDesign,
} from './amplification.ts';
import prices from './prices.json' with { type: 'json' };
import { type PriceList, pricedTotal, resourcesOfWalk, workloadCost } from './workload-cost.ts';

const byId = (id: AmplificationExampleId) => {
	const example = AMPLIFICATION_EXAMPLES.find((candidate) => candidate.id === id);
	if (!example) throw new Error(id);
	return example;
};
const defaults = (id: AmplificationExampleId) => boundedValues(byId(id), {});
const run = (id: AmplificationExampleId, typed: Record<string, number> = {}) =>
	byId(id).outcomes(boundedValues(byId(id), typed));

describe('amplification examples', () => {
	it('every default lies inside its bound, and every example has two designs', () => {
		for (const example of AMPLIFICATION_EXAMPLES) {
			for (const input of example.inputs) {
				expect(input.min).toBeLessThanOrEqual(input.value);
				expect(input.value).toBeLessThanOrEqual(input.max);
			}
			expect(example.outcomes(defaults(example.id))).toHaveLength(2);
		}
	});

	it('clamps what a reader types and reads anything unreadable as the default', () => {
		const values = boundedValues(byId('fan-out'), { items: 1e12, cap: -5, itemCpuMs: Number.NaN });
		expect(values.items).toBe(100_000);
		expect(values.cap).toBe(1);
		expect(values.itemCpuMs).toBe(2);
		expect(values.asks).toBe(1_000_000);
	});

	it('fan-out: work grows with the list unless it is capped', () => {
		const [all, capped] = run('fan-out', { items: 10_000, cap: 50 });
		expect(all.work.calls).toBe(10_000);
		expect(capped.work.calls).toBe(50);
		expect(all.growth).toBe(GROWTH.callerInput);
		expect(capped.growth).toBe(GROWTH.constant);
		// At or under the cap, the two designs do the same work.
		const [small, smallCapped] = run('fan-out', { items: 10, cap: 50 });
		expect(small.work).toEqual(smallCapped.work);
	});

	it('counts ordered addresses: every subset of conditions moved off its default, in every order', () => {
		expect(orderedAddresses(1, 3)).toBe(3);
		expect(orderedAddresses(2, 2)).toBe(1 + 2 + 2);
		expect(orderedAddresses(2, 3)).toBe(1 + 4 + 8);
		// The Explorer's eleven three-state conditions: far more than any crawl finishes.
		expect(orderedAddresses(11, 3)).toBeGreaterThan(1e10);
	});

	it('address space: an unbounded one renders every fetch; the crawlable address renders none', () => {
		const [render, redirect] = run('address-space');
		expect(render.work.invocations).toBe(1);
		expect(render.work.cpuMs).toBe(90);
		expect(render.growth).toBe(GROWTH.addressSpace);
		// The redirect still runs a function: it bounds rendering, not invocations.
		expect(redirect.work.invocations).toBe(1);
		expect(redirect.work.cpuMs).toBe(1);
		// A small address space ends the crawl: past it there is nothing new to fetch.
		const [few] = run('address-space', { asks: 1_000_000, conditions: 1, states: 2 });
		expect(few.work.invocations).toBeCloseTo(2 / 1e6, 12);
	});

	it('retries: stacked layers multiply the attempts on failure; one layer stays within its budget', () => {
		const [stacked, budgeted] = run('retries', { failing: 100, retries: 3, layers: 3, retryBudget: 10 });
		expect(stacked.work.calls).toBe(64);
		expect(stacked.growth).toBe(GROWTH.failure);
		expect(budgeted.work.calls).toBeCloseTo(1.1, 12);
		// Nothing fails: no retry happens in either design.
		const [healthy, healthyBudgeted] = run('retries', { failing: 0 });
		expect(healthy.work.calls).toBe(1);
		expect(healthyBudgeted.work.calls).toBe(1);
		expect(healthy.growth).toBe(GROWTH.constant);
	});

	it('scale-out: a per-instance limit multiplies with instances; a shared one does not', () => {
		const admitted = (instances: number) =>
			run('scale-out', { perMinute: 100_000, instances, instanceLimit: 60, sharedLimit: 600 }).map(
				(design) => design.work.cpuMs,
			);
		const [perInstance10, shared10] = admitted(10);
		const [perInstance100, shared100] = admitted(100);
		expect(perInstance100).toBeGreaterThan(perInstance10 * 3);
		expect(shared100).toBe(shared10);
		// Under the limit, everything is admitted either way.
		const [all, allShared] = run('scale-out', { perMinute: 10, instances: 1, instanceLimit: 60, sharedLimit: 600 });
		expect(all.work).toEqual(allShared.work);
	});

	it('quota: past it, retrying per request calls more and does no more; doing less calls nothing', () => {
		const [retry, less] = run('quota', { perDay: 100_000, quota: 10_000, retries: 3 });
		expect(retry.work.calls).toBeCloseTo(0.9 * 4 + 0.1, 12);
		expect(less.work.calls).toBeCloseTo(0.1, 12);
		expect(retry.growth).toBe(GROWTH.failure);
		// Inside the quota the designs are the same.
		const [inside, insideLess] = run('quota', { perDay: 1_000, quota: 10_000 });
		expect(inside.work).toEqual(insideLess.work);
	});

	it('scales a rate to a month of asks and prices it with the shared engine', () => {
		expect(asksAMonth({ perMinute: 1 })).toBe(43_200);
		expect(asksAMonth({ perDay: 1 })).toBe(30);
		expect(asksAMonth({ asks: 7 })).toBe(7);
		const [render, redirect] = run('address-space');
		const total = (work: typeof render.work) =>
			pricedTotal(workloadCost(resourcesOfWalk(walkOfDesign(work, 1e6)), prices as PriceList)) ?? 0;
		expect(total(render.work)).toBeGreaterThan(total(redirect.work));
		const walk = walkOfDesign(render.work, 1e6);
		expect(walk.function).toBe(1e6);
		expect(walk.functionCpuMs).toBe(9e7);
		expect(walk.file).toBe(0);
	});
});
