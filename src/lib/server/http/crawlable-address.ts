/**
 * Crawlable address: the part of a public page's address that a non-interactive client may ask for.
 *
 * A page whose address is its state offers one link per state it can reach. A person follows a few
 * of them; a crawler follows all of them, and every one is a server render. The Ontology Atlas
 * offered eleven three-state planner conditions on one record as plain links, which is more
 * addresses than a crawler can ever finish, and in December 2026 crawlers spent four days trying
 * (docs/stack/ops/cost-safety.md).
 *
 * The rule: a public page route answers a non-interactive client only on its crawlable address,
 * the path plus the query parameters the route lists here. Anything else in the query is dropped
 * by a redirect to that address, before any rendering. Interactive clients (a browser navigation,
 * a client-side data request) keep the whole address, so a shared link still opens the state it
 * names. A route not listed has no crawlable query: the path alone.
 *
 * `crawlable-address.gate.test.ts` fails when a public route reads the query without an entry here.
 */

/** Marks a route whose whole query is its address by design; say why at the entry. */
export const WHOLE_QUERY = '*';

/** Public page routes live under this route-id prefix. */
export const PUBLIC_ROUTE_PREFIX = '/[[locale=locale]]/(public)';

/**
 * Route id → the query parameters a non-interactive client may address.
 * Every listed parameter must have a small closed set of values or no links that vary it.
 */
export const CRAWLABLE_QUERY: Readonly<Record<string, readonly string[] | typeof WHOLE_QUERY>> = {
	// Five Atlas perspectives. `id`, the finder and `rel` narrow what is drawn: reader state.
	[`${PUBLIC_ROUTE_PREFIX}/ontology`]: ['perspective'],
	// Five Explorer perspectives. `cond`, `settle`, `from` and the finder's state are reader state.
	[`${PUBLIC_ROUTE_PREFIX}/ontology/[id]`]: ['view'],
	// A redirect into the Atlas; it only needs to know which record and which perspective.
	[`${PUBLIC_ROUTE_PREFIX}/docs/pattern-library/explorer`]: ['id', 'view'],
	[`${PUBLIC_ROUTE_PREFIX}/blog`]: ['page'],
	[`${PUBLIC_ROUTE_PREFIX}/blog/tag/[tag]`]: ['page'],
	[`${PUBLIC_ROUTE_PREFIX}/blog/domain/[domain]`]: ['page'],
	// Free text, but no page links to a query: nothing to walk.
	[`${PUBLIC_ROUTE_PREFIX}/search`]: ['q'],
	// Pages link here with themselves as `from` once they run in a browser; their files link to
	// the plain form. A crawler that runs scripts still gets one address. A person keeps the
	// parameters.
	[`${PUBLIC_ROUTE_PREFIX}/feedback`]: [],
	[`${PUBLIC_ROUTE_PREFIX}/showcases/analytics/overview`]: ['range'],
	[`${PUBLIC_ROUTE_PREFIX}/showcases/analytics/funnels`]: ['range'],
	[`${PUBLIC_ROUTE_PREFIX}/showcases/3d/product-browser/[...class]`]: ['round'],
	// An open explainer (`explain`, with its mode, step and element) is a reader's overlay on the
	// page: a crawler reads the page under it.
	[`${PUBLIC_ROUTE_PREFIX}/showcases/3d/product-browser/glyphs`]: [],
	// A portable experience is read by agents through its address: the address is the contract
	// (docs/blueprint/experiences/portable-experiences.md). Its states are reached by forms and
	// controls, not by a link per state.
	[`${PUBLIC_ROUTE_PREFIX}/showcases/experiences/[[experience]]`]: WHOLE_QUERY,
};

/** True for the route ids this rule governs: public pages and the endpoints beside them. */
export function hasCrawlableAddress(routeId: string | null | undefined): routeId is string {
	return routeId === PUBLIC_ROUTE_PREFIX || (routeId?.startsWith(`${PUBLIC_ROUTE_PREFIX}/`) ?? false);
}

/**
 * The crawlable address of this request, as `pathname + search`, or null when the request is
 * already on it (or the route is not governed). Listed parameters keep their order and repeats.
 */
export function crawlableAddress(
	routeId: string | null | undefined,
	url: Pick<URL, 'pathname' | 'search'>,
): string | null {
	if (!hasCrawlableAddress(routeId) || url.search === '' || url.search === '?') return null;
	const allowed = CRAWLABLE_QUERY[routeId] ?? [];
	if (allowed === WHOLE_QUERY) return null;
	const kept = new URLSearchParams();
	let dropped = false;
	for (const [key, value] of new URLSearchParams(url.search)) {
		if (allowed.includes(key)) kept.append(key, value);
		else dropped = true;
	}
	if (!dropped) return null;
	const search = kept.toString();
	return search ? `${url.pathname}?${search}` : url.pathname;
}
