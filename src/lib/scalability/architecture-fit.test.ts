import { describe, expect, it } from 'vitest';
import prices from '#lib/ced/prices.json' with { type: 'json' };
import type { PriceList } from '#lib/ced/workload-cost.ts';
import { REFERENCE_ARCHITECTURE_IDS } from '#patterns/architecture-engineering/index.ts';
import { architectureFits } from './architecture-fit.ts';
import { DEMAND_MIX_EXAMPLES } from './demand-mix.ts';
import { evaluateAcrossArchitectures } from './scale-comparison.ts';

const list = prices as PriceList;

describe('architecture fit', () => {
	it('reads every reference architecture under one mix from the scale comparison, nothing computed apart', () => {
		for (const example of DEMAND_MIX_EXAMPLES) {
			const result = architectureFits(example.mix, list);
			if (!result.ok) throw new Error(`refused ${example.id}`);
			expect(result.fits.map((fit) => fit.architecture)).toEqual([...REFERENCE_ARCHITECTURE_IDS]);
			for (const { architecture, result: evaluated } of evaluateAcrossArchitectures(example.mix, list)) {
				if (!evaluated.ok) throw new Error('refused');
				const fit = result.fits.find((entry) => entry.architecture === architecture);
				expect(fit?.bottleneck?.headroomFactor).toEqual(evaluated.evaluation.capacity.bottleneck?.headroomFactor);
				expect(fit?.month.total).toBe(evaluated.evaluation.economics.month.total);
				expect(fit?.unsupported).toEqual(evaluated.evaluation.demand.unsupported);
			}
		}
	});

	it('counts refused and unsupported demand as not served, and keeps the band around the value', () => {
		const quiet = DEMAND_MIX_EXAMPLES[0].mix;
		const result = architectureFits(quiet, list);
		if (!result.ok) throw new Error('refused');
		const byId = Object.fromEntries(result.fits.map((fit) => [fit.architecture, fit]));
		expect(byId['minimal-static'].unsupported).toEqual(['write', 'agent-call']);
		expect(byId['minimal-static'].servedShare.value).toBeLessThan(1);
		expect(byId['full-stack'].servedShare.value).toBeLessThan(byId['v10r-hybrid'].servedShare.value);
		for (const fit of result.fits) {
			expect(fit.servedShare.low).toBeLessThanOrEqual(fit.servedShare.value);
			expect(fit.servedShare.value).toBeLessThanOrEqual(fit.servedShare.high);
			expect(fit.servedShare.kind).toBe('modelled');
		}
	});

	it('places the mix against transitions in both directions, and names limits nobody states as unknown', () => {
		const result = architectureFits(DEMAND_MIX_EXAMPLES[1].mix, list);
		if (!result.ok) throw new Error('refused');
		const current = result.fits.find((fit) => fit.current);
		expect(current?.architecture).toBe('v10r-hybrid');
		expect(new Set(current?.criteria.map((criterion) => criterion.direction))).toEqual(
			new Set(['expands', 'simplifies']),
		);
		expect(current?.unknownLimits.length).toBeGreaterThan(0);
	});

	it('refuses an out-of-range mix by name instead of clamping it', () => {
		const result = architectureFits({ ...DEMAND_MIX_EXAMPLES[0].mix, peakToAverage: 0 }, list);
		expect(result.ok).toBe(false);
		if (!result.ok) expect(result.problems.map((problem) => problem.field)).toContain('peakToAverage');
	});
});
