import { beforeEach, describe, expect, it, vi } from 'vitest';

const limit = vi.hoisted(() => vi.fn());
const checkName = vi.hoisted(() => vi.fn());
vi.mock('#lib/server/http/rate-limit.ts', async (original) => ({
	...(await original<Record<string, unknown>>()),
	createLimiter: () => ({ limit }),
}));
vi.mock('#lib/server/name-check/index.ts', () => ({ checkName, loadNameSourceCredentials: async () => ({}) }));

const { POST } = await import('./+server');

type PostEvent = Parameters<typeof POST>[0];
const BODY = { query: 'Velora', territory: 'eu' };
const post = (body: unknown = BODY) =>
	POST({
		request: new Request('https://www.v10r.dev/api/name-check', { method: 'POST', body: JSON.stringify(body) }),
		getClientAddress: () => '203.0.113.7',
		locals: { deadline: { child: () => ({}) } },
	} as unknown as PostEvent);

describe('POST /api/name-check', () => {
	beforeEach(() => {
		vi.clearAllMocks();
		limit.mockResolvedValue({ success: true, reset: 0 });
	});

	it('refuses past the limiter before any source is asked', async () => {
		limit.mockResolvedValue({ success: false, reset: Date.now() + 1_000 });
		expect((await post()).status).toBe(429);
		expect(checkName).not.toHaveBeenCalled();
	});

	it('refuses an unusable query before any source is asked', async () => {
		expect((await post({ query: '' })).status).toBeGreaterThanOrEqual(400);
		expect(checkName).not.toHaveBeenCalled();
	});

	it('answers 200 with the coverage row of a source that failed', async () => {
		const coverage = [{ source: 'euipo', status: 'unavailable', manualUrl: 'https://registry.example/euipo' }];
		checkName.mockResolvedValue({ matches: [], coverage });
		const response = await post();
		expect(response.status).toBe(200);
		expect(JSON.stringify(await response.json())).toContain('"status":"unavailable"');
	});
});
