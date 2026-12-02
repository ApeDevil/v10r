/**
 * Authored, inherited and effective relationships in the explorer perspectives (POE Slice 7).
 * A perspective shows what adopting a record OBLIGES — its own relationships plus those inherited
 * from its generalization — and names the generalization of each inherited one. Synthetic registry:
 *
 *   G  builds_on F; composes C (required), O (optional, when), X (required)
 *   S  specializes G; builds_on F2; composes X (required, its own: overrides the inherited one)
 *   C, O  both compose N (a shared nested constituent)
 */
import { describe, expect, it } from 'vitest';
import { compositionOf, dependenciesOf } from './explorer-perspectives.ts';
import { patternGraph } from './pattern-graph.ts';
import type { PatternRecord, Registry } from './schema.ts';

const ref = (id: string) => ({ id, why: `fixture: ${id}` });
function record(
	id: string,
	spec: { builds_on?: string[]; composes?: [string, string, string?][]; specializes?: string } = {},
): PatternRecord {
	return {
		id,
		kind: 'pattern',
		category: 'c',
		needs: [],
		builds_on: (spec.builds_on ?? []).map(ref),
		composes: (spec.composes ?? []).map(([to, level, when]) => ({ ...ref(to), level, ...(when ? { when } : {}) })),
		specializes: spec.specializes ? ref(spec.specializes) : null,
		references: [],
		invariants: [],
		code: [],
		alternatives: [],
	} as unknown as PatternRecord;
}

const patterns = [
	record('F'),
	record('F2'),
	record('N'),
	record('C', { composes: [['N', 'required']] }),
	record('O', { composes: [['N', 'required']] }),
	record('X'),
	record('G', {
		builds_on: ['F'],
		composes: [
			['C', 'required'],
			['O', 'optional', 'the target wants O'],
			['X', 'required'],
		],
	}),
	record('S', { specializes: 'G', builds_on: ['F2'], composes: [['X', 'required']] }),
];
const graph = patternGraph({ assumptions: [], patterns } as unknown as Registry);
const byId = new Map(patterns.map((entry) => [entry.id, entry]));
const of = (id: string) => byId.get(id) as PatternRecord;

describe('effective relationships with provenance', () => {
	it('inherited foundations are shown, named by the generalization that authored them', () => {
		expect(dependenciesOf(graph, of('S')).foundations).toEqual([{ id: 'F2' }, { id: 'F', inheritedFrom: 'G' }]);
		expect(dependenciesOf(graph, of('G')).foundations).toEqual([{ id: 'F' }]);
	});

	it('inherited constituents are shown with their level and condition; an own edge overrides the inherited one', () => {
		const { constituents } = compositionOf(graph, of('S'));
		const node = (id: string) => constituents.find((entry) => entry.id === id);
		expect(node('X')?.partOf).toEqual([{ id: 'S', level: 'required' }]);
		expect(node('C')?.partOf).toEqual([{ id: 'S', level: 'required', inheritedFrom: 'G' }]);
		expect(node('O')?.partOf).toEqual([{ id: 'S', level: 'optional', when: 'the target wants O', inheritedFrom: 'G' }]);
	});

	it('a shared nested constituent appears once, with every whole it is part of', () => {
		const { constituents } = compositionOf(graph, of('S'));
		const nested = constituents.filter((entry) => entry.id === 'N');
		expect(nested).toHaveLength(1);
		expect(nested[0]?.depth).toBe(2);
		expect(nested[0]?.partOf.map((entry) => entry.id)).toEqual(['C', 'O']);
		expect(constituents.map((entry) => entry.id).sort()).toEqual(['C', 'N', 'O', 'X']);
	});

	it('the inverse is effective too: a specialization that inherits a constituent is a whole of it', () => {
		expect(compositionOf(graph, of('C')).partOf).toEqual([
			{ id: 'G', level: 'required' },
			{ id: 'S', level: 'required', inheritedFrom: 'G' },
		]);
		// X is composed by both, each on its own authority: no inherited entry for S.
		expect(compositionOf(graph, of('X')).partOf).toEqual([
			{ id: 'G', level: 'required' },
			{ id: 'S', level: 'required' },
		]);
	});

	it('the authored inverse stays available and differs exactly by the inherited edges', () => {
		expect(graph.edgesTo('C', 'composes').map((edge) => edge.from)).toEqual(['G']);
		expect(graph.effectiveEdgesTo('C', 'composes').map((edge) => edge.from)).toEqual(['G', 'S']);
	});

	it('sharedWith names wholes outside the tree, effectively', () => {
		const { constituents } = compositionOf(graph, of('C'));
		expect(constituents.find((entry) => entry.id === 'N')?.sharedWith).toEqual(['O']);
	});
});
