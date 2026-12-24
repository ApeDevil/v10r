/**
 * Sitemap XML (sitemaps.org 0.9) shared by the site's sitemaps: one `<url>` per locale of a logical
 * page, each with the page's reciprocal hreflang cluster and `x-default`.
 */
import { baseLocale, locales } from '#lib/paraglide/runtime.js';
import { escapeXmlAttr } from './xml.ts';

/** The host baked into sitemaps written at build time, and into any written for a local origin. */
export const SITEMAP_ORIGIN = 'https://www.v10r.dev';

const XML_DECLARATION = '<?xml version="1.0" encoding="UTF-8"?>';
const SITEMAP_NAMESPACE = 'http://www.sitemaps.org/schemas/sitemap/0.9';

/**
 * For a de-localized logical path, each locale's absolute URL: the base locale unprefixed, the
 * others under `/${locale}`, without a trailing slash (SvelteKit's `trailingSlash: 'never'`).
 */
function localizedUrls(origin: string, path: string, available: readonly string[]): Map<string, string> {
	const urls = new Map<string, string>();
	for (const locale of locales.filter((candidate) => available.includes(candidate))) {
		let localizedPath = locale === baseLocale ? path : `/${locale}${path}`;
		if (localizedPath.length > 1 && localizedPath.endsWith('/')) localizedPath = localizedPath.slice(0, -1);
		urls.set(locale, origin + localizedPath);
	}
	return urls;
}

function hreflangCluster(urls: Map<string, string>): string {
	const defaultUrl = urls.get(baseLocale) ?? [...urls.values()][0] ?? '';
	return [...urls]
		.map(([locale, href]) => `      <xhtml:link rel="alternate" hreflang="${locale}" href="${escapeXmlAttr(href)}"/>`)
		.concat([`      <xhtml:link rel="alternate" hreflang="x-default" href="${escapeXmlAttr(defaultUrl)}"/>`])
		.join('\n');
}

/**
 * The `<url>` blocks of one logical page, one per locale. `lastmod` is left out when there is no
 * verifiable modification date: a crawl date on every page makes Google ignore lastmod sitewide.
 * `images` are absolute picture URLs for the image sitemap extension. `available` names the locales
 * the page answers in, when not all: an alternate that is a 404 discredits the whole cluster.
 */
export function localizedUrlBlocks(
	origin: string,
	path: string,
	lastmod: string | null,
	images: readonly string[] = [],
	available: readonly string[] = locales,
): string {
	const urls = localizedUrls(origin, path, available);
	const alternates = hreflangCluster(urls);
	const lastmodLine = lastmod ? `\n    <lastmod>${lastmod}</lastmod>` : '';
	const imageLines = images
		.map((image) => `\n    <image:image><image:loc>${escapeXmlAttr(image)}</image:loc></image:image>`)
		.join('');
	return [...urls.values()]
		.map(
			(url) => `  <url>
    <loc>${escapeXmlAttr(url)}</loc>${lastmodLine}${imageLines}
${alternates}
  </url>`,
		)
		.join('\n');
}

/** A `<urlset>` document around `<url>` blocks. */
export function urlset(blocks: readonly string[]): string {
	return `${XML_DECLARATION}
<urlset xmlns="${SITEMAP_NAMESPACE}" xmlns:xhtml="http://www.w3.org/1999/xhtml" xmlns:image="http://www.google.com/schemas/sitemap-image/1.1">
${blocks.filter((block) => block !== '').join('\n')}
</urlset>`;
}

/** A `<sitemapindex>` document naming absolute sitemap URLs. */
export function sitemapIndex(sitemaps: readonly string[]): string {
	const entries = sitemaps.map((loc) => `  <sitemap>\n    <loc>${escapeXmlAttr(loc)}</loc>\n  </sitemap>`);
	return `${XML_DECLARATION}
<sitemapindex xmlns="${SITEMAP_NAMESPACE}">
${entries.join('\n')}
</sitemapindex>`;
}
