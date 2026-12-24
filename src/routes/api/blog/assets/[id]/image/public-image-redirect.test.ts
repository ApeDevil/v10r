import { isRedirect, type RequestEvent } from '@sveltejs/kit';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const limit = vi.hoisted(() => vi.fn());
const getPublicAssetById = vi.hoisted(() => vi.fn());
const generatePublicBlogImageUrl = vi.hoisted(() => vi.fn());

vi.mock('#lib/server/abuse/index.ts', () => ({ ipLimitKey: (ip: string) => ip }));
vi.mock('#lib/server/blog/index.ts', () => ({ getPublicAssetById }));
vi.mock('#lib/server/http/rate-limit.ts', () => ({
	createLimiter: () => ({ limit }),
	rateLimitResponse: () => new Response(null, { status: 429 }),
}));
vi.mock('#lib/server/store/blog/index.ts', () => ({
	generatePublicBlogImageUrl,
	PUBLIC_BLOG_IMAGE_CACHE_CONTROL: 'public, max-age=300, s-maxage=1800',
}));

const { GET } = await import('./+server');

async function requested() {
	const setHeaders = vi.fn();
	const event = { params: { id: 'ast_1' }, locals: { clientIp: '192.0.2.1' }, setHeaders };
	try {
		const response = await GET(event as unknown as RequestEvent as never);
		return { setHeaders, response, redirect: null };
	} catch (thrown) {
		if (!isRedirect(thrown)) throw thrown;
		return { setHeaders, response: null, redirect: thrown };
	}
}

describe('public blog image redirect', () => {
	beforeEach(() => {
		limit.mockResolvedValue({ success: true, reset: 0 });
		getPublicAssetById.mockResolvedValue({ storageKey: 'blog/ast_1.png' });
		generatePublicBlogImageUrl.mockResolvedValue({ url: 'https://bucket.example/ast_1.png?sig=1' });
	});

	it('gives the CDN a shared lifetime and sets nothing else, so no cookie blocks the cache', async () => {
		const { redirect, setHeaders } = await requested();
		expect(redirect).toMatchObject({ status: 302, location: 'https://bucket.example/ast_1.png?sig=1' });
		expect(setHeaders.mock.calls).toEqual([[{ 'Cache-Control': 'public, max-age=300, s-maxage=1800' }]]);
	});

	it.each([
		['a refused caller', 429, () => limit.mockResolvedValue({ success: false, reset: 0 })],
		['an unknown or unpublished asset', 404, () => getPublicAssetById.mockResolvedValue(null)],
		['a storage failure', 502, () => generatePublicBlogImageUrl.mockRejectedValue(new Error('r2 down'))],
	])('never marks %s cacheable', async (_case, status, arrange) => {
		arrange();
		const { response, setHeaders } = await requested();
		expect(response?.status).toBe(status);
		expect(response?.headers.get('cache-control')).toBeNull();
		expect(setHeaders).not.toHaveBeenCalled();
	});
});
