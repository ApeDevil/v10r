import { describe, expect, it, vi } from 'vitest';

vi.mock('$app/env', () => ({ building: false, dev: false }));

import { PUBLIC_ROUTE_PREFIX } from './crawlable-address.ts';
import { dynamicRenderBudget } from './render-budget.hook.ts';
import { DYNAMIC_RENDER_BUDGET } from './render-budget.ts';

async function ask(routeId: string, user: object | null = null) {
	const resolve = vi.fn(async () => new Response('rendered'));
	const event = { route: { id: routeId }, isSubRequest: false, locals: { user } };
	const response = await dynamicRenderBudget({ event, resolve } as unknown as Parameters<
		typeof dynamicRenderBudget
	>[0]);
	return { response, rendered: resolve.mock.calls.length > 0 };
}

describe('dynamicRenderBudget', () => {
	it('renders a declared dynamic page within its budget, then refuses it before any work', async () => {
		const route = `${PUBLIC_ROUTE_PREFIX}/showcases/db/graph/traversal`;
		for (let i = 0; i < DYNAMIC_RENDER_BUDGET.renders; i++) expect((await ask(route)).rendered).toBe(true);
		const { response, rendered } = await ask(route);
		expect(rendered).toBe(false);
		expect(response.status).toBe(503);
		expect(response.headers.get('retry-after')).toBe('60');
		expect(response.headers.get('cache-control')).toBe('private, no-store');
		// Another page keeps its own budget; an account has a budget of its own.
		expect((await ask(`${PUBLIC_ROUTE_PREFIX}/showcases/db/graph/model`)).rendered).toBe(true);
		expect((await ask(route, { id: 'u' })).rendered).toBe(true);
	});

	it('bounds one account as it bounds the visitors without one, before any work', async () => {
		const route = `${PUBLIC_ROUTE_PREFIX}/showcases/db/graph/model`;
		for (let i = 0; i < DYNAMIC_RENDER_BUDGET.renders; i++)
			expect((await ask(route, { id: 'busy' })).rendered).toBe(true);
		const { response, rendered } = await ask(route, { id: 'busy' });
		expect(rendered).toBe(false);
		expect(response.status).toBe(503);
		expect((await ask(route, { id: 'other' })).rendered).toBe(true);
	});

	it('never counts a page that is a file, or a route outside the public pages', async () => {
		for (let i = 0; i <= DYNAMIC_RENDER_BUDGET.renders; i++) {
			expect((await ask(`${PUBLIC_ROUTE_PREFIX}/docs/[...slug]`)).rendered).toBe(true);
			expect((await ask('/[[locale=locale]]/admin')).rendered).toBe(true);
		}
	});
});
