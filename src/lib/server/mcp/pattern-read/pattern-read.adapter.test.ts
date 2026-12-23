import { describe, expect, it, vi } from 'vitest';

vi.mock('#lib/server/cache/index.ts', () => ({ redis: null }));

const { memoryAllowanceLedger } = await import('#lib/server/http/allowance-ledger.ts');
const { createPatternReadEndpoint, refusalTally } = await import('./pattern-read.adapter.ts');
const { PATTERN_READ_ALLOWANCE } = await import('./pattern-read-allowance.ts');
const { MCP_CLIENT_HEADERS } = await import('#lib/server/mcp/mcp-post.ts');
type Access = Awaited<ReturnType<Parameters<typeof createPatternReadEndpoint>[0]['verifyAccess']>>;

const URL_ = 'https://v10r.test/api/mcp/patterns';
const NOON = Date.parse('2026-12-20T12:00:00Z');
const MIDNIGHT_NEXT = Date.parse('2026-12-21T00:00:00Z');
const SMALL = {
	...PATTERN_READ_ALLOWANCE,
	perClientPerDay: 2,
	perAccountPerDay: 3,
	sitePerDay: 4,
	perAccountPerMinute: 100,
};

function request(token: string | null, body: unknown = { jsonrpc: '2.0', id: 1, method: 'tools/list', params: {} }) {
	return new Request(URL_, {
		method: 'POST',
		headers: { ...MCP_CLIENT_HEADERS, ...(token ? { authorization: `Bearer ${token}` } : {}) },
		body: JSON.stringify(body),
	});
}

const challenge = (): Access => ({
	ok: false,
	response: new Response('{"error":"invalid_token"}', { status: 401, headers: { 'www-authenticate': 'Bearer' } }),
});

function tokenTable(callers: Record<string, { userId: string; clientId: string }>) {
	return vi.fn(async (req: Request): Promise<Access> => {
		const token = /^Bearer (.+)$/.exec(req.headers.get('authorization') ?? '')?.[1];
		const caller = token ? callers[token] : undefined;
		return caller ? { ok: true, caller } : challenge();
	});
}

const CALLERS = {
	'alice-a': { userId: 'alice', clientId: 'app-a' },
	'alice-b': { userId: 'alice', clientId: 'app-b' },
	'bob-a': { userId: 'bob', clientId: 'app-a' },
	'carol-a': { userId: 'carol', clientId: 'app-a' },
	'owner-a': { userId: 'owner', clientId: 'app-a' },
};

function endpoint(overrides: Partial<Parameters<typeof createPatternReadEndpoint>[0]> = {}) {
	return createPatternReadEndpoint({
		enabled: true,
		verifyAccess: tokenTable(CALLERS),
		ledger: memoryAllowanceLedger(),
		allowance: SMALL,
		now: () => NOON,
		jitter: () => 0,
		report: () => {},
		...overrides,
	});
}

describe('createPatternReadEndpoint', () => {
	it('answers 404 and does no work while it is not enabled', async () => {
		const verifyAccess = tokenTable(CALLERS);
		const ledger = { shared: true, charge: vi.fn() };
		const post = endpoint({ enabled: false, verifyAccess, ledger });
		expect((await post(request('alice-a'), '203.0.113.1')).status).toBe(404);
		expect(verifyAccess).not.toHaveBeenCalled();
		expect(ledger.charge).not.toHaveBeenCalled();
	});

	it('returns the credential refusal untouched and spends no allowance on it', async () => {
		const ledger = { shared: true, charge: vi.fn() };
		const post = endpoint({ ledger });
		for (const token of [null, 'forged']) {
			const response = await post(request(token), '203.0.113.1');
			expect(response.status).toBe(401);
			expect(response.headers.get('www-authenticate')).toBe('Bearer');
		}
		expect(ledger.charge).not.toHaveBeenCalled();
	});

	it('throttles one address before the credential check runs', async () => {
		const verifyAccess = tokenTable(CALLERS);
		const post = endpoint({ verifyAccess, allowance: { ...SMALL, perAddressPerMinute: 2 } });
		await post(request(null), '198.51.100.9');
		await post(request(null), '198.51.100.9');
		const third = await post(request(null), '198.51.100.9');
		expect(third.status).toBe(429);
		expect(verifyAccess).toHaveBeenCalledTimes(2);
	});

	it('serves the read-only pattern tools to an authorized caller', async () => {
		const response = await endpoint()(request('alice-a'), '203.0.113.1');
		expect(response.status).toBe(200);
		const text = await response.text();
		expect(text).toContain('search_patterns');
		expect(text).toContain('explore_patterns');
		expect(response.headers.get('cache-control') ?? '').not.toContain('public');
	});

	it('bounds one application, then the account, then the site; another account keeps its own pool', async () => {
		const post = endpoint();
		const status = async (token: string) => (await post(request(token), '203.0.113.1')).status;
		expect([await status('alice-a'), await status('alice-a')]).toEqual([200, 200]);
		const clientRefused = await post(request('alice-a'), '203.0.113.1');
		expect(clientRefused.status).toBe(429);
		expect(await clientRefused.json()).toMatchObject({ error: 'exhausted', limit: 'client' });
		expect(await status('alice-b')).toBe(200);
		const accountRefused = await post(request('alice-b'), '203.0.113.1');
		expect(await accountRefused.json()).toMatchObject({ limit: 'account' });
		expect(await status('bob-a')).toBe(200);
		const siteRefused = await post(request('carol-a'), '203.0.113.1');
		expect(await siteRefused.json()).toMatchObject({ limit: 'site' });
		expect(Number(siteRefused.headers.get('retry-after'))).toBe((MIDNIGHT_NEXT - NOON) / 1000);
	});

	it('gives the site owner no way around the site pool', async () => {
		const post = endpoint({ allowance: { ...SMALL, sitePerDay: 1 } });
		expect((await post(request('alice-a'), '203.0.113.1')).status).toBe(200);
		const owner = await post(request('owner-a'), '203.0.113.2');
		expect(owner.status).toBe(429);
		expect(await owner.json()).toMatchObject({ limit: 'site' });
	});

	it('spreads retries after a reset over the jitter window', async () => {
		const post = endpoint({ allowance: { ...SMALL, sitePerDay: 0 }, jitter: () => 1 });
		const response = await post(request('alice-a'), '203.0.113.1');
		const wait = Number(response.headers.get('retry-after'));
		expect(wait).toBe((MIDNIGHT_NEXT - NOON + SMALL.resetJitterMs) / 1000);
	});

	it('admits again after the daily reset', async () => {
		let now = NOON;
		const post = endpoint({ now: () => now, allowance: { ...SMALL, perClientPerDay: 1 } });
		expect((await post(request('alice-a'), '203.0.113.1')).status).toBe(200);
		expect((await post(request('alice-a'), '203.0.113.1')).status).toBe(429);
		now = MIDNIGHT_NEXT;
		expect((await post(request('alice-a'), '203.0.113.1')).status).toBe(200);
	});

	it('fails closed when the allowance cannot be charged, and serves nothing', async () => {
		const broken = { shared: true, charge: vi.fn(async () => Promise.reject(new Error('redis down'))) };
		for (const ledger of [broken, null]) {
			const response = await endpoint({ ledger })(request('alice-a'), '203.0.113.1');
			expect(response.status).toBe(503);
			expect(await response.json()).toEqual({ error: 'temporarily_unavailable' });
			expect(response.headers.get('retry-after')).toBe('60');
		}
	});

	it('passes on a credential check that could not run as 503, never as an admission', async () => {
		const verifyAccess = vi.fn(
			async (): Promise<Access> => ({ ok: false, response: new Response('{}', { status: 503 }) }),
		);
		expect((await endpoint({ verifyAccess })(request('alice-a'), '203.0.113.1')).status).toBe(503);
	});

	it('refuses an account past its in-flight bound with 503 busy', async () => {
		const inFlight = { tryEnter: () => null, snapshot: () => ({ total: 0, keys: 0 }) };
		const response = await endpoint({ inFlight })(request('alice-a'), '203.0.113.1');
		expect(response.status).toBe(503);
		expect(await response.json()).toEqual({ error: 'busy' });
	});
});

describe('refusalTally', () => {
	it('writes one aggregate line a minute with counts only', () => {
		const lines: string[] = [];
		let now = 0;
		const tally = refusalTally(
			(line) => lines.push(line),
			() => now,
		);
		tally.note('credential');
		tally.note('credential');
		now = 61_000;
		tally.note('exhausted');
		expect(lines).toHaveLength(1);
		expect(JSON.parse(lines[0])).toEqual({
			tag: 'mcp.pattern_read.refused',
			refused: { credential: 2, exhausted: 1 },
			windowMs: 61_000,
		});
	});
});
