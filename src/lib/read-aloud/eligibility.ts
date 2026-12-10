/**
 * Adaptive Content Narration's one policy: whether a section of rendered prose is offered a Read
 * aloud control. Deterministic and pure, so the build decides it once (the markdown pipeline calls it
 * while it renders) and a test can hold every boundary. Nothing here speaks or loads speech: only the
 * availability of the control is automatic, a reading still starts only when a reader asks for it.
 *
 * A section qualifies by the amount of prose a reader would hear, measured in words of its own
 * language and weighed against English, because the same text takes fewer, longer words in some
 * languages (Russian: about four for every five English ones). Code listings, tables, drawings, controls and skipped parts are not prose and count
 * for nothing (`prose.ts`), so a section made of code and its captions stays without a control.
 */

/** An author's word on one section or one document: `auto` lets the policy decide. */
export type NarrationOverride = 'auto' | 'always' | 'never';

export const NARRATION_OVERRIDES: readonly NarrationOverride[] = ['auto', 'always', 'never'];

/** One block of prose as it would be spoken: its text and the language it is written in. */
export interface ProseBlock {
	text: string;
	lang: string;
	/** A block that is nothing but one link (a list of links, a "see also"): read, never counted. */
	linkOnly?: boolean;
}

export interface NarrationDecision {
	offered: boolean;
	/** Why, for tests, the coverage report and the docs. */
	reason: 'override-always' | 'override-never' | 'substantial' | 'too-short' | 'no-prose';
	/** The section's counted prose in English-equivalent words, rounded down. */
	words: number;
}

/**
 * A section of at least this many English-equivalent words of counted prose is offered a control:
 * about two paragraphs, or half a minute of listening at a speaking pace. Calibrated against the
 * site's en/de/ru content (docs/blueprint/design/read-aloud.md, "Eligibility").
 */
export const MIN_NARRATED_WORDS = 60;

/**
 * Words of a language per English word for the same text, measured on the site's translated content
 * (the three workflow tutorials and the blog post, 3,246 English words: German 0.99, Russian 0.82).
 * A language not listed counts one to one.
 */
export const WORDS_PER_ENGLISH_WORD: Readonly<Record<string, number>> = { en: 1, de: 1, ru: 0.82 };

/** Words of `text` as its language segments them (`Intl.Segmenter`), so the count is the language's own. */
export function countWords(text: string, lang: string): number {
	const segmenter = segmenterFor(lang);
	let words = 0;
	for (const segment of segmenter.segment(text)) if (segment.isWordLike) words += 1;
	return words;
}

/** The decision for one section, from its prose blocks and the author's override, if any. */
export function narrationDecision(
	blocks: readonly ProseBlock[],
	override: NarrationOverride = 'auto',
): NarrationDecision {
	const counted = blocks.filter((block) => !block.linkOnly && block.text.trim() !== '');
	const words = Math.floor(
		counted.reduce((sum, block) => sum + countWords(block.text, block.lang) / wordsPerEnglishWord(block.lang), 0),
	);
	// `always` still needs something to read: a control over nothing would be a control that cannot work.
	if (blocks.every((block) => block.text.trim() === '')) return { offered: false, reason: 'no-prose', words };
	if (override === 'never') return { offered: false, reason: 'override-never', words };
	if (override === 'always') return { offered: true, reason: 'override-always', words };
	return words >= MIN_NARRATED_WORDS
		? { offered: true, reason: 'substantial', words }
		: { offered: false, reason: 'too-short', words };
}

/** The override an author wrote, or null when the value is not one (a typo stays visible in tests). */
export function parseNarrationOverride(value: string | undefined | null): NarrationOverride | null {
	const normalized = value?.trim().toLowerCase();
	return NARRATION_OVERRIDES.find((override) => override === normalized) ?? null;
}

function wordsPerEnglishWord(lang: string): number {
	return WORDS_PER_ENGLISH_WORD[primary(lang)] ?? 1;
}

const segmenters = new Map<string, Intl.Segmenter>();
function segmenterFor(lang: string): Intl.Segmenter {
	const key = primary(lang);
	let segmenter = segmenters.get(key);
	if (!segmenter) {
		segmenter = new Intl.Segmenter(key, { granularity: 'word' });
		segmenters.set(key, segmenter);
	}
	return segmenter;
}

function primary(lang: string): string {
	return lang.trim().replace(/_/g, '-').split('-')[0].toLowerCase() || 'en';
}
