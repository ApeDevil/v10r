import { describe, expect, it, vi } from 'vitest';

const limiterState = vi.hoisted(() => ({ success: true }));
vi.mock('#lib/server/http/rate-limit.ts', () => ({
	createLimiter: () => ({ limit: async () => ({ success: limiterState.success, reset: 0 }) }),
	rateLimitResponse: () => new Response('{}', { status: 429 }),
}));

const { GET, POST } = await import('./+server');
const { GET: card } = await import('./server-card/+server');

type PostEvent = Parameters<typeof POST>[0];
function rpc(method: string, params?: unknown) {
	const request = new Request('http://localhost/api/mcp/experiences', {
		method: 'POST',
		body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }),
		headers: {
			'content-type': 'application/json',
			accept: 'application/json, text/event-stream',
			'mcp-protocol-version': '2025-11-25',
		},
	});
	return POST({ request, getClientAddress: () => '127.0.0.1' } as unknown as PostEvent);
}

describe('/api/mcp/experiences', () => {
	it('GET is a bodiless 405 (SSE unsupported)', async () => {
		const res = await GET({} as unknown as Parameters<typeof GET>[0]);
		expect(res.status).toBe(405);
	});

	it('initialize names its own server, not another v10r MCP', async () => {
		const res = await rpc('initialize', {
			protocolVersion: '2025-11-25',
			capabilities: {},
			clientInfo: { name: 't', version: '1' },
		});
		const body = await res.json();
		expect(body.result.serverInfo.name).toBe('v10r-experiences');
		expect(body.result.capabilities.resources).toEqual({ listChanged: false });
	});

	it('lists exactly its two tools, the open one linked to its View', async () => {
		const body = await (await rpc('tools/list')).json();
		const tools = body.result.tools as { name: string; _meta?: { ui?: { resourceUri?: string } } }[];
		expect(tools.map((tool) => tool.name).sort()).toEqual(['find_product_class', 'open_product_browser']);
		expect(tools.find((tool) => tool.name === 'open_product_browser')?._meta?.ui?.resourceUri).toBe(
			'ui://v10r-experiences/product-browser.html',
		);
	});

	it('serves its View as an MCP App resource', async () => {
		const body = await (await rpc('resources/read', { uri: 'ui://v10r-experiences/product-browser.html' })).json();
		expect(body.result.contents[0].mimeType).toBe('text/html;profile=mcp-app');
		expect(body.result.contents[0].text).toContain('<!doctype html>');
	});

	it('marks every answer with the experiment, not the commit', async () => {
		const body = await (await rpc('tools/call', { name: 'open_product_browser', arguments: {} })).json();
		expect(body.result._meta).toEqual({
			app: expect.any(String),
			surface: 'experiences',
			experiment: 'portable-interactive-experiences',
		});
	});

	it('a rate-limited caller gets 429 before any work', async () => {
		limiterState.success = false;
		const res = await rpc('tools/list');
		limiterState.success = true;
		expect(res.status).toBe(429);
	});

	it('publishes a Server Card that lists no tools', async () => {
		const res = await card({
			url: new URL('https://www.v10r.dev/api/mcp/experiences/server-card'),
		} as unknown as Parameters<typeof card>[0]);
		const body = await res.json();
		expect(res.headers.get('content-type')).toContain('application/mcp-server-card+json');
		expect(body.remotes[0]).toMatchObject({ type: 'streamable-http', url: 'https://www.v10r.dev/api/mcp/experiences' });
		expect(body).not.toHaveProperty('tools');
		expect(body.description.length).toBeLessThanOrEqual(100);
	});
});
