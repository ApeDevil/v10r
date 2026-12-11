/**
 * The Domain Lexicon gates (LE-1 #98): the shipped `lexicon.json` passes every integrity rule against
 * the live registry, the naming vocabulary and the translation term lock; each rule fails on a planted
 * violation; and the discovery projection pattern search reads is exactly the migrated Slice 4.1 set.
 */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import lexiconJson from './lexicon.json';
import {
	derivedLabels,
	discoveryGroups,
	type Lexicon,
	type LexiconEntry,
	type LexiconGateContext,
	lexiconProblems,
	normalizeLabel,
	resolveTarget,
} from './lexicon.ts';
import manifestJson from './reconciliation/manifest.json';
import registryJson from './registry.json';
import type { Registry } from './schema.ts';
import { patternTerms, synonymsOf } from './search.ts';

const lexicon = lexiconJson as Lexicon;
const registry = registryJson as unknown as Registry;
const read = (path: string) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');

/** The section of a markdown file under `heading`, up to the next heading of the same level. */
function section(markdown: string, heading: string): string {
	const start = markdown.indexOf(`\n${heading}\n`);
	if (start < 0) throw new Error(`no "${heading}" section`);
	const next = markdown.indexOf('\n## ', start + heading.length + 2);
	return markdown.slice(start, next < 0 ? undefined : next);
}
const tableRows = (body: string) =>
	body
		.split('\n')
		.filter((line) => line.startsWith('|'))
		.slice(2)
		.map((line) =>
			line
				.slice(1, -1)
				.split('|')
				.map((cell) => cell.trim()),
		);

/** The authorities the gate reads, parsed from their files; a failed read throws, never reads as empty. */
const retiredTerms = tableRows(section(read('docs/naming.md'), '## Retired terms the gate enforces')).map((cells) => {
	const term = /^`([^`]+)`$/.exec(cells[0] ?? '')?.[1];
	if (!term) throw new Error(`docs/naming.md: retired-term row does not parse: ${cells.join(' | ')}`);
	return term;
});
const termLock = tableRows(section(read('content/glossary.md'), '## Term lock')).map(([en, de, ru]) => {
	if (!en || !de || !ru) throw new Error(`content/glossary.md: term-lock row does not parse: ${en} | ${de} | ${ru}`);
	return { en, de, ru };
});
const context: LexiconGateContext = { retiredTerms, termLock, searchTerms: patternTerms };

const problemsOf = (change: (copy: Lexicon) => void) => {
	const copy = structuredClone(lexicon);
	change(copy);
	return lexiconProblems(copy, registry, context);
};
const entryFor = (copy: Lexicon, id: string): LexiconEntry => {
	const entry = copy.entries.find((candidate) => candidate.target.id === id);
	if (!entry) throw new Error(`no entry for ${id}`);
	return entry;
};

describe('the shipped lexicon', () => {
	it('reads its authorities', () => {
		expect(retiredTerms.length).toBeGreaterThan(10);
		expect(termLock.map((term) => term.en)).toContain('sign in');
	});

	it('passes every integrity gate', () => {
		expect(lexiconProblems(lexicon, registry, context)).toEqual([]);
	});

	it('accounts for every Slice 4.1 phrase: migrated as an entry label or removed with a reason', () => {
		const migrated = lexicon.entries.flatMap((entry) =>
			entry.labels
				.filter((label) => (label.provenance ?? entry.provenance) === 'synonyms-4.1')
				.map((label) => label.text),
		);
		const removed = lexicon.removed.flatMap((entry) => entry.phrases);
		// 67 groups, 218 phrases in synonyms.json at 3d6da80 (docs/blueprint/architecture/domain-lexicon/inventory.md).
		expect(migrated.length + removed.length).toBe(218);
		expect(new Set([...migrated, ...removed]).size).toBe(218);
		expect(lexicon.entries.filter((entry) => entry.provenance === 'synonyms-4.1')).toHaveLength(65);
		for (const entry of lexicon.removed) expect(entry.reason.length).toBeGreaterThan(20);
	});

	it('keeps the discovery projection to migrated English labels, in authored order', () => {
		const groups = discoveryGroups(lexicon);
		expect(groups).toHaveLength(65);
		expect(groups[0]).toEqual(['rate limit', 'rate limiting', 'throttle', 'throttling', 'request quota']);
		const projected = new Set(groups.flat());
		expect(projected.has('registration')).toBe(false); // added in LE-1: lexicon data, not yet search
		expect(projected.has('Übersetzung')).toBe(false); // de: the pattern tokenizer is ASCII-only (D1)
	});

	it('leaves pattern search widening as it was', () => {
		expect(synonymsOf('throttle my api').get('throttl')?.[0]?.means).toContainEqual(['rat', 'limit']);
		// A stopword-lossy phrase is recognized in a request but never stands in ("sign up" is not "sign"): D3.
		expect(synonymsOf('signup').get('signup')).toBeUndefined();
		expect(synonymsOf('sign up').get('sign')?.[0]?.means).toEqual([['signup']]);
	});

	it('separates related and non-equivalent concepts named by #98', () => {
		const kindOf = (text: string) =>
			lexicon.entries.flatMap((entry) => entry.labels).find((label) => label.text === text)?.kind;
		expect([kindOf('retry'), kindOf('backoff')]).toEqual(['equivalent', 'related']);
		expect([kindOf('2fa'), kindOf('mfa')]).toEqual(['hidden', 'broader']);
		expect([kindOf('embeddings search'), kindOf('vector search')]).toEqual(['preferred', 'related']);
		expect([kindOf('s3'), kindOf('cron')]).toEqual(['technology', 'technology']);
		expect(kindOf('signup')).toBe('hidden'); // D2: a compact form that now has a target
	});

	it('derives titles and ids instead of copying them', () => {
		const derived = derivedLabels(lexicon, registry);
		expect(derived.filter((label) => label.kind === 'identifier')).toHaveLength(registry.patterns.length);
		expect(derived).toContainEqual(expect.objectContaining({ text: 's3', kind: 'technology', from: 'technology' }));
	});
});

describe('the integrity gates fail on planted violations', () => {
	it('a dangling, retired or title-named target', () => {
		// A former id from the reconciliation manifest (renamed or retired) is not current, so it is refused: never aliased.
		const current = new Set(registry.patterns.map((pattern) => pattern.id));
		const oldId = (manifestJson as { entries: { previousId: string }[] }).entries.find(
			(entry) => !current.has(entry.previousId),
		)?.previousId;
		expect(oldId).toBeDefined();
		expect(resolveTarget({ kind: 'record', id: oldId ?? '' }, registry).ok).toBe(false);
		expect(problemsOf((copy) => (entryFor(copy, 'rate-limiting').target.id = oldId ?? ''))).toEqual(
			expect.arrayContaining([expect.stringContaining('dangling target')]),
		);
		expect(problemsOf((copy) => (entryFor(copy, 'rate-limiting').target.id = 'Rate limiting')).join()).toContain(
			'names a record by its title',
		);
		expect(problemsOf((copy) => (entryFor(copy, 'bounded retry').target.id = 'retry forever')).join()).toContain(
			'declares the capability',
		);
	});

	it('a duplicate label', () => {
		expect(
			problemsOf((copy) => {
				const entry = entryFor(copy, 'toasts');
				entry.labels.push({ ...entry.labels[0] });
			}).join(),
		).toContain('duplicate label');
	});

	it('conflicting kinds for one target', () => {
		expect(
			problemsOf((copy) =>
				entryFor(copy, 'toasts').labels.push({ text: 'snackbar', lang: 'en', kind: 'related' }),
			).join(),
		).toContain('conflicting kinds');
	});

	it('an undeclared ambiguity, and a stale declaration', () => {
		expect(
			problemsOf((copy) =>
				entryFor(copy, 'comments').labels.push({ text: 'toast', lang: 'en', kind: 'equivalent' }),
			).join(),
		).toContain('declare the ambiguity');
		expect(problemsOf((copy) => (copy.ambiguities[0].text = 'blob store')).join()).toContain('is stale');
	});

	it('an aliased identifier', () => {
		expect(
			problemsOf((copy) =>
				entryFor(copy, 'toasts').labels.push({ text: 'rate-limiting', lang: 'en', kind: 'equivalent' }),
			).join(),
		).toContain('ids are never aliased');
		expect(
			problemsOf((copy) =>
				entryFor(copy, 'toasts').labels.push({ text: 'toast', lang: 'en', kind: 'identifier' }),
			).join(),
		).toContain('may only restate');
	});

	it('a second preferred label in one language', () => {
		expect(
			problemsOf((copy) =>
				entryFor(copy, 'toasts').labels.push({ text: 'Notifications', lang: 'en', kind: 'preferred' }),
			).join(),
		).toContain('more than one preferred label');
	});

	it('unnormalized text, an empty form and an oversized label', () => {
		const add = (text: string) =>
			problemsOf((copy) => entryFor(copy, 'toasts').labels.push({ text, lang: 'en', kind: 'equivalent' })).join();
		expect(add('pop  up')).toContain('not NFKC');
		expect(add('ﬁle toast')).toContain('not NFKC'); // the ﬁ ligature
		expect(add('--')).toContain('no letters or digits');
		expect(add('a toast that slides in from the corner')).toContain('longer than');
	});

	it('out-of-scope context and an unknown kind or language', () => {
		expect(problemsOf((copy) => (entryFor(copy, 'toasts').context = 'kitchen')).join()).toContain(
			'not a registry category',
		);
		expect(
			problemsOf((copy) =>
				entryFor(copy, 'toasts').labels.push({ text: 'Toast', lang: 'fr' as 'en', kind: 'equivalent' }),
			).join(),
		).toContain('unknown language');
	});

	it('a technology mislabelled or mapped to the wrong need', () => {
		expect(
			problemsOf((copy) => entryFor(copy, 'toasts').labels.push({ text: 'redis', lang: 'en', kind: 'related' })).join(),
		).toContain('label it technology');
		expect(
			problemsOf((copy) =>
				entryFor(copy, 'toasts').labels.push({
					text: 'redis',
					lang: 'en',
					kind: 'technology',
					refers: { kind: 'need', id: 'relational-db' },
				}),
			).join(),
		).toContain('not "relational-db"');
	});

	it('a stopword-lossy stand-in with no partner (D3)', () => {
		expect(
			problemsOf((copy) => {
				const signUp = copy.entries.find((candidate) => candidate.labels.some((label) => label.text === 'sign up'));
				if (!signUp) throw new Error('no sign-up entry');
				signUp.labels = signUp.labels.filter((label) => label.text === 'sign up');
			}).join(),
		).toContain('loses a word to the search stopwords');
	});

	it('a retired term and a translation that breaks the term lock', () => {
		// Read from the naming table, never written here: the naming gate forbids the word itself.
		const retiredWord = retiredTerms.find((term) => /^[a-z]+$/.test(term)) ?? '';
		expect(retiredWord).not.toBe('');
		expect(
			problemsOf((copy) =>
				entryFor(copy, 'toasts').labels.push({ text: retiredWord, lang: 'en', kind: 'related' }),
			).join(),
		).toContain('retired term');
		expect(
			problemsOf((copy) => {
				const translation = entryFor(copy, 'translated-messages');
				translation.labels = translation.labels.filter((label) => label.lang !== 'de');
				translation.labels.push({ text: 'Übertragung', lang: 'de', kind: 'equivalent' });
			}).join(),
		).toContain('locked translation "Übersetzung"');
	});

	it('an oversized lexicon', () => {
		expect(
			problemsOf((copy) => {
				const entry = entryFor(copy, 'toasts');
				for (let index = 0; index < 5000; index++)
					entry.labels.push({ text: `toast ${index}`, lang: 'en', kind: 'related' });
			}).join(),
		).toContain('exceed the bound');
	});
});

describe('normalizeLabel', () => {
	it('keeps every script and word, and folds marks for matching only', () => {
		expect(normalizeLabel('Übersetzung')).toBe('ubersetzung');
		expect(normalizeLabel('ограничение скорости')).toBe('ограничение скорости');
		expect(normalizeLabel('Ёлка')).toBe('елка');
		expect(normalizeLabel('Straße')).toBe('strasse');
		expect(normalizeLabel('sign up')).toBe('sign up');
		expect(normalizeLabel('stale-while-revalidate')).toBe('stale while revalidate');
	});
});
