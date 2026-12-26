import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { CRAWLABLE_QUERY, PUBLIC_ROUTE_PREFIX, WHOLE_QUERY } from './crawlable-address.ts';
import {
	DYNAMIC_PUBLIC_ROUTES,
	dynamicPublicRoute,
	FORM_PAGE_FILES,
	REQUEST_STATE,
	SIGN_IN_FIRST_PAGES,
	SIGNED_OUT_PAGE_FILES,
} from './static-delivery.ts';

/**
 * A public page is a file unless `static-delivery.ts` says why not.
 *
 * `prerender = 'auto'` on the public layout makes every page below it a file. A route leaves that
 * rule with `export const prerender = false`, and this gate fails unless the declaration names it
 * with a reason: a page that silently became a function again is how a crawl becomes a bill
 * (docs/stack/ops/cost-safety.md).
 */
const ROUTES = join(process.cwd(), 'src/routes');
const PUBLIC_DIR = join(ROUTES, '[[locale=locale]]', '(public)');
const OPTION_FILES = ['+page.server.ts', '+page.ts', '+layout.server.ts', '+layout.ts'];
const PAGE_OPTIONS = OPTION_FILES.slice(0, 2);
const LAYOUT_OPTIONS = OPTION_FILES.slice(2);

/** The value of `export const prerender` in the first of these files that sets one. */
function prerenderOption(dir: string, files: string[]): string | null {
	for (const name of files) {
		const path = join(dir, name);
		if (!existsSync(path)) continue;
		const option = /^export const prerender\s*=\s*([^;\n]+)/m.exec(readFileSync(path, 'utf8'))?.[1];
		if (option) return option.trim();
	}
	return null;
}

/** Every public page with the prerender option that applies to it: its own, else the nearest layout's. */
function pages(dir: string, inherited: string | null): { route: string; prerender: string | null }[] {
	const fromLayout = prerenderOption(dir, LAYOUT_OPTIONS) ?? inherited;
	const here = existsSync(join(dir, '+page.svelte'))
		? [{ route: dir.slice(PUBLIC_DIR.length) || '/', prerender: prerenderOption(dir, PAGE_OPTIONS) ?? fromLayout }]
		: [];
	const below = readdirSync(dir)
		.map((name) => join(dir, name))
		.filter((path) => statSync(path).isDirectory())
		.flatMap((path) => pages(path, fromLayout));
	return [...here, ...below];
}

const declaredDynamic = (route: string) => dynamicPublicRoute(route) !== null;

describe('static delivery gate', () => {
	const all = pages(PUBLIC_DIR, null);

	it('the public layout makes its pages files', () => {
		expect(prerenderOption(PUBLIC_DIR, LAYOUT_OPTIONS)).toBe("'auto'");
		expect(all.length).toBeGreaterThan(100);
	});

	it('every server-rendered public page is declared, with its reason', () => {
		const undeclared = all.filter((page) => page.prerender === 'false' && !declaredDynamic(page.route));
		expect(
			undeclared.map((page) => page.route),
			'add these routes to DYNAMIC_PUBLIC_ROUTES',
		).toEqual([]);
	});

	it('every declared route is server-rendered, and exists', () => {
		const stale = all.filter((page) => page.prerender !== 'false' && declaredDynamic(page.route));
		expect(
			stale.map((page) => page.route),
			'these routes are declared dynamic but do not say `prerender = false`',
		).toEqual([]);
		const missing = Object.keys(DYNAMIC_PUBLIC_ROUTES).filter(
			(key) => !existsSync(join(PUBLIC_DIR, key.replace(/\/\*$/, ''))),
		);
		expect(missing).toEqual([]);
	});

	const VISITOR_READ = /\blocals\b|\bcookies\b|\brequest\b|searchParams|url\.search|getClientAddress/;
	const pageComponent = (route: string) => readFileSync(join(PUBLIC_DIR, route, '+page.svelte'), 'utf8');
	const pageServer = (route: string) => readFileSync(join(PUBLIC_DIR, route, '+page.server.ts'), 'utf8');
	const visitorIndependentLoads = (route: string) =>
		(pageServer(route).match(/export (?:const|async function|function) load\b.*/g) ?? []).every((declaration) =>
			/^export const load: PageServerLoad = async \(\) => \{/.test(declaration),
		);
	const readingLayouts = (route: string) =>
		route.split('/').flatMap((_, index, parts) => {
			const dir = join(PUBLIC_DIR, ...parts.slice(1, index + 1));
			return index === 0
				? []
				: LAYOUT_OPTIONS.map((name) => join(dir, name)).filter(
						(path) => existsSync(path) && VISITOR_READ.test(readFileSync(path, 'utf8')),
					);
		});

	it('a form page written as a file never reads the visitor (#414)', () => {
		for (const route of FORM_PAGE_FILES) {
			expect(DYNAMIC_PUBLIC_ROUTES[route], route).toBe('form');
			expect(visitorIndependentLoads(route), route).toBe(true);
			expect(pageServer(route), route).not.toMatch(/Date\.now|new Date|Math\.random|randomUUID|getRequestEvent/);
			expect(existsSync(join(PUBLIC_DIR, route, '+page.ts')), route).toBe(false);
			expect(pageComponent(route), `${route}: a file has no account`).not.toMatch(
				/page\.data|data\.(?:session|isAdmin)/,
			);
			expect(readingLayouts(route), `${route}: a layout load reads the visitor`).toEqual([]);
		}
	});

	it('a page with a signed-out file differs between readers by the session alone (#532)', () => {
		for (const route of SIGNED_OUT_PAGE_FILES) {
			expect(FORM_PAGE_FILES, route).not.toContain(route);
			expect(dynamicPublicRoute(route), route).toBe(route);
			const server = existsSync(join(PUBLIC_DIR, route, '+page.server.ts')) ? pageServer(route) : '';
			if (server) expect(visitorIndependentLoads(route), route).toBe(true);
			expect(server, route).not.toMatch(/Date\.now|new Date|Math\.random|randomUUID|getRequestEvent/);
			const account = pageComponent(route).match(/(?:page\.data|\bdata)\.(?!form\b)\w+/g);
			expect(new Set(account?.map((read) => read.split('.').at(-1))), route).toEqual(new Set(['session']));
			expect(readingLayouts(route), `${route}: a layout load reads the visitor`).toEqual([]);
		}
	});

	it('a page whose visitors the routing table sends to sign-in does so first in its load (#414)', () => {
		for (const route of SIGN_IN_FIRST_PAGES) {
			expect(DYNAMIC_PUBLIC_ROUTES[route], route).toBe('form');
			expect(pageServer(route), route).toMatch(
				/export const load: PageServerLoad = async \(\{ locals \}\) => \{\s*if \(!locals\.user\) redirect\(303, localizeHref\('\/auth\/login'\)\);/,
			);
			expect(readingLayouts(route), `${route}: a layout load reads the visitor`).toEqual([]);
		}
	});

	it('most public pages are files', () => {
		const files = all.filter((page) => page.prerender !== 'false');
		expect(files.length).toBeGreaterThan(all.length / 2);
	});

	it('a page served as a file reads no account: signed-in readers get the same file (#203)', () => {
		const ACCOUNT_READ = /locals\.(?:user|session|grants)\b/;
		const RENDER_BUDGET = /admitRender\(url, locals\.user\)/g;
		const personal = all
			.filter((page) => page.prerender !== 'false')
			.filter((page) =>
				['+page.server.ts', '+layout.server.ts'].some((name) => {
					const path = join(PUBLIC_DIR, page.route, name);
					if (!existsSync(path)) return false;
					return ACCOUNT_READ.test(readFileSync(path, 'utf8').replace(RENDER_BUDGET, ''));
				}),
			);
		expect(
			personal.map((page) => page.route),
			'fetch the account in the browser (#lib/state/account-shell.svelte.ts) or declare the route dynamic',
		).toEqual([]);
	});

	it('a route that reads the query is server-rendered or declares the request state it reads', () => {
		const unanswered = Object.keys(CRAWLABLE_QUERY).filter((id) => {
			const route = id.slice(PUBLIC_ROUTE_PREFIX.length);
			return !declaredDynamic(route) && !(id in REQUEST_STATE);
		});
		expect(unanswered, 'a file cannot read a query: declare these in REQUEST_STATE').toEqual([]);
	});

	it('a route rendered for request state spends the render budget', () => {
		const unbounded = Object.keys(REQUEST_STATE).filter(
			(id) => !/\bawait admitRender\(/.test(readFileSync(join(ROUTES, id.slice(1), '+page.server.ts'), 'utf8')),
		);
		expect(unbounded, 'call admitRender (http/render-budget.ts) at the top of these loads').toEqual([]);
	});

	it('request state names its parameters: a whole-query route cannot be a file', () => {
		for (const [id, state] of Object.entries(REQUEST_STATE)) {
			expect(existsSync(join(ROUTES, id.slice(1))), id).toBe(true);
			expect(declaredDynamic(id.slice(PUBLIC_ROUTE_PREFIX.length)), id).toBe(false);
			const crawlable = CRAWLABLE_QUERY[id];
			expect(crawlable, id).not.toBe(WHOLE_QUERY);
			// What a crawler may ask for is part of what the load reads.
			for (const parameter of crawlable ?? [])
				expect([...state.query, ...(state.browserQuery ?? [])], id).toContain(parameter);
			// One parameter has one reader.
			for (const parameter of state.browserQuery ?? []) expect(state.query, id).not.toContain(parameter);
		}
	});

	it('a request-state value written as a file is a declared state with a closed set of plain values', () => {
		for (const [id, state] of Object.entries(REQUEST_STATE)) {
			const files = state.files;
			if (!files) continue;
			expect(state.query, id).toContain(files.query);
			expect(files.values.length, id).toBeGreaterThan(0);
			for (const value of files.values) expect(value, id).toMatch(/^[a-z0-9-]+$/);
			if (files.pageDefault) expect(files.values, id).toContain(files.pageDefault);
			if (!files.remembered) continue;
			expect(state.cookies ?? [], id).toContain(files.remembered.cookie);
			for (const value of files.remembered.values) expect(files.values, id).toContain(value);
		}
	});
});
