import { normalizeLabel } from './lexicon.ts';
import translationsJson from './word-translations.json';

export const TRANSLATED_LANGUAGES = ['de', 'ru'] as const;
export type TranslatedLanguage = (typeof TRANSLATED_LANGUAGES)[number];

interface WordTable {
	stems: Readonly<Record<string, string>>;
	filler: string;
}

export interface TranslatedWord {
	said: string;
	english: readonly string[];
}

const LONGEST_ENDING: Record<TranslatedLanguage, number> = { de: 3, ru: 4 };
const SHORTEST_COMPOUND_PART = 3;
const GERMAN_LINKS = ['', 's', 'es', 'n', 'en', 'e', 'er', 'ung', 'ungs', 'heits', 'keits', 'ions'];
const FOREIGN_LETTER = /[äöüß]/iu;
const CYRILLIC = /\p{Script=Cyrillic}/u;
const WORD = /[\p{L}\p{M}\p{N}]+/gu;

interface CompiledWordTable {
	stems: ReadonlyMap<string, string>;
	filler: ReadonlySet<string>;
}

let compiled: Record<TranslatedLanguage, CompiledWordTable> | undefined;

function tableOf(language: TranslatedLanguage): CompiledWordTable {
	const compile = ({ stems, filler }: WordTable) => ({
		stems: new Map(Object.entries(stems)),
		filler: new Set(filler.split(' ')),
	});
	compiled ??= { de: compile(translationsJson.de), ru: compile(translationsJson.ru) };
	return compiled[language];
}

function wordStem(form: string, language: TranslatedLanguage): string | undefined {
	const shortest = Math.max(2, form.length - LONGEST_ENDING[language]);
	for (let length = form.length; length >= shortest; length--) {
		const english = tableOf(language).stems.get(form.slice(0, length));
		if (english !== undefined) return english;
	}
	return undefined;
}

function compoundParts(form: string, isEnglish: (word: string) => boolean): string[] | undefined {
	for (let length = form.length - SHORTEST_COMPOUND_PART; length >= SHORTEST_COMPOUND_PART; length--) {
		const head = tableOf('de').stems.get(form.slice(0, length));
		if (head === undefined) continue;
		for (const link of GERMAN_LINKS) {
			if (!form.startsWith(link, length)) continue;
			const rest = form.slice(length + link.length);
			if (rest.length < SHORTEST_COMPOUND_PART) continue;
			const whole = wordStem(rest, 'de') ?? (isEnglish(rest) ? rest : undefined);
			const parts = whole === undefined ? compoundParts(rest, isEnglish) : [whole];
			if (parts) return [head, ...parts];
		}
	}
	return undefined;
}

export function translateWord(
	word: string,
	language: TranslatedLanguage,
	isEnglish: (word: string) => boolean,
): string[] {
	const form = normalizeLabel(word);
	const whole = wordStem(form, language);
	if (whole !== undefined) return [whole];
	return (language === 'de' ? compoundParts(form, isEnglish) : undefined) ?? [];
}

function languageOf(words: readonly string[], isEnglish: (word: string) => boolean): TranslatedLanguage | undefined {
	if (words.some((word) => CYRILLIC.test(word))) return 'ru';
	if (words.some((word) => FOREIGN_LETTER.test(word))) return 'de';
	const german = words.filter(
		(word) =>
			!isEnglish(word) &&
			(tableOf('de').filler.has(normalizeLabel(word)) || translateWord(word, 'de', isEnglish).length > 0),
	);
	return german.length * 2 >= words.length ? 'de' : undefined;
}

/** `undefined` for an English request: the scorer reads that one alone. */
export function translateRequest(request: string, isEnglish: (word: string) => boolean): TranslatedWord[] | undefined {
	const words = request.match(WORD) ?? [];
	const language = words.length > 0 ? languageOf(words, isEnglish) : undefined;
	if (!language) return undefined;
	return [...new Set(words)]
		.filter((word) => !tableOf(language).filler.has(normalizeLabel(word)))
		.flatMap((word) => {
			const parts = CYRILLIC.test(word) === (language === 'ru') ? translateWord(word, language, isEnglish) : [];
			return parts.length > 0
				? parts.map((english) => ({ said: word, english: english.split(' ') }))
				: [{ said: word, english: [] }];
		});
}
