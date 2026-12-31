import {
	GLYPH_MODEL_CLASS,
	glyphModelPaths,
	PACKAGE_BROWSER_PATHS,
	PACKAGE_PATHS,
	publicationPaths,
} from '#lib/experiences/product-browser-publication-paths.ts';
import { DISCIPLINE_HREFS } from '#lib/nav/disciplines.ts';
import { baseLocale } from '#lib/paraglide/runtime.js';
import { getManifest } from '#lib/server/docs/manifest.ts';
import { REDIRECT_HREFS } from '#lib/server/search/adapters/_redirects.ts';
import { HEAT_PUMP_CLASSES } from '#lib/showcases/3d/product-browser/heat-pump-taxonomy.ts';
import { showcases } from '#lib/showcases/catalog/registry.ts';
import { studioPaths } from '#lib/studio/catalog.ts';
import { localizedUrlBlocks, SITEMAP_ORIGIN, urlset } from '#lib/utils/sitemap-xml.ts';
import { workflowHref, workflows } from '#lib/workflows/catalog.ts';
import type { RequestHandler } from './$types';

/** Public pages outside the catalogs below; the blog has its own sitemap, `/sitemap-blog.xml`. */
const BASE_PATHS = [
	'/',
	'/credits',
	'/docs',
	'/docs/blueprint',
	'/docs/codebase-organization',
	'/docs/foundation',
	'/docs/pattern-library',
	'/docs/stack',
	'/docs/system-abstraction',
	'/feedback',
	'/foundation',
	'/tour',
	'/trends',
	'/use-with-your-agent',
	...DISCIPLINE_HREFS,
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

/** Every published document. Its text is English in each language's address, so only that address is named. */
function documentPaths(): string[] {
	return Object.values(getManifest())
		.flat()
		.map(({ section, slug }) => `/docs/${section}/${slug}`);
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

export const prerender = true;

export const GET: RequestHandler = () => {
	const blocks = STATIC_PATHS.map((path) =>
		localizedUrlBlocks(
			SITEMAP_ORIGIN,
			path,
			null,
			(PRODUCT_BROWSER_IMAGES.get(path) ?? []).map((image) => SITEMAP_ORIGIN + image),
		),
	);
	const documentBlocks = documentPaths().map((path) =>
		localizedUrlBlocks(SITEMAP_ORIGIN, path, null, [], [baseLocale]),
	);
	return new Response(urlset([...blocks, ...documentBlocks, packageBlock(SITEMAP_ORIGIN)]), {
		headers: { 'Content-Type': 'application/xml' },
	});
};
