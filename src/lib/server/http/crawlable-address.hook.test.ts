import { describe, expect, it, vi } from 'vitest';
import { crawlableAddressOnly } from './crawlable-address.hook.ts';
import { PUBLIC_ROUTE_PREFIX } from './crawlable-address.ts';

const BROWSER = {
	'sec-fetch-mode': 'navigate',
	'sec-fetch-dest': 'document',
	'user-agent': 'Mozilla/5.0 Firefox/140.0',
};
const CRAWLER = { 'user-agent': 'Mozilla/5.0 (compatible; GPTBot/1.2; +https://openai.com/gptbot)' };
const STATEFUL = '/ontology/agentic-architecture?from=strata&view=adoption&cond=a%3Asatisfied';

async function ask(
	address: string,
	headers: Record<string, string>,
	extra: { routeId?: string | null; isDataRequest?: boolean; method?: string } = {},
) {
	const resolve = vi.fn(async () => new Response('rendered'));
	const url = new URL(address, 'https://www.v10r.dev');
	const event = {
		url,
		request: new Request(url, { method: extra.method ?? 'GET', headers }),
		route: { id: extra.routeId === undefined ? `${PUBLIC_ROUTE_PREFIX}/ontology/[id]` : extra.routeId },
		isDataRequest: extra.isDataRequest ?? false,
		isSubRequest: false,
	};
	const response = await crawlableAddressOnly({ event, resolve } as unknown as Parameters<
		typeof crawlableAddressOnly
	>[0]);
	return { response, rendered: resolve.mock.calls.length > 0 };
}

describe('crawlableAddressOnly', () => {
	it('sends a crawler to the crawlable address without rendering', async () => {
		const { response, rendered } = await ask(STATEFUL, CRAWLER);
		expect(rendered).toBe(false);
		expect(response.status).toBe(302);
		expect(response.headers.get('location')).toBe('/ontology/agentic-architecture?view=adoption');
		expect(response.headers.get('cache-control')).toBe('private, no-store');
	});

	it('treats a client without browser navigation headers as non-interactive', async () => {
		const { response, rendered } = await ask(STATEFUL, { 'user-agent': 'python-httpx/0.28' });
		expect(rendered).toBe(false);
		expect(response.status).toBe(302);
	});

	it('renders the crawlable address itself for a crawler', async () => {
		expect((await ask('/ontology/agentic-architecture', CRAWLER)).rendered).toBe(true);
		expect((await ask('/ontology/agentic-architecture?view=evidence', CRAWLER)).rendered).toBe(true);
	});

	it('gives a browser navigation the whole address', async () => {
		expect((await ask(STATEFUL, BROWSER)).rendered).toBe(true);
	});

	it('leaves client-side data requests, writes and other routes alone', async () => {
		expect((await ask(STATEFUL, CRAWLER, { isDataRequest: true })).rendered).toBe(true);
		expect((await ask(STATEFUL, CRAWLER, { method: 'POST' })).rendered).toBe(true);
		expect((await ask('/api/search?q=x', CRAWLER, { routeId: '/api/search' })).rendered).toBe(true);
		expect((await ask('/nowhere?x=1', CRAWLER, { routeId: null })).rendered).toBe(true);
	});
});
