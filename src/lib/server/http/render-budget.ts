/**
 * Render budget: how many pages one instance renders per minute for requests that carry request
 * state (#lib/server/http/static-delivery.ts).
 *
 * A statically delivered page costs nothing to serve until a request carries something only the
 * server can answer; then it is rendered, and the addresses that can ask for that are without
 * end (a filter, a selection, a settled condition). Robots rules and `nofollow` keep a polite
 * crawler away. This is the bound for one that is not polite: past the budget a request is sent
 * to the page's file instead, which is the same page with nothing asked. The reader loses the
 * filter for a moment; the instance spends a redirect where it would have spent a render.
 *
 * Counted in this process, never in Redis: the count is taken on exactly the requests a crawl
 * multiplies, and a shared counter would be one metered command for each of them
 * (docs/stack/ops/cost-safety.md). Each instance therefore has its own budget, and what is bounded
 * is the rendering one instance does, not the number of requests that reach it.
 *
 * A signed-in visitor is not counted: an account is a bound of its own. They are served the same
 * files as anyone; what still renders for them is request state and the declared dynamic pages.
 */
import { building } from '$app/env';
import { createLocalLimiter, type Limiter } from './rate-limit.ts';

/** Renders per instance per window. A person changes a view a few times a minute. */
export const RENDER_BUDGET = { renders: 60, window: '1 m' } as const;

const instance = createLocalLimiter(RENDER_BUDGET.renders, RENDER_BUDGET.window);

/**
 * What to do with a request for a page that is also a file: render it, send it to the file, or,
 * when it already asks for nothing a file could not answer, refuse it.
 */
export type RenderAdmission = 'render' | 'file' | 'refuse';

export async function admitRender(
	url: Pick<URL, 'search'>,
	signedIn: boolean,
	limiter: Limiter = instance,
): Promise<RenderAdmission> {
	// The build renders every page once to write its file; there is no request to bound.
	if (building || signedIn) return 'render';
	if ((await limiter.limit('instance')).success) return 'render';
	return url.search.length > 1 ? 'file' : 'refuse';
}

/** Said when the budget is spent and there is no file to send the request to. */
export const RENDER_REFUSED = 'This page is busy. Its plain address still works; try this one again in a minute.';

/**
 * Renders of one declared dynamic page (`DYNAMIC_PUBLIC_ROUTES`) per instance per window, for
 * visitors who are not signed in.
 *
 * Those pages have no file: every request is a render, and most of them read a database, Redis,
 * storage or a model service that has a free quota. A person views a page a few times a minute;
 * past this, the request is refused before anything is rendered or read (`dynamicRenderBudget` in
 * `render-budget.hook.ts`), so a crawl that ignores robots and the crawlable address spends an
 * invocation and a few milliseconds per request, not a render and the service's quota.
 */
export const DYNAMIC_RENDER_BUDGET = { renders: 60, window: '1 m' } as const;

const dynamicInstance = createLocalLimiter(DYNAMIC_RENDER_BUDGET.renders, DYNAMIC_RENDER_BUDGET.window);

/** Whether this instance still renders `routeId` for a visitor who is not signed in. */
export async function admitDynamicRender(
	routeId: string,
	signedIn: boolean,
	limiter: Limiter = dynamicInstance,
): Promise<boolean> {
	if (building || signedIn) return true;
	return (await limiter.limit(routeId)).success;
}

/** Said when a declared dynamic page has spent its budget on this instance. */
export const DYNAMIC_RENDER_REFUSED = 'This page is busy. Try it again in a minute.';
