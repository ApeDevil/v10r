/**
 * Pattern discovery widened by the Domain Lexicon (LE-3): which spans widen, to what, with which
 * evidence, and what can never be adopted through the lexicon alone.
 */
import { describe, expect, it } from 'vitest';
import { discover, select } from './planner.ts';
import registryJson from './registry.json';
import type { Registry } from './schema.ts';
import { lexicalExpansion, scorePatterns } from './search.ts';

const registry = registryJson as unknown as Registry;
const widened = (request: string) =>
	[...lexicalExpansion(request, registry.patterns).byTerm.values()]
		.flat()
		.flatMap((use) => use.means.map((alternative) => alternative.words.join(' ')));

describe('lexical discovery', () => {
	it('widens a resolved span with its sense, and says through which concept and label', () => {
		const hit = scorePatterns('throttle my api', registry.patterns).find(
			(entry) => entry.pattern.id === 'rest-api-conventions',
		);
		expect(hit?.viaSynonym).toContainEqual({
			said: 'throttle',
			matched: 'rat limit',
			phrase: 'rate limit',
			concept: 'record:rate-limiting',
			label: { kind: 'equivalent', lang: 'en' },
		});
		expect(select(registry, 'throttle my api')).toMatchObject({ status: 'selected', chosen: { id: 'rate-limiting' } });
	});

	it('widens only within the matched sense: a sign-up word never reaches the sign-in words', () => {
		expect(widened('signup')).toEqual(expect.arrayContaining(['registration']));
		expect(widened('signup')).not.toContain('login');
	});

	it('finds records for German and Russian requests the ASCII tokenizer cannot read', () => {
		expect(scorePatterns('ограничение скорости', registry.patterns)[0]?.pattern.id).toBe('rate-limiting');
		expect(scorePatterns('Übersetzung', registry.patterns).map((hit) => hit.pattern.id)).toContain(
			'translated-messages',
		);
		expect(lexicalExpansion('ограничение скорости', registry.patterns).literal.trim()).toBe('');
	});

	it('widens nothing from a negated or ambiguous span', () => {
		expect(widened('without throttling')).toEqual([]);
		expect(widened('object storage')).toEqual([]);
	});

	it('lets a related term find records but never own one', () => {
		const candidates = discover(registry, 'stop bots');
		expect(candidates.map((candidate) => candidate.id)).toContain('honeypot');
		expect(candidates.find((candidate) => candidate.id === 'honeypot')?.synonyms.length).toBeGreaterThan(0);
		expect(select(registry, 'stop bots').status).not.toBe('selected');
	});

	it('never adopts through a lexicon word that is only part of a record phrase', () => {
		// "registration" (a sign-up word) is one word of mcp-authorization's "client registration".
		expect(select(registry, 'signup')).toMatchObject({ chosen: { id: 'passwordless-auth' } });
	});

	it('still answers an unknown request with nothing, in any script', () => {
		expect(scorePatterns('antigravity teleportation blockchain', registry.patterns)).toEqual([]);
		expect(scorePatterns('квантовая телепортация', registry.patterns)).toEqual([]);
		expect(select(registry, 'квантовая телепортация').status).toBe('unmatched');
	});

	it('keeps scoring the literal words when the resolver refuses the request', () => {
		const long = `rate limiting ${'x '.repeat(300)}`;
		expect(lexicalExpansion(long, registry.patterns).byTerm.size).toBe(0);
		expect(scorePatterns(long, registry.patterns)[0]?.pattern.id).toBe('rate-limiting');
	});

	it('keeps a canonical id a strict lookup', () => {
		expect(select(registry, 'rate-limiting')).toMatchObject({ status: 'selected', chosen: { id: 'rate-limiting' } });
		expect(scorePatterns('rate-limiting', registry.patterns)[0]?.pattern.id).toBe('rate-limiting');
	});
});
