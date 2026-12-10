/**
 * Adaptive Content Narration in the markdown pipeline: every section of a rendered document whose
 * prose is substantial gets one Read aloud control beside its heading, decided once here, while the
 * document renders. Docs, workflow tutorials and blog posts all render through this pipeline, so a
 * new document, or a new section in one, inherits narration without anyone placing a button.
 *
 * - Sections follow the outline: each heading of the document's top section rank (h2, or the
 *   highest rank below the stripped title) with everything up to the next heading of that rank or
 *   higher. A subsection is read with its section, never as a control of its own, so no two
 *   controls overlap. The lead before the first heading has no heading to sit beside and is not
 *   narrated.
 * - Eligibility is the central policy (`#lib/read-aloud/eligibility.ts`) over the same prose the
 *   narration would speak (`#lib/read-aloud/prose.ts`): code, tables and drawings count for nothing.
 * - Authors override with a comment: `<!-- narration: never -->` (or `always`, `auto`) before the
 *   first heading speaks for the whole document, right under a heading for that section. A comment
 *   is invisible on every other surface the markdown reaches (GitHub, the `.md` alternates).
 * - The control is `ReadAloud.svelte` itself, rendered here once per document as a template with
 *   the words of the document's language; each section's place holds only its target, the
 *   heading's id, and is dressed from the template as it appears. One component draws every
 *   control on the site, and the text spoken is the rendered text, never a second copy.
 *
 * Runs after sanitizing: the control is the pipeline's own markup, not the author's.
 */
import type { Element, ElementContent, Root as HastRoot, RootContent } from 'hast';
import { toString as hastToString } from 'hast-util-to-string';
import type { Html, RootContent as MdastNode, Root as MdastRoot } from 'mdast';
import { render } from 'svelte/server';
import type { VFile } from 'vfile';
import ReadAloud from '#lib/components/composites/read-aloud/ReadAloud.svelte';
import type { Locale } from '#lib/i18n/index.ts';
import {
	type NarrationDecision,
	type NarrationOverride,
	narrationDecision,
	type ProseBlock,
	parseNarrationOverride,
} from '#lib/read-aloud/eligibility.ts';
import { readAloudLabels } from '#lib/read-aloud/labels.ts';
import {
	HEADING_TAG,
	PROSE_BLOCK_TAGS,
	SECTION_PLACEHOLDER,
	SKIP_ATTRIBUTE,
	UNSPOKEN_TAGS,
} from '#lib/read-aloud/prose.ts';

export interface NarrationOptions {
	/** The language the document is written in: its controls speak it, its blocks are read in it. */
	lang: Locale;
}

/** What the pipeline learns about one document's narration, kept on the file for tests and reports. */
export interface NarrationReport {
	sections: Array<{ id: string; heading: string } & NarrationDecision>;
}

interface NarrationOverrides {
	document: NarrationOverride;
	/** By the heading's position among all headings of the document, counted from 0. */
	sections: Map<number, NarrationOverride>;
}

const BLOCKS = new Set<string>(PROSE_BLOCK_TAGS);
const UNSPOKEN = new Set<string>(UNSPOKEN_TAGS);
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
 * Places a control beside each eligible section's heading. The options travel on the file
 * (`file.data.narrationOptions`), so one cached processor serves every language; a file without
 * them (a desk preview, a comment) is left unchanged.
 */
export function rehypeNarration() {
	return (tree: HastRoot, file: VFile) => {
		const options = file.data.narrationOptions as NarrationOptions | undefined;
		if (!options) return;
		const overrides = (file.data.narrationOverrides as NarrationOverrides | undefined) ?? {
			document: 'auto',
			sections: new Map(),
		};
		const report: NarrationReport = { sections: [] };
		file.data.narration = report;

		const ordinal = headingOrdinals(tree);
		const rank = sectionRank(tree.children);
		if (rank === 0) return;

		const children = tree.children;
		const starts = children.flatMap((node, index) => (headingRankOf(node) === rank ? [index] : []));
		const placed: Array<{ index: number; heading: Element }> = [];
		for (const [n, start] of starts.entries()) {
			const heading = children[start] as Element;
			const end = nextSectionStart(children, start, rank, starts[n + 1]);
			const id = typeof heading.properties?.id === 'string' ? heading.properties.id : '';
			const override = overrides.sections.get(ordinal.get(heading) ?? -1) ?? overrides.document;
			const blocks = children.slice(start, end).flatMap((node) => proseBlocks(node, options.lang));
			const decision = id
				? narrationDecision(blocks, override)
				: { offered: false, reason: 'no-prose' as const, words: 0 };
			report.sections.push({ id, heading: hastToString(heading).trim(), ...decision });
			if (decision.offered) placed.push({ index: start, heading });
		}
		if (placed.length === 0) return;
		// From the end, so earlier indices stay true while the tree changes.
		for (const { index, heading } of placed.reverse()) children.splice(index, 1, headRow(heading));
		children.push(controlTemplate(options.lang));
	};
}

/** The rank sections start at: the highest heading rank in the document below the title (h1). */
function sectionRank(children: readonly RootContent[]): number {
	const ranks = children.map(headingRankOf).filter((rank) => rank >= 2);
	return ranks.length > 0 ? Math.min(...ranks) : 0;
}

function nextSectionStart(children: readonly RootContent[], start: number, rank: number, next?: number): number {
	for (let index = start + 1; index < (next ?? children.length); index += 1) {
		const other = headingRankOf(children[index]);
		if (other > 0 && other < rank) return index;
	}
	return next ?? children.length;
}

/** The prose blocks of one node as the narration would speak them: outermost blocks, unspoken parts left out. */
function proseBlocks(node: RootContent | ElementContent, lang: string): ProseBlock[] {
	if (node.type !== 'element' || unspoken(node)) return [];
	if (BLOCKS.has(node.tagName)) {
		const text = spokenText(node).replace(/\s+/g, ' ').trim();
		return text ? [{ text, lang: langOf(node) ?? lang, linkOnly: isLinkOnly(node) }] : [];
	}
	return node.children.flatMap((child) => proseBlocks(child, langOf(node) ?? lang));
}

function spokenText(node: ElementContent): string {
	if (node.type === 'text') return node.value;
	if (node.type !== 'element' || unspoken(node)) return '';
	// Nested blocks (a list inside a list item) are read with their parent; a space keeps words apart.
	return node.children.map(spokenText).join(BLOCKS.has(node.tagName) ? ' ' : '');
}

/** A block whose whole text is one link: a link list or a "see also" line, read but never counted. */
function isLinkOnly(node: Element): boolean {
	const content = node.children.filter((child) => !(child.type === 'text' && child.value.trim() === ''));
	if (content.length !== 1) return false;
	const only = content[0];
	if (only.type !== 'element') return false;
	if (only.tagName === 'a') return true;
	return BLOCKS.has(only.tagName) ? false : only.tagName !== 'code' && isLinkOnly(only);
}

function unspoken(node: Element): boolean {
	const properties = node.properties ?? {};
	return (
		UNSPOKEN.has(node.tagName) ||
		properties.hidden === true ||
		properties.ariaHidden === 'true' ||
		properties.ariaHidden === true ||
		properties[toPropertyName(SKIP_ATTRIBUTE)] !== undefined
	);
}

function langOf(node: Element): string | undefined {
	const lang = node.properties?.lang;
	return typeof lang === 'string' && lang.trim() ? lang : undefined;
}

function headingRankOf(node: RootContent | undefined): number {
	if (node?.type !== 'element') return 0;
	const match = HEADING_TAG.exec(node.tagName);
	return match ? Number(match[1]) : 0;
}

/** Every heading's position among all headings, in document order, as the overrides count them. */
function headingOrdinals(tree: HastRoot): Map<Element, number> {
	const ordinals = new Map<Element, number>();
	const walk = (node: HastRoot | Element) => {
		for (const child of node.children) {
			if (child.type !== 'element') continue;
			if (HEADING_TAG.test(child.tagName)) ordinals.set(child, ordinals.size);
			walk(child);
		}
	};
	walk(tree);
	return ordinals;
}

/**
 * The heading and its control on one row, the row `ReadAloud.svelte` draws for a heading of its own.
 * The control here is only its place and target; its look, words and names come once per document
 * from the template (below), so a document with twenty sections does not carry them twenty times.
 */
function headRow(heading: Element): Element {
	return {
		type: 'element',
		tagName: 'div',
		properties: { className: ['read-aloud-head'] },
		children: [
			heading,
			{
				type: 'element',
				tagName: 'button',
				properties: { type: 'button', className: ['read-aloud'], hidden: true, dataReadAloud: heading.properties?.id },
				children: [],
			},
		],
	};
}

/**
 * The document's one control template: `ReadAloud.svelte` itself, rendered with the words of the
 * document's language and `{section}` where each control's names say which section it reads.
 * `attachReadAloud` dresses each placed control from it, with its own heading's text, as the
 * controls appear; until then they are hidden, and without script they never appear.
 */
function controlTemplate(lang: Locale): Element {
	const control = render(ReadAloud, {
		props: { target: [], labels: readAloudLabels(SECTION_PLACEHOLDER, lang) },
	}).body;
	return {
		type: 'element',
		tagName: 'template',
		properties: { dataReadAloudTemplate: '' },
		children: [],
		// A template's markup is its content (hast), not its children: the component's own markup,
		// without the hydration markers a static control does not need.
		content: { type: 'root', children: [{ type: 'raw', value: control.replace(/<!--[\s\S]*?-->/g, '').trim() }] },
	} as Element;
}

/** hast property name of a `data-*` attribute (`data-read-aloud-skip` → `dataReadAloudSkip`). */
function toPropertyName(attribute: string): string {
	return attribute.replace(/-([a-z])/g, (_, letter: string) => letter.toUpperCase());
}
