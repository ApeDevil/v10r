/**
 * What Read aloud speaks: the human prose of a reading target, block by block in reading order, each
 * block in the language the page declares for it. It reads the text already rendered, never a second
 * script, and leaves out what is not prose: navigation, controls, drawings, tables, code listings,
 * anything hidden and anything marked `data-read-aloud-skip`.
 */

import { HEADING_TAG, PROSE_BLOCK_TAGS, SKIP_ATTRIBUTE, UNSPOKEN_TAGS } from './prose.ts';

/** The blocks a target's prose is made of; one block becomes one utterance. */
const BLOCKS = PROSE_BLOCK_TAGS.join(', ');

/**
 * What is never read, nor anything inside it: besides the unspoken tags, a page's furniture and its
 * form controls, whose values are the reader's own (a page read whole starts from its main region).
 */
const UNSPOKEN = [
	...UNSPOKEN_TAGS,
	'footer',
	'aside',
	'form',
	'input',
	'textarea',
	'select',
	'dialog',
	'[contenteditable]',
	'[hidden]',
	'[aria-hidden="true"]',
	`[${SKIP_ATTRIBUTE}]`,
].join(', ');

/** What a block may sit inside: another block (which reads it) or an unspoken part (which hides it). */
const ENCLOSING = `${BLOCKS}, ${UNSPOKEN}`;

/** The row a control shares with the heading it reads from (`ReadAloud.svelte`, the markdown pipeline). */
const HEAD_ROW = '.read-aloud-head';

/**
 * Children that start a new thought inside a block: a pause goes between them and the text before.
 * Every prose block does, and so do the containers and breaks around them.
 */
const BREAKS = `${BLOCKS}, div, ul, ol, dl, figure, br`;

const ENDS_THOUGHT = /[.!?…:;。]$/u;

export interface ReadableSegment {
	/** The BCP 47 language the page declares for this block. */
	lang: string;
	text: string;
	/** The element the text was read from. */
	block: Element;
}

/**
 * The segments of the given targets, in document order of the targets as given. A target that is a
 * heading stands for its section: the heading and what follows it up to the next heading of the same
 * or a higher rank, as the document outline reads it, so a section needs no wrapper of its own.
 */
export function readableSegments(targets: readonly Element[], fallbackLang: string): ReadableSegment[] {
	let previous = '';
	return targets.flatMap(sectionOf).flatMap((target) =>
		blocksOf(target).flatMap((block) => {
			const said = spokenText(block);
			const text = ENDS_THOUGHT.test(said) ? said : `${said}.`;
			// A block that repeats the one before word for word (a document's description and a lead
			// that opens with it) is heard once.
			if (!said || text === previous) return [];
			previous = text;
			const lang = block.closest('[lang]')?.getAttribute('lang')?.trim() || fallbackLang;
			return [{ lang, text, block }];
		}),
	);
}

/** A heading's section as the elements it is made of; any other target as itself. */
function sectionOf(target: Element): Element[] {
	const rank = headingRank(target);
	if (rank === 0) return [target];
	const start = target.parentElement?.matches(HEAD_ROW) ? target.parentElement : target;
	const section: Element[] = [target];
	for (let next = start.nextElementSibling; next; next = next.nextElementSibling) {
		const heading = next.matches(HEAD_ROW) ? next.firstElementChild : next;
		const nextRank = heading ? headingRank(heading) : 0;
		if (nextRank > 0 && nextRank <= rank) break;
		section.push(next);
	}
	return section;
}

function headingRank(element: Element): number {
	const match = HEADING_TAG.exec(element.localName);
	return match ? Number(match[1]) : 0;
}

/** The outermost prose blocks of a target that nothing unspoken encloses; the target itself when it is one. */
function blocksOf(target: Element): Element[] {
	if (target.matches(UNSPOKEN)) return [];
	if (target.matches(BLOCKS)) return [target];
	return [...target.querySelectorAll(BLOCKS)].filter((block) => {
		// The nearest block or unspoken part around it; inside the target, it holds this block.
		const around = block.parentElement?.closest(ENCLOSING);
		return !(around && target.contains(around)) && !block.matches(UNSPOKEN);
	});
}

/** A block's text with whitespace collapsed, unspoken parts left out and a pause between inner blocks. */
function spokenText(block: Element): string {
	let text = '';
	const walk = (node: Node) => {
		for (const child of node.childNodes) {
			if (child.nodeType === 3) text += child.nodeValue ?? '';
			else if (child.nodeType === 1) {
				const element = child as Element;
				if (element.matches(UNSPOKEN)) continue;
				const breaks = element.matches(BREAKS);
				if (breaks) text = pause(text);
				walk(element);
				if (breaks) text = pause(text);
			}
		}
	};
	walk(block);
	return collapse(text);
}

function pause(text: string): string {
	const before = collapse(text);
	return before && !ENDS_THOUGHT.test(before) ? `${before}. ` : `${before} `;
}

function collapse(text: string): string {
	return text.replace(/\s+/g, ' ').trim();
}
