import { describe, expect, it } from 'vitest';
import prices from '#lib/ced/prices.json' with { type: 'json' };
import type { PriceList } from '#lib/ced/workload-cost.ts';
import { REFERENCE_ARCHITECTURE_IDS } from '#patterns/architecture-engineering/index.ts';
import type { DemandMix } from './demand-mix.ts';
import {
	breakEven,
	compareVariants,
	costWithStanding,
	evaluateAcrossArchitectures,
	type StandingHourPrices,
} from './scale-comparison.ts';

const list = prices as PriceList;
const reading = (sessions: number): DemandMix => ({
	monthly: { reading: sessions, write: 0, 'agent-call': 0, 'crawler-fetch': 0 },
	peakToAverage: 4,
});
// Illustrative hourly prices for what the dated list cannot price; not facts, chosen for the test.
const hourly: StandingHourPrices = { hostHour: 0.05, databaseCuHour: 0.1, basis: 'illustrative' };

describe('scale comparison', () => {
	it('evaluates all six profiles under one mix, leaving out a host lever where there are no hosts', () => {
		const rows = evaluateAcrossArchitectures(reading(1e5), list, { coresPerHost: 2 });
		expect(rows.map((row) => row.architecture)).toEqual([...REFERENCE_ARCHITECTURE_IDS]);
		for (const row of rows) expect(row.result.ok).toBe(true);
		expect(rows.find((row) => row.architecture === 'minimal-static')?.leversLeftOut).toEqual(['coresPerHost']);
		expect(rows.find((row) => row.architecture === 'independently-scaled')?.leversLeftOut).toEqual([]);
	});

	it('compares variants of one profile: removing work versus scaling', () => {
		const [base, removed] = compareVariants('v10r-hybrid', reading(5e4), list, [
			{ label: 'as is', variant: {} },
			{ label: 'bundle scripts', variant: { requestsPerSessionFactor: 0.5 } },
		]);
		if (!base?.result.ok || !removed?.result.ok) throw new Error('variant refused');
		expect(removed.result.evaluation.economics.month.total ?? 0).toBeLessThan(
			base.result.evaluation.economics.month.total ?? 0,
		);
	});

	it('costs standing capacity only at the reader’s hourly prices, and equals the priced total without standing units', () => {
		const zero: StandingHourPrices = { hostHour: 0, databaseCuHour: 0, basis: 'illustrative' };
		const withPrices = costWithStanding('independently-scaled', reading(1e4), list, hourly);
		const without = costWithStanding('independently-scaled', reading(1e4), list, zero);
		// Three hosts and two 1-CU computes all month: 3 × 730 × 0.05 + 2 × 730 × 0.1.
		expect(withPrices - without).toBeCloseTo(3 * 730 * 0.05 + 2 * 730 * 0.1, 6);
		expect(costWithStanding('minimal-static', reading(1e4), list, hourly)).toBe(
			costWithStanding('minimal-static', reading(1e4), list, zero),
		);
	});

	it('finds where a platform with standing hosts becomes cheaper than per-use delivery, at the reader’s prices', () => {
		// v10r pays per CDN request (151 per session); the platform pays standing hours but sends 14.
		const result = breakEven('v10r-hybrid', 'independently-scaled', reading(1e4), list, hourly);
		expect(result.status).toBe('crosses');
		if (result.status !== 'crosses') return;
		const at = (factor: number) =>
			costWithStanding('v10r-hybrid', reading(1e4), list, hourly, factor) -
			costWithStanding('independently-scaled', reading(1e4), list, hourly, factor);
		expect(Math.abs(at(result.factor))).toBeLessThan(0.01);
		expect(at(result.factor / 2)).toBeLessThan(0);
		expect(at(result.factor * 2)).toBeGreaterThan(0);
	});

	it('says never when one profile is cheaper at every demand, and names it', () => {
		const result = breakEven('minimal-static', 'multi-region', reading(1e4), list, hourly);
		expect(result).toEqual({ status: 'never', cheaper: 'minimal-static' });
	});

	it('refuses to compare a profile that cannot do the work', () => {
		const mix: DemandMix = { ...reading(1e4), monthly: { ...reading(1e4).monthly, write: 100 } };
		expect(breakEven('minimal-static', 'full-stack', mix, list, hourly).status).toBe('unsupported');
	});
});
