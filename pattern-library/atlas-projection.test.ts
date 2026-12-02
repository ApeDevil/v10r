/**
 * The Atlas projection against the registry it draws: every record once, every authored relationship
 * once with its meaning intact, depth and isolation as the graph answers them. The counts are derived
 * from the registry here, never written down.
 */
import { describe, expect, it } from 'vitest';
import { atlasOf } from './atlas-projection.ts';
import { withVerification } from './evidence/attach.ts';
import projectionJson from './evidence/verification-projection.json';
import { graphOf } from './pattern-graph.ts';
import registryJson from './registry.json';
import { RELATIONSHIP_TYPES, type Registry } from './schema.ts';

const registry = withVerification(registryJson as unknown as Registry, projectionJson);
const graph = graphOf(registry);
const atlas = atlasOf(graph);

describe('the Atlas projection', () => {
	it('holds every record once, in registry order, filed where the registry files it', () => {
		expect(atlas.records.map((record) => record.id)).toEqual(registry.patterns.map((pattern) => pattern.id));
		for (const record of atlas.records) {
			const source = graph.byId.get(record.id);
			expect(record.category).toBe(source?.category);
			expect(record.group).toBe(registry.categories.find((category) => category.id === source?.category)?.group);
			expect(record.depth).toBe(graph.foundationDepth(record.id));
		}
		expect(atlas.groups.map((group) => group.id)).toEqual(registry.groups.map((group) => group.id));
		expect(atlas.groups.flatMap((group) => group.categories.map((category) => category.id))).toEqual(
			registry.categories.map((category) => category.id),
		);
	});

	it('holds every authored relationship once, with type, direction, level, condition and rationale', () => {
		const authored = registry.patterns.flatMap((pattern) =>
			RELATIONSHIP_TYPES.flatMap((type) => graph.edgesFrom(pattern.id, type)),
		);
		const own = atlas.relationships.filter((relationship) => relationship.inheritedFrom === undefined);
		expect(own).toEqual(authored);
		expect(authored.length).toBeGreaterThan(0);
		for (const relationship of own) {
			expect(relationship.why.length).toBeGreaterThan(0);
			expect(relationship.level !== undefined).toBe(relationship.type === 'composes');
			if (relationship.level === 'required') expect(relationship.when).toBeUndefined();
			else if (relationship.level) expect(relationship.when).toBeTruthy();
		}
	});

	it('names the generalization of every inherited relationship, and adds nothing else', () => {
		const inherited = atlas.relationships.filter((relationship) => relationship.inheritedFrom !== undefined);
		const expected = registry.patterns.flatMap((pattern) =>
			graph.effectiveEdges(pattern.id).filter((edge) => edge.inheritedFrom !== undefined),
		);
		expect(inherited).toEqual(expected);
		for (const relationship of inherited)
			expect(graph.generalizations(relationship.from)).toContain(relationship.inheritedFrom);
	});

	it('marks a record free-standing exactly when no relationship touches it', () => {
		for (const record of atlas.records) {
			const touching = atlas.relationships.some(
				(relationship) => relationship.from === record.id || relationship.to === record.id,
			);
			expect(record.freeStanding, record.id).toBe(!touching);
			if (record.freeStanding) expect(record.depth).toBe(0);
		}
		expect(atlas.records.some((record) => record.freeStanding)).toBe(true);
	});

	it('rests every record above what it stands on', () => {
		for (const relationship of atlas.relationships) {
			if (relationship.type === 'references') continue;
			const from = atlas.records.find((record) => record.id === relationship.from);
			const to = atlas.records.find((record) => record.id === relationship.to);
			expect(from?.depth, `${relationship.from} → ${relationship.to}`).toBeGreaterThan(to?.depth ?? 0);
		}
		expect(atlas.maxDepth).toBe(Math.max(...atlas.records.map((record) => record.depth)));
	});
});
