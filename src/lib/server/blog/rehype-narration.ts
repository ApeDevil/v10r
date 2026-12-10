/**
 * Adaptive Content Narration in the markdown pipeline: every section of a rendered document whose
 * prose is substantial gets one Read aloud control beside its heading, and a document that asks for
 * it one control that reads it whole, decided once here, while the document renders, by the shared
 * narration (`#lib/server/narration/`). Docs, workflow tutorials and blog posts all render through
 * this pipeline, so a new document, or a new section in one, inherits narration without anyone
 * placing a button.
 *
 * Authors override with a comment: `<!-- narration: never -->` (or `always`, `auto`) before the
 * first heading speaks for the whole document, right under a heading for that section. A comment is
 * invisible on every other surface the markdown reaches (GitHub, the `.md` alternates).
 *
 * Runs after sanitizing: the controls are the pipeline's own markup, not the author's.
 */
import type { Root as HastRoot } from 'hast';
import type { Html, RootContent as MdastNode, Root as MdastRoot } from 'mdast';
import type { VFile } from 'vfile';
import type { Locale } from '#lib/i18n/index.ts';
import { type NarrationOverride, parseNarrationOverride } from '#lib/read-aloud/eligibility.ts';
import { DOCUMENT_TARGETS } from '#lib/read-aloud/prose.ts';
import { narrateTree } from '#lib/server/narration/index.ts';

export type { NarrationReport } from '#lib/server/narration/index.ts';

export interface NarrationOptions {
	/** The language the document is written in: its controls speak it, its blocks are read in it. */
	lang: Locale;
	/**
	 * Offer one control that reads the whole document, its title block (`DOCUMENT_TARGETS`, drawn by
	 * `DocPage`) and its text, from the beginning to the end.
	 */
	document?: boolean;
}

interface NarrationOverrides {
	document: NarrationOverride;
	/** By the heading's position among all headings of the document, counted from 0. */
	sections: Map<number, NarrationOverride>;
}

const OVERRIDE_COMMENT = /^<!--\s*narration:\s*([a-z]+)\s*-->$/i;

/**
 * Reads the authors' overrides before rendering: a `<!-- narration: … -->` comment before the first
 * heading (the document) or directly under a heading (its section).
 */
export function remarkNarrationOverrides() {
	return (tree: MdastRoot, file: VFile) => {
		const overrides: NarrationOverrides = { document: 'auto', sections: new Map() };
		// Every heading in document order, nested ones too, so positions match the rendered tree.
		let headings = -1;
		const walk = (parent: { children: readonly MdastNode[] }) => {
			let previousWasHeading = false;
			for (const child of parent.children) {
				const override =
					child.type === 'html'
						? parseNarrationOverride(OVERRIDE_COMMENT.exec((child as Html).value.trim())?.[1])
						: null;
				// Before the first heading it speaks for the document; right under a heading, for its section.
				if (override && headings === -1 && parent === tree) overrides.document = override;
				else if (override && previousWasHeading) overrides.sections.set(headings, override);
				if (child.type === 'heading') headings += 1;
				previousWasHeading = child.type === 'heading';
				if ('children' in child) walk(child);
			}
		};
		walk(tree);
		file.data.narrationOverrides = overrides;
	};
}

/**
 * Places the controls. The options travel on the file (`file.data.narrationOptions`), so one cached
 * processor serves every language; a file without them (a desk preview, a comment) is left unchanged.
 */
export function rehypeNarration() {
	return (tree: HastRoot, file: VFile) => {
		const options = file.data.narrationOptions as NarrationOptions | undefined;
		if (!options) return;
		const overrides = file.data.narrationOverrides as NarrationOverrides | undefined;
		file.data.narration = narrateTree(tree, {
			lang: options.lang,
			override: overrides?.document,
			sectionOverrides: overrides?.sections,
			whole: options.document ? { targets: DOCUMENT_TARGETS, mode: 'document' } : undefined,
		});
	};
}
