import { listPublishedPostAddresses } from '#lib/server/blog/index.ts';
import { describeFailure, logRepeatedFailure } from '#lib/server/errors/index.ts';
import { localizedUrlBlocks, SITEMAP_ORIGIN, urlset } from '#lib/utils/sitemap-xml.ts';
import type { RequestHandler } from './$types';

/** Posts are published at run time, so this sitemap is read per CDN miss rather than written by the build. */
const POSTS_S_MAXAGE = 3600;
/** How long the CDN keeps the sitemap written without its posts: short, so they return soon. */
const POSTS_UNAVAILABLE_S_MAXAGE = 300;

/**
 * The sitemap has one address. The CDN keys its cache on the query, so every new query string
 * would otherwise be a function run and a database read; any query is sent to the bare address
 * first, for every client, before anything is read. The redirect is cached like the sitemap.
 */
function bareAddress(url: URL): Response | null {
	if (url.search === '') return null;
	return new Response(null, {
		status: 308,
		headers: { Location: url.pathname, 'Cache-Control': 'max-age=3600, s-maxage=86400' },
	});
}

export const GET: RequestHandler = async ({ url }) => {
	const redirect = bareAddress(url);
	if (redirect) return redirect;

	const origin = url.origin.includes('localhost') ? SITEMAP_ORIGIN : url.origin;

	// Without the database the sitemap still holds the blog index, cached for a short while: a 500
	// is not cached, so each crawler fetch during an outage would otherwise be a function run, a
	// failed query and a log line.
	const posts = await listPublishedPostAddresses(500).catch((error: unknown) => {
		logRepeatedFailure(
			'sitemap:posts',
			() => `[sitemap] blog posts unavailable, served without them: ${describeFailure(error)}`,
		);
		return null;
	});

	const blocks = [
		localizedUrlBlocks(origin, '/blog', null),
		...(posts ?? []).map((post) =>
			localizedUrlBlocks(origin, `/blog/${post.slug}`, post.lastModified.toISOString().slice(0, 10), [], post.locales),
		),
	];

	return new Response(urlset(blocks), {
		headers: {
			'Content-Type': 'application/xml',
			'Cache-Control': `max-age=0, s-maxage=${posts ? POSTS_S_MAXAGE : POSTS_UNAVAILABLE_S_MAXAGE}`,
		},
	});
};
