/**
 * Static delivery: a public page is a file on the CDN unless the request carries something only
 * the server can answer.
 *
 * Every public page was a server render, so every request for one cost an invocation, and in
 * December 2026 a crawl of such pages cost about $80 in four days (docs/stack/ops/cost-safety.md).
 * Now the build writes each public page as a file (`prerender = 'auto'` on the public layout),
 * and the deployment serves that file without running anything. What differs per visitor (style,
 * theme, sidebar width, the pageview) is applied in the browser.
 *
 * Three things keep a public page out of that rule, and each is declared here:
 *
 *  - `DYNAMIC_PUBLIC_ROUTES`: the page cannot be a file at all, with the reason.
 *  - `REQUEST_STATE`: the page is a file for the address alone, and a request that carries the
 *    listed state goes to the function instead, as before.
 *  - `VISITOR_COOKIE_PATTERN`: a signed-in visitor's shell is personal, so their requests for
 *    any public page go to the function.
 *
 * `scripts/build/static-delivery-routes.ts` writes the last two into the deployment's routing table;
 * `static-delivery.gate.test.ts` holds these declarations and the route files equal.
 */
import { PUBLIC_ROUTE_PREFIX } from './crawlable-address.ts';

/** Why a public page is rendered per request. */
export type DynamicReason =
	/** It posts a form to its own actions. */
	| 'form'
	/** It shows what a database or a service holds right now. */
	| 'live'
	/** What it shows is decided by the request itself: a search, an experiment round. */
	| 'request'
	/** It needs a response header of its own (`X-Robots-Tag`). */
	| 'header';

/**
 * Public routes that stay server-rendered. A key ending in `/*` covers the routes below it.
 * Each of these routes says `export const prerender = false`; the gate holds the two equal.
 */
export const DYNAMIC_PUBLIC_ROUTES: Readonly<Record<string, DynamicReason>> = {
	'/blog/*': 'live',
	'/search': 'request',
	'/feedback': 'form',
	// The postal address stays out of search snippets by a response header.
	'/impressum': 'header',
	'/privacy': 'header',
	// Each request renders under its experiment round, and the surface has a runtime switch.
	'/showcases/3d/product-browser/[...class]': 'request',
	'/showcases/3d/product-browser/glyphs': 'request',
	'/showcases/experiences/[[experience]]': 'request',
	// The conversation to open is named by the address.
	'/showcases/ai/chatbot': 'request',
	'/showcases/ai/deskbot': 'request',
	'/showcases/abuse/ai-budget': 'live',
	'/showcases/abuse/captcha': 'live',
	'/showcases/analytics/funnels': 'live',
	'/showcases/analytics/journeys': 'live',
	'/showcases/analytics/my-data': 'live',
	'/showcases/analytics/overview': 'live',
	'/showcases/analytics/privacy': 'live',
	'/showcases/cycle/*': 'live',
	'/showcases/db/cache/connection': 'form',
	'/showcases/db/cache/ephemeral': 'form',
	'/showcases/db/cache/patterns': 'form',
	'/showcases/db/graph/connection': 'form',
	'/showcases/db/graph/model': 'form',
	'/showcases/db/graph/traversal': 'form',
	'/showcases/db/relational/connection': 'form',
	'/showcases/db/relational/mutability': 'form',
	'/showcases/db/relational/types': 'form',
	'/showcases/db/storage/connection': 'form',
	'/showcases/db/storage/objects': 'form',
	'/showcases/db/storage/transfer': 'form',
	'/showcases/desk/*': 'live',
	'/showcases/external-service': 'form',
	'/showcases/forms/advanced/confirm': 'form',
	'/showcases/forms/advanced/draft': 'form',
	'/showcases/forms/advanced/edit': 'form',
	'/showcases/forms/advanced/reset': 'form',
	'/showcases/forms/basics/contact': 'form',
	'/showcases/forms/basics/settings': 'form',
	'/showcases/forms/patterns/dependent': 'form',
	'/showcases/forms/patterns/dynamic': 'form',
	'/showcases/forms/patterns/wizard': 'form',
	'/showcases/forms/validation/async': 'form',
	'/showcases/forms/validation/realtime': 'form',
	'/showcases/forms/validation/server': 'form',
	'/showcases/jobs': 'live',
	'/showcases/name-check': 'form',
	'/showcases/notifications/channels': 'live',
	'/showcases/notifications/pipeline': 'form',
	'/showcases/notifications/send': 'form',
	'/showcases/privacy/retention': 'live',
	'/showcases/toolkits/image-kit': 'form',
	'/showcases/toolkits/image-metadata': 'form',
	'/showcases/workers': 'live',
};

/**
 * The `DYNAMIC_PUBLIC_ROUTES` key that covers a public route (`/blog/[slug]`, without the route-id
 * prefix), or null when the route is a file.
 */
export function dynamicPublicRoute(route: string): string | null {
	for (const key of Object.keys(DYNAMIC_PUBLIC_ROUTES)) {
		const covers = key.endsWith('/*')
			? route === key.slice(0, -2) || route.startsWith(key.slice(0, -1))
			: route === key;
		if (covers) return key;
	}
	return null;
}

/** What a request can carry that the file of a page cannot answer. */
export interface RequestState {
	/** Query parameters only the server can answer: a request that carries one is rendered. */
	query: readonly string[];
	/**
	 * Query parameters the page reads itself, in the browser: the file answers a request that
	 * carries them. What they select must already be in the file.
	 */
	browserQuery?: readonly string[];
	/** Cookies the page's load reads. */
	cookies?: readonly string[];
	/** The load lays the page out differently for a phone. */
	compactScreen?: true;
}

/**
 * Statically delivered routes whose load also reads the request. The file is the page at its bare
 * address for a wide screen with nothing remembered; a request carrying any of this is rendered,
 * except what `browserQuery` names.
 * Keyed like `CRAWLABLE_QUERY`, by route id.
 */
export const REQUEST_STATE: Readonly<Record<string, RequestState>> = {
	[`${PUBLIC_ROUTE_PREFIX}/ontology`]: {
		query: ['perspective', 'id', 'from', 'rel', 'q', 'kind', 'maturity', 'group', 'all'],
		cookies: ['atlas-perspective'],
		compactScreen: true,
	},
	// The file holds all five Explorer readings; the reading, the stage to go back to and the
	// finder's narrowing are read from the address in the browser
	// (#lib/ontology/anatomy-reader-state.ts). A settled condition changes what the planner computes.
	[`${PUBLIC_ROUTE_PREFIX}/ontology/[id]`]: {
		query: ['cond'],
		browserQuery: ['view', 'from', 'rel', 'q', 'kind', 'maturity', 'group'],
	},
	[`${PUBLIC_ROUTE_PREFIX}/docs/pattern-library/explorer`]: {
		query: ['id', 'view', 'cond', 'q', 'kind', 'maturity', 'group'],
	},
};

/**
 * A session cookie in the only shape Better Auth writes, as a regular expression source: a
 * 32-character token, a dot and its 44-character HMAC signature, URL-encoded (`=` as `%3D`, `+`
 * and `/` as `%2B` and `%2F`). Matched under either name Better Auth gives the cookie. A value of
 * any other shape cannot verify, so it is not worth a function run: the routing table serves such
 * a request the page's file, and the hook skips the session read. A forgery of the right shape
 * still costs one run, and one signature check, before it reads as anonymous.
 * `session-cookie-shape.test.ts` holds it against cookies Better Auth's own signer writes.
 */
export const SESSION_COOKIE_PATTERN =
	'better-auth\\.session_token=[A-Za-z0-9]{32}\\.(?:[A-Za-z0-9]|%2[BbFf]|[+/]){43}(?:%3[Dd]|=)';

/**
 * What in a request's `Cookie` header makes the visitor's shell personal, as a regular expression
 * source: a session cookie of the shape above, the owner's debug pairing, and a custom palette,
 * whose colours only the server can resolve. A request for a public page that carries one of them
 * is rendered, whatever the page.
 */
export const VISITOR_COOKIE_PATTERN = `${SESSION_COOKIE_PATTERN}|v10r_debug_owner=|v10r_style=[^;]*CP_`;

/**
 * Folders of published files that any origin may read (`Access-Control-Allow-Origin: *`): the
 * portable experience package, which a sandboxed chat preview (an opaque origin) fetches and
 * loads as a script with Subresource Integrity (issue #59). Public files without credentials;
 * the header is written into the routing table, so the platform's default does not decide it.
 */
export const CROSS_ORIGIN_FILES: readonly string[] = ['/showcases/3d/product-browser/'];
