import type { Handle } from '@sveltejs/kit/hooks';
import { dev } from '$app/env';
import { PUBLIC_ROUTE_PREFIX } from './crawlable-address.ts';
import { durationMs } from './rate-limit.ts';
import { admitDynamicRender, DYNAMIC_RENDER_BUDGET, DYNAMIC_RENDER_REFUSED } from './render-budget.ts';
import { dynamicPublicRoute } from './static-delivery.ts';

/**
 * Dynamic render budget: a public page that is rendered per request (`DYNAMIC_PUBLIC_ROUTES`) is
 * rendered at most `DYNAMIC_RENDER_BUDGET` times per minute per instance for all visitors without an
 * account together, and as often again for each account. Past it the request gets a 503 before the page's load runs: no render, no database,
 * no Redis, no model call (docs/foundation/cost-efficient-design.md, containment and degradation).
 *
 * Runs after the session is read, so only a validated session counts as an account. Every method counts:
 * a form post runs the page's action, which reads and writes the same services.
 */
export const dynamicRenderBudget: Handle = async ({ event, resolve }) => {
	const routeId = event.route.id;
	if (dev || event.isSubRequest || !routeId?.startsWith(`${PUBLIC_ROUTE_PREFIX}/`)) return resolve(event);
	if (dynamicPublicRoute(routeId.slice(PUBLIC_ROUTE_PREFIX.length)) === null) return resolve(event);
	if (await admitDynamicRender(routeId, event.locals.user)) return resolve(event);
	return new Response(DYNAMIC_RENDER_REFUSED, {
		status: 503,
		headers: {
			'Content-Type': 'text/plain; charset=utf-8',
			'Cache-Control': 'private, no-store',
			'Retry-After': String(Math.ceil(durationMs(DYNAMIC_RENDER_BUDGET.window) / 1000)),
		},
	});
};
