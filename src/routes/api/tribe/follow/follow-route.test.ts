import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AgeRestrictedError } from '#lib/server/age-gate/index.ts';
import { SeedRefusedError } from '#lib/server/tribe/seed-types.ts';

const setTribeFollow = vi.hoisted(() => vi.fn());
vi.mock('#lib/server/tribe/follow/index.ts', () => ({ setTribeFollow }));
vi.mock('#lib/server/http/rate-limit.ts', async (importOriginal) => {
	const original = await importOriginal<typeof import('#lib/server/http/rate-limit.ts')>();
	return { ...original, createLimiter: vi.fn((_name, max, window) => original.createLocalLimiter(max, window)) };
});

const { PUT } = await import('./+server');

const wish = { seed: { type: 'pattern', id: 'comments' }, isFollowing: true };

function put(body: unknown, userId: string | null = `reader-${crypto.randomUUID()}`) {
	const request = new Request('https://site.example/api/tribe/follow', { method: 'PUT', body: JSON.stringify(body) });
	const locals = { user: userId ? { id: userId } : null, session: userId ? {} : null, locale: 'de' };
	return PUT({ request, locals } as unknown as Parameters<typeof PUT>[0]);
}

beforeEach(() => {
	setTribeFollow.mockReset().mockResolvedValue({ isFollowing: true });
});

describe('PUT /api/tribe/follow', () => {
	it('acts for the signed-in person only, whoever the body names', async () => {
		const response = await put({ ...wish, userId: 'someone-else' }, 'reader-one');
		expect(await response.json()).toEqual({ data: { isFollowing: true } });
		expect(setTribeFollow).toHaveBeenCalledWith(wish, { userId: 'reader-one', locale: 'de' });
	});

	it('refuses a visitor who is not signed in, and a body it cannot read', async () => {
		expect((await put(wish, null)).status).toBe(401);
		expect((await put({ ...wish, isFollowing: 'yes' })).status).toBe(400);
		expect((await put(null)).status).toBe(400);
		expect(setTribeFollow).not.toHaveBeenCalled();
	});

	it.each([
		['unknown_seed_type', 400],
		['action_not_enabled', 403],
		['seed_not_found', 404],
	] as const)('answers %s as %d', async (refusal, status) => {
		setTribeFollow.mockRejectedValue(new SeedRefusedError(refusal));
		const response = await put(wish);
		expect(response.status).toBe(status);
		expect(await response.json()).toMatchObject({ error: { code: refusal } });
	});

	it('answers an age restriction as 403', async () => {
		setTribeFollow.mockRejectedValue(new AgeRestrictedError());
		expect((await put(wish)).status).toBe(403);
	});

	it('is limited per person', async () => {
		const statuses: number[] = [];
		for (let n = 0; n < 21; n++) statuses.push((await put(wish, 'eager-reader')).status);
		expect(statuses.slice(0, 20).every((status) => status === 200)).toBe(true);
		expect(statuses[20]).toBe(429);
	});
});
