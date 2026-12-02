/**
 * The advisory overlap report (POE Slice 7) against a synthetic registry: each rule fires on the
 * fixture built for it and on nothing else, the report is deterministic, and it is never a gate
 * (the committed registry's candidates are counted, not required to be zero).
 */
import { describe, expect, it } from 'vitest';
import { closestPair, OVERLAP_RULES, overlapCandidates, overlapReport } from './overlap-report.ts';
import registryJson from './registry.json';
import type { PatternRecord, Registry } from './schema.ts';

const ref = (id: string) => ({ id, why: `fixture: ${id}` });
function record(id: string, spec: Partial<Record<string, unknown>> = {}): PatternRecord {
	return {
		id,
		kind: 'pattern',
		title: id,
		summary: `${id}zz ${id}qq`,
		category: 'c',
		when_to_use: `only when ${id} itself applies`,
		capabilities: [],
		needs: [],
		builds_on: [],
		composes: [],
		specializes: null,
		references: [],
		invariants: [],
		code: [{ path: `src/${id}.ts` }],
		alternatives: [],
		...spec,
	} as unknown as PatternRecord;
}
const registryOf = (patterns: PatternRecord[]) => ({ assumptions: [], patterns }) as unknown as Registry;
const rulesFor = (patterns: PatternRecord[]) => overlapCandidates(registryOf(patterns));

describe('each rule fires on its fixture', () => {
	it('capability collision, and only across records', () => {
		const found = rulesFor([
			record('a', { capabilities: ['token rotation'], builds_on: [ref('b')] }),
			record('b', { capabilities: ['Token rotations'] }),
		]);
		expect(found.filter((c) => c.rule === 'capability-collision')).toEqual([
			{ rule: 'capability-collision', records: ['a', 'b'], facts: '"token rotation"' },
		]);
	});

	it('near duplicate by title and summary', () => {
		const text = { title: 'Session cookie rotation', summary: 'Rotates the session cookie on privilege change' };
		const found = rulesFor([record('a', text), record('b', text)]);
		expect(found.find((c) => c.rule === 'near-duplicate')?.records).toEqual(['a', 'b']);
	});

	it('shared code, generic capability, isolation and over-specialization', () => {
		const found = rulesFor([
			record('a', { code: [{ path: 'src/shared.ts' }] }),
			record('b', { code: [{ path: 'src/shared.ts' }], capabilities: ['API'] }),
			record('p', { builds_on: [ref('a')] }),
			record('s', { specializes: ref('p'), code: [{ path: 'src/p.ts' }] }),
		]);
		const rules = found.map((c) => `${c.rule}:${c.records.join('+')}`);
		expect(rules).toContain('shared-code:a+b');
		expect(rules).toContain('generic-capability:b');
		expect(rules).toContain('unexplained-isolation:b');
		expect(rules).toContain('over-specialized:s+p');
		expect(rules).not.toContain('unexplained-isolation:a'); // a has an edge (p builds on it)
	});

	it('combined responsibilities, repeated constituents, inconsistent applicability', () => {
		const parts = ['x', 'y', 'z'].map((id) => ({ ...ref(id), level: 'required' }));
		const when = 'when a supplier sends spreadsheets every month';
		const found = rulesFor([
			record('wide', {
				capabilities: ['alpha one', 'beta two', 'gamma three', 'delta four', 'epsilon five', 'zeta six'],
			}),
			record('w1', { composes: parts, when_to_use: when }),
			record('w2', { composes: parts, when_to_use: when, category: 'other' }),
			record('x'),
			record('y'),
			record('z'),
		]);
		const rules = found.map((c) => `${c.rule}:${c.records.join('+')}`);
		expect(rules).toContain('combined-responsibilities:wide');
		expect(rules).toContain('repeated-constituents:w1+w2');
		expect(rules).toContain('inconsistent-applicability:w1+w2');
	});
});

describe('negative controls', () => {
	it('distinct, connected records give no candidates', () => {
		expect(rulesFor([record('a', { builds_on: [ref('b')] }), record('b')])).toEqual([]);
	});

	it('isolation alone is allowed: a record with no relationship and nothing shared is not a candidate', () => {
		expect(rulesFor([record('alone')])).toEqual([]);
	});
});

describe('on the committed registry', () => {
	const registry = registryJson as unknown as Registry;
	it('is deterministic, names a known rule for every candidate, and reports the closest pair', () => {
		const first = overlapReport(registry);
		expect(overlapReport(registry)).toBe(first);
		for (const candidate of overlapCandidates(registry)) expect(Object.keys(OVERLAP_RULES)).toContain(candidate.rule);
		expect(closestPair(registry)?.similarity).toBeGreaterThan(0);
		expect(first).toContain('Review candidates only');
	});
});
