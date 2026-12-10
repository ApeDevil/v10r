import { describe, expect, it } from 'vitest';
import { referenceArchitecture, referenceArchitectures } from '#patterns/architecture-engineering/index.ts';
import prices from './prices.json' with { type: 'json' };
import {
	allowanceShare,
	architectureMonth,
	architecturesAtScale,
	databaseComputeHours,
	degradationOrder,
	SESSION_LEVELS,
	sessionSensitivity,
	sessionsAtAllowance,
	walkOfSessions,
} from './reference-architecture-cost.ts';
import { type PriceList, pricedTotal, resourcesOfWalk, workloadCost } from './workload-cost.ts';

const list = prices as PriceList;
const all = referenceArchitectures();

describe('reference architecture cost', () => {
	it('prices a month with the one CED engine, line for line', () => {
		for (const architecture of all) {
			const month = architectureMonth(architecture, list, 1e5);
			const direct = workloadCost(resourcesOfWalk(walkOfSessions(architecture.sessionWork, 1e5)), list);
			expect(month.lines).toEqual(direct);
			expect(month.total).toBe(pricedTotal(direct));
		}
	});

	it('compares every profile at every session level', () => {
		const table = architecturesAtScale(all, list);
		expect(table.map((row) => row.id)).toEqual(all.map((entry) => entry.id));
		for (const row of table) expect(row.months.map((month) => month.sessions)).toEqual([...SESSION_LEVELS]);
	});

	it('shows that a high-traffic static site needs no platform: no invocation, no standing unit, cheapest per session', () => {
		const staticSite = referenceArchitecture('minimal-static');
		const month = architectureMonth(staticSite, list, 1e6);
		expect(month.lines.find((line) => line.unit === 'invocations')?.amount).toBe(0);
		expect(month.coverage).toBe('complete');
		for (const other of all.filter((entry) => entry.id !== 'minimal-static')) {
			expect(month.total ?? 0).toBeLessThan(architectureMonth(other, list, 1e6).total ?? 0);
		}
	});

	it('counts standing capacity that does not shrink with demand', () => {
		const platform = referenceArchitecture('independently-scaled');
		const quiet = architectureMonth(platform, list, 1e3).counted;
		const busy = architectureMonth(platform, list, 1e6).counted;
		const hours = (lines: typeof quiet, unit: string) => lines.find((line) => line.unit === unit)?.amount;
		expect(hours(quiet, 'hostHours')).toBe(hours(busy, 'hostHours'));
		expect(hours(quiet, 'databaseComputeHours')).toBe(hours(busy, 'databaseComputeHours'));
		expect(hours(architectureMonth(referenceArchitecture('multi-region'), list, 1e3).counted, 'hostHours')).toBe(
			2 * (hours(quiet, 'hostHours') ?? 0),
		);
		expect(architectureMonth(platform, list, 1e3).hostUtilisation).toBeLessThan(0.001);
		// Its priced total is a floor: hosts and database hours have no price in the dated list.
		expect(architectureMonth(platform, list, 1e6).coverage).toBe('partial');
	});

	it('reproduces #84: v10r spends Neon Free by its background floor before any visitor, then CDN requests near 6,600 sessions', () => {
		const v10r = referenceArchitecture('v10r-hybrid');
		expect(databaseComputeHours(v10r, 0)).toBeGreaterThan(100);
		const order = degradationOrder(v10r);
		expect(order[0]).toEqual({ allowance: 'neon-free-compute', sessions: 0 });
		const cdn = order.find((entry) => entry.allowance === 'vercel-cdn-requests');
		expect(cdn?.sessions).toBeGreaterThan(6_500);
		expect(cdn?.sessions).toBeLessThan(6_700);
		const upstash = sessionsAtAllowance(v10r, 'upstash-free-commands') ?? 0;
		expect(upstash).toBeGreaterThan(cdn?.sessions ?? 0);
	});

	it('lets a full-stack app without background writes sleep at low demand, and wake to the quota as sessions grow', () => {
		const app = referenceArchitecture('full-stack');
		expect(databaseComputeHours(app, 0)).toBe(0);
		const crossing = sessionsAtAllowance(app, 'neon-free-compute') ?? 0;
		expect(crossing).toBeGreaterThan(0);
		expect(allowanceShare(app, 'neon-free-compute', crossing)).toBeCloseTo(1, 3);
		// Duty cycle caps at always-awake: 0.25 CU × 730 h.
		expect(databaseComputeHours(app, 1e9)).toBeCloseTo(182.5, 1);
	});

	it('leaves allowances a profile does not meet as null rather than zero', () => {
		const staticSite = referenceArchitecture('minimal-static');
		expect(allowanceShare(staticSite, 'neon-free-compute', 1e6)).toBeNull();
		expect(sessionsAtAllowance(staticSite, 'neon-free-compute')).toBeNull();
	});

	it('moves the CDN crossing inversely with requests per session (the #84 lever)', () => {
		const points = sessionSensitivity(referenceArchitecture('v10r-hybrid'), list, 1e5, 'fileRequests');
		const at = points.map((point) => point.cdnRequestAllowanceAt ?? 0);
		expect(at[0]).toBeGreaterThan(at[1]);
		expect(at[1]).toBeGreaterThan(at[2]);
		const totals = points.map((point) => point.total ?? 0);
		expect(totals[0]).toBeLessThan(totals[2]);
	});
});
