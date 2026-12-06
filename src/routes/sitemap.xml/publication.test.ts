import { describe, expect, it, vi } from 'vitest';

const feed = vi.hoisted(() => ({ reads: 0, down: false }));
vi.mock('#lib/server/blog/index.ts', () => ({
	listPublishedPostsForFeed: async () => {
		feed.reads++;
		if (feed.down) throw new Error('database unreachable');
		return [];
	},
}));
vi.mock('$app/env/private', async (original) => ({
	...(await original<Record<string, unknown>>()),
	VERCEL_ENV: 'production',
}));

const { GET: sitemap } = await import('./+server');
const { GET: robots } = await import('../robots.txt/+server');

const call = (handler: unknown, path: string) =>
	(handler as (event: { url: URL }) => Promise<Response>)({ url: new URL(`https://www.v10r.dev${path}`) });

describe('the sitemap address', () => {
	it('sends any query string to the bare address before reading the database', async () => {
		feed.reads = 0;
		const response = await call(sitemap, '/sitemap.xml?utm_source=x&n=1');
		expect(response.status).toBe(308);
		expect(response.headers.get('location')).toBe('/sitemap.xml');
		expect(response.headers.get('cache-control')).toContain('s-maxage');
		expect(feed.reads).toBe(0);
		expect((await call(sitemap, '/sitemap.xml')).status).toBe(200);
		expect(feed.reads).toBe(1);
	});
});

describe('the sitemap without its database', () => {
	it('still lists every other page, cached briefly, and logs once rather than per request', async () => {
		const log = vi.spyOn(console, 'error').mockImplementation(() => {});
		feed.down = true;
		try {
			const first = await call(sitemap, '/sitemap.xml');
			const second = await call(sitemap, '/sitemap.xml');
			expect(first.status).toBe(200);
			expect(second.status).toBe(200);
			expect(first.headers.get('cache-control')).toBe('max-age=0, s-maxage=300');
			expect(await first.text()).toContain('/showcases</loc>');
			expect(log).toHaveBeenCalledTimes(1);
		} finally {
			feed.down = false;
			log.mockRestore();
		}
		expect((await call(sitemap, '/sitemap.xml')).headers.get('cache-control')).toBe('max-age=0, s-maxage=3600');
	});
});

describe('the product browser in the sitemap and robots.txt', () => {
	it('lists every class page with its stage picture and its own glyph picture', async () => {
		const xml = await (await call(sitemap, '/sitemap.xml')).text();
		expect(xml).toContain('xmlns:image="http://www.google.com/schemas/sitemap-image/1.1"');
		expect(xml).toMatch(
			/<loc>https:\/\/www\.v10r\.dev\/showcases\/3d\/product-browser\/heat-pump\/air-to-water\/split<\/loc>\s*<image:image><image:loc>https:\/\/www\.v10r\.dev\/showcases\/3d\/product-browser\/heat-pump\/air-to-water\/split\.png<\/image:loc><\/image:image>\s*<image:image><image:loc>[^<]*split\.glyph\.png</,
		);
		expect(xml.match(/<loc>https:\/\/www\.v10r\.dev\/showcases\/3d\/product-browser<\/loc>/g)).toHaveLength(1);
	});

	it('lists the experience package document once, unlocalised, with the glyph plate', async () => {
		const xml = await (await call(sitemap, '/sitemap.xml')).text();
		expect(xml).toMatch(
			/<loc>https:\/\/www\.v10r\.dev\/showcases\/3d\/product-browser\/experience\.html<\/loc>\s*<image:image><image:loc>[^<]*glyph-plate\.png</,
		);
		expect(xml).not.toContain('/de/showcases/3d/product-browser/experience.html');
	});

	it('lets every crawler read the experiences state and pictures, and still keeps the rest of /api out', async () => {
		const text = await (await call(robots, '/robots.txt')).text();
		const groups = text.split(/\n\n+/).filter((group) => group.includes('Disallow: /api/'));
		expect(groups.length).toBeGreaterThanOrEqual(2);
		for (const group of groups) {
			expect(group).toContain('Allow: /api/experiences/');
			expect(group.indexOf('Allow: /api/experiences/')).toBeLessThan(group.indexOf('Disallow: /api/'));
		}
	});
});
