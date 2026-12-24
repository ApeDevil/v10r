import { describe, expect, it, vi } from 'vitest';

const feed = vi.hoisted(() => ({ reads: 0, down: false }));
vi.mock('#lib/server/blog/index.ts', () => ({
	listPublishedPostAddresses: async () => {
		feed.reads++;
		if (feed.down) throw new Error('database unreachable');
		const lastModified = new Date('2026-12-01T10:00:00Z');
		return [
			{ slug: 'first-post', lastModified, locales: ['de', 'en', 'ru'] },
			{ slug: 'nur-deutsch', lastModified, locales: ['de'] },
		];
	},
}));

const { GET: sitemap } = await import('./+server');

const call = (path: string) =>
	(sitemap as unknown as (event: { url: URL }) => Promise<Response>)({ url: new URL(`https://www.v10r.dev${path}`) });

describe('the blog sitemap address', () => {
	it('sends any query string to the bare address before reading the database', async () => {
		feed.reads = 0;
		const response = await call('/sitemap-blog.xml?utm_source=x&n=1');
		expect(response.status).toBe(308);
		expect(response.headers.get('location')).toBe('/sitemap-blog.xml');
		expect(response.headers.get('cache-control')).toContain('s-maxage');
		expect(feed.reads).toBe(0);
		expect((await call('/sitemap-blog.xml')).status).toBe(200);
		expect(feed.reads).toBe(1);
	});
});

describe('the blog sitemap', () => {
	it('lists the blog index and every published post in each locale, with the post date as lastmod', async () => {
		const response = await call('/sitemap-blog.xml');
		const xml = await response.text();
		expect(response.headers.get('cache-control')).toBe('max-age=0, s-maxage=3600');
		for (const prefix of ['', '/de', '/ru']) {
			expect(xml).toContain(`<loc>https://www.v10r.dev${prefix}/blog</loc>`);
			expect(xml).toContain(
				`<loc>https://www.v10r.dev${prefix}/blog/first-post</loc>\n    <lastmod>2026-12-01</lastmod>`,
			);
		}
	});

	it('names only the addresses a partly translated post answers at', async () => {
		const xml = await (await call('/sitemap-blog.xml')).text();
		const block = xml.split('<url>').filter((part) => part.includes('nur-deutsch'));
		expect(block).toHaveLength(1);
		const address = 'https://www.v10r.dev/de/blog/nur-deutsch';
		expect([...block[0].matchAll(/(?:href="|<loc>)([^"<]+)/g)].map((match) => match[1])).toEqual([
			address,
			address,
			address,
		]);
		expect(block[0]).toContain('hreflang="x-default"');
	});

	it('still lists the blog index without its database, cached briefly, and logs once rather than per request', async () => {
		const log = vi.spyOn(console, 'error').mockImplementation(() => {});
		feed.down = true;
		try {
			const first = await call('/sitemap-blog.xml');
			const second = await call('/sitemap-blog.xml');
			expect(first.status).toBe(200);
			expect(second.status).toBe(200);
			expect(first.headers.get('cache-control')).toBe('max-age=0, s-maxage=300');
			expect(await first.text()).toContain('/blog</loc>');
			expect(log).toHaveBeenCalledTimes(1);
		} finally {
			feed.down = false;
			log.mockRestore();
		}
	});
});
