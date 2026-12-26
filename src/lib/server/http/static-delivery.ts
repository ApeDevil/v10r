/**
 * Static delivery: a public page is a file on the CDN unless the request carries something only
 * the server can answer.
 *
 * A server-rendered page costs an invocation per request: in December 2026 a crawl of such pages
 * cost about $80 in four days (docs/stack/ops/cost-safety.md). So the build writes each public page as a file (`prerender = 'auto'` on the public layout),
 * and the deployment serves that file without running anything. What differs per visitor (style,
 * theme, sidebar width, the pageview, the signed-in account) is applied in the browser.
 * A signed-in reader gets the same file as anyone else; the application shell asks
 * `GET /api/account/shell` for the account once per document (#lib/state/account-shell.svelte.ts),
 * so no file holds private state and no reader's account costs a render of the page.
 *
 * Three things keep a public page out of that rule, and each is declared here:
 *
 *  - `DYNAMIC_PUBLIC_ROUTES`: the page cannot be a file at all, with the reason.
 *  - `REQUEST_STATE`: the page is a file for the address alone, and a request that carries the
 *    listed state goes to the function instead.
 *  - `VISITOR_COOKIE_PATTERN`: a visitor whose shell only the server can draw (the owner's debug
 *    pairing, a custom palette), so their requests for any public page go to the function.
 *
 * Three groups of those dynamic routes still answer most page requests without a function:
 *
 *  - `FORM_PAGE_FILES`: the blank form is a file; its posts and data requests run the function.
 *  - `SIGNED_OUT_PAGE_FILES`: the page a reader without a session gets is a file.
 *  - `SIGN_IN_FIRST_PAGES`: a request without a session is sent to sign-in by the routing table.
 *
 * `scripts/build/static-delivery-routes.ts` writes the last five into the deployment's routing table;
 * `static-delivery.gate.test.ts` holds these declarations and the route files equal.
 */
import {
	ATLAS_PERSPECTIVE_COOKIE,
	ATLAS_PERSPECTIVES,
	OPENING_PERSPECTIVE,
	STAGE_PERSPECTIVES,
} from '#lib/ontology/atlas-layout.ts';
import { LEGAL_PAGE_HEADERS } from '#lib/server/legal/index.ts';
import { PUBLIC_ROUTE_PREFIX } from './crawlable-address.ts';

/** Why a public page is rendered per request. */
export type DynamicReason =
	/** It posts a form to its own actions. */
	| 'form'
	/** It shows what a database or a service holds right now. */
	| 'live'
	/** What it shows is decided by the request itself: a search, an experiment round. */
	| 'request';

/**
 * Public routes that stay server-rendered. A key ending in `/*` covers the routes below it.
 * Each of these routes says `export const prerender = false`; the gate holds the two equal.
 */
export const DYNAMIC_PUBLIC_ROUTES: Readonly<Record<string, DynamicReason>> = {
	'/blog/*': 'live',
	'/search': 'request',
	'/feedback': 'form',
	// Each request renders under its experiment round, and the surface has a runtime switch.
	'/showcases/3d/product-browser/[...class]': 'request',
	'/showcases/3d/product-browser/glyphs': 'request',
	'/showcases/experiences/[[experience]]': 'request',
	// A signed-in reader's own conversations; the address names the one to open.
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
 * Form pages whose load takes no argument and whose component reads no account, so the blank form is
 * one document per language for every reader. SvelteKit writes no file for a page with actions, so `scripts/build/form-page-files.ts`
 * renders the page without them. A visitor whose shell is personal still gets the rendered page.
 */
export const FORM_PAGE_FILES: readonly string[] = [
	'/showcases/db/storage/transfer',
	'/showcases/forms/advanced/confirm',
	'/showcases/forms/advanced/edit',
	'/showcases/forms/advanced/reset',
	'/showcases/forms/basics/contact',
	'/showcases/forms/basics/settings',
	'/showcases/forms/patterns/dependent',
	'/showcases/forms/patterns/dynamic',
	'/showcases/forms/patterns/wizard',
	'/showcases/forms/validation/async',
	'/showcases/forms/validation/realtime',
	'/showcases/forms/validation/server',
];

/** Where the file of a form page is published: under a name no page address can have. */
export const formPageFile = (pagePath: string) => `${pagePath}/_form.html`;

/**
 * Pages that differ between readers only by their account, so everyone without a session gets one
 * document per language (`scripts/build/signed-out-page-files.ts`). A request whose cookie has the
 * shape of a session still reaches the function: these components read the account while they
 * render, and a file would show a signed-in reader the signed-out page.
 */
export const SIGNED_OUT_PAGE_FILES: readonly string[] = ['/showcases/ai/chatbot', '/showcases/forms/advanced/draft'];

/** Where the signed-out file of a page is published: under a name no page address can have. */
export const signedOutPageFile = (pagePath: string) => `${pagePath}/_signed-out.html`;

/**
 * Pages whose load does nothing for a visitor without an account but send them to sign-in. The
 * routing table gives that answer when no cookie has the shape of a session; the load still
 * decides for every request that carries one.
 */
export const SIGN_IN_FIRST_PAGES: readonly string[] = [
	'/showcases/notifications/pipeline',
	'/showcases/notifications/send',
	'/showcases/toolkits/image-kit',
	'/showcases/toolkits/image-metadata',
];

/** Pages that moved, former address to present one: the routing table redirects each, so old links keep working. */
export const MOVED_PAGES: Readonly<Record<string, string>> = { '/ced': '/cost-efficiency' };

/**
 * Public pages whose file leaves with response headers of its own, by page path: the routing table
 * sends them with the page in every language. The page's load sets the same headers on a rendered
 * request (a visitor whose shell is personal, the dev server).
 */
export const PAGE_FILE_HEADERS: Readonly<Record<string, Readonly<Record<string, string>>>> = {
	'/impressum': LEGAL_PAGE_HEADERS,
	'/privacy': LEGAL_PAGE_HEADERS,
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
	/**
	 * One request state with a small closed set of values, each written as a file of its own by
	 * the build (`scripts/build/request-state-files.ts`). A request that carries one of them and
	 * nothing else of the route's state is answered by that file; with anything more it is
	 * rendered as before.
	 */
	files?: RequestStateFiles;
}

export interface RequestStateFiles {
	/** The query parameter, from `query`, and every value it has. */
	query: string;
	values: readonly string[];
	/** The value the page's own file already draws: answered by that file, not written again. */
	pageDefault?: string;
	/** The cookie, from `cookies`, that keeps one of them for the bare address, and the values it keeps. */
	remembered?: { cookie: string; values: readonly string[] };
}

/**
 * Names, on a request the build makes, the query of the file it writes for one request state
 * (`requestQuery`). Read only while building: at run time it is a header like any other.
 */
export const FILE_QUERY_HEADER = 'x-v10r-file-query';

/**
 * Where the file of one request-state value is published: beside the page, under a folder no page
 * address can name (`/ontology/_perspective/wheel.html`). Its canonical link and its hydration
 * are the page's own address, because it is rendered from that address.
 */
export function requestStateFile(pagePath: string, files: RequestStateFiles, value: string): string {
	return value === files.pageDefault ? pagePath : `${pagePath}/_${files.query}/${value}.html`;
}

/**
 * Statically delivered routes whose load also reads the request. The file is the page at its bare
 * address for a wide screen with nothing remembered; a request carrying any of this is rendered,
 * except what `browserQuery` names and what `files` writes.
 * Keyed like `CRAWLABLE_QUERY`, by route id.
 */
export const REQUEST_STATE: Readonly<Record<string, RequestState>> = {
	// The five perspectives are files: the address that names one, and a remembered stage
	// perspective on the bare address, are answered without a render. Each file holds every record
	// and relationship; the selection, the filters and the relationship types drawn are read from
	// the address in the browser (#lib/ontology/atlas-reader-state.ts). Only a search is rendered.
	[`${PUBLIC_ROUTE_PREFIX}/ontology`]: {
		query: ['perspective', 'q'],
		browserQuery: ['id', 'from', 'rel', 'kind', 'maturity', 'group', 'all'],
		cookies: [ATLAS_PERSPECTIVE_COOKIE],
		files: {
			query: 'perspective',
			values: ATLAS_PERSPECTIVES,
			pageDefault: OPENING_PERSPECTIVE,
			remembered: { cookie: ATLAS_PERSPECTIVE_COOKIE, values: STAGE_PERSPECTIVES },
		},
	},
	// The file holds all five Explorer readings; the reading, the stage to go back to and the
	// finder's narrowing are read from the address in the browser
	// (#lib/ontology/anatomy-reader-state.ts). A settled condition changes only the adoption reading:
	// on a `cond` address the file answers and the browser asks for that plan once the reading is
	// open; a condition's form submits `settle`, which is rendered.
	[`${PUBLIC_ROUTE_PREFIX}/ontology/[id]`]: {
		query: ['settle'],
		browserQuery: ['cond', 'view', 'from', 'rel', 'q', 'kind', 'maturity', 'group'],
	},
	[`${PUBLIC_ROUTE_PREFIX}/docs/pattern-library/explorer`]: {
		query: ['id', 'view', 'cond', 'q', 'kind', 'maturity', 'group'],
	},
};

/**
 * A session cookie in the only shape Better Auth writes, as a regular expression source: a
 * 32-character token, a dot and its 44-character HMAC signature, URL-encoded (`=` as `%3D`, `+`
 * and `/` as `%2B` and `%2F`). Matched under either name Better Auth gives the cookie. A value of
 * any other shape cannot verify, so the hook skips the session read for it. Public pages no longer
 * route on it: the routing table serves a signed-in reader the page's file like anyone else.
 * `session-cookie-shape.test.ts` holds it against cookies Better Auth's own signer writes.
 */
export const SESSION_COOKIE_PATTERN =
	'better-auth\\.session_token=[A-Za-z0-9]{32}\\.(?:[A-Za-z0-9]|%2[BbFf]|[+/]){43}(?:%3[Dd]|=)';

/**
 * What in a request's `Cookie` header makes a visitor's shell something only the server can draw,
 * as a regular expression source: the owner's debug pairing, and a custom palette, whose colours
 * only the server can resolve. A request for a public page that carries one of them is rendered,
 * whatever the page. A session cookie is not among them: the signed-in account is drawn in the
 * browser, from a private endpoint.
 */
export const VISITOR_COOKIE_PATTERN = 'v10r_debug_owner=|v10r_style=[^;]*CP_';

/**
 * Folders of published files that any origin may read (`Access-Control-Allow-Origin: *`): the
 * portable experience package, which a sandboxed chat preview (an opaque origin) fetches and
 * loads as a script with Subresource Integrity. Public files without credentials;
 * the header is written into the routing table, so the platform's default does not decide it.
 */
export const CROSS_ORIGIN_FILES: readonly string[] = ['/showcases/3d/product-browser/'];
