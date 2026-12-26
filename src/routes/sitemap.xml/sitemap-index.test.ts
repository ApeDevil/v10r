import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it, vi } from 'vitest';

vi.mock('#lib/server/blog/index.ts', () => ({ listPublishedPostAddresses: async () => [] }));

const ROUTES = join(process.cwd(), 'src', 'routes');

describe('the sitemap index', () => {
	it('names each site sitemap once, at a route that answers it', async () => {
		const { GET } = await import('./+server');
		const xml = await (await (GET as unknown as () => Promise<Response>)()).text();
		const locs = [...xml.matchAll(/<loc>https:\/\/www\.v10r\.dev(\/[^<]+)<\/loc>/g)].map((match) => match[1]);
		expect(xml).toContain('<sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">');
		expect(locs).toEqual(['/sitemap-pages.xml', '/sitemap-blog.xml']);
		for (const path of locs) expect(existsSync(join(ROUTES, path ?? '', '+server.ts'))).toBe(true);
	});
});

describe('the discovery files the build writes', () => {
	it('prerenders robots.txt, llms.txt with its area files, the index and the pages sitemap, and leaves the blog sitemap to run time', async () => {
		const prerendered = await Promise.all(
			[
				'../robots.txt/+server',
				'../llms.txt/+server',
				'../llms/[area].txt/+server',
				'./+server',
				'../sitemap-pages.xml/+server',
			].map(async (route) => ((await import(route)) as { prerender?: boolean }).prerender),
		);
		expect(prerendered).toEqual([true, true, true, true, true]);
		expect(((await import('../sitemap-blog.xml/+server')) as { prerender?: boolean }).prerender).toBeUndefined();
	}, 60_000);

	it('writes, together, the blog index and every page the former single sitemap held', async () => {
		const pages = await (
			await ((await import('../sitemap-pages.xml/+server')).GET as unknown as () => Promise<Response>)()
		).text();
		const blog = await (
			await (
				(
					await import('../sitemap-blog.xml/+server')
				).GET as unknown as (event: { url: URL }) => Promise<Response>
			)({
				url: new URL('https://www.v10r.dev/sitemap-blog.xml'),
			})
		).text();
		const locsOf = (xml: string) => [...xml.matchAll(/<url>\s*<loc>([^<]+)<\/loc>/g)].map((match) => match[1]);
		const all = [...locsOf(pages), ...locsOf(blog)];
		expect(new Set(all).size).toBe(all.length);
		expect(locsOf(blog)).toEqual([
			'https://www.v10r.dev/blog',
			'https://www.v10r.dev/de/blog',
			'https://www.v10r.dev/ru/blog',
		]);
		expect(locsOf(pages)).toContain('https://www.v10r.dev/');
		expect(locsOf(pages)).not.toContain('https://www.v10r.dev/blog');
	}, 60_000);
});

describe('robots.txt outside production', () => {
	it('disallows everything when the build is not for production', async () => {
		vi.resetModules();
		vi.doMock('$app/env/private', async (original) => ({
			...(await original<Record<string, unknown>>()),
			VERCEL_ENV: 'preview',
		}));
		const { GET } = await import('../robots.txt/+server');
		expect(await (await (GET as unknown as () => Response)()).text()).toBe('User-agent: *\nDisallow: /\n');
		vi.doUnmock('$app/env/private');
	});
});
