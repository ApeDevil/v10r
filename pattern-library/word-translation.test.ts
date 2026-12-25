import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { REGISTRY } from '../src/lib/server/patterns/registry.ts';
import { normalizeLabel } from './lexicon.ts';
import { discover, select } from './planner.ts';
import { patternTerms, scorePatterns, unreadWords } from './search.ts';
import { TRANSLATED_LANGUAGES, translateRequest, translateWord } from './word-translation.ts';
import tables from './word-translations.json';

const { patterns } = REGISTRY;
const first = (request: string) => scorePatterns(request, patterns)[0]?.pattern.id;
const noEnglish = () => false;
const isFindable = (word: string) => scorePatterns(word, patterns).length > 0;

interface BenchRequest {
	lang: string;
	request: string;
	expected_outcome: string;
	expected_ids: string[];
}
const requestsOf = (file: string) =>
	JSON.parse(readFileSync(new URL(`bench/${file}`, import.meta.url), 'utf8')).requests as BenchRequest[];

describe('word translations', () => {
	it.each(TRANSLATED_LANGUAGES)('%s: lists normalized stems, each with terms a record can be found by', (language) => {
		const { stems, filler } = tables[language];
		const words = [...Object.keys(stems), ...filler.split(' ')];
		expect(words.filter((word) => normalizeLabel(word) !== word)).toEqual([]);
		const english = [...new Set(Object.values(stems).flatMap((terms) => terms.split(' ')))];
		expect(english.filter((word) => patternTerms(word).length === 0 || !isFindable(word))).toEqual([]);
	});

	it('reads an inflected word, a vowel change and a German compound', () => {
		expect(translateWord('паролями', 'ru', noEnglish)).toEqual(translateWord('пароль', 'ru', noEnglish));
		expect(translateWord('Schlüssels', 'de', noEnglish)).toEqual(translateWord('Schlüssel', 'de', noEnglish));
		expect(translateWord('Passwortfeld', 'de', noEnglish)).toEqual([
			...translateWord('Passwort', 'de', noEnglish),
			...translateWord('Feld', 'de', noEnglish),
		]);
	});

	it('leaves an English request to the English scorer', () => {
		const isEnglish = (word: string) => word !== 'die';
		expect(translateRequest('processes die halfway through', isEnglish)).toBeUndefined();
	});
});

describe('discovery in German and Russian', () => {
	it('finds a record from words the lexicon does not list', () => {
		expect(first('Formulareingaben gehen beim Neuladen der Seite verloren')).toBe('form-draft-recovery');
		expect(first('вход без пароля по ссылке из письма')).toBe('passwordless-auth');
	});

	it.each(['de', 'ru'])('puts the right record in the first five for the exposed %s requests', (language) => {
		const requests = ['language-dev.json', 'language-holdout.json']
			.flatMap(requestsOf)
			.filter((entry) => entry.lang === language && entry.expected_outcome === 'resolved');
		const found = requests.filter((entry) =>
			scorePatterns(entry.request, patterns)
				.slice(0, 5)
				.some((hit) => entry.expected_ids.includes(hit.pattern.id)),
		);
		expect(found.length / requests.length).toBeGreaterThan(0.9);
	});

	it('never adopts a record on translated words alone', () => {
		const adopted = ['language-dev.json', 'language-holdout.json']
			.flatMap(requestsOf)
			.filter((entry) => entry.lang !== 'en')
			.map((entry) => select(REGISTRY, entry.request))
			.filter((selection) => selection.status === 'selected' && selection.chosen.declaredScore === 0);
		expect(adopted).toEqual([]);
	});

	it('adopts nothing for a German or Russian request that is unclear or that nothing covers', () => {
		const adopted = ['language-dev.json', 'language-holdout.json']
			.flatMap(requestsOf)
			.filter((entry) => entry.lang !== 'en' && entry.expected_outcome !== 'resolved')
			.filter((entry) => select(REGISTRY, entry.request).status === 'selected');
		expect(adopted).toEqual([]);
	});

	it('says which words it could not read, and only those', () => {
		expect(unreadWords('пароль квазистационарный', patterns)).toEqual(['квазистационарный']);
		expect(discover(REGISTRY, 'квазистационарный')).toEqual([]);
	});
});
