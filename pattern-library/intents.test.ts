import { describe, expect, it } from 'vitest';
import { REGISTRY } from '../src/lib/server/patterns/registry.ts';
import intents from './intents.json';
import { discover, select } from './planner.ts';
import { patternTerms, scorePatterns } from './search.ts';

const { patterns } = REGISTRY;
const phrasesOf = intents as Record<string, string[]>;
const spaced = (text: string) => ` ${patternTerms(text).join(' ')} `;
const ownPhrases = new Map(
	patterns.map((pattern) => [
		pattern.id,
		[pattern.title, ...pattern.capabilities].map(spaced).filter((phrase) => phrase.trim().includes(' ')),
	]),
);

describe('intent phrases', () => {
	it('belong to exactly the current records, several for each', () => {
		expect(Object.keys(phrasesOf).sort()).toEqual(patterns.map((pattern) => pattern.id).sort());
		for (const [id, phrases] of Object.entries(phrasesOf)) expect(phrases.length, id).toBeGreaterThanOrEqual(4);
	});

	it('list no name or capability that only another record declares', () => {
		const claims = patterns.flatMap((pattern) =>
			phrasesOf[pattern.id]
				.map((phrase) => phrase.split(/,\s+/))
				.filter((terms) => terms.length >= 4)
				.flat()
				.filter((term) => {
					const wording = spaced(term);
					const says = (phrase: string) => wording.includes(phrase);
					return (
						patterns.some((other) => other.id !== pattern.id && ownPhrases.get(other.id)?.some(says)) &&
						!ownPhrases.get(pattern.id)?.some(says)
					);
				})
				.map((term) => `${pattern.id}: ${term}`),
		);
		expect(claims).toEqual([]);
	});
});

describe('discovery by intent', () => {
	it('finds a record by what people complain about, without letting that adopt it', () => {
		const request = 'user clicks save and nothing tells them whether it worked';
		expect(scorePatterns(request, patterns)[0]).toMatchObject({ pattern: { id: 'toasts' }, declaredStrength: 'weak' });
		expect(select(REGISTRY, request).status).toBe('insufficient');
	});

	it.each([
		'contextual comments',
		'embedded community',
		'object-centered sociality',
		'social objects',
		'polymorphic comments',
		'community moderation',
	])('finds the tribe by its established term "%s"', (request) => {
		expect(scorePatterns(request, patterns)[0].pattern.id).toBe('tribe');
	});

	it.each([
		['blog comments', 'comments'],
		['moderated comments', 'comments'],
		['age verification', 'age-gate'],
		['adult content', 'age-gate'],
	])('keeps "%s" with %s', (request, id) => {
		expect(scorePatterns(request, patterns)[0].pattern.id).toBe(id);
	});

	it.each([
		...new Set(patterns.map((pattern) => pattern.category)),
	])('never adopts a record on its intent phrases alone: %s', (category) => {
		const members = patterns.filter((pattern) => pattern.category === category);
		const adopted = members.flatMap((pattern) =>
			phrasesOf[pattern.id].flatMap((phrase) => {
				const selection = select(REGISTRY, phrase);
				return selection.status === 'selected' && selection.chosen.declaredScore === 0 ? [phrase] : [];
			}),
		);
		expect(adopted).toEqual([]);
	});

	it.each([
		'cache',
		'mcp server',
		'tracing',
		'translations',
		'editor',
		'push',
		'expiry handling',
	])('holds the shared topic "%s" open', (request) => {
		expect(select(REGISTRY, request).status).toBe('ambiguous');
	});

	it('prefers the record that answers a long request over a short name inside it', () => {
		const request = 'approval-gated AI agent that writes to the database with durable steps';
		expect(select(REGISTRY, request)).toMatchObject({ status: 'selected', chosen: { id: 'deskbot-approval-gate' } });
	});

	it('relates nothing to a request that shares one stray word with an intent phrase', () => {
		expect(discover(REGISTRY, 'blockchain wallet')).toEqual([]);
	});
});
