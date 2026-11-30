/**
 * The Neo4j vocabulary: every label and relationship type the application writes, which graph
 * owns it, how a node is identified and how it is scoped, and the constraints and indexes that
 * enforce that. One authority for setup (`scripts/db/setup-neo4j.ts`, the demo reseed), for the
 * label-scoped demo reads, for the reconciliation scope and for the docs (`docs/stack/data/neo4j.md`);
 * `schema.gate.test.ts` fails when Cypher in the codebase uses a name this file does not declare,
 * when a declared retrieval relationship has no reader, or when the docs table drifts.
 *
 * Two graphs share one instance and never meet: the per-owner `retrieval` graph (derived from
 * `retrieval.document` rows, scoped by `ownerId`) and the public `demo` graph (the Tech Stack
 * showcase, read only through its labels). A name means one thing across both.
 *
 * Dependency-free (no `#lib`, no `$app`) so the Bun setup script imports it by relative path.
 */

export type GraphName = 'retrieval' | 'demo';

export interface GraphLabel {
	readonly label: string;
	readonly graph: GraphName;
	/** The properties that identify one node, and the name of the constraint that holds them unique. */
	readonly identity: readonly string[];
	readonly constraint: string;
	/** The tenant-scoping property, or null for the public demo graph. */
	readonly owner: 'ownerId' | null;
	readonly meaning: string;
}

export interface GraphRelationship {
	readonly type: string;
	readonly graph: GraphName;
	readonly from: string;
	readonly to: string;
	readonly meaning: string;
}

export const GRAPH_LABELS = [
	{
		label: 'Chunk',
		graph: 'retrieval',
		identity: ['pgId'],
		constraint: 'chunk_pgid_unique',
		owner: 'ownerId',
		meaning: 'A retrieval.chunk row mirrored for traversal; `documentId` names its document',
	},
	{
		label: 'Entity',
		graph: 'retrieval',
		identity: ['name', 'ownerId'],
		constraint: 'entity_name_owner_unique',
		owner: 'ownerId',
		meaning: 'An extracted entity, per owner, with per-document contributions',
	},
	{
		label: 'Layer',
		graph: 'demo',
		identity: ['name'],
		constraint: 'layer_name_unique',
		owner: null,
		meaning: 'A stack layer',
	},
	{
		label: 'Technology',
		graph: 'demo',
		identity: ['name'],
		constraint: 'technology_name_unique',
		owner: null,
		meaning: 'A technology in the stack',
	},
	{
		label: 'Concept',
		graph: 'demo',
		identity: ['name'],
		constraint: 'concept_name_unique',
		owner: null,
		meaning: 'A concept a technology implements',
	},
	{
		label: 'Showcase',
		graph: 'demo',
		identity: ['name'],
		constraint: 'showcase_name_unique',
		owner: null,
		meaning: 'A showcase page',
	},
] as const satisfies readonly GraphLabel[];

export const GRAPH_RELATIONSHIPS = [
	{
		type: 'MENTIONS',
		graph: 'retrieval',
		from: 'Chunk',
		to: 'Entity',
		meaning: 'The chunk mentions the entity (seeds tier-3 expansion)',
	},
	{
		type: 'RELATED_TO',
		graph: 'retrieval',
		from: 'Entity',
		to: 'Entity',
		meaning: 'An extracted relationship; identity includes its `type` property',
	},
	{ type: 'BELONGS_TO', graph: 'demo', from: 'Technology', to: 'Layer', meaning: 'Placement in a layer' },
	{ type: 'DEPENDS_ON', graph: 'demo', from: 'Technology', to: 'Technology', meaning: 'Runtime dependency' },
	{ type: 'IMPLEMENTS', graph: 'demo', from: 'Technology', to: 'Concept', meaning: 'Realizes a concept' },
	{
		type: 'INTEGRATES_WITH',
		graph: 'demo',
		from: 'Technology',
		to: 'Technology',
		meaning: 'Works alongside',
	},
	{ type: 'DEMONSTRATES', graph: 'demo', from: 'Showcase', to: 'Technology', meaning: 'A page shows it' },
	{ type: 'REQUIRES', graph: 'demo', from: 'Concept', to: 'Concept', meaning: 'Conceptual prerequisite' },
] as const satisfies readonly GraphRelationship[];

export type GraphLabelName = (typeof GRAPH_LABELS)[number]['label'];
export type GraphRelationshipType = (typeof GRAPH_RELATIONSHIPS)[number]['type'];

/** Labels of one graph. The demo reads are scoped to exactly these. */
export function graphLabels(graph: GraphName): string[] {
	return GRAPH_LABELS.filter((l) => l.graph === graph).map((l) => l.label);
}

/** Uniqueness constraints derived from each label's identity. */
function identityConstraints(graph: GraphName): string[] {
	return GRAPH_LABELS.filter((l) => l.graph === graph).map((l) => {
		const v = l.label[0].toLowerCase();
		const props = l.identity.map((p) => `${v}.${p}`);
		const target = props.length === 1 ? props[0] : `(${props.join(', ')})`;
		return `CREATE CONSTRAINT ${l.constraint} IF NOT EXISTS FOR (${v}:${l.label}) REQUIRE ${target} IS UNIQUE`;
	});
}

/**
 * The idempotent setup statements per graph. Only lookups some query performs get an index:
 * the owner scope, a chunk's document, and the demo category filter.
 */
export const GRAPH_SCHEMA_STATEMENTS: Readonly<Record<GraphName, readonly string[]>> = {
	retrieval: [
		...identityConstraints('retrieval'),
		'CREATE INDEX entity_owner IF NOT EXISTS FOR (e:Entity) ON (e.ownerId)',
		'CREATE INDEX chunk_document IF NOT EXISTS FOR (c:Chunk) ON (c.documentId)',
		'CREATE INDEX chunk_owner IF NOT EXISTS FOR (c:Chunk) ON (c.ownerId)',
	],
	demo: [
		...identityConstraints('demo'),
		'CREATE CONSTRAINT technology_category_exists IF NOT EXISTS FOR (t:Technology) REQUIRE t.category IS NOT NULL',
		'CREATE CONSTRAINT layer_order_exists IF NOT EXISTS FOR (l:Layer) REQUIRE l.order IS NOT NULL',
		'CREATE CONSTRAINT showcase_path_exists IF NOT EXISTS FOR (s:Showcase) REQUIRE s.path IS NOT NULL',
		'CREATE INDEX technology_category IF NOT EXISTS FOR (t:Technology) ON (t.category)',
	],
};

/**
 * Names an older build wrote that this vocabulary no longer declares. Setup never recreates
 * them; removing the live remnants is a separately authorized graph operation (release
 * checklist), never a side effect of a deploy.
 */
export const RETIRED_GRAPH_NAMES = {
	labels: ['Resource'],
	relationships: ['HAS_CHILD', 'NEXT_CHUNK', 'PART_OF'],
	schema: ['entity_search', 'entity_type', 'resource_id'],
} as const;
