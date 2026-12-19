import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const sql = vi.hoisted(() => ({
	reads: 0,
	writes: 0,
	rows: [] as Record<string, unknown>[],
	readFails: false,
	pending: [] as Promise<unknown>[],
	limiterAllows: true,
	limiterCalls: 0,
}));

vi.mock('#lib/server/http/rate-limit.ts', () => ({
	createLimiter: () => ({
		limit: async () => {
			sql.limiterCalls++;
			return { success: sql.limiterAllows, reset: 0 };
		},
	}),
	rateLimitResponse: () => new Response('{}', { status: 429 }),
}));
vi.mock('#lib/server/db/index.ts', () => ({
	db: {
		select: () => ({
			from: () => ({
				where: async () => {
					sql.reads++;
					if (sql.readFails) throw new Error('budget read failed');
					return [{ n: sql.rows.length }];
				},
			}),
		}),
		insert: () => ({
			values: async (rows: Record<string, unknown>[]) => {
				sql.writes++;
				sql.rows.push(...rows);
			},
		}),
	},
}));
vi.mock('#lib/server/admin/audit.ts', () => ({ recordAuditEvent: vi.fn(), queryAuditLog: vi.fn() }));
vi.mock('@vercel/functions', () => ({ waitUntil: (p: Promise<unknown>) => sql.pending.push(p) }));
vi.mock('$app/env/private', async () =>
	(await import('#lib/server/test/env-mock.ts')).envModule((name) => process.env[name]),
);

const ADMIN_TOKEN = 'replay-admin-token-abcdefghijklmnop';
const HEADERS = { 'content-type': 'application/json', accept: 'application/json, text/event-stream' };
const AUTH = { authorization: `Bearer ${ADMIN_TOKEN}` };
const INIT_PARAMS = { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'mcp', version: '1' } };
const MODERN_META = {
	'io.modelcontextprotocol/protocolVersion': '2026-07-28',
	'io.modelcontextprotocol/clientCapabilities': {},
	'io.modelcontextprotocol/clientInfo': { name: 'replay', version: '1' },
};

type Surface = 'public' | 'admin';

const rpc = (method: string, params?: unknown) => JSON.stringify({ jsonrpc: '2.0', id: 1, method, params });

async function loadRoutes() {
	vi.resetModules();
	return {
		public: await import('./public/+server'),
		admin: await import('./admin/+server'),
	};
}

let routes: Awaited<ReturnType<typeof loadRoutes>>;

async function post(surface: Surface, body: string, headers: Record<string, string> = {}) {
	const request = new Request(`https://www.v10r.dev/api/mcp/${surface}`, {
		method: 'POST',
		body,
		headers: { ...HEADERS, ...(surface === 'admin' ? AUTH : {}), ...headers },
	});
	const response = await routes[surface].POST({ request, getClientAddress: () => '203.0.113.9' } as never);
	const text = await response.text();
	await Promise.all(sql.pending.splice(0));
	return { status: response.status, text };
}

const ping = (surface: Surface) => post(surface, rpc('ping'));
const statements = () => sql.reads + sql.writes;
const arrivals = (filter: (row: Record<string, unknown>) => boolean = () => true) =>
	sql.rows.filter(filter).reduce((sum, row) => sum + Number(row.observedCount ?? 1), 0);
const pingArrivals = (surface: Surface) => arrivals((row) => row.method === 'ping' && row.surface === surface);

beforeEach(async () => {
	Object.assign(sql, {
		reads: 0,
		writes: 0,
		rows: [],
		readFails: false,
		pending: [],
		limiterAllows: true,
		limiterCalls: 0,
	});
	process.env.MCP_ADMIN_TOKEN = ADMIN_TOKEN;
	routes = await loadRoutes();
}, 60_000);

afterEach(() => {
	delete process.env.MCP_ADMIN_TOKEN;
});

describe('MCP keep-alive pings write nothing', () => {
	it('answers repeated pings on both surfaces with the unchanged body and no SQL statement', async () => {
		for (let i = 0; i < 100; i++) {
			for (const surface of ['public', 'admin'] as const) {
				const { status, text } = await ping(surface);
				expect(status).toBe(200);
				expect(JSON.parse(text)).toEqual({ jsonrpc: '2.0', id: 1, result: {} });
			}
		}
		expect(statements()).toBe(0);
		expect(sql.limiterCalls).toBe(200);
	});

	it('writes held pings with the next row, in the same statement and with their exact count', async () => {
		for (let i = 0; i < 40; i++) await ping('public');
		for (let i = 0; i < 30; i++) await ping('admin');
		await post('public', rpc('initialize', INIT_PARAMS));
		await post('admin', rpc('tools/list'));

		expect(sql.writes).toBe(2);
		expect(sql.reads).toBe(2);
		expect(pingArrivals('public')).toBe(40);
		expect(pingArrivals('admin')).toBe(30);
		expect(arrivals((row) => row.method === 'initialize')).toBe(1);
		expect(arrivals((row) => row.method === 'tools/list')).toBe(1);
	});

	it('keeps one row per non-ping request with its own stage and outcome', async () => {
		await post('public', rpc('initialize', INIT_PARAMS));
		await post('public', rpc('tools/list'));
		await post('public', rpc('server/discover', { _meta: MODERN_META }), {
			'mcp-protocol-version': '2026-07-28',
			'mcp-method': 'server/discover',
		});
		await post('public', rpc('tools/call', { name: 'search_patterns', arguments: { query: 'rate limiting' } }));
		await post('public', rpc('ping'), { origin: 'https://evil.example' });
		await post('public', '{');
		await post('public', JSON.stringify([{ jsonrpc: '2.0', id: 1, method: 'ping' }]));

		expect(sql.rows.map((row) => [row.stage, row.outcome, row.method ?? null, row.observedCount ?? 1])).toEqual([
			['protocol', 'ok', 'initialize', 1],
			['protocol', 'ok', 'tools/list', 1],
			['protocol', 'ok', 'server/discover', 1],
			['tool', 'ok', 'tools/call', 1],
			['envelope', 'forbidden_origin', null, 1],
			['envelope', 'parse_error', null, 1],
			['envelope', 'bad_envelope', null, 1],
		]);
		expect(sql.writes).toBe(7);
	});

	it('still refuses an admin ping without the bearer and records the gate row, carrying held pings', async () => {
		for (let i = 0; i < 5; i++) await ping('admin');
		const refused = await post('admin', rpc('ping'), { authorization: '' });

		expect(refused.status).toBe(401);
		expect(sql.rows.filter((row) => row.stage === 'gate')).toHaveLength(1);
		expect(pingArrivals('admin')).toBe(5);
		expect(sql.writes).toBe(1);
	});

	it('writes nothing for a rate-limited request', async () => {
		sql.limiterAllows = false;
		const { status } = await ping('public');
		await post('public', rpc('tools/list'));

		expect(status).toBe(429);
		expect(statements()).toBe(0);
	});

	it('records as before when the cache store is out and the limiter counts locally', async () => {
		for (let i = 0; i < 10; i++) await ping('public');
		sql.readFails = true;
		await post('public', rpc('tools/list'));

		expect(pingArrivals('public')).toBe(10);
		expect(sql.writes).toBe(1);
	});

	it('loses only the pings a recycled instance still held', async () => {
		for (let i = 0; i < 25; i++) await ping('public');
		routes = await loadRoutes();
		for (let i = 0; i < 7; i++) await ping('public');
		await post('public', rpc('tools/list'));

		expect(pingArrivals('public')).toBe(7);
	});

	it('writes a full fold on its own once it reaches the flush count, so held pings stay bounded', async () => {
		for (let i = 0; i < 480 * 2; i++) await ping('public');

		expect(sql.writes).toBe(2);
		expect(pingArrivals('public')).toBe(960);
	});
});
