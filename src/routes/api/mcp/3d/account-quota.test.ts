import { beforeEach, describe, expect, it, vi } from 'vitest';

const limits = vi.hoisted(() => ({ asked: [] as [string, string][], exhausted: new Set<string>() }));
vi.mock('#lib/server/http/rate-limit.ts', () => ({
	createLimiter: (prefix: string) => ({
		limit: async (key: string) => {
			limits.asked.push([prefix, key]);
			return { success: !limits.exhausted.has(`${prefix}|${key}`), reset: 0 };
		},
	}),
	rateLimitResponse: () => new Response('{}', { status: 429 }),
}));
vi.mock('#lib/server/auth/resource-access.ts', () => ({
	verifyResourceAccess: async (request: Request) => {
		const [userId, clientId] = (request.headers.get('authorization') ?? '').replace('Bearer ', '').split('@');
		return { ok: true, caller: { userId, clientId, scopes: ['mcp:3d:use'] } };
	},
}));
vi.mock('#lib/server/mcp/modeling/tools.ts', () => ({
	MCP_3D_INSTRUCTIONS: '',
	MCP_3D_QUOTA: {
		perAddressPerMinute: 300,
		perAccountPerMinute: 30,
		perAccountPerDay: 300,
		surfacePerMinute: 600,
		inFlightPerInstance: 4,
		inFlightPerAccount: 2,
	},
	modelingRegistry: () => ({}),
}));
vi.mock('#lib/server/mcp/http.adapter.ts', () => ({
	mcpMethodNotAllowed: () => new Response(null, { status: 405 }),
	respondToMcpPost: async () => new Response('{}', { status: 200 }),
}));

const { POST } = await import('./+server');

const call = (userId: string, clientId: string, address: string) =>
	POST({
		request: new Request('https://www.v10r.test/api/mcp/3d', {
			method: 'POST',
			headers: { authorization: `Bearer ${userId}@${clientId}` },
			body: '{}',
		}),
		getClientAddress: () => address,
	} as unknown as Parameters<typeof POST>[0]);
const accountKeys = () => limits.asked.filter(([prefix]) => prefix.startsWith('mcp-3d-user')).map(([, key]) => key);

beforeEach(() => {
	limits.asked.length = 0;
	limits.exhausted.clear();
});

describe('the per-account allowance', () => {
	it('is one per user across clients and addresses, and separate per user on a shared address', async () => {
		await call('alice', 'claude', '203.0.113.1');
		await call('alice', 'chatgpt', '198.51.100.2');
		expect(new Set(accountKeys())).toEqual(new Set(['user:alice']));

		limits.asked.length = 0;
		await call('bob', 'claude', '203.0.113.1');
		expect(new Set(accountKeys())).toEqual(new Set(['user:bob']));
	});

	it.each([
		'mcp-3d-user',
		'mcp-3d-user-day',
	])('%s used up refuses every client of that user and no one else', async (prefix) => {
		limits.exhausted.add(`${prefix}|user:alice`);
		expect((await call('alice', 'claude', '203.0.113.1')).status).toBe(429);
		expect((await call('alice', 'chatgpt', '198.51.100.2')).status).toBe(429);
		expect((await call('bob', 'claude', '203.0.113.1')).status).toBe(200);
	});
});
