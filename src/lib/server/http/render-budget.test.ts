import { describe, expect, it, vi } from 'vitest';

vi.mock('$app/env', () => ({ building: false, dev: false }));

import { createLocalLimiter } from './rate-limit.ts';
import { admitDynamicRender, admitRender, type RenderBudgets } from './render-budget.ts';

function budgets(visitors: number, accounts: number): RenderBudgets {
	return { visitors: createLocalLimiter(visitors, '1 m'), accounts: createLocalLimiter(accounts, '1 m') };
}

describe('admitRender', () => {
	it('renders within the budget, then sends a request with a query to the file', async () => {
		const budget = budgets(2, 2);
		expect(await admitRender({ search: '?perspective=wheel' }, null, budget)).toBe('render');
		expect(await admitRender({ search: '?perspective=plate' }, null, budget)).toBe('render');
		expect(await admitRender({ search: '?perspective=constellation' }, null, budget)).toBe('file');
	});

	it('refuses a request the file would have answered, instead of redirecting it to itself', async () => {
		const budget = budgets(0, 0);
		expect(await admitRender({ search: '' }, null, budget)).toBe('refuse');
		expect(await admitRender({ search: '?' }, null, budget)).toBe('refuse');
	});

	it('counts each account on its own budget, apart from the visitors without one', async () => {
		const budget = budgets(0, 1);
		expect(await admitRender({ search: '?q=x' }, { id: 'a' }, budget)).toBe('render');
		expect(await admitRender({ search: '?q=x' }, { id: 'a' }, budget)).toBe('file');
		expect(await admitRender({ search: '?q=x' }, { id: 'b' }, budget)).toBe('render');
		expect(await admitRender({ search: '?q=x' }, null, budget)).toBe('file');
	});

	it('counts a suspended account with the visitors without one', async () => {
		const budget = budgets(0, 5);
		expect(await admitRender({ search: '?q=x' }, { id: 'a', banned: true }, budget)).toBe('file');
	});
});

describe('admitDynamicRender', () => {
	it('counts each page apart, and each account apart from the visitors without one', async () => {
		const budget = budgets(1, 1);
		expect(await admitDynamicRender('/a', null, budget)).toBe(true);
		expect(await admitDynamicRender('/a', null, budget)).toBe(false);
		expect(await admitDynamicRender('/b', null, budget)).toBe(true);
		expect(await admitDynamicRender('/a', { id: 'u' }, budget)).toBe(true);
		expect(await admitDynamicRender('/a', { id: 'u' }, budget)).toBe(false);
		expect(await admitDynamicRender('/b', { id: 'u' }, budget)).toBe(true);
		expect(await admitDynamicRender('/a', { id: 'v' }, budget)).toBe(true);
	});

	it('gives a suspended account no budget of its own', async () => {
		const budget = budgets(0, 5);
		expect(await admitDynamicRender('/a', { id: 'u', banned: true }, budget)).toBe(false);
	});
});
