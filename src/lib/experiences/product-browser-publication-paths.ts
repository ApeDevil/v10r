/**
 * Where the product browser's static publication lives (`product-browser-publication.ts`): next
 * to the page each file stands for. Kept apart from the publication itself so the page's
 * structured data can name the pictures without loading the picture code.
 */
import { productBrowserPath } from './product-browser-experience.ts';

/** Pixel widths the pictures are rasterised at. */
export const STAGE_PICTURE_WIDTH = 1200;
export const GLYPH_PICTURE_WIDTH = 512;

/** The index of every class, one Markdown document. */
export const PUBLICATION_INDEX_PATH = `${productBrowserPath('')}/classes.md`;

/** The public addresses of one state's files, as site paths. */
export interface PublicationPaths {
	page: string;
	stagePicture: string;
	/** Absent at the entry, which shows no single class. */
	glyphPicture?: string;
	markdown: string;
}

export function publicationPaths(classId: string): PublicationPaths {
	const page = productBrowserPath(classId);
	return {
		page,
		stagePicture: `${page}.png`,
		...(classId === '' ? {} : { glyphPicture: `${page}.glyph.png` }),
		markdown: `${page}.md`,
	};
}

/**
 * The experience package: the whole browser in a few files, for a host that should not have to
 * fetch a page per class (`product-browser-package.ts`). Site paths.
 */
export const PACKAGE_PATHS = {
	/** Everything as data: classes, hierarchy, actions, addresses, pictures and their regions. */
	description: `${productBrowserPath('')}/experience.json`,
	/** Everything in one document: readable without scripts, interactive (SVG, 3D) with them. */
	document: `${productBrowserPath('')}/experience.html`,
	/** Every class's glyph on one picture, as PNG and as SVG with a link per glyph. */
	plate: `${productBrowserPath('')}/glyph-plate.png`,
	plateSvg: `${productBrowserPath('')}/glyph-plate.svg`,
	/** The document's 3D turn, loaded by it. */
	script: `${productBrowserPath('')}/experience.js`,
	/** Every glyph's resolved 3D geometry, one glTF 2.0 binary. */
	models: `${productBrowserPath('')}/glyphs.glb`,
} as const;

/**
 * The class whose glyph is published alone as 3D geometry in every form (`glyph-model-files.ts`,
 * C3D-01): the top class, so the product browser's own identity, with a small mesh (224 triangles).
 */
export const GLYPH_MODEL_CLASS = 'heat-pump';

/** One class's glyph model files, as site paths: next to its glyph picture (`<page>.glyph.png`). */
export interface GlyphModelPaths {
	binary: string;
	text: string;
	mesh: string;
	viewer: string;
	guide: string;
}

export function glyphModelPaths(classId: string): GlyphModelPaths {
	const page = productBrowserPath(classId);
	return {
		binary: `${page}.glyph.glb`,
		text: `${page}.glyph.gltf`,
		mesh: `${page}.glyph.mesh.json`,
		viewer: `${page}.glyph.html`,
		guide: `${page}.glyph.md`,
	};
}

/**
 * The **package browser** (`package-browser.ts`, C3D-02): the whole product browser as one
 * interactive 3D view built from the experience package, and its guide. Site paths.
 */
export const PACKAGE_BROWSER_PATHS = {
	/** The browser document: reads `experience.json` and `glyphs.glb` next to it. */
	document: `${productBrowserPath('')}/package-browser.html`,
	/** What it is, the exact prompt, and the document to use as a chat preview as is. */
	guide: `${productBrowserPath('')}/package-browser.md`,
	/** The same runtime and view as one script, which the compact launch loads by URL (#59). */
	script: `${productBrowserPath('')}/package-browser.js`,
} as const;
