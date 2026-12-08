/**
 * The v10r Lab endpoint's gates in order (entry limit → resource access → owner) and what it serves
 * once they pass. The OAuth verifier is replaced here; that a real token for this audience is
 * accepted, and one for MCP 3D is not, is proven against Better Auth in
 * `auth/mcp-authorization.pglite.test.ts`.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';

const limiterState = vi.hoisted(() => ({ success: true }));
vi.mock('#lib/server/http/rate-limit.ts', async (original) => ({
	...(await original<Record<string, unknown>>()),
	createLocalLimiter: () => ({ limit: async () => ({ success: limiterState.success, reset: 0 }) }),
	rateLimitResponse: () => new Response('{}', { status: 429 }),
}));
const caller = vi.hoisted(() => ({ userId: null as string | null, seen: [] as string[] }));
vi.mock('#lib/server/auth/resource-access.ts', () => ({
	verifyResourceAccess: vi.fn(async (_request: Request, service: { path: string }) => {
		caller.seen.push(service.path);
		return caller.userId
			? { ok: true, caller: { userId: caller.userId, clientId: 'client', scopes: ['mcp:lab:use'] } }
			: { ok: false, response: new Response('{"error":"invalid_token"}', { status: 401 }) };
	}),
}));

const { GET, POST } = await import('./+server');

type PostEvent = Parameters<typeof POST>[0];
function rpc(method: string, params?: unknown) {
	const request = new Request('http://localhost/api/mcp/v10r-lab', {
		method: 'POST',
		body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }),
		headers: {
			'content-type': 'application/json',
			accept: 'application/json, text/event-stream',
			'mcp-protocol-version': '2025-11-25',
			authorization: 'Bearer test',
		},
	});
	return POST({ request, getClientAddress: () => '127.0.0.1' } as unknown as PostEvent);
}

const OWNER = 'owner-id';
process.env.ADMIN_USER_ID = OWNER;

afterEach(() => {
	caller.userId = null;
	limiterState.success = true;
});

describe('/api/mcp/v10r-lab', () => {
	it('GET is a bodiless 405 with no auth and no metadata', async () => {
		const res = await GET({} as unknown as Parameters<typeof GET>[0]);
		expect(res.status).toBe(405);
	});

	it('without a valid token: the challenge, and no tool list', async () => {
		const res = await rpc('tools/list');
		expect(res.status).toBe(401);
		expect(caller.seen.at(-1)).toBe('/api/mcp/v10r-lab');
	});

	it('a valid token of anyone but the owner: 403, and no tool list', async () => {
		caller.userId = 'someone-else';
		const res = await rpc('tools/list');
		expect(res.status).toBe(403);
		expect(await res.text()).not.toContain('open_product_browser');
	});

	it('the entry limit holds before the token is looked at', async () => {
		limiterState.success = false;
		const before = caller.seen.length;
		expect((await rpc('tools/list')).status).toBe(429);
		expect(caller.seen.length).toBe(before);
	});

	it('the owner gets every experience tool, each declaring the Lab OAuth scope, Views in the Lab namespace', async () => {
		caller.userId = OWNER;
		const init = await (
			await rpc('initialize', {
				protocolVersion: '2025-11-25',
				capabilities: {},
				clientInfo: { name: 't', version: '1' },
			})
		).json();
		expect(init.result.serverInfo.name).toBe('v10r-lab');
		caller.userId = OWNER;
		const tools = (await (await rpc('tools/list')).json()).result.tools as {
			name: string;
			_meta?: { securitySchemes?: unknown; ui?: { resourceUri?: string } };
		}[];
		expect(tools.map((tool) => tool.name).sort()).toEqual([
			'act_on_experience',
			'find_product_class',
			'list_experiences',
			'open_experience',
			'open_product_browser',
		]);
		for (const tool of tools)
			expect(tool._meta?.securitySchemes).toEqual([{ type: 'oauth2', scopes: ['mcp:lab:use'] }]);
		expect(tools.find((tool) => tool.name === 'open_product_browser')?._meta?.ui?.resourceUri).toBe(
			'ui://v10r-lab/product-browser.html',
		);
		caller.userId = OWNER;
		const view = await (await rpc('resources/read', { uri: 'ui://v10r-lab/product-browser.html' })).json();
		expect(view.result.contents[0].mimeType).toBe('text/html;profile=mcp-app');
	});
});
