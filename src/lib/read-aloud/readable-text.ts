/**
 * What Read aloud speaks: the human prose of a reading target, block by block in reading order, each
 * block in the language the page declares for it. It reads the text already rendered, never a second
 * script, and leaves out what is not prose: navigation, controls, drawings, tables, code listings,
 * anything hidden and anything marked `data-read-aloud-skip`.
 */

/** The blocks a target's prose is made of; one block becomes one utterance. */
const BLOCKS = 'h1, h2, h3, h4, h5, h6, p, li, blockquote, dt, dd, figcaption';

/** What is never read, nor anything inside it. */
const UNSPOKEN =
	'pre, table, svg, nav, button, script, style, template, noscript, [hidden], [aria-hidden="true"], [data-read-aloud-skip]';

/** Children that start a new thought inside a block: a pause goes between them and the text before. */
const BREAKS = 'p, div, ul, ol, li, dl, dt, dd, h1, h2, h3, h4, h5, h6, blockquote, figure, figcaption, br';

const ENDS_THOUGHT = /[.!?…:;。]$/u;

export interface ReadableSegment {
	/** The BCP 47 language the page declares for this block. */
	lang: string;
	text: string;
}

/** The segments of the given targets, in document order of the targets as given. */
export function readableSegments(targets: readonly Element[], fallbackLang: string): ReadableSegment[] {
	return targets.flatMap((target) =>
		blocksOf(target).flatMap((block) => {
			const text = spokenText(block);
			if (!text) return [];
			const lang = block.closest('[lang]')?.getAttribute('lang')?.trim() || fallbackLang;
			return [{ lang, text: ENDS_THOUGHT.test(text) ? text : `${text}.` }];
		}),
	);
}

/** The outermost prose blocks of a target that nothing unspoken encloses; the target itself when it is one. */
function blocksOf(target: Element): Element[] {
	if (target.matches(UNSPOKEN)) return [];
	if (target.matches(BLOCKS)) return [target];
	return [...target.querySelectorAll(BLOCKS)].filter((block) => {
		for (let up = block.parentElement; up && up !== target; up = up.parentElement)
			if (up.matches(BLOCKS) || up.matches(UNSPOKEN)) return false;
		return !block.matches(UNSPOKEN);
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
				if (element.matches(BREAKS)) text = pause(text);
				walk(element);
				if (element.matches(BREAKS)) text = pause(text);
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
