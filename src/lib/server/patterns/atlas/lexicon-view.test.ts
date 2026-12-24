import { describe, expect, it } from 'vitest';
import lexiconJson from '#patterns/lexicon.json';
import type { Lexicon } from '#patterns/lexicon.ts';
import { REGISTRY } from '../registry';
import { anatomyPage } from './anatomy-view';
import { atlasView } from './atlas-view';
import { anatomyLexicon, FINDER_NOTE_SPANS, finderLexicalNote } from './lexicon-view';

const lexicon = lexiconJson as Lexicon;
const shelf = (id: string, heading: string) =>
	anatomyLexicon(id)?.shelves.find((entry) => entry.heading === heading)?.terms ?? [];

describe('the Lexicon section of Anatomy', () => {
	it('is part of every record anatomy, starting from its title', () => {
		for (const record of REGISTRY.patterns) {
			const lexiconSection = anatomyPage(record.id, new URLSearchParams())?.anatomy.lexicon;
			expect(lexiconSection?.shelves[0]).toEqual({
				heading: 'Preferred label',
				terms: [{ text: record.title, lang: 'en', aside: 'English, its title' }],
			});
			expect(lexiconSection?.words).toBe(lexiconSection?.shelves.reduce((sum, entry) => sum + entry.terms.length, 0));
		}
	});

	it('shows English, German and Russian words with their language', () => {
		expect(shelf('rate-limiting', 'Also said').map((term) => term.text)).toContain('throttling');
		expect(shelf('rate-limiting', 'Translations')).toEqual([
			{ text: 'Ratenbegrenzung', lang: 'de', aside: 'German' },
			{ text: 'ограничение скорости', lang: 'ru', aside: 'Russian' },
			{ text: 'ограничение частоты', lang: 'ru', aside: 'Russian' },
		]);
		expect(shelf('auth-forms', 'Translations').map((term) => `${term.lang} ${term.text}`)).toEqual(
			expect.arrayContaining(['de anmelden', 'ru войти']),
		);
	});

	it('names context words as context, with their relation, never as stand-ins', () => {
		const context = shelf('step-up-verification', 'Context only, never the concept');
		expect(context.find((term) => term.text === 're-authentication')?.aside).toMatch(
			/^related term · names “re-authentication” \(capability\) · /,
		);
		expect(shelf('step-up-verification', 'Also said').map((term) => term.text)).not.toContain('re-authentication');
	});

	it('shows a declared ambiguity with every other concept it names', () => {
		const ambiguity = lexicon.ambiguities[0];
		const declaring = REGISTRY.patterns.find((pattern) => pattern.capabilities.includes(ambiguity.text));
		const terms = shelf(declaring?.id ?? '', `Its capability “${ambiguity.text}”`);
		expect(terms.find((term) => term.text === ambiguity.text)?.aside).toBe(
			'ambiguous: also names Object storage (infrastructure need)',
		);
	});

	it('never displays a compact form, and says how many there are', () => {
		const hidden = lexicon.entries.flatMap((entry) =>
			entry.labels.filter((label) => label.kind === 'hidden').map((label) => label.text),
		);
		for (const record of REGISTRY.patterns) {
			const words = anatomyLexicon(record.id)?.shelves.flatMap((entry) => entry.terms.map((term) => term.text)) ?? [];
			for (const text of hidden) expect(words).not.toContain(text);
		}
		expect(anatomyLexicon('auth-forms')?.remarks[0]).toMatch(/^Also matched through \d+ compact forms/);
	});

	it('adds no relationship to the anatomy or the Atlas', () => {
		const anatomy = anatomyPage('rate-limiting', new URLSearchParams())?.anatomy;
		const { atlas } = atlasView(new URLSearchParams());
		const authoredByOthers = atlas.relationships.filter(
			(relationship) => relationship.from !== 'domain-lexicon' && relationship.to !== 'domain-lexicon',
		);
		expect(authoredByOthers.some((relationship) => relationship.why.includes('lexicon'))).toBe(false);
		expect(anatomy?.references).not.toContain('request quota');
	});
});

describe('the finder reads the request through the shared lexical search', () => {
	it.each([
		['throttling', 'Lexicon: “throttling” → Rate limiting.'],
		['Ratenbegrenzung', 'Lexicon: “Ratenbegrenzung” (German) → Rate limiting.'],
		['ограничение скорости', 'Lexicon: “ограничение скорости” (Russian) → Rate limiting.'],
	])('finds the record for %s and says how it read the words', (q, reading) => {
		const view = atlasView(new URLSearchParams({ q }));
		expect(view.matches).toContain('rate-limiting');
		expect(view.lexicalNote).toBe(reading);
	});

	it('ranks the record first for its German and Russian names, which share no letter with its title', () => {
		for (const q of ['Ratenbegrenzung', 'ограничение скорости'])
			expect(atlasView(new URLSearchParams({ q })).matches?.[0]).toBe('rate-limiting');
	});

	it('says an ambiguous request is ambiguous instead of picking a concept', () => {
		expect(finderLexicalNote('object storage')).toBe(
			'Lexicon: “object storage” is ambiguous: Object storage (infrastructure need) or “object storage” (capability), so it is not widened.',
		);
	});

	it('says a negated term is not widened, and says nothing when no lexicon word is recognized', () => {
		expect(finderLexicalNote('not rate limiting')).toBe('Lexicon: “rate limiting” negated, not widened.');
		expect(finderLexicalNote('xyzzy')).toBe('');
		expect(atlasView(new URLSearchParams()).lexicalNote).toBe('');
	});

	it('stays bounded however many terms the request names', () => {
		const words = lexicon.entries.slice(0, 20).map((entry) => entry.labels[0].text);
		const reading = finderLexicalNote(words.join(', '));
		expect(reading.split('; ').length).toBeLessThanOrEqual(FINDER_NOTE_SPANS + 1);
		expect(reading).toMatch(/; \+\d+ more\.$/);
	});

	it('refuses to read an overlong request and says only the literal words were searched', () => {
		expect(finderLexicalNote('rate limiting '.repeat(100))).toMatch(/^Lexicon: not read/);
	});
});
