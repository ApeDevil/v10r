import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('#lib/server/platform/index.ts', () => ({ platform: { id: 'container', persistent: true } }));
vi.mock('#lib/server/cache/index.ts', () => ({ redis: null }));
vi.mock('#lib/server/http/rate-limit.ts', () => ({
	createLimiter: () => ({ limit: async () => ({ success: true, reset: 0 }) }),
	rateLimitResponse: () => new Response(null, { status: 429 }),
}));
let unreadCount: () => Promise<number> = async () => 2;
vi.mock('#lib/server/db/notifications/queries.ts', () => ({ getUnreadCount: () => unreadCount() }));

const { GET } = await import('../../../routes/api/notifications/stream/+server.ts');
const { notifyUser } = await import('./stream');
const { SSE_MAX_PER_USER } = await import('./config');

const LONGER_THAN_ANY_STREAM_MS = 60_000;

async function open(userId?: string) {
	const user = userId ? { id: userId } : null;
	const response = await GET({ locals: { user, session: user && { id: 'session' } } } as never);
	const reader = response.body?.getReader();
	const decoder = new TextDecoder();
	const next = async () => {
		const chunk = await reader?.read();
		return chunk?.done ? null : decoder.decode(chunk?.value);
	};
	return { response, next, close: () => reader?.cancel() };
}

describe('GET /api/notifications/stream', () => {
	beforeEach(() => {
		vi.useFakeTimers();
		unreadCount = async () => 2;
	});

	afterEach(() => vi.useRealTimers());

	it('answers a visitor without a session with 401, not a stream', async () => {
		const { response } = await open();
		expect(response.status).toBe(401);
	});

	it('starts from the stored unread count and carries only its own user’s events', async () => {
		const ann = await open('ann');
		const bob = await open('bob');
		expect(await ann.next()).toBe('event: init\ndata: {"unreadCount":2}\n\n');
		expect(await bob.next()).toBe('event: init\ndata: {"unreadCount":2}\n\n');

		await notifyUser('ann', { type: 'new', id: 'for-ann' });
		await notifyUser('bob', { type: 'new', id: 'for-bob' });
		expect(await ann.next()).toContain('for-ann');
		expect(await bob.next()).toContain('for-bob');
		await ann.close();
		await bob.close();
	});

	it('gives its slot and timers back when the client leaves', async () => {
		const held = await Promise.all(Array.from({ length: SSE_MAX_PER_USER }, () => open('ann')));
		const refused = await open('ann');
		expect(await refused.next()).toContain('too_many_connections');
		expect(await refused.next()).toBeNull();

		for (const stream of held) await stream.close();
		expect(vi.getTimerCount()).toBe(0);
		const again = await open('ann');
		expect(await again.next()).toContain('event: init');
		await again.close();
	});

	it('leaves nothing behind when the client goes away while the count is still loading', async () => {
		let answer: (count: number) => void = () => {};
		unreadCount = () =>
			new Promise((resolve) => {
				answer = resolve;
			});
		const stream = await open('ann');
		await stream.close();
		answer(1);
		await vi.advanceTimersByTimeAsync(0);
		expect(vi.getTimerCount()).toBe(0);
	});

	it('ends itself before the platform does, and frees the slot', async () => {
		const streams = await Promise.all(Array.from({ length: SSE_MAX_PER_USER }, () => open('ann')));
		await vi.advanceTimersByTimeAsync(LONGER_THAN_ANY_STREAM_MS);
		for (const { next } of streams) {
			let frame = await next();
			while (frame !== null) frame = await next();
		}
		expect(vi.getTimerCount()).toBe(0);
		const again = await open('ann');
		expect(await again.next()).toContain('event: init');
		await again.close();
	});
});
