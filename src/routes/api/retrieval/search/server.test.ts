import { beforeEach, describe, expect, it, vi } from 'vitest';

const limit = vi.hoisted(() => vi.fn());
const retrieve = vi.hoisted(() => vi.fn());
vi.mock('#lib/server/http/rate-limit.ts', async (original) => ({
	...(await original<Record<string, unknown>>()),
	createLimiter: () => ({ limit }),
}));
vi.mock('#lib/server/retrieval/index.ts', () => ({ retrieve }));

const { POST } = await import('./+server');

type PostEvent = Parameters<typeof POST>[0];
const post = (body: unknown, locals: unknown = { user: { id: 'usr_reader' }, session: { id: 'ses_reader' } }) =>
	POST({
		request: new Request('https://www.v10r.dev/api/retrieval/search', { method: 'POST', body: JSON.stringify(body) }),
		locals,
	} as unknown as PostEvent);

describe('POST /api/retrieval/search', () => {
	beforeEach(() => {
		vi.clearAllMocks();
		limit.mockResolvedValue({ success: true, reset: 0 });
		retrieve.mockResolvedValue({ chunks: [], entities: [], tierUsed: [1], durationMs: 1 });
	});

	it('searches as the signed-in user, whatever owner the body names', async () => {
		expect((await post({ query: 'budget', userId: 'usr_other', budgetId: 'usr_other' })).status).toBe(200);
		expect(retrieve).toHaveBeenCalledWith(
			'budget',
			expect.objectContaining({ userId: 'usr_reader', budgetId: 'usr_reader' }),
		);
	});

	it('refuses an anonymous caller and a spent limiter without searching', async () => {
		expect((await post({ query: 'budget' }, {})).status).toBe(401);
		limit.mockResolvedValue({ success: false, reset: Date.now() + 1_000 });
		expect((await post({ query: 'budget' })).status).toBe(429);
		expect(retrieve).not.toHaveBeenCalled();
	});

	it.each([
		{ maxChunks: 2.5 },
		{ maxChunks: 21 },
		{ graphDepth: 1.5 },
		{ graphDepth: 3 },
		{ tiers: [4] },
	])('refuses %o instead of running a tier that fails silently', async (bounds) => {
		expect((await post({ query: 'budget', ...bounds })).status).toBe(400);
		expect(retrieve).not.toHaveBeenCalled();
	});
});
