import { expect, it } from 'vitest';
import { admitResources, type ResourceAllowance, remainingResource } from './resource-policy.ts';

const allowance = (changes: Partial<ResourceAllowance> = {}): ResourceAllowance => ({
	resource: 'compute-seconds',
	owner: 'service',
	included: 100,
	used: 40,
	resetsAt: null,
	basis: 'example',
	...changes,
});
const compute = (amount: number) => [{ resource: 'compute-seconds' as const, amount }];

it.each([
	[{}, { state: 'within', remaining: 60 }],
	[{ used: 100 }, { state: 'within', remaining: 0 }],
	[{ used: 130 }, { state: 'over', by: 30 }],
	[{ included: 'unmetered', used: 'unknown' }, { state: 'unmetered' }],
	[{ used: 'unknown' }, { state: 'unknown' }],
	[{ included: 'unknown' }, { state: 'unknown' }],
	[{ used: Number.NaN }, { state: 'unknown' }],
] as [Partial<ResourceAllowance>, object][])('says what is left of %o', (changes, expected) => {
	expect(remainingResource(allowance(changes))).toEqual(expected);
});

it('admits what fits and nothing it cannot read', () => {
	expect(admitResources([allowance()], compute(60))).toBe('admitted');
	expect(admitResources([allowance()], compute(61))).toBe('exhausted');
	expect(admitResources([allowance()], [...compute(40), ...compute(40)])).toBe('exhausted');
	expect(admitResources([allowance({ used: 130 })], compute(0))).toBe('exhausted');
	expect(admitResources([allowance({ used: 'unknown' })], compute(1))).toBe('unknown');
	expect(admitResources([], compute(1))).toBe('unknown');
	expect(admitResources([allowance()], compute(-1))).toBe('unknown');
	expect(admitResources([allowance({ included: 'unmetered' })], compute(1e9))).toBe('admitted');
});

it('needs room under every limit of the same resource', () => {
	const monthly = allowance({ included: 1000, used: 0 });
	expect(admitResources([monthly, allowance()], compute(80))).toBe('exhausted');
});
