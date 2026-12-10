/**
 * Adaptive Content Narration over a rendered tree: where a Read aloud control goes, decided once,
 * in the build, by the one policy (`#lib/read-aloud/eligibility.ts`) over the same prose the
 * narration would speak (`#lib/read-aloud/prose.ts`). The tree may come from the markdown pipeline
 * (`#lib/server/blog/rehype-narration.ts`) or from markup a page drew with `svelte/server`
 * (`narrateHtml`): the decision depends on what the content says, never on where it came from.
 *
 * Two reading modes, one reading at a time:
 * - **Section**: a heading with everything up to the next heading of its rank or higher, among its
 *   siblings. Where a parent holds no heading of its own, its children are looked into (a page
 *   draws each section in a `<section>` of its own); a section's subsections are read with it and
 *   never get a control of their own, so no two section controls overlap.
 * - **Whole**: one control that reads a whole document or region from its beginning, lead and
 *   short sections included, through to its end. It encloses the section controls' text but is a
 *   reading of its own; starting it stops any other.
 *
 * Authors override: `never` leaves a section (or a document) unread and uncontrolled, also inside a
 * whole reading; `always` offers a control on a short section that has something to read.
 */
import type { Element, ElementContent, Root, RootContent } from 'hast';
import { toString as hastToString } from 'hast-util-to-string';
import { render } from 'svelte/server';
import ReadAloud from '#lib/components/composites/read-aloud/ReadAloud.svelte';
import ReadAloudPlayer from '#lib/components/composites/read-aloud/ReadAloudPlayer.svelte';
import type { Locale } from '#lib/i18n/index.ts';
import {
	type NarrationDecision,
	type NarrationOverride,
	narrationDecision,
	type ProseBlock,
	parseNarrationOverride,
} from '#lib/read-aloud/eligibility.ts';
import { type ReadingMode, readAloudLabels, readingControlLabels } from '#lib/read-aloud/labels.ts';
import {
	HEADING_TAG,
	PROSE_BLOCK_TAGS,
	SECTION_PLACEHOLDER,
	SKIP_ATTRIBUTE,
	UNSPOKEN_TAGS,
} from '#lib/read-aloud/prose.ts';

/** A reading of a whole document or region, from its first word to its last. */
export interface WholeReading {
	/** The ids of the elements it reads, in reading order (a document's title block and its text). */
	targets: readonly string[];
	/** `document` for a document's own words ("Listen to document"), `section` for a region of a page. */
	mode: ReadingMode;
	/** What its accessible name says it reads; by default the first heading of its first target. */
	label?: string;
}

export interface NarrateOptions {
	/** The language the content is written in: its controls speak it, its blocks are read in it. */
	lang: Locale;
	/** The author's word on the whole content. */
	override?: NarrationOverride;
	/** Section overrides by a heading's position among all headings of the tree, counted from 0. */
	sectionOverrides?: ReadonlyMap<number, NarrationOverride>;
	/** Offer one control that reads the whole content, placed before it. */
	whole?: WholeReading;
	/** Append the control template; false where the page places one template for several trees. */
	template?: boolean;
}

/** What narration decided for one tree, for tests, the coverage report and the docs. */
export interface NarrationReport {
	sections: Array<{ id: string; heading: string } & NarrationDecision>;
	whole?: NarrationDecision;
}

const BLOCKS = new Set<string>(PROSE_BLOCK_TAGS);
const UNSPOKEN = new Set<string>(UNSPOKEN_TAGS);
const SKIP = toPropertyName(SKIP_ATTRIBUTE);
/** An override on a heading drawn by a page: `<h2 data-narration="always">`. */
const OVERRIDE_PROPERTY = 'dataNarration';

/** Place the controls in `root` and report every decision. */
export function narrateTree(root: Root, options: NarrateOptions): NarrationReport {
	const report: NarrationReport = { sections: [] };
	const override = options.override ?? 'auto';
	const ordinal = headingOrdinals(root);
	const placed = { section: false };
	/** The author's word on one section, where there is one. */
	const sectionOverride = (heading: Element): NarrationOverride | null =>
		options.sectionOverrides?.get(ordinal.get(heading) ?? -1) ??
		parseNarrationOverride(heading.properties?.[OVERRIDE_PROPERTY] as string | undefined);

	const visit = (parent: Root | Element) => {
		const children = parent.children as RootContent[];
		const rank = sectionRank(children);
		const starts = rank === 0 ? [] : children.flatMap((node, index) => (headingRankOf(node) === rank ? [index] : []));
		// The lead before the first heading, or a parent without one: its own sections may be inside.
		for (const node of children.slice(0, starts[0] ?? children.length)) if (container(node)) visit(node);
		const rows: Array<{ index: number; heading: Element }> = [];
		for (const [n, start] of starts.entries()) {
			const heading = children[start] as Element;
			const end = nextSectionStart(children, start, rank, starts[n + 1]);
			const id = typeof heading.properties?.id === 'string' ? heading.properties.id : '';
			const section = children.slice(start, end);
			const own = sectionOverride(heading);
			const decision = id
				? narrationDecision(
						section.flatMap((node) => proseBlocks(node, options.lang)),
						own ?? override,
					)
				: { offered: false, reason: 'no-prose' as const, words: 0 };
			report.sections.push({ id, heading: hastToString(heading).trim(), ...decision });
			// `never` is a word about the text, not only the control: a whole reading leaves it out too.
			if (own === 'never') for (const node of section) skip(node);
			if (decision.offered) rows.push({ index: start, heading });
		}
		// From the end, so earlier indices stay true while the tree changes.
		for (const { index, heading } of rows.reverse()) children.splice(index, 1, headRow(heading));
		if (rows.length > 0) placed.section = true;
	};

	visit(root);
	if (options.whole) {
		const whole = narrationDecision(
			root.children.flatMap((node) => proseBlocks(node, options.lang)),
			override,
		);
		report.whole = whole;
		if (whole.offered) root.children.unshift(wholePlace(options.whole));
	}
	if ((placed.section || report.whole?.offered) && options.template !== false)
		root.children.push(
			narrationTemplate(options.lang, report.whole?.offered ? options.whole?.mode : undefined),
			readingControlsTemplate(options.lang),
		);
	return report;
}

/**
 * The one control template of a document or page: `ReadAloud.svelte` itself, rendered with the
 * words of the content's language and `{section}` where each control's names say what it reads.
 * The section model comes first; a whole-document model, when there is a document control, second.
 * `attachReadAloud` dresses each placed control from its model as the controls appear; until then
 * they are hidden, and without script they never appear.
 */
export function narrationTemplate(lang: Locale, whole?: ReadingMode): Element {
	const model = (mode: ReadingMode) =>
		render(ReadAloud, {
			props: { target: [], labels: readAloudLabels(SECTION_PLACEHOLDER, lang, mode), whole: mode === 'document' },
		}).body;
	const markup = [model('section'), ...(whole === 'document' ? [model('document')] : [])].join('');
	return template({ dataReadAloudTemplate: '' }, markup);
}

/**
 * The reading controls of a page (`ReadAloudPlayer.svelte`: pause and resume, the speed), in the
 * content's language: the narration places a copy beside the control that reads while it plays.
 */
export function readingControlsTemplate(lang: Locale): Element {
	return template(
		{ dataReadAloudPlayer: '' },
		render(ReadAloudPlayer, { props: { labels: readingControlLabels(lang) } }).body,
	);
}

function template(properties: Element['properties'], markup: string): Element {
	return {
		type: 'element',
		tagName: 'template',
		properties,
		children: [],
		// A template's markup is its content (hast), not its children: the component's own markup,
		// without the hydration markers a static control does not need.
		content: { type: 'root', children: [{ type: 'raw', value: markup.replace(/<!--[\s\S]*?-->/g, '').trim() }] },
	} as Element;
}

/** The rank sections start at among siblings: the highest heading rank below the title (h1). */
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

/** An element that may hold sections of its own: neither prose nor unspoken. */
function container(node: RootContent): node is Element {
	return node.type === 'element' && !BLOCKS.has(node.tagName) && !unspoken(node);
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
	const content = node.children.filter(
		(child) => child.type !== 'comment' && !(child.type === 'text' && child.value.trim() === ''),
	);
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
		properties[SKIP] !== undefined
	);
}

function skip(node: RootContent): void {
	if (node.type === 'element') node.properties = { ...node.properties, [SKIP]: '' };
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
function headingOrdinals(tree: Root): Map<Element, number> {
	const ordinals = new Map<Element, number>();
	const walk = (node: Root | Element) => {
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
 * from the template, so a document with twenty sections does not carry them twenty times.
 */
function headRow(heading: Element): Element {
	return {
		type: 'element',
		tagName: 'div',
		properties: { className: ['read-aloud-head'] },
		children: [heading, place({ dataReadAloud: heading.properties?.id })],
	};
}

/** The place of a whole reading: a row of its own before the content, the control at its end. */
function wholePlace(whole: WholeReading): Element {
	return {
		type: 'element',
		tagName: 'div',
		properties: { className: ['read-aloud-whole'] },
		children: [
			place({
				dataReadAloud: whole.targets.join(' '),
				dataReadAloudWhole: whole.mode === 'document' ? '' : undefined,
				dataReadAloudSection: whole.label,
			}),
		],
	};
}

function place(properties: Record<string, unknown>): Element {
	return {
		type: 'element',
		tagName: 'button',
		properties: { type: 'button', className: ['read-aloud'], hidden: true, ...properties } as Element['properties'],
		children: [],
	};
}

/** hast property name of a `data-*` attribute (`data-read-aloud-skip` → `dataReadAloudSkip`). */
function toPropertyName(attribute: string): string {
	return attribute.replace(/-([a-z])/g, (_, letter: string) => letter.toUpperCase());
}
