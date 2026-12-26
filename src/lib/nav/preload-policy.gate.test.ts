import { existsSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { PUBLIC_ROUTE_PREFIX } from '#lib/server/http/crawlable-address.ts';
import { DYNAMIC_PUBLIC_ROUTES, dynamicPublicRoute, REQUEST_STATE } from '#lib/server/http/static-delivery.ts';
import { addressPattern, dataPreloadIsFile, RENDERED_ADDRESSES, RENDERED_REQUEST_STATE } from './preload-policy.ts';

const LOCALE_DIR = join(process.cwd(), 'src/routes/[[locale=locale]]');
const PUBLIC_DIR = join(LOCALE_DIR, '(public)');
const ANONYMOUS_RENDERED = ['/auth/*'];
/** The browser's router never matches these (`src/params.ts`), so it asks for no data there. */
const isUnrouted = (route: string) => route.includes('=unrouted]');

function pageRoutes(dir: string, root: string): string[] {
	const here = existsSync(join(dir, '+page.svelte')) ? [dir.slice(root.length) || '/'] : [];
	const below = readdirSync(dir)
		.map((name) => join(dir, name))
		.filter((path) => statSync(path).isDirectory())
		.flatMap((path) => pageRoutes(path, root));
	return [...here, ...below];
}

function addressOf(route: string): string {
	const path = route
		.split('/')
		.filter((segment) => !/^\(.+\)$/.test(segment))
		.map((segment) => (/^\[\[.+\]\]$/.test(segment) ? '' : segment.replace(/^\[(?:\.\.\.)?.+\]$/, 'sample')))
		.filter((segment, index) => index === 0 || segment !== '')
		.join('/');
	return path || '/';
}

const preloadsFile = (path: string, cookies = '') => dataPreloadIsFile(new URL(path, 'https://v10r.test'), cookies);

describe('preload policy gate', () => {
	it('holds data back for every declared rendered public route, and for sign-in', () => {
		const declared = [...Object.keys(DYNAMIC_PUBLIC_ROUTES), ...ANONYMOUS_RENDERED];
		const samples = declared
			.filter((route) => !isUnrouted(route))
			.map((route) => addressOf(route.replace(/\/\*$/, '/sample')));
		expect(samples.filter((path) => preloadsFile(path))).toEqual([]);
	});

	it('names no address that holds back only files', () => {
		const declared = [...Object.keys(DYNAMIC_PUBLIC_ROUTES), ...ANONYMOUS_RENDERED];
		const samples = declared.map((route) => addressOf(route.replace(/\/\*$/, '/sample')));
		const idle = RENDERED_ADDRESSES.filter((address) => !samples.some((path) => addressPattern(address).test(path)));
		expect(idle).toEqual([]);
	});

	it('mirrors the request state that sends a data request to the function', () => {
		const declared = Object.fromEntries(
			Object.entries(REQUEST_STATE).map(([id, state]) => [
				id.slice(PUBLIC_ROUTE_PREFIX.length),
				{ query: state.query, cookies: state.cookies ?? [] },
			]),
		);
		expect(RENDERED_REQUEST_STATE).toEqual(declared);
	});

	it('classifies every public page as its delivery does', () => {
		const routes = pageRoutes(PUBLIC_DIR, PUBLIC_DIR);
		expect(routes.length).toBeGreaterThan(100);
		const wrong = routes.filter((route) => {
			const address = addressOf(route);
			const rendered = dynamicPublicRoute(route) !== null;
			return ['', '/de', '/ru'].some((prefix) => preloadsFile(`${prefix}${address}`) === rendered);
		});
		expect(wrong).toEqual([]);
	});

	it('holds data back for every sign-in page', () => {
		const routes = pageRoutes(join(LOCALE_DIR, 'auth'), LOCALE_DIR);
		expect(routes.length).toBeGreaterThan(0);
		expect(routes.filter((route) => preloadsFile(addressOf(route)))).toEqual([]);
	});
});
