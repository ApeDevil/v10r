import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { REMEMBERED_PAGES, reusePageData } from './page-data-reuse.ts';

const ORIGIN = 'https://v10r.test';
const FILE = 'public, max-age=0, must-revalidate';
const RENDERED = 'private, no-store';

let cookie = '';
let answer: () => Response;
const network = vi.fn(async (_input: RequestInfo | URL, _init?: RequestInit) => answer());
let stop: () => void;

const respond =
	(cacheControl: string | null, status = 200) =>
	() =>
		new Response('{}', { status, headers: cacheControl ? { 'cache-control': cacheControl } : {} });

const read = (path: string) => window.fetch(`${ORIGIN}${path}`, {});
const modes = () => network.mock.calls.map(([, init]) => init?.cache ?? 'default');

beforeEach(() => {
	cookie = '';
	answer = respond(FILE);
	network.mockClear();
	vi.stubGlobal('window', { fetch: network });
	vi.stubGlobal('location', { origin: ORIGIN });
	vi.stubGlobal('document', {
		baseURI: `${ORIGIN}/`,
		get cookie() {
			return cookie;
		},
	});
	stop = reusePageData();
});

afterEach(() => {
	stop();
	vi.unstubAllGlobals();
});

describe('reusePageData', () => {
	it('asks the network for the first copy of a file page and the browser cache for every later one', async () => {
		await read('/cost-efficiency/__data.json?x-sveltekit-invalidated=001');
		await read('/cost-efficiency/__data.json?x-sveltekit-invalidated=001');
		await read('/cost-efficiency/__data.json?x-sveltekit-invalidated=001');
		expect(modes()).toEqual(['default', 'force-cache', 'force-cache']);
	});

	it('asks the server every time for a page a function renders', async () => {
		answer = respond(RENDERED);
		for (const path of ['/blog', '/blog', '/ontology?perspective=wheel', '/ontology?perspective=wheel']) {
			const [page, query = ''] = path.split('?');
			await read(`${page}/__data.json?${query}`);
		}
		expect(modes()).toEqual(['default', 'default', 'default', 'default']);
	});

	it('goes back to the server once a cookie makes the address personal', async () => {
		await read('/ontology/__data.json');
		cookie = 'atlas-perspective=wheel';
		await read('/ontology/__data.json');
		expect(modes()).toEqual(['default', 'default']);
	});

	it('does not reuse what a function answered at a file address, nor a failure', async () => {
		answer = respond(RENDERED);
		await read('/cost-efficiency/__data.json');
		answer = respond(FILE, 503);
		await read('/cost-efficiency/__data.json');
		await read('/cost-efficiency/__data.json');
		expect(modes()).toEqual(['default', 'default', 'default']);
	});

	it('passes every other request through untouched', async () => {
		const init = { method: 'POST' };
		await window.fetch('/api/feedback', init);
		await window.fetch('https://elsewhere.test/cost-efficiency/__data.json');
		await window.fetch('https://elsewhere.test/cost-efficiency/__data.json');
		expect(network.mock.calls[0]).toEqual(['/api/feedback', init]);
		expect(modes()).toEqual(['default', 'default', 'default']);
	});

	it('lets a rejected request reject, and asks the network again after it', async () => {
		answer = () => {
			throw new TypeError('offline');
		};
		await expect(read('/cost-efficiency/__data.json')).rejects.toThrow('offline');
		answer = respond(FILE);
		await read('/cost-efficiency/__data.json');
		expect(modes()).toEqual(['default', 'default']);
	});

	it('starts over instead of remembering ever more addresses', async () => {
		for (let page = 0; page < REMEMBERED_PAGES; page++) await read(`/cost-efficiency/__data.json?q=${page}`);
		await read('/cost-efficiency/__data.json?q=0');
		await read('/cost-efficiency/__data.json?q=one-more');
		await read('/cost-efficiency/__data.json?q=0');
		expect(modes().slice(REMEMBERED_PAGES)).toEqual(['force-cache', 'default', 'default']);
	});

	it('forgets every address and puts the original fetch back when the layout goes away', async () => {
		await read('/cost-efficiency/__data.json');
		stop();
		expect(window.fetch).toBe(network);
		stop = reusePageData();
		await read('/cost-efficiency/__data.json');
		expect(modes()).toEqual(['default', 'default']);
	});
});
