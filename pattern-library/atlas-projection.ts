/**
 * The Atlas projection: the whole registry as one drawable value (`/ontology`, the Ontology Atlas).
 * Every record once, with where it is filed and what the graph says about it; every relationship
 * once, with its type, direction, level, condition, rationale and provenance. Each Atlas
 * perspective (Strata, Wheel, Plate, Constellation, Anatomy) lays out THIS value, so the five cannot
 * disagree about a record or a relationship.
 *
 * It holds meaning and no geometry: coordinates are a layout's business (`src/lib/ontology/`). And it
 * asks `PatternGraph` for everything it reports about relationships; nothing here follows one.
 *
 * Framework-free and filesystem-free.
 */
import type { PatternGraph } from './pattern-graph.ts';
import { registryDigest } from './registry-digest.ts';
import {
	type ConstituentLevel,
	type EntityKind,
	maturityOf,
	type PatternMaturity,
	type PatternTier,
	RELATIONSHIP_TYPES,
	type RelationshipType,
} from './schema.ts';

export interface AtlasRecord {
	id: string;
	title: string;
	kind: EntityKind;
	tier: PatternTier;
	category: string;
	group: string;
	/** Derived from evidence (the verification projection). */
	maturity: PatternMaturity | 'unassessed';
	/** Layers of other records it rests on (`PatternGraph.foundationDepth`). */
	depth: number;
	/** Authored relationships arriving at it, of any type. */
	incoming: number;
	/** Authored relationships leaving it, of any type. */
	outgoing: number;
	/** In no relationship at all: none authored on it, none arriving, none inherited. */
	freeStanding: boolean;
}

/** One relationship, from the record that holds it to the record it names. */
export interface AtlasRelationship {
	type: RelationshipType;
	from: string;
	to: string;
	why: string;
	/** Composition only. */
	level?: ConstituentLevel;
	/** The governing condition of a conditional or optional constituent. */
	when?: string;
	/** The generalization that authored it, when `from` holds it by inheritance. */
	inheritedFrom?: string;
}

export interface AtlasGroup {
	id: string;
	title: string;
	categories: { id: string; title: string }[];
}

export interface AtlasProjection {
	/** Content identity of the registry drawn (see `registry-digest.ts`). */
	registryDigest: string;
	/** The taxonomy in registry order: navigation, never a relationship. */
	groups: AtlasGroup[];
	/** Every record, in registry order. */
	records: AtlasRecord[];
	/** Every authored relationship, then every inherited one, in registry order of the holder. */
	relationships: AtlasRelationship[];
	/** The deepest foundation depth of any record. */
	maxDepth: number;
}

export function atlasOf(graph: PatternGraph): AtlasProjection {
	const registry = graph.registry;
	const groupOf = new Map(registry.categories.map((category) => [category.id, category.group]));
	const relationships: AtlasRelationship[] = [];
	for (const record of registry.patterns) {
		for (const type of RELATIONSHIP_TYPES) relationships.push(...graph.edgesFrom(record.id, type));
	}
	for (const record of registry.patterns) {
		relationships.push(...graph.effectiveEdges(record.id).filter((edge) => edge.inheritedFrom !== undefined));
	}
	const touched = new Set(relationships.flatMap((relationship) => [relationship.from, relationship.to]));
	const records = registry.patterns.map((record) => ({
		id: record.id,
		title: record.title,
		kind: record.kind,
		tier: record.tier,
		category: record.category,
		group: groupOf.get(record.category) ?? '',
		maturity: maturityOf(registry, record.id),
		depth: graph.foundationDepth(record.id),
		incoming: graph.edgesTo(record.id).length,
		outgoing: graph.edgesFrom(record.id).length,
		freeStanding: !touched.has(record.id),
	}));
	return {
		registryDigest: registryDigest(registry),
		groups: registry.groups.map((group) => ({
			id: group.id,
			title: group.title,
			categories: registry.categories
				.filter((category) => category.group === group.id)
				.map((category) => ({ id: category.id, title: category.title })),
		})),
		records,
		relationships,
		maxDepth: Math.max(0, ...records.map((record) => record.depth)),
	};
}
