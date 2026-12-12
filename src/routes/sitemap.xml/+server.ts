import { SITEMAP_ORIGIN, sitemapIndex } from '#lib/utils/sitemap-xml.ts';
import type { RequestHandler } from './$types';

/**
 * The sitemaps this index names: every page the build writes, as a file, and the blog, whose posts
 * are published at run time.
 */
const SITEMAPS = ['/sitemap-pages.xml', '/sitemap-blog.xml'] as const;

export const prerender = true;

export const GET: RequestHandler = () =>
	new Response(sitemapIndex(SITEMAPS.map((path) => SITEMAP_ORIGIN + path)), {
		headers: { 'Content-Type': 'application/xml' },
	});
