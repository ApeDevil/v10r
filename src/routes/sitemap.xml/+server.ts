import {
	GLYPH_MODEL_CLASS,
	glyphModelPaths,
	PACKAGE_BROWSER_PATHS,
	PACKAGE_PATHS,
	publicationPaths,
} from '#lib/experiences/product-browser-publication-paths.ts';
import { baseLocale, locales } from '#lib/paraglide/runtime.js';
import { listPublishedPostsForFeed } from '#lib/server/blog/index.ts';
import { describeFailure, logRepeatedFailure } from '#lib/server/errors/index.ts';
import { REDIRECT_HREFS } from '#lib/server/search/adapters/_redirects.ts';
import { HEAT_PUMP_CLASSES } from '#lib/showcases/3d/product-browser/heat-pump-taxonomy.ts';
import { showcases } from '#lib/showcases/catalog/registry.ts';
import { studioPaths } from '#lib/studio/catalog.ts';
import { escapeXmlAttr } from '#lib/utils/xml.ts';
import { workflowHref, workflows } from '#lib/workflows/catalog.ts';
import type { RequestHandler } from './$types';

const PROD_ORIGIN = 'https://www.v10r.dev';

/** How long the CDN keeps a sitemap written without the blog posts: short, so they return soon. */
const POSTS_UNAVAILABLE_S_MAXAGE = 300;

/** Non-showcase static public pages. */
const BASE_PATHS = [
	'/',
	'/blog',
	'/credits',
	'/docs',
	'/docs/blueprint',
	'/docs/codebase-organization',
	'/docs/foundation',
	'/docs/pattern-library',
	'/docs/stack',
	'/docs/system-abstraction',
	'/feedback',
];

/**
 * Showcase paths derived from the registry (single source of truth) — every
 * card, sublink, and nested child, minus hub hrefs that only 303-redirect.
 * The Set dedupes "Overview" sublinks that repeat their card's href.
 */
function showcasePaths(): string[] {
	const out = new Set<string>(['/showcases']);
	for (const card of showcases) {
		out.add(card.href);
		for (const sub of card.sublinks ?? []) {
			out.add(sub.href);
			for (const child of sub.children ?? []) out.add(child.href);
		}
	}
	for (const href of REDIRECT_HREFS) out.delete(href);
	return [...out].sort();
}

/** The workflow hub and every tutorial, from the catalog. */
function workflowPaths(): string[] {
	return ['/workflows', ...workflows.map(workflowHref)];
}

/**
 * Every product-browser class page, each with its published pictures (image sitemap): the class's
 * stage and its own glyph, the static PNGs of `product-browser-publication.ts`.
 */
const PRODUCT_BROWSER_IMAGES = new Map<string, string[]>(
	['', ...HEAT_PUMP_CLASSES.map((entry) => entry.id)].map((classId) => {
		const files = publicationPaths(classId);
		return [
			files.page,
			[
				files.stagePicture,
				...(files.glyphPicture ? [files.glyphPicture] : classId === '' ? [PACKAGE_PATHS.plate] : []),
			],
		];
	}),
);

/** The product browser's experience package document: one static, unlocalised file with the glyph plate. */
const packageBlock = (origin: string) => `  <url>
    <loc>${origin}${PACKAGE_PATHS.document}</loc>
    <image:image><image:loc>${origin}${PACKAGE_PATHS.plate}</image:loc></image:image>
  </url>
  <url>
    <loc>${origin}${glyphModelPaths(GLYPH_MODEL_CLASS).viewer}</loc>
  </url>
  <url>
    <loc>${origin}${PACKAGE_BROWSER_PATHS.document}</loc>
  </url>`;

const STATIC_PATHS = [
	...new Set([
		...BASE_PATHS,
		...showcasePaths(),
		...PRODUCT_BROWSER_IMAGES.keys(),
		...workflowPaths(),
		...studioPaths(),
	]),
];

function toDateStr(d: Date): string {
	return d.toISOString().slice(0, 10);
}

/**
 * For a given de-localized logical path, return a map of locale → absolute localized URL.
 * Constructs directly from the known Paraglide URL convention: baseLocale unprefixed,
 * other locales prefixed with `/${locale}`.
 */
function buildLocaleMap(origin: string, path: string): Map<string, string> {
	const map = new Map<string, string>();
	for (const locale of locales) {
		let localizedPath = locale === baseLocale ? path : `/${locale}${path}`;
		// SvelteKit default trailingSlash:'never' — strip trailing slash so sitemap
		// URLs match the canonical served URL (root '/' stays as-is).
		if (localizedPath.length > 1 && localizedPath.endsWith('/')) {
			localizedPath = localizedPath.slice(0, -1);
		}
		map.set(locale, origin + localizedPath);
	}
	return map;
}

/** Build the 4 xhtml:link alternate tags for a page's hreflang cluster. */
function buildAlternates(localeMap: Map<string, string>): string {
	const enUrl = localeMap.get(baseLocale) ?? '';
	return locales
		.map((locale) => {
			const href = localeMap.get(locale) ?? enUrl;
			return `      <xhtml:link rel="alternate" hreflang="${locale}" href="${escapeXmlAttr(href)}"/>`;
		})
		.concat([`      <xhtml:link rel="alternate" hreflang="x-default" href="${escapeXmlAttr(enUrl)}"/>`])
		.join('\n');
}

/**
 * Render one <url> block for a specific locale. `lastmod` is omitted entirely
 * when there is no verifiable modification date — emitting today's date on every
 * crawl makes Google distrust and ignore lastmod across the whole sitemap.
 */
function urlBlock(localeUrl: string, lastmod: string | null, alternates: string, images: string[] = []): string {
	const lastmodLine = lastmod ? `\n    <lastmod>${lastmod}</lastmod>` : '';
	const imageLines = images
		.map((image) => `\n    <image:image><image:loc>${escapeXmlAttr(image)}</image:loc></image:image>`)
		.join('');
	return `  <url>
    <loc>${escapeXmlAttr(localeUrl)}</loc>${lastmodLine}${imageLines}
${alternates}
  </url>`;
}

/** Build all <url> blocks for a logical page (3 locale variants). */
function pageBlocks(origin: string, path: string, lastmod: string | null): string {
	const localeMap = buildLocaleMap(origin, path);
	const alternates = buildAlternates(localeMap);
	return locales
		.map((locale) => {
			const localeUrl = localeMap.get(locale) ?? origin + path;
			const images = (PRODUCT_BROWSER_IMAGES.get(path) ?? []).map((image) => origin + image);
			return urlBlock(localeUrl, lastmod, alternates, images);
		})
		.join('\n');
}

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

	// Prefer stable production origin; fall back to request origin in local dev
	const origin = url.origin === 'http://localhost:5173' || url.origin.includes('localhost') ? PROD_ORIGIN : url.origin;

	// Fetch published posts for dynamic blog entries. Without the database the sitemap still holds
	// every other page, cached for a short while: a 500 is not cached, so each crawler fetch during
	// an outage would otherwise be a function run, a failed query and a log line.
	const posts = await listPublishedPostsForFeed(500).catch((error: unknown) => {
		logRepeatedFailure(
			'sitemap:posts',
			() => `[sitemap] blog posts unavailable, served without them: ${describeFailure(error)}`,
		);
		return null;
	});

	// Static pages have no verifiable per-page modification date — omit <lastmod>
	// rather than emit a volatile build/crawl date that poisons Google's trust.
	const staticBlocks = STATIC_PATHS.map((path) => pageBlocks(origin, path, null)).join('\n');

	// Blog post blocks
	const postBlocks = (posts ?? [])
		.map((p) => {
			const lastmod = toDateStr(p.publishedAt);
			return pageBlocks(origin, `/blog/${p.slug}`, lastmod);
		})
		.join('\n');

	const xml = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml" xmlns:image="http://www.google.com/schemas/sitemap-image/1.1">
${staticBlocks}
${packageBlock(origin)}
${postBlocks}
</urlset>`;

	return new Response(xml.trim(), {
		headers: {
			'Content-Type': 'application/xml',
			'Cache-Control': `max-age=0, s-maxage=${posts ? 3600 : POSTS_UNAVAILABLE_S_MAXAGE}`,
		},
	});
};
