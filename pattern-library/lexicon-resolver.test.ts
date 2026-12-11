import { describe, expect, it } from 'vitest';
import lexiconJson from './lexicon.json';
import type { Lexicon } from './lexicon.ts';
import { FIXTURE_LEXICON, FIXTURE_REGISTRY, RESOLUTION_CASES } from './lexicon-resolver.fixtures.ts';
import {
	compileLexicon,
	type LexicalResolution,
	type LexicalSpan,
	RESOLUTION_BOUNDS,
	resolveTerms,
} from './lexicon-resolver.ts';
import manifestJson from './reconciliation/manifest.json';
import registryJson from './registry.json';
import type { Registry } from './schema.ts';

const registry = registryJson as unknown as Registry;
const shipped = compileLexicon(lexiconJson as Lexicon, registry);
const fixture = compileLexicon(FIXTURE_LEXICON, FIXTURE_REGISTRY);

function spansOf(result: LexicalResolution): LexicalSpan[] {
	if (result.status === 'refused') throw new Error(`refused: ${result.reason}`);
	return result.spans;
}
const first = (span: LexicalSpan) => `${span.candidates[0].target.kind}:${span.candidates[0].target.id}`;

describe('resolution fixtures', () => {
	for (const fixtureCase of RESOLUTION_CASES)
		it(fixtureCase.name, () => {
			const result = resolveTerms(fixtureCase.request, fixture, { contexts: fixtureCase.contexts });
			expect(result.status).toBe(fixtureCase.status);
			const spans = spansOf(result);
			expect(spans.map((span) => [span.written, span.outcome])).toEqual(
				fixtureCase.spans.map((span) => [span.written, span.outcome]),
			);
			fixtureCase.spans.forEach((expected, position) => {
				if (expected.negated !== undefined) expect(spans[position].negated).toBe(expected.negated);
				if (expected.first) expect(first(spans[position])).toBe(expected.first);
			});
		});
});

describe('outcomes keep discovery evidence apart from identity', () => {
	it('lists every target of an ambiguity and names none as the answer', () => {
		const result = resolveTerms('rotate the token', fixture);
		if (result.status === 'refused') throw new Error('refused');
		expect(result.targets).toEqual([]);
		expect(result.spans[0].declaredAmbiguity).toBe(true);
		expect(result.spans[0].candidates.map((candidate) => candidate.target.id).sort()).toEqual([
			'access-token',
			'delivery-token',
		]);
	});

	it('never turns a relation into a target', () => {
		const result = resolveTerms('authentication and event push', fixture);
		if (result.status === 'refused') throw new Error('refused');
		expect(result.status).toBe('insufficient');
		expect(result.targets).toEqual([]);
		expect(result.spans.every((span) => span.outcome === 'contextual')).toBe(true);
	});

	it('targets only positive exact and resolved spans', () => {
		const result = resolveTerms('jwt without callback url', fixture);
		if (result.status === 'refused') throw new Error('refused');
		expect(result.targets).toEqual([{ kind: 'record', id: 'access-token' }]);
	});

	it('carries the written span, its form, its offsets and the matched label as provenance', () => {
		const request = 'Rückrufe? Nein: ein Rückruf.';
		const span = spansOf(resolveTerms(request, fixture))[0];
		expect(span).toMatchObject({ written: 'Rückruf', form: 'ruckruf', steps: ['lowercase', 'fold-marks'] });
		expect(request.slice(span.start, span.end)).toBe(span.written);
		expect(span.candidates[0]).toEqual({
			target: { kind: 'record', id: 'webhook-delivery' },
			label: 'Rückruf',
			kind: 'equivalent',
			lang: 'de',
			origin: 'le-1',
			contextSupport: 1,
		});
	});

	it('reports the suffix fold it relied on', () => {
		expect(spansOf(resolveTerms('login sessions', fixture))[0].steps).toContain('english-suffix-fold');
	});
});

describe('the shipped lexicon', () => {
	it('resolves English, German and Russian labels to the same record', () => {
		for (const request of ['throttle the API', 'Ratenbegrenzung für die API', 'ограничение скорости API']) {
			const result = resolveTerms(request, shipped);
			expect(result.status, request).toBe('resolved');
			if (result.status !== 'refused') expect(result.targets).toEqual([{ kind: 'record', id: 'rate-limiting' }]);
		}
	});

	it('keeps the declared object-storage ambiguity open', () => {
		const result = resolveTerms('we need object storage', shipped);
		expect(result.status).toBe('ambiguous');
		const span = spansOf(result)[0];
		expect(span.declaredAmbiguity).toBe(true);
		expect(span.candidates.map((candidate) => candidate.target.kind).sort()).toEqual(['capability', 'need']);
	});

	it('matches a current id exactly and never aliases a former one', () => {
		expect(spansOf(resolveTerms('rate-limiting', shipped))[0]).toMatchObject({ outcome: 'exact', steps: [] });
		const current = new Set(registry.patterns.map((pattern) => pattern.id));
		const formerIds = (manifestJson as { entries: { previousId: string }[] }).entries
			.map((entry) => entry.previousId)
			.filter((id) => !current.has(id));
		expect(formerIds.length).toBeGreaterThan(0);
		for (const id of formerIds) {
			const result = resolveTerms(id, shipped);
			if (result.status === 'refused') throw new Error('refused');
			expect(result.spans.some((span) => span.candidates.some((candidate) => candidate.kind === 'identifier'))).toBe(
				false,
			);
		}
	});

	it('every target it names is current in the registry', () => {
		const ids = new Set(registry.patterns.map((pattern) => pattern.id));
		for (const [, labels] of shipped.phrases)
			for (const label of labels) if (label.target.kind === 'record') expect(ids.has(label.target.id)).toBe(true);
	});
});

describe('bounds', () => {
	it('refuses input over the character bound before any work', () => {
		expect(resolveTerms('a'.repeat(RESOLUTION_BOUNDS.maxInputChars + 1), shipped)).toEqual({
			status: 'refused',
			reason: 'too-many-characters',
			limit: RESOLUTION_BOUNDS.maxInputChars,
		});
	});

	it('refuses input over the token bound', () => {
		expect(resolveTerms('a '.repeat(RESOLUTION_BOUNDS.maxTokens + 1), shipped)).toMatchObject({
			status: 'refused',
			reason: 'too-many-tokens',
		});
	});

	it('refuses anything that is not text', () => {
		for (const value of [undefined, null, 42, ['token'], { toString: () => 'token' }])
			expect(resolveTerms(value, shipped)).toMatchObject({ status: 'refused', reason: 'not-text' });
	});

	it('caps spans and reports what it left out', () => {
		const result = resolveTerms(Array.from({ length: 40 }, () => 'jwt').join(' '), fixture);
		if (result.status === 'refused') throw new Error('refused');
		expect(result.spans).toHaveLength(RESOLUTION_BOUNDS.maxSpans);
		expect(result.omittedSpans).toBe(8);
	});

	it('caps candidates per span and reports what it left out', () => {
		const crowded: Lexicon = {
			...FIXTURE_LEXICON,
			entries: Array.from({ length: 12 }, (_, at) => ({
				target: { kind: 'record' as const, id: `crowd-${at}` },
				context: 'storage',
				status: 'reviewed' as const,
				provenance: 'le-1' as const,
				labels: [{ text: 'crowd', lang: 'en' as const, kind: 'related' as const }],
			})),
			ambiguities: [],
		};
		const view = {
			categories: FIXTURE_REGISTRY.categories,
			patterns: crowded.entries.map((entry) => ({
				id: entry.target.id,
				title: entry.target.id,
				category: 'storage',
				capabilities: [],
			})),
		};
		const span = spansOf(resolveTerms('crowd', compileLexicon(crowded, view)))[0];
		expect(span.candidates).toHaveLength(RESOLUTION_BOUNDS.maxCandidatesPerSpan);
		expect(span.omittedCandidates).toBe(2);
	});

	it('stays fast and small on adversarial input at the bounds', () => {
		const inputs = [
			'token '.repeat(RESOLUTION_BOUNDS.maxTokens).trim(),
			'-'.repeat(RESOLUTION_BOUNDS.maxInputChars),
			`${'ß'.repeat(60)} ${'́'.repeat(400)}`,
			Array.from({ length: 64 }, (_, at) => (at % 2 ? 'rate' : 'limiting')).join('-'),
			'((((((((((((((((((((((((((((((((((((((((((((((((((((((((((((((((',
		];
		for (const input of inputs) {
			const started = performance.now();
			const result = resolveTerms(input, shipped);
			expect(performance.now() - started).toBeLessThan(50);
			expect(JSON.stringify(result).length).toBeLessThan(64_000);
		}
	});
});

describe('determinism', () => {
	it('gives the same answer twice and whatever the entry order', () => {
		const shuffled = compileLexicon(
			{ ...(lexiconJson as Lexicon), entries: [...(lexiconJson as Lexicon).entries].reverse() },
			{ ...registry, patterns: [...registry.patterns].reverse() },
		);
		for (const request of [
			'object storage and throttling without retries',
			'Anmeldung, вход, sign in',
			...RESOLUTION_CASES.map((fixtureCase) => fixtureCase.request),
		]) {
			const once = JSON.stringify(resolveTerms(request, shipped));
			expect(JSON.stringify(resolveTerms(request, shipped))).toBe(once);
			expect(JSON.stringify(resolveTerms(request, shuffled))).toBe(once);
		}
	});
});
