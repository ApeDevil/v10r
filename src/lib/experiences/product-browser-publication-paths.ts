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
