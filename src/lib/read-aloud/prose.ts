/**
 * What counts as prose for Read aloud: the blocks a reading is made of and the parts that are never
 * read. One vocabulary for both readers of a text: the narration in the browser (`readable-text.ts`,
 * over the rendered DOM) and the eligibility policy in the build (`eligibility.ts`, applied by the
 * markdown pipeline over its tree). What is counted to offer a control is what would be spoken.
 */

/** The elements one utterance is made of. */
export const PROSE_BLOCK_TAGS = [
	'h1',
	'h2',
	'h3',
	'h4',
	'h5',
	'h6',
	'p',
	'li',
	'blockquote',
	'dt',
	'dd',
	'figcaption',
] as const;

/** Elements never read, nor anything inside them: code listings, tables, drawings, controls. */
export const UNSPOKEN_TAGS = [
	'pre',
	'table',
	'svg',
	'nav',
	'button',
	'script',
	'style',
	'template',
	'noscript',
] as const;

/** The attribute an author puts on an inline part a reading should leave out (a tag, a path). */
export const SKIP_ATTRIBUTE = 'data-read-aloud-skip';

export const HEADING_TAG = /^h([1-6])$/;

/**
 * Where a control template's names say which section it reads (`rehype-narration.ts`); each
 * control puts the text of its own heading in its place (`attach.ts`).
 */
export const SECTION_PLACEHOLDER = '{section}';

/**
 * The reading targets of a whole document (`DocPage`): its title block and its text. A control that
 * reads them reads the document from its title to its end.
 */
export const DOCUMENT_TARGETS = ['reading-head', 'reading-body'] as const;

/** The region a page is read from when a reader reads the page itself (`page-reading.ts`): the shell's main region. */
export const PAGE_READING_ROOT = 'main-content';
