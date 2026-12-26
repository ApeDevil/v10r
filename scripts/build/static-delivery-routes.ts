/**
 * Write static delivery into the deployment's routing table (`.vercel/output/config.json`).
 *
 * The build writes every public page as a file, and Vercel serves a file before it looks at any
 * function. That is the point (#lib/server/http/static-delivery.ts), and it leaves seven things
 * this step adds to the table, ahead of the file lookup:
 *
 *  1. A request the file cannot answer goes to the route's function: a visitor whose shell is
 *     personal (`VISITOR_COOKIE_PATTERN`), or a page whose load reads something the request
 *     carries (`REQUEST_STATE`), unless the build wrote a file for exactly that state
 *     (`RequestState.files`, `request-state-files.ts`).
 *  2. A file leaves with the security headers the hook gives a rendered page, and a page that
 *     needs headers of its own (`PAGE_FILE_HEADERS`) with those.
 *  3. The docs Markdown layer keeps its contract: a browser opening the `.md` address of a doc is
 *     sent to its page by the table itself, an explicit `Accept: text/markdown` on a docs page
 *     still reaches the hook that answers it, and the `Link` headers the hook adds travel with
 *     the files.
 *  4. A prerendered endpoint written without an extension (`/api/search-index/en`) leaves as the
 *     JSON it is, not as `application/octet-stream`, so the CDN may compress it; the web app
 *     manifest of each language leaves as `application/manifest+json`.
 *  5. The table stays small. The adapter writes two routes per page file; a few thousand pages
 *     would pass Vercel's limit on routes per deployment, so those pairs are folded into a few
 *     routes that match the same paths.
 *  6. The former address of a page (`MOVED_PAGES`) is a permanent redirect, in every language.
 *  7. Page views of `FORM_PAGE_FILES`, `SIGNED_OUT_PAGE_FILES` and `SIGN_IN_FIRST_PAGES` are answered ahead of their functions.
 *
 * Runs after `vite build` and `carry-vercel-json.ts`, as part of `bun run build`. It refuses a
 * table it has already written, and a table whose shape it does not recognise.
 */
import { existsSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { BuildOutputConfig, BuildOutputRoute } from './carry-vercel-json.ts';
import { decide, type RouteCondition } from '../perf/serve-build-output.ts';
import { PUBLIC_ROUTE_PREFIX } from '../../src/lib/server/http/crawlable-address.ts';
import {
	CROSS_ORIGIN_FILES,
	FORM_PAGE_FILES,
	formPageFile,
	MOVED_PAGES,
	PAGE_FILE_HEADERS,
	REQUEST_STATE,
	type RequestState,
	requestStateFile,
	SESSION_COOKIE_PATTERN,
	SIGN_IN_FIRST_PAGES,
	SIGNED_OUT_PAGE_FILES,
	signedOutPageFile,
	VISITOR_COOKIE_PATTERN,
} from '../../src/lib/server/http/static-delivery.ts';
import { PAGE_SECURITY_HEADERS } from '../../src/lib/server/security/page-security-headers.ts';

type Route = BuildOutputRoute;

/** Route sources stay well under Vercel's length limit for one pattern. */
const MAX_PATTERN_CHARS = 3000;
/** Routes per deployment that Vercel accepts; the table is refused above it. */
export const MAX_ROUTES = 2048;

/** Any page address: no dot in the path, not an API or an asset. */
const PAGE = '(?!api/|_app/)[^.]*';
export const PAGE_SRC = `^/${PAGE}$`;

/**
 * A function route's source narrowed to page addresses: a path without a dot, or a page's
 * `__data.json`. A route with a rest parameter (`[...class]`) also matches the files published
 * beside its pages (`package-browser.html`, `glyphs.glb`); sent to the function before the file
 * lookup, those would be answered as an unknown page. After the lookup the file wins,
 * so only the routes this step puts ahead of it need the narrowing.
 */
export const pageAddressesOf = (src: string) => `^(?=[^.]*(?:/__data\\.json)?$)${src.replace(/^\^/, '')}`;

export const LOCALES = ['de', 'ru'];
const escape = (literal: string) => literal.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** The adapter's pair for one page file: `/x` is rewritten to `/x/`, and `/x/` redirects to `/x`. */
function pagePairAt(routes: Route[], index: number): string | null {
	const [serve, redirect] = [routes[index], routes[index + 1]];
	if (!serve?.src || !redirect?.src) return null;
	const isPair =
		Object.keys(serve).length === 2 &&
		serve.dest === `${serve.src}/` &&
		redirect.src === serve.dest &&
		redirect.status === 308 &&
		redirect.headers?.Location === serve.src;
	return isPair ? serve.src : null;
}

/** `/de/docs/x.md` → `/docs/x.md`, which the build wrote as a redirect per file. */
const isLocaleMarkdownRedirect = (route: Route) =>
	route.status === 308 &&
	/^\/(?:de|ru)\/docs\/.+\.md\/\?$/.test(route.src ?? '') &&
	(route.src ?? '').replace(/^\/(?:de|ru)/, '').replace(/\/\?$/, '') === route.headers?.Location;

/** Literal paths as alternations, each short enough to be one route source. */
export function alternations(paths: readonly string[]): string[] {
	const chunks: string[] = [];
	let current: string[] = [];
	let length = 0;
	for (const path of [...paths].sort()) {
		const literal = escape(path);
		if (current.length > 0 && length + literal.length + 1 > MAX_PATTERN_CHARS) {
			chunks.push(current.join('|'));
			current = [];
			length = 0;
		}
		current.push(literal);
		length += literal.length + 1;
	}
	if (current.length > 0) chunks.push(current.join('|'));
	return chunks;
}

/**
 * The page paths as route-source bodies. A page that exists in every language is written once
 * with an optional locale prefix, which is nearly all of them.
 */
export function pagePatterns(pages: readonly string[]): string[] {
	const languages = new Map<string, Set<string>>();
	for (const page of pages) {
		const localized = /^\/(de|ru)(\/.*)?$/.exec(page);
		const bare = localized ? (localized[2] ?? '') : page;
		const seen = languages.get(bare) ?? new Set<string>();
		seen.add(localized ? localized[1] : 'en');
		languages.set(bare, seen);
	}
	const everyLanguage: string[] = [];
	const single: string[] = [];
	for (const [bare, seen] of languages) {
		if (bare !== '' && seen.size === LOCALES.length + 1) everyLanguage.push(bare);
		else for (const language of seen) single.push(language === 'en' ? bare : `/${language}${bare}`);
	}
	return [
		...alternations(everyLanguage).map((body) => `(?:/(?:${LOCALES.join('|')}))?(?:${body})`),
		...alternations(single.filter((path) => path !== '/' && path !== '')).map((body) => `(?:${body})`),
	];
}

/** The page path of a public route id: `/[[locale=locale]]/(public)/ontology` → `/ontology`. */
export const publicPagePath = (routeId: string) => routeId.slice(PUBLIC_ROUTE_PREFIX.length);

/**
 * Routes that answer a request-state value with its file (`RequestState.files`): the page address
 * in any language, carrying that value and nothing else of the route's state, from a visitor whose
 * shell is not personal. Data requests are left to the function, which also remembers the choice.
 */
export function requestStateFileRoutes(routeId: string, state: RequestState, visitor: RouteCondition): Route[] {
	const files = state.files;
	if (!files) return [];
	const path = publicPagePath(routeId);
	const src = `^(/(?:${LOCALES.join('|')}))?${escape(path)}$`;
	const otherState = state.query.filter((key) => key !== files.query).map((key) => ({ type: 'query' as const, key }));
	const asked = files.values.map((value) => ({
		src,
		has: [{ type: 'query' as const, key: files.query, value: escape(value) }],
		missing: [...otherState, visitor],
		dest: `$1${requestStateFile(path, files, value)}`,
	}));
	const kept = files.remembered;
	const remembered = kept
		? kept.values.map((value) => ({
				src,
				has: [{ type: 'cookie' as const, key: kept.cookie, value: escape(value) }],
				missing: [{ type: 'query' as const, key: files.query }, ...otherState, visitor],
				dest: `$1${requestStateFile(path, files, value)}`,
			}))
		: [];
	return [...asked, ...remembered];
}

function requestStateRoutes(src: string, state: RequestState, dest: string): Route[] {
	const has: NonNullable<Route['has']>[number][] = [
		...state.query.map((key) => ({ type: 'query' as const, key })),
		...(state.cookies ?? []).map((key) => ({ type: 'cookie' as const, key })),
	];
	// Conditions in one route must all hold, so each gets a route of its own.
	return has.map((condition) => ({ src: pageAddressesOf(src), has: [condition], dest }));
}

const PAGE_VIEW = { methods: ['GET', 'HEAD'] };
const anyLanguage = (path: string) => `^(/(?:${LOCALES.join('|')}))?${escape(path)}$`;

export function formPageRoutes(visitor: RouteCondition): Route[] {
	return FORM_PAGE_FILES.map((path) => ({
		src: anyLanguage(path),
		...PAGE_VIEW,
		missing: [visitor],
		dest: `$1${formPageFile(path)}`,
	}));
}

const SESSION: RouteCondition = { type: 'header', key: 'cookie', value: `.*(?:${SESSION_COOKIE_PATTERN}).*` };

export function signedOutPageRoutes(visitor: RouteCondition): Route[] {
	return SIGNED_OUT_PAGE_FILES.map((path) => ({
		src: anyLanguage(path),
		...PAGE_VIEW,
		missing: [visitor, SESSION],
		dest: `$1${signedOutPageFile(path)}`,
	}));
}

export function signInRoutes(): Route[] {
	return SIGN_IN_FIRST_PAGES.map((path) => ({
		src: anyLanguage(path),
		...PAGE_VIEW,
		missing: [SESSION],
		status: 303,
		headers: { Location: '$1/auth/login', 'Cache-Control': 'private, no-store' },
	}));
}

export interface StaticDeliveryFacts {
	/** Docs pages that have a Markdown file beside them, as page paths (`/docs/stack/redis`). */
	markdownDocs: readonly string[];
	/** Prerendered endpoints that answer JSON from an address without an extension. */
	jsonFiles: readonly string[];
}

/** A new config with static delivery written into its routes. */
export function staticDeliveryRoutes(config: BuildOutputConfig, facts: StaticDeliveryFacts): BuildOutputConfig {
	const routes = config.routes ?? [];
	const filesystem = routes.findIndex((route) => route.handle === 'filesystem');
	if (filesystem === -1) throw new Error('static-delivery-routes: the routing table has no filesystem phase');
	if (routes.some((route) => route.src === PAGE_SRC && route.continue))
		throw new Error('static-delivery-routes: this routing table already carries static delivery');
	if (routes.at(-1)?.src !== '/.*') throw new Error('static-delivery-routes: the last route is not the catch-all');

	// What the adapter wrote before the file lookup: keep it, except the per-file routes.
	const before: Route[] = [];
	const pages: string[] = [];
	for (let index = 0; index < filesystem; index++) {
		const page = pagePairAt(routes, index);
		if (page) {
			pages.push(page);
			index++;
		} else if (!isLocaleMarkdownRedirect(routes[index])) before.push(routes[index]);
	}
	const leading = before.findIndex((route) => !route.continue);
	const always = before.slice(0, leading === -1 ? before.length : leading);
	const adapters = before.slice(always.length);

	// After the file lookup the adapter sends each route to the function that holds it. A request
	// a file cannot answer takes the same step before the lookup, so the function is the one the
	// route already had. (The catch-all function holds no route; it only answers "not found".)
	const publicRoutes = routes
		.slice(filesystem + 1)
		.filter((route): route is Route & { src: string; dest: string } =>
			Boolean(route.src && route.dest?.startsWith(PUBLIC_ROUTE_PREFIX)),
		);
	if (publicRoutes.length === 0) throw new Error('static-delivery-routes: no public route reaches a function');
	const docsRoutes = publicRoutes.filter((route) => route.dest.startsWith(`${PUBLIC_ROUTE_PREFIX}/docs`));

	const visitor = { type: 'header' as const, key: 'cookie', value: `.*(?:${VISITOR_COOKIE_PATTERN}).*` };
	const toFunction: Route[] = publicRoutes.map(({ src, dest }) => ({ src: pageAddressesOf(src), has: [visitor], dest }));
	const stateFiles: Route[] = [];
	for (const [routeId, state] of Object.entries(REQUEST_STATE)) {
		const own = publicRoutes.find((route) => route.dest === routeId);
		if (!own) throw new Error(`static-delivery-routes: no function route for ${routeId}`);
		toFunction.push(...requestStateRoutes(own.src, state, own.dest));
		stateFiles.push(...requestStateFileRoutes(routeId, state, visitor));
	}

	const markdown: Route[] = [
		{ src: '^/(?:de|ru)(/docs/.+\\.md)$', status: 308, headers: { Location: '$1' } },
		...alternations(facts.markdownDocs.map((path) => path.replace(/^\/docs\//, ''))).map((body) => ({
			src: `^/docs/(${body})\\.md$`,
			has: [{ type: 'header' as const, key: 'sec-fetch-dest', value: 'document' }],
			status: 303,
			headers: { Location: '/docs/$1', Vary: 'Sec-Fetch-Dest', 'Cache-Control': 'no-store' },
		})),
		...docsRoutes.flatMap(({ src, dest }) => [
			// An explicit request for Markdown at a page address is answered with a redirect, by the hook.
			{ src, has: [{ type: 'header' as const, key: 'accept', value: '.*text/(?:x-)?markdown.*' }], dest },
			// A browser that opens the `.md` address of a doc that has no page is answered by the docs layout.
			{
				src: `^(?=/docs/.+\\.md$)${src.replace(/^\^/, '')}`,
				has: [{ type: 'header' as const, key: 'sec-fetch-dest', value: 'document' }],
				dest,
			},
		]),
		{
			src: '^/docs/(.+)\\.md$',
			headers: { Link: '</docs/$1>; rel="canonical", </llms.txt>; rel="llms-txt"', Vary: 'Sec-Fetch-Dest' },
			continue: true,
		},
		...alternations(facts.markdownDocs.map((path) => path.replace(/^\/docs\//, ''))).map((body) => ({
			src: `^/docs/(${body})$`,
			headers: { Link: '</docs/$1.md>; rel="alternate"; type="text/markdown", </llms.txt>; rel="llms-txt"' },
			continue: true,
		})),
	];

	const moved: Route[] = Object.entries(MOVED_PAGES).map(([from, to]) => ({
		src: `^(/(?:${LOCALES.join('|')}))?${escape(from)}/?$`,
		status: 308,
		headers: { Location: `$1${to}` },
	}));

	const headers: Route[] = [
		{ src: PAGE_SRC, headers: { ...PAGE_SECURITY_HEADERS }, continue: true },
		...Object.entries(PAGE_FILE_HEADERS).map(([path, pageHeaders]) => ({
			src: `^(?:/(?:${LOCALES.join('|')}))?${escape(path)}$`,
			headers: { ...pageHeaders },
			continue: true,
		})),
		...CROSS_ORIGIN_FILES.map((folder) => ({
			src: `^${escape(folder)}.+\\.[A-Za-z0-9]+$`,
			headers: { 'Access-Control-Allow-Origin': '*' },
			continue: true,
		})),
		{
			src: `^(?:/(?:${LOCALES.join('|')}))?/manifest\\.webmanifest$`,
			headers: { 'content-type': 'application/manifest+json' },
			continue: true,
		},
		...alternations(facts.jsonFiles).map((body) => ({
			src: `^(?:${body})$`,
			headers: { 'content-type': 'application/json; charset=utf-8' },
			continue: true,
		})),
	];

	const files: Route[] = pagePatterns(pages).flatMap((body) => [
		{ src: `^(${body})$`, dest: '$1/' },
		{ src: `^(${body})/$`, status: 308, headers: { Location: '$1' } },
	]);

	const composed = [...always, ...headers, ...moved, ...formPageRoutes(visitor), ...signedOutPageRoutes(visitor), ...signInRoutes(), ...stateFiles, ...toFunction, ...markdown, ...adapters, ...files, ...routes.slice(filesystem)];
	if (composed.length > MAX_ROUTES)
		throw new Error(`static-delivery-routes: ${composed.length} routes, Vercel accepts ${MAX_ROUTES}`);
	return { ...config, routes: composed };
}

/** A Better Auth session cookie in the shape `SESSION_COOKIE_PATTERN` matches (not a real one). */
const SESSION_SHAPED = `better-auth.session_token=${'a'.repeat(32)}.${'b'.repeat(43)}%3D`;

/**
 * Requests a published file must answer whoever sends them: anonymous, signed in, paired for
 * debugging, with a custom palette, asking for Markdown, carrying every query parameter a route
 * reads plus a harmless tracking one.
 */
export const FILE_VISITORS: readonly { name: string; query: string; headers: Record<string, string> }[] = [
	{ name: 'anonymous', query: '', headers: {} },
	{ name: 'signed in', query: '', headers: { cookie: SESSION_SHAPED } },
	{ name: 'debug pairing', query: '', headers: { cookie: 'v10r_debug_owner=1' } },
	{ name: 'custom palette', query: '', headers: { cookie: 'v10r_style=%7B%22pid%22%3A%22CP_ab%22%7D' } },
	{ name: 'markdown reader', query: '', headers: { accept: 'text/markdown' } },
	{
		name: 'request state',
		query: `?${[...new Set(Object.values(REQUEST_STATE).flatMap((state) => state.query))].map((key) => `${key}=x`).join('&')}&class=x&utm_source=x`,
		headers: { 'sec-ch-ua-mobile': '?1', cookie: 'atlas-perspective=wheel' },
	},
];

/**
 * The published files (`static/`) a request does not reach, as `file (visitor) → where it went`.
 * A route ahead of the file lookup can send a file's address to a function, which answers it as
 * an unknown page: a signed-in visitor got "No such product class" for `package-browser.html`.
 * Checked on the table the deployment uploads, so a dev server cannot hide it.
 */
export function unreachableFiles(
	config: BuildOutputConfig,
	files: readonly string[],
	functionAt: (path: string) => boolean,
): string[] {
	const published = new Set(files);
	const fileAt = (path: string) => (published.has(path) ? path : null);
	const missed: string[] = [];
	for (const file of files) {
		for (const visitor of FILE_VISITORS) {
			const url = new URL(`${file}${visitor.query}`, 'https://v10r.test');
			const answer = decide(
				config,
				{ path: url.pathname, query: url.searchParams, headers: new Headers(visitor.headers) },
				fileAt,
				functionAt,
			);
			if (answer.answeredBy !== 'file' || answer.target !== file)
				missed.push(`${file} (${visitor.name}) → ${answer.answeredBy} ${answer.target ?? answer.status}`);
		}
	}
	return missed;
}

function readsAsJson(path: string): boolean {
	try {
		JSON.parse(readFileSync(path, 'utf-8'));
		return true;
	} catch {
		return false;
	}
}

function filesBelow(dir: string): string[] {
	return readdirSync(dir).flatMap((name) => {
		const path = join(dir, name);
		return statSync(path).isDirectory() ? filesBelow(path) : [path];
	});
}

if (import.meta.main) {
	const output = '.vercel/output';
	const configPath = `${output}/config.json`;
	if (!existsSync(configPath)) throw new Error(`${configPath} is missing: run vite build with adapter-vercel first`);
	const config = JSON.parse(readFileSync(configPath, 'utf-8')) as BuildOutputConfig;

	const staticDir = `${output}/static`;
	const files = filesBelow(staticDir).map((path) => path.slice(staticDir.length));
	// SvelteKit's stand-in origin in a file means `prerender.origin` was not applied: every
	// canonical link and advertised endpoint in that file would be unusable.
	const placeholder = files.find(
		(file) => file.endsWith('.html') && readFileSync(staticDir + file, 'utf-8').includes('//sveltekit-prerender'),
	);
	if (placeholder) throw new Error(`static-delivery-routes: ${placeholder} names the prerender placeholder origin`);
	// A locale-prefixed `.md` address was written as one redirect file each; one route answers them all.
	const redirectStubs = files.filter((file) => /^\/(?:de|ru)\/docs\/.+\.md\.html$/.test(file));
	for (const stub of redirectStubs) rmSync(staticDir + stub);
	const markdownDocs = files
		.filter((file) => /^\/docs\/.+\.md$/.test(file) && files.includes(file.replace(/\.md$/, '.html')))
		.map((file) => file.replace(/\.md$/, ''));

	const jsonFiles = files.filter((file) => /^\/api\/[^.]+$/.test(file) && readsAsJson(staticDir + file));

	const before = config.routes?.length ?? 0;
	const composed = staticDeliveryRoutes(config, { markdownDocs, jsonFiles });
	// Every file the repository publishes (`static/`) is answered by itself, for every visitor.
	const authored = existsSync('static') ? filesBelow('static').map((path) => path.slice('static'.length)) : [];
	const missed = unreachableFiles(composed, authored, (path) => existsSync(`${output}/functions${path}.func`));
	if (missed.length > 0)
		throw new Error(`static-delivery-routes: ${missed.length} published file request(s) miss the file:\n${missed.join('\n')}`);
	writeFileSync(configPath, `${JSON.stringify(composed, null, '\t')}\n`);
	console.log(
		`static-delivery-routes: ${Object.keys(config.overrides ?? {}).length} page file(s), ` +
			`${before} → ${composed.routes?.length} route(s), ${markdownDocs.length} Markdown doc(s), ` +
			`${jsonFiles.length} extensionless JSON file(s), ` +
			`${authored.length} published file(s) × ${FILE_VISITORS.length} visitors answered by the file, in ${configPath}`,
	);
}
