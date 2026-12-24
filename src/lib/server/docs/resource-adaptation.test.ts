import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { OPERATION_CRITICALITY, SITE_PRESSURE_POLICY } from '#lib/server/entitlement/index.ts';
import { COST_DISCIPLINE_SOURCE } from './cost-discipline';
import { CRITICALITY_LEVELS, readResourceAdaptation } from './resource-adaptation';

const canonical = readFileSync(COST_DISCIPLINE_SOURCE, 'utf8');
const percent = (share: number) => `${Math.round(share * 100)} %`;

describe('readResourceAdaptation', () => {
	const adaptation = readResourceAdaptation(canonical);

	it('reads one row per criticality the code gives an operation', () => {
		expect(adaptation.criticality.map((row) => row.level)).toEqual([...CRITICALITY_LEVELS]);
		expect(new Set(Object.values(OPERATION_CRITICALITY))).toEqual(new Set(CRITICALITY_LEVELS));
	});

	it('orders the budget layers from the request outward and ends at the provider, not yet in place', () => {
		const last = adaptation.layers.at(-1);
		expect(last?.counted).toBe('at the provider');
		expect(last?.status).toBe('proposed');
		expect(adaptation.layers.slice(0, -1).every((layer) => layer.counted !== 'at the provider')).toBe(true);
	});

	it('states the pressure shares the policy enforces', () => {
		const pressure = adaptation.layers.find((layer) => layer.layer === 'Resource pressure');
		expect(pressure?.bound).toContain(percent(SITE_PRESSURE_POLICY.enterConstrained));
		expect(pressure?.bound).toContain(percent(SITE_PRESSURE_POLICY.enterCritical));
		expect(pressure?.bound).toContain(`${SITE_PRESSURE_POLICY.freshForMs / 1000} s`);
	});

	it('reads the billed days as figures, at most the last one provisional', () => {
		expect(adaptation.days.length).toBeGreaterThan(0);
		expect(adaptation.days.slice(0, -1).some((day) => day.provisional)).toBe(false);
		for (const day of adaptation.days) {
			const derived = (day.cpuHours * 3_600_000) / day.invocations;
			expect(Math.abs(derived - day.cpuMsPerInvocation) / derived).toBeLessThan(0.05);
		}
	});

	it('labels every claim, dependency and intent row with a status', () => {
		const statuses = [...adaptation.claims, ...adaptation.dependencies, ...adaptation.intent].map((row) => row.status);
		expect(statuses.length).toBeGreaterThan(0);
		expect(new Set(statuses).has('deployed')).toBe(true);
	});

	it('stops on a status the page does not define', () => {
		const broken = canonical.replace(/\| \w+ \|\n\| Work in flight/, '| maybe |\n| Work in flight');
		expect(broken).not.toBe(canonical);
		expect(() => readResourceAdaptation(broken)).toThrow(/is not one of/);
	});

	it('stops when the section is gone', () => {
		expect(() => readResourceAdaptation(canonical.replace('## Resource-adaptive operation', '## Elsewhere'))).toThrow();
	});
});
