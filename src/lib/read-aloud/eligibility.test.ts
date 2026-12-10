import { describe, expect, it } from 'vitest';
import {
	countWords,
	MIN_NARRATED_WORDS,
	narrationDecision,
	type ProseBlock,
	parseNarrationOverride,
	WORDS_PER_ENGLISH_WORD,
} from './eligibility';

const words = (count: number, word = 'word') => Array.from({ length: count }, () => word).join(' ');
const block = (text: string, lang = 'en', linkOnly = false): ProseBlock => ({ text, lang, linkOnly });

describe('countWords', () => {
	it('counts the words of each language, never punctuation or numbers apart from words', () => {
		expect(countWords('Read the text, then listen.', 'en')).toBe(5);
		expect(countWords('Die Lebensmittelüberwachung prüft, was ankommt.', 'de')).toBe(5);
		expect(countWords('Текст читается вслух на устройстве.', 'ru')).toBe(5);
		expect(countWords('  — , . !  ', 'en')).toBe(0);
	});
});

describe('narrationDecision', () => {
	it('offers a control from the threshold up, and not one word below it', () => {
		expect(narrationDecision([block(words(MIN_NARRATED_WORDS))])).toMatchObject({
			offered: true,
			reason: 'substantial',
		});
		expect(narrationDecision([block(words(MIN_NARRATED_WORDS - 1))])).toMatchObject({
			offered: false,
			reason: 'too-short',
		});
	});

	it('adds the blocks of a section, headings and list items included', () => {
		const half = MIN_NARRATED_WORDS / 2;
		expect(narrationDecision([block(words(half)), block(words(half))]).offered).toBe(true);
		expect(narrationDecision([block(words(half))]).offered).toBe(false);
	});

	it('weighs a language against English, so the same text qualifies in every translation', () => {
		const ru = WORDS_PER_ENGLISH_WORD.ru;
		// A Russian text of 82% of the English word count is the same text, and qualifies alike.
		expect(narrationDecision([block(words(Math.ceil(MIN_NARRATED_WORDS * ru), 'слово'), 'ru')]).offered).toBe(true);
		expect(narrationDecision([block(words(Math.floor(MIN_NARRATED_WORDS * ru) - 1, 'слово'), 'ru')]).offered).toBe(
			false,
		);
		expect(narrationDecision([block(words(MIN_NARRATED_WORDS, 'Wort'), 'de-DE')]).offered).toBe(true);
	});

	it('does not count a block that is only a link: a list of links is not prose', () => {
		const links = Array.from({ length: 30 }, () => block('A linked document title', 'en', true));
		expect(narrationDecision(links)).toMatchObject({ offered: false, words: 0 });
	});

	it('follows the author: never always wins, always offers what is too short, but never an empty section', () => {
		const long = [block(words(200))];
		expect(narrationDecision(long, 'never')).toMatchObject({ offered: false, reason: 'override-never' });
		expect(narrationDecision([block('Two words')], 'always')).toMatchObject({
			offered: true,
			reason: 'override-always',
		});
		expect(narrationDecision([], 'always')).toMatchObject({ offered: false, reason: 'no-prose' });
		expect(narrationDecision([block('   ')], 'always')).toMatchObject({ offered: false, reason: 'no-prose' });
	});

	it('is deterministic: the same blocks always give the same decision', () => {
		const blocks = [block(words(59)), block('Die zweite Zeile.', 'de')];
		expect(narrationDecision(blocks)).toEqual(narrationDecision(blocks));
	});
});

describe('parseNarrationOverride', () => {
	it('reads the three overrides and rejects anything else', () => {
		expect(parseNarrationOverride(' Never ')).toBe('never');
		expect(parseNarrationOverride('always')).toBe('always');
		expect(parseNarrationOverride('auto')).toBe('auto');
		expect(parseNarrationOverride('nope')).toBeNull();
		expect(parseNarrationOverride(undefined)).toBeNull();
	});
});
