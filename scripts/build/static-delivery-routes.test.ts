import { describe, expect, it } from 'vitest';
import { PUBLIC_ROUTE_PREFIX } from '../../src/lib/server/http/crawlable-address.ts';
import { LEGAL_PAGE_HEADERS } from '../../src/lib/server/legal/legal-page-headers.ts';
import type { BuildOutputConfig } from './carry-vercel-json.ts';
import { decide } from '../perf/serve-build-output.ts';
import {
	alternations,
	MAX_ROUTES,
	pagePatterns,
	staticDeliveryRoutes,
	unreachableFiles,
} from './static-delivery-routes.ts';

const page = (path: string) => [
	{ src: path, dest: `${path}/` },
	{ src: `${path}/`, status: 308, headers: { Location: path } },
];
const functionRoute = (pattern: string, id: string) => ({
	src: `^(?:/([^/]+))?${pattern}/?(?:/__data.json)?$`,
	dest: `${PUBLIC_ROUTE_PREFIX}${id}`,
});

/** The shape adapter-vercel writes, reduced to one route of each kind. */
const adapterConfig = (): BuildOutputConfig => ({
	version: 3,
	routes: [
		{ src: '^/service-worker\\.js$', headers: { 'Cache-Control': 'no-cache' }, continue: true },
		{ src: '/de/docs/stack/redis.md/?', status: 308, headers: { Location: '/docs/stack/redis.md' } },
		{ src: '/showcases/ai/?', status: 303, headers: { Location: '/showcases/ai/chatbot' } },
		...[
			'/docs/stack/redis',
			'/de/docs/stack/redis',
			'/ru/docs/stack/redis',
			'/ontology',
			'/ontology/toasts',
			'/offline',
			'/impressum',
			'/de/impressum',
		].flatMap(page),
		{ src: '/_app/immutable/.+', headers: { 'cache-control': 'public, immutable, max-age=31536000' } },
		{ handle: 'filesystem' },
		functionRoute('/docs/stack/([^/]+?)', '/docs/stack/[slug]'),
		functionRoute('/docs/pattern-library/explorer', '/docs/pattern-library/explorer'),
		functionRoute('/ontology', '/ontology'),
		functionRoute('/ontology/([^/]+?)', '/ontology/[id]'),
		functionRoute('/search', '/search'),
		functionRoute('/impressum', '/impressum'),
		functionRoute('/showcases/forms/basics/contact', '/showcases/forms/basics/contact'),
		functionRoute('/showcases/ai/chatbot', '/showcases/ai/chatbot'),
		functionRoute('/showcases/notifications/send', '/showcases/notifications/send'),
		functionRoute('/showcases/3d/product-browser(?:/([^]*))?', '/showcases/3d/product-browser/[...class]'),
		{ src: '^(?:/([^/]+))?/?(?:/__data.json)?$', dest: `${PUBLIC_ROUTE_PREFIX}` },
		{ src: '^/api/health/?$', dest: '/api/health' },
		{ src: '/.*', dest: '/![-]/catchall' },
	],
	overrides: {},
});

const FILES = new Set([
	'/docs/stack/redis',
	'/de/docs/stack/redis',
	'/ru/docs/stack/redis',
	'/docs/stack/redis.md',
	'/ontology',
	'/ontology/toasts',
	'/ontology/toasts/__data.json',
	...['', '/de', '/ru'].flatMap((prefix) =>
		['wheel', 'plate', 'constellation', 'anatomy'].map((value) => `${prefix}/ontology/_perspective/${value}.html`),
	),
	...['', '/de', '/ru'].map((prefix) => `${prefix}/showcases/forms/basics/contact/_form.html`),
	...['', '/de', '/ru'].map((prefix) => `${prefix}/showcases/ai/chatbot/_signed-out.html`),
	'/offline',
	'/impressum',
	'/de/impressum',
	'/manifest.webmanifest',
	'/de/manifest.webmanifest',
	'/favicon.svg',
	'/showcases/3d/product-browser/package-browser.html',
	'/showcases/3d/product-browser/package-browser.md',
	'/showcases/3d/product-browser/glyphs.glb',
]);
/** Files published beside a rest-parameter route's pages, and beside the home page. */
const PUBLISHED = [
	'/favicon.svg',
	'/showcases/3d/product-browser/package-browser.html',
	'/showcases/3d/product-browser/package-browser.md',
	'/showcases/3d/product-browser/glyphs.glb',
];
const composed = staticDeliveryRoutes(adapterConfig(), {
	markdownDocs: ['/docs/stack/redis'],
	jsonFiles: ['/api/search-index/en', '/api/search-index/de'],
});

function request(address: string, headers: Record<string, string> = {}, method = 'GET') {
	const url = new URL(address, 'http://v10r.test');
	return decide(
		composed,
		{ method, path: url.pathname, query: url.searchParams, headers: new Headers(headers) },
		(path) => (FILES.has(path.length > 1 ? path.replace(/\/$/, '') : path) ? path : null),
		(path) => path.startsWith(PUBLIC_ROUTE_PREFIX) || path.startsWith('/api/'),
	);
}

describe('staticDeliveryRoutes', () => {
	/** A session cookie in the shape Better Auth signs: 32-character token, dot, encoded signature. */
	const signed = `${'T0k3n'.repeat(6)}ab.${'s1G/n+'.repeat(7).replace(/\//g, '%2F').replace(/\+/g, '%2B')}x%3D`;

	it('answers a public page from its file, with the page security headers', () => {
		const answer = request('/docs/stack/redis');
		expect(answer.answeredBy).toBe('file');
		expect(answer.headers['X-Frame-Options']).toBe('DENY');
		expect(answer.headers.Link).toBe('</docs/stack/redis.md>; rel="alternate"; type="text/markdown", </llms.txt>; rel="llms-txt"');
		expect(request('/de/docs/stack/redis').answeredBy).toBe('file');
		expect(request('/ontology/toasts/__data.json').answeredBy).toBe('file');
	});

	it('sends a prerendered endpoint without an extension as JSON, and nothing else (#103)', () => {
		const answer = request('/api/search-index/en');
		expect(answer.headers['content-type']).toBe('application/json; charset=utf-8');
		expect(request('/api/search-index/ru').headers['content-type']).toBeUndefined();
		expect(request('/docs/stack/redis').headers['content-type']).toBeUndefined();
	});

	it('sends a page file with the headers it declares, in every language (#317)', () => {
		for (const address of ['/impressum', '/de/impressum']) {
			const answer = request(address);
			expect(answer.answeredBy).toBe('file');
			expect(answer.headers['X-Robots-Tag']).toBe(LEGAL_PAGE_HEADERS['X-Robots-Tag']);
		}
		expect(request('/docs/stack/redis').headers['X-Robots-Tag']).toBeUndefined();
		const personal = request('/de/impressum', { cookie: 'v10r_debug_owner=1' });
		expect(personal).toMatchObject({ answeredBy: 'function', target: `${PUBLIC_ROUTE_PREFIX}/impressum` });
	});

	it('sends the former address of a moved page to the present one, in every language', () => {
		for (const [from, to] of [
			['/ced', '/cost-efficiency'],
			['/de/ced', '/de/cost-efficiency'],
			['/ru/ced/', '/ru/cost-efficiency'],
		])
			expect(request(from)).toMatchObject({ answeredBy: 'route', status: 308, headers: { Location: to } });
		expect(request('/ced-notes').status).not.toBe(308);
	});

	it('sends the web app manifest of each language as a manifest (#317)', () => {
		for (const address of ['/manifest.webmanifest', '/de/manifest.webmanifest']) {
			const answer = request(address);
			expect(answer).toMatchObject({ answeredBy: 'file', target: address });
			expect(answer.headers['content-type']).toBe('application/manifest+json');
		}
	});

	it('answers a view of a form page from its file, and its posts and data from the function (#414)', () => {
		for (const prefix of ['', '/de', '/ru']) {
			const form = `${prefix}/showcases/forms/basics/contact`;
			const fromFunction = { answeredBy: 'function', target: `${PUBLIC_ROUTE_PREFIX}/showcases/forms/basics/contact` };
			for (const answer of [request(form), request(form, {}, 'HEAD'), request(form, { cookie: `better-auth.session_token=${signed}` })]) {
				expect(answer).toMatchObject({ answeredBy: 'file', target: `${form}/_form.html` });
				expect(answer.headers['X-Frame-Options']).toBe('DENY');
			}
			expect(request(form, {}, 'POST')).toMatchObject(fromFunction);
			expect(request(`${form}/__data.json`)).toMatchObject(fromFunction);
			expect(request(form, { cookie: 'v10r_debug_owner=1' })).toMatchObject(fromFunction);
		}
	});

	it('answers a view without a session from the signed-out file, and every other request from the function (#532)', () => {
		const fromFunction = { answeredBy: 'function', target: `${PUBLIC_ROUTE_PREFIX}/showcases/ai/chatbot` };
		for (const prefix of ['', '/de', '/ru']) {
			const page = `${prefix}/showcases/ai/chatbot`;
			for (const answer of [
				request(page),
				request(page, {}, 'HEAD'),
				request(`${page}?conversation=c&turn=t`),
				request(page, { cookie: 'PARAGLIDE_LOCALE=ru; better-auth.session_token=forged' }),
			]) {
				expect(answer).toMatchObject({ answeredBy: 'file', target: `${page}/_signed-out.html` });
				expect(answer.headers['X-Frame-Options']).toBe('DENY');
			}
			for (const name of ['better-auth.session_token', '__Secure-better-auth.session_token'])
				expect(request(page, { cookie: `a=b; ${name}=${signed}; c=d` })).toMatchObject(fromFunction);
			for (const cookie of ['v10r_debug_owner=1', 'v10r_style=%7B%22pid%22%3A%22CP_ab12%22%7D'])
				expect(request(page, { cookie })).toMatchObject(fromFunction);
			expect(request(page, {}, 'POST')).toMatchObject(fromFunction);
			expect(request(`${page}/__data.json`)).toMatchObject(fromFunction);
		}
	});

	it('sends a visitor without a session to sign-in in their language, and leaves everyone else to the page (#414)', () => {
		const fromFunction = { answeredBy: 'function', target: `${PUBLIC_ROUTE_PREFIX}/showcases/notifications/send` };
		for (const prefix of ['', '/de', '/ru']) {
			const page = `${prefix}/showcases/notifications/send`;
			for (const cookie of ['', 'PARAGLIDE_LOCALE=ru', 'better-auth.session_token=forged', 'v10r_debug_owner=1']) {
				const answer = request(page, { cookie });
				expect(answer).toMatchObject({ answeredBy: 'route', status: 303 });
				expect(answer.headers).toMatchObject({ Location: `${prefix}/auth/login`, 'Cache-Control': 'private, no-store' });
			}
			for (const name of ['better-auth.session_token', '__Secure-better-auth.session_token'])
				expect(request(page, { cookie: `a=b; ${name}=${signed}; c=d` })).toMatchObject(fromFunction);
			expect(request(page, {}, 'POST')).toMatchObject(fromFunction);
			expect(request(`${page}/__data.json`)).toMatchObject(fromFunction);
		}
	});

	it('redirects the trailing-slash address of a page file', () => {
		const answer = request('/ru/docs/stack/redis/');
		expect(answer).toMatchObject({ answeredBy: 'route', status: 308 });
		expect(answer.headers.Location).toBe('/ru/docs/stack/redis');
	});

	it.each([
		['a debug pairing', 'v10r_debug_owner=1'],
		['a custom palette', 'v10r_style=%7B%22pid%22%3A%22CP_ab12%22%7D'],
	])('sends a visitor with %s to the function of the route', (_, cookie) => {
		expect(request('/docs/stack/redis', { cookie })).toMatchObject({
			answeredBy: 'function',
			target: `${PUBLIC_ROUTE_PREFIX}/docs/stack/[slug]`,
		});
		expect(request('/ontology/toasts/__data.json', { cookie }).answeredBy).toBe('function');
	});

	it.each([
		['a session', `theme=dark; better-auth.session_token=${signed}`],
		['a secure-prefixed session', `__Secure-better-auth.session_token=${signed}`],
		['an unsigned value', 'better-auth.session_token=abc'],
		['a truncated signature', `better-auth.session_token=${'a'.repeat(32)}.short%3D`],
	])('serves a signed-in reader the same file and data as anyone, for a session cookie with %s (#203)', (_, cookie) => {
		expect(request('/docs/stack/redis', { cookie }).answeredBy).toBe('file');
		expect(request('/ontology/toasts/__data.json', { cookie }).answeredBy).toBe('file');
		// A route that cannot be a file still renders, for every reader.
		expect(request('/feedback', { cookie }).answeredBy).toBe('function');
	});

	it.each([
		['a session', `better-auth.session_token=${signed}`],
		['a debug pairing', 'v10r_debug_owner=1'],
	])('answers a file published beside a rest-parameter route by the file, for a visitor with %s (#59)', (_, cookie) => {
		for (const file of PUBLISHED) expect(request(file, { cookie })).toMatchObject({ answeredBy: 'file', target: file });
		expect(request('/showcases/3d/product-browser/package-browser.html?class=heat-pump&utm_source=x', { cookie }).answeredBy).toBe(
			'file',
		);
		// The route's own pages, and an unknown class, still reach its function.
		const own = `${PUBLIC_ROUTE_PREFIX}/showcases/3d/product-browser/[...class]`;
		expect(request('/showcases/3d/product-browser/heat-pump/air-to-water', { cookie }).target).toBe(own);
		expect(request('/showcases/3d/product-browser/no-such-class', { cookie }).target).toBe(own);
		expect(request('/showcases/3d/product-browser/heat-pump/__data.json', { cookie }).target).toBe(own);
	});

	it('lets any origin read the experience package, and nothing else gains the header (#59)', () => {
		expect(request('/showcases/3d/product-browser/glyphs.glb').headers['Access-Control-Allow-Origin']).toBe('*');
		expect(request('/showcases/3d/product-browser/package-browser.html').headers['Access-Control-Allow-Origin']).toBe('*');
		expect(request('/showcases/3d/product-browser/heat-pump').headers['Access-Control-Allow-Origin']).toBeUndefined();
		expect(request('/docs/stack/redis.md').headers['Access-Control-Allow-Origin']).toBeUndefined();
	});

	it('finds no published file that a request misses, and names one a table would hide (#59)', () => {
		const functionAt = (path: string) => path.startsWith(PUBLIC_ROUTE_PREFIX) || path.startsWith('/api/');
		expect(unreachableFiles(composed, PUBLISHED, functionAt)).toEqual([]);
		const shadowing: BuildOutputConfig = {
			...composed,
			routes: [
				{
					src: '^(?:/([^/]+))?/showcases/3d/product-browser(?:/([^]*))?/?$',
					has: [{ type: 'header', key: 'cookie', value: '.*v10r_debug_owner=.*' }],
					dest: `${PUBLIC_ROUTE_PREFIX}/showcases/3d/product-browser/[...class]`,
				},
				...(composed.routes ?? []),
			],
		};
		expect(unreachableFiles(shadowing, ['/showcases/3d/product-browser/package-browser.html'], functionAt)).toEqual([
			`/showcases/3d/product-browser/package-browser.html (debug pairing) → function ${PUBLIC_ROUTE_PREFIX}/showcases/3d/product-browser/[...class]`,
		]);
	});

	it('keeps a visitor with only device cookies on the file', () => {
		const cookie = 'v10r_style=%7B%22pid%22%3A%22P3%22%7D; theme=dark; PARAGLIDE_LOCALE=de; consent=analytics';
		expect(request('/docs/stack/redis', { cookie }).answeredBy).toBe('file');
	});

	it('sends request state to the function, and only on the routes that declare it', () => {
		expect(request('/ontology/toasts?settle=a.b').target).toBe(`${PUBLIC_ROUTE_PREFIX}/ontology/[id]`);
		// A record's page holds every reading: the browser opens the one the address asks for.
		expect(request('/ontology/toasts?view=evidence&from=wheel&q=cache').answeredBy).toBe('file');
		expect(request('/ontology/toasts/__data.json?view=evidence').answeredBy).toBe('file');
		expect(request('/ontology/toasts', { 'sec-ch-ua-mobile': '?1' }).answeredBy).toBe('file');
		expect(request('/ontology/toasts?view=adoption&settle=a.b:satisfied').answeredBy).toBe('function');
		expect(request('/ontology/toasts/__data.json?settle=a.b:satisfied').answeredBy).toBe('function');
		// A settled condition from a link is read in the browser: the file answers it (#311).
		expect(request('/ontology/toasts?view=adoption&cond=a.b:satisfied').answeredBy).toBe('file');
		expect(request('/ontology/toasts?cond=').answeredBy).toBe('file');
		expect(request('/ontology/toasts/__data.json?cond=a.b:satisfied').answeredBy).toBe('file');
		expect(request('/ontology?q=cache&id=caching').answeredBy).toBe('function');
		expect(request('/ontology', { 'sec-ch-ua-mobile': '?1' }).answeredBy).toBe('file');
		expect(
			request('/ontology', {
				'user-agent':
					'Mozilla/5.0 (Linux; Android 6.0.1; Nexus 5X Build/MMB29P) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)',
			}).answeredBy,
		).toBe('file');
		// A parameter no load reads does not buy a render.
		expect(request('/ontology/toasts?utm_source=x').answeredBy).toBe('file');
		expect(request('/docs/stack/redis?cond=a.b').answeredBy).toBe('file');
	});

	it('answers an Atlas perspective, asked or remembered, from its own file (#200)', () => {
		const wheel = { answeredBy: 'file', target: '/ontology/_perspective/wheel.html' };
		expect(request('/ontology?perspective=wheel')).toMatchObject(wheel);
		expect(request('/ontology?perspective=wheel&utm_source=x')).toMatchObject(wheel);
		expect(request('/de/ontology?perspective=anatomy')).toMatchObject({
			answeredBy: 'file',
			target: '/de/ontology/_perspective/anatomy.html',
		});
		expect(request('/ontology', { cookie: 'theme=dark; atlas-perspective=wheel' })).toMatchObject(wheel);
		expect(request('/ontology?perspective=plate', { cookie: 'atlas-perspective=wheel' }).target).toBe(
			'/ontology/_perspective/plate.html',
		);
		expect(request('/ontology?perspective=wheel').headers['X-Frame-Options']).toBe('DENY');
		// The default stage is the page's own file.
		expect(request('/ontology?perspective=constellation')).toMatchObject({ answeredBy: 'file', target: '/ontology' });
		expect(request('/ontology', { cookie: 'atlas-perspective=constellation' })).toMatchObject({ answeredBy: 'file', target: '/ontology' });
	});

	it('renders an Atlas perspective with more state, an unknown value, a personal shell or a data request (#200)', () => {
		const rendered = { answeredBy: 'function', target: `${PUBLIC_ROUTE_PREFIX}/ontology` };
		expect(request('/ontology?perspective=wheel&q=cache')).toMatchObject(rendered);
		expect(request('/ontology?perspective=x1')).toMatchObject(rendered);
		expect(request('/ontology?perspective=wheelx')).toMatchObject(rendered);
		expect(request('/ontology', { cookie: 'atlas-perspective=anatomy' })).toMatchObject(rendered);
		expect(request('/ontology', { cookie: 'atlas-perspective=wheel; v10r_debug_owner=1' })).toMatchObject(rendered);
		expect(request('/ontology?perspective=wheel', { cookie: 'v10r_debug_owner=1' })).toMatchObject(rendered);
		expect(request('/ontology/__data.json?perspective=wheel')).toMatchObject(rendered);
	});

	it('answers the Atlas selection, filters and relationship types from the perspective files (#277)', () => {
		const wheel = { answeredBy: 'file', target: '/ontology/_perspective/wheel.html' };
		expect(request('/ontology?id=caching').answeredBy).toBe('file');
		expect(request('/ontology?kind=pattern&maturity=proven&group=ai').answeredBy).toBe('file');
		expect(request('/ontology?perspective=wheel&id=caching&rel=composes')).toMatchObject(wheel);
		expect(request('/ontology?id=caching&from=wheel&all=1', { cookie: 'atlas-perspective=wheel' })).toMatchObject(wheel);
		expect(request('/de/ontology?perspective=anatomy&id=caching')).toMatchObject({
			answeredBy: 'file',
			target: '/de/ontology/_perspective/anatomy.html',
		});
	});

	it('keeps the docs Markdown contract', () => {
		expect(request('/docs/stack/redis.md')).toMatchObject({ answeredBy: 'file' });
		expect(request('/docs/stack/redis.md').headers).toMatchObject({
			Link: '</docs/stack/redis>; rel="canonical", </llms.txt>; rel="llms-txt"',
			Vary: 'Sec-Fetch-Dest',
		});
		expect(request('/docs/stack/redis.md').headers['X-Frame-Options']).toBeUndefined();
		expect(request('/docs/stack/redis.md', { 'sec-fetch-dest': 'document' })).toMatchObject({
			answeredBy: 'route',
			status: 303,
			headers: { Location: '/docs/stack/redis', Vary: 'Sec-Fetch-Dest', 'Cache-Control': 'no-store' },
		});
		expect(request('/docs/stack/redis.md', { 'sec-fetch-dest': 'empty' })).toMatchObject({ answeredBy: 'file' });
		expect(request('/docs/stack/gone.md', { 'sec-fetch-dest': 'document' })).toMatchObject({
			answeredBy: 'function',
			target: `${PUBLIC_ROUTE_PREFIX}/docs/stack/[slug]`,
		});
		expect(request('/docs/stack/redis.md/__data.json')).toMatchObject({ answeredBy: 'function' });
		expect(request('/docs/stack/redis', { accept: 'text/markdown, text/html;q=0.5' }).answeredBy).toBe('function');
		expect(request('/docs/stack/redis', { accept: 'text/html' }).answeredBy).toBe('file');
		expect(request('/ontology/toasts', { accept: 'text/markdown' }).answeredBy).toBe('file');
		const localized = request('/de/docs/stack/redis.md');
		expect(localized).toMatchObject({ answeredBy: 'route', status: 308 });
		expect(localized.headers.Location).toBe('/docs/stack/redis.md');
	});

	it('leaves everything that was dynamic where it was', () => {
		expect(request('/search?q=redis').target).toBe(`${PUBLIC_ROUTE_PREFIX}/search`);
		expect(request('/api/health')).toMatchObject({ answeredBy: 'function', target: '/api/health' });
		expect(request('/api/health').headers['X-Frame-Options']).toBeUndefined();
		expect(request('/showcases/ai')).toMatchObject({ answeredBy: 'route', status: 303 });
		expect(request('/service-worker.js').headers['Cache-Control']).toBe('no-cache');
	});

	it('folds the two routes per page file into a few', () => {
		const pairs = (composed.routes ?? []).filter((route) => route.dest === '$1/');
		expect(pairs.length).toBeLessThanOrEqual(2);
		expect(composed.routes?.some((route) => route.src === '/docs/stack/redis')).toBe(false);
	});

	it('refuses a table it has already written, and one it does not recognise', () => {
		expect(() => staticDeliveryRoutes(composed, { markdownDocs: [], jsonFiles: [] })).toThrow(/already carries/);
		expect(() => staticDeliveryRoutes({ version: 3, routes: [{ src: '/.*', dest: '/x' }] }, { markdownDocs: [], jsonFiles: [] })).toThrow(
			/no filesystem phase/,
		);
	});

	it('refuses a table over the platform limit', () => {
		const config = adapterConfig();
		const many = Array.from({ length: MAX_ROUTES }, (_, index) => functionRoute(`/p${index}`, `/p${index}`));
		config.routes?.splice(-1, 0, ...many);
		expect(() => staticDeliveryRoutes(config, { markdownDocs: [], jsonFiles: [] })).toThrow(/Vercel accepts/);
	});
});

describe('pagePatterns', () => {
	it('writes a page of every language once, and escapes what a path can hold', () => {
		const [everyLanguage, single] = pagePatterns(['/a.b', '/de/a.b', '/ru/a.b', '/offline', '/de']);
		expect(new RegExp(`^(${everyLanguage})$`).test('/ru/a.b')).toBe(true);
		expect(new RegExp(`^(${everyLanguage})$`).test('/axb')).toBe(false);
		expect(new RegExp(`^(${single})$`).test('/offline')).toBe(true);
		expect(new RegExp(`^(${single})$`).test('/de/offline')).toBe(false);
	});

	it('splits long alternations', () => {
		const chunks = alternations(Array.from({ length: 400 }, (_, index) => `/docs/pattern-library/record-${index}`));
		expect(chunks.length).toBeGreaterThan(1);
		for (const chunk of chunks) expect(chunk.length).toBeLessThanOrEqual(3000);
	});
});
