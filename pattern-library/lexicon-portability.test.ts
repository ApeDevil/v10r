import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { type Lexicon, lexiconProblems } from './lexicon.ts';
import { canonRegistryView, WORLD_CANON, WORLD_GATE_CONTEXT, WORLD_LEXICON } from './lexicon-portability.fixtures.ts';
import {
	compileLexicon,
	type LexicalResolution,
	type LexicalSpan,
	RESOLUTION_BOUNDS,
	resolveTerms,
} from './lexicon-resolver.ts';

const view = canonRegistryView(WORLD_CANON);
const index = compileLexicon(WORLD_LEXICON, view);

function read(request: string, contexts?: string[]): Extract<LexicalResolution, { spans: LexicalSpan[] }> {
	const result = resolveTerms(request, index, { contexts });
	if (result.status === 'refused') throw new Error(`refused: ${result.reason}`);
	return result;
}
const candidateIds = (span: LexicalSpan) => span.candidates.map((candidate) => candidate.target.id);
const withLabels = (labels: Lexicon['entries'][number]['labels'], at = 0): Lexicon => ({
	...WORLD_LEXICON,
	entries: WORLD_LEXICON.entries.map((entry, position) => (position === at ? { ...entry, labels } : entry)),
});

describe('a non-v10r vocabulary through its own adapter', () => {
	it('passes every integrity gate with the resolver and gates unchanged', () => {
		expect(lexiconProblems(WORLD_LEXICON, view, WORLD_GATE_CONTEXT)).toEqual([]);
	});

	it('knows only the canon: its keys are the identifiers, and v10r words find nothing', () => {
		expect([...index.identifiers].sort()).toEqual(WORLD_CANON.concepts.map((concept) => concept.key).sort());
		expect(read('rate limiting with a session cookie').status).toBe('unmatched');
	});

	it('the adapter is the only part a project writes: the fixture imports types from the lexicon alone', () => {
		const source = readFileSync(new URL('./lexicon-portability.fixtures.ts', import.meta.url), 'utf8');
		expect(source.match(/from '[^']+'/g)).toEqual(["from './lexicon.ts'"]);
	});
});

describe('resolution on the world vocabulary', () => {
	it('resolves English, German and Russian words for one concept to it', () => {
		for (const request of ['a quiet place', 'ein ruhiger Ort', 'тихое место']) {
			const result = read(request);
			expect(result.status, request).toBe('resolved');
			expect(result.targets).toEqual([{ kind: 'record', id: 'location' }]);
		}
	});

	it('matches a canonical key and a title exactly', () => {
		expect(read('universe').spans[0]).toMatchObject({ outcome: 'exact' });
		expect(read('Story setting').spans[0]).toMatchObject({ outcome: 'exact', written: 'Story setting' });
	});

	it('keeps world ambiguous in every language and names no answer', () => {
		for (const request of ['world', 'die Welt', 'мир']) {
			const result = read(request);
			expect(result.status, request).toBe('ambiguous');
			expect(result.targets).toEqual([]);
			const span = result.spans.find((entry) => entry.outcome === 'ambiguous');
			expect(span?.declaredAmbiguity).toBe(true);
			expect(candidateIds(span as LexicalSpan).sort()).toEqual(['planet', 'story-setting']);
		}
	});

	it('lets context order the senses of world but never resolve them', () => {
		expect(candidateIds(read('world', ['story']).spans[0])[0]).toBe('story-setting');
		expect(candidateIds(read('world', ['cosmos']).spans[0])[0]).toBe('planet');
		const mixed = read('the universe and its world');
		expect(mixed.status).toBe('ambiguous');
		expect(candidateIds(mixed.spans.find((span) => span.written === 'world') as LexicalSpan)[0]).toBe('planet');
		expect(read('world', ['not-a-scope']).spans[0].candidates.every((c) => c.contextSupport === 0)).toBe(true);
	});

	it('offers a relation as context, never as the concept', () => {
		const result = read('a multiverse with one landmark');
		expect(result.status).toBe('insufficient');
		expect(result.targets).toEqual([]);
		expect(result.spans.every((span) => span.outcome === 'contextual')).toBe(true);
		expect(read('territory').spans[0].candidates[0]).toMatchObject({
			kind: 'related',
			refers: { kind: 'record', id: 'region' },
		});
	});

	it('takes no target from a negated span', () => {
		const result = read('a story without the cosmos');
		expect(result.spans[0]).toMatchObject({ written: 'cosmos', negated: true });
		expect(result.targets).toEqual([]);
		expect(result.status).toBe('insufficient');
	});

	it('answers an unknown word with unmatched in any script, and a retired key with no identifier', () => {
		expect(read('dragon').status).toBe('unmatched');
		expect(read('дракон').status).toBe('unmatched');
		expect(
			read('old-world')
				.spans.flatMap((span) => span.candidates)
				.some((c) => c.kind === 'identifier'),
		).toBe(false);
	});

	it('carries the written span, offsets, form, steps and the matched label', () => {
		const request = 'Wo liegt der Ort?';
		const span = read(request).spans[0];
		expect(request.slice(span.start, span.end)).toBe('Ort');
		expect(span).toMatchObject({ form: 'ort', outcome: 'resolved', steps: ['lowercase'] });
		expect(span.candidates[0]).toMatchObject({ label: 'Ort', kind: 'equivalent', lang: 'de', origin: 'le-1' });
	});

	it('refuses input over the bounds and answers the same whatever the entry order', () => {
		expect(resolveTerms('place '.repeat(RESOLUTION_BOUNDS.maxTokens + 1), index)).toMatchObject({
			status: 'refused',
			reason: 'too-many-tokens',
		});
		const reversed = compileLexicon(
			{ ...WORLD_LEXICON, entries: [...WORLD_LEXICON.entries].reverse() },
			canonRegistryView({ ...WORLD_CANON, concepts: [...WORLD_CANON.concepts].reverse() }),
		);
		for (const request of ['world', 'a quiet place', 'die Welt im Weltall', 'territory'])
			expect(resolveTerms(request, reversed)).toEqual(resolveTerms(request, index));
	});
});

describe('the gates refuse a broken world vocabulary', () => {
	const problems = (lexicon: Lexicon) => lexiconProblems(lexicon, view, WORLD_GATE_CONTEXT);

	it('a retired or title-named target', () => {
		const retired = {
			...WORLD_LEXICON,
			entries: [{ ...WORLD_LEXICON.entries[0], target: { kind: 'record' as const, id: 'old-world' } }],
		};
		expect(problems(retired).join('\n')).toContain('no current record has id "old-world"');
		const titled = {
			...WORLD_LEXICON,
			entries: [{ ...WORLD_LEXICON.entries[0], target: { kind: 'record' as const, id: 'Story setting' } }],
		};
		expect(problems(titled).join('\n')).toContain('use its id "story-setting"');
	});

	it('a relation or a declared ambiguity that names a retired key', () => {
		const location = WORLD_LEXICON.entries.findIndex((entry) => entry.target.id === 'location');
		const relation = withLabels(
			WORLD_LEXICON.entries[location].labels.map((label) =>
				label.refers ? { ...label, refers: { kind: 'record' as const, id: 'old-world' } } : label,
			),
			location,
		);
		expect(problems(relation).join('\n')).toContain('dangling reference, no current record has id "old-world"');
		const ambiguity = {
			...WORLD_LEXICON,
			ambiguities: WORLD_LEXICON.ambiguities.map((entry) => ({
				...entry,
				targets: [...entry.targets, { kind: 'record' as const, id: 'old-world' }],
			})),
		};
		expect(problems(ambiguity).join('\n')).toContain('dangling target, no current record has id "old-world"');
	});

	it('an undeclared ambiguity', () => {
		expect(problems({ ...WORLD_LEXICON, ambiguities: [] }).join('\n')).toContain('declare the ambiguity');
	});

	it('a label that aliases another concept key', () => {
		const aliasing = withLabels([
			...WORLD_LEXICON.entries[0].labels,
			{ text: 'planet', lang: 'en', kind: 'equivalent' },
		]);
		expect(problems(aliasing).join('\n')).toContain('ids are never aliased');
	});

	it('a retired term and a broken term lock', () => {
		const location = WORLD_LEXICON.entries.findIndex((entry) => entry.target.id === 'location');
		const retired = withLabels(
			[...WORLD_LEXICON.entries[location].labels, { text: 'realm', lang: 'en', kind: 'hidden' }],
			location,
		);
		expect(problems(retired).join('\n')).toContain('retired term');
		const unlocked = withLabels(
			WORLD_LEXICON.entries[location].labels.map((label) =>
				label.text === 'Ort' ? { ...label, text: 'Stelle' } : label,
			),
			location,
		);
		expect(problems(unlocked).join('\n')).toContain('locked translation "Ort"');
	});
});
