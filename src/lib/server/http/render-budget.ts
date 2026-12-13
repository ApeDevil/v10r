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
 * A signed-in reader is served the same files as anyone; what still renders for them is request
 * state and the declared dynamic pages. Each account has a budget of its own, of the same size, so
 * one account cannot spend the budget of the visitors without one, nor render without bound. It is
 * also counted per instance: an account reaching N instances renders at most N budgets. A suspended
 * account and an invalid session count with the visitors without an account.
 */
import { building } from '$app/env';
import { createLocalLimiter, type Limiter } from './rate-limit.ts';

/** Renders per instance per window. A person changes a view a few times a minute. */
export const RENDER_BUDGET = { renders: 60, window: '1 m' } as const;

const instance = createLocalLimiter(RENDER_BUDGET.renders, RENDER_BUDGET.window);
const perAccount = createLocalLimiter(RENDER_BUDGET.renders, RENDER_BUDGET.window);

/** The account a validated session names, as `locals.user` carries it. */
export type RenderReader = { id: string; banned?: boolean | null } | null | undefined;

/** The key a render is counted under: the reader's own account, or everyone without one. */
function accountKey(reader: RenderReader): string | null {
	return reader && !reader.banned ? `account:${reader.id}` : null;
}

export interface RenderBudgets {
	visitors: Limiter;
	accounts: Limiter;
}

/**
 * What to do with a request for a page that is also a file: render it, send it to the file, or,
 * when it already asks for nothing a file could not answer, refuse it.
 */
export type RenderAdmission = 'render' | 'file' | 'refuse';

export async function admitRender(
	url: Pick<URL, 'search'>,
	reader: RenderReader,
	budgets: RenderBudgets = { visitors: instance, accounts: perAccount },
): Promise<RenderAdmission> {
	// The build renders every page once to write its file; there is no request to bound.
	if (building) return 'render';
	const account = accountKey(reader);
	const counted = account ? budgets.accounts.limit(account) : budgets.visitors.limit('instance');
	if ((await counted).success) return 'render';
	return url.search.length > 1 ? 'file' : 'refuse';
}

/** Said when the budget is spent and there is no file to send the request to. */
export const RENDER_REFUSED = 'This page is busy. Its plain address still works; try this one again in a minute.';

/**
 * Renders of one declared dynamic page (`DYNAMIC_PUBLIC_ROUTES`) per instance per window: once for
 * all visitors without an account together, and once for each account.
 *
 * Those pages have no file: every request is a render, and most of them read a database, Redis,
 * storage or a model service that has a free quota. A person views a page a few times a minute;
 * past this, the request is refused before anything is rendered or read (`dynamicRenderBudget` in
 * `render-budget.hook.ts`), so a crawl that ignores robots and the crawlable address spends an
 * invocation and a few milliseconds per request, not a render and the service's quota.
 */
export const DYNAMIC_RENDER_BUDGET = { renders: 60, window: '1 m' } as const;

const dynamicInstance = createLocalLimiter(DYNAMIC_RENDER_BUDGET.renders, DYNAMIC_RENDER_BUDGET.window);
const dynamicPerAccount = createLocalLimiter(DYNAMIC_RENDER_BUDGET.renders, DYNAMIC_RENDER_BUDGET.window);

/** Whether this instance still renders `routeId` for this reader. */
export async function admitDynamicRender(
	routeId: string,
	reader: RenderReader,
	budgets: RenderBudgets = { visitors: dynamicInstance, accounts: dynamicPerAccount },
): Promise<boolean> {
	if (building) return true;
	const account = accountKey(reader);
	const counted = account ? budgets.accounts.limit(`${routeId} ${account}`) : budgets.visitors.limit(routeId);
	return (await counted).success;
}

/** Said when a declared dynamic page has spent its budget on this instance. */
export const DYNAMIC_RENDER_REFUSED = 'This page is busy. Try it again in a minute.';
