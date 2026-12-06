import { describe, expect, it, vi } from 'vitest';

vi.mock('$app/env', () => ({ building: false, dev: false }));

import { createLocalLimiter } from './rate-limit.ts';
import { admitDynamicRender, admitRender } from './render-budget.ts';

describe('admitRender', () => {
	it('renders within the budget, then sends a request with a query to the file', async () => {
		const limiter = createLocalLimiter(2, '1 m');
		expect(await admitRender({ search: '?perspective=wheel' }, false, limiter)).toBe('render');
		expect(await admitRender({ search: '?perspective=plate' }, false, limiter)).toBe('render');
		expect(await admitRender({ search: '?perspective=strata' }, false, limiter)).toBe('file');
	});

	it('refuses a request the file would have answered, instead of redirecting it to itself', async () => {
		const limiter = createLocalLimiter(0, '1 m');
		expect(await admitRender({ search: '' }, false, limiter)).toBe('refuse');
		expect(await admitRender({ search: '?' }, false, limiter)).toBe('refuse');
	});

	it('does not count a signed-in visitor', async () => {
		const limiter = createLocalLimiter(0, '1 m');
		expect(await admitRender({ search: '?q=x' }, true, limiter)).toBe('render');
	});
});

describe('admitDynamicRender', () => {
	it('counts each page apart and never a signed-in visitor', async () => {
		const limiter = createLocalLimiter(1, '1 m');
		expect(await admitDynamicRender('/a', false, limiter)).toBe(true);
		expect(await admitDynamicRender('/a', false, limiter)).toBe(false);
		expect(await admitDynamicRender('/b', false, limiter)).toBe(true);
		expect(await admitDynamicRender('/a', true, limiter)).toBe(true);
	});
});
