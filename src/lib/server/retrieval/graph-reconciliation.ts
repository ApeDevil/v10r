/**
 * Retrieval graph reconciliation — the plan, computed from two inventories and nothing else:
 * Postgres's documents (the authority: metadata only) and what Neo4j holds per document (counts
 * only). Pure: no database, no Neo4j, no clock. `scripts/db/neo4j-reconcile.ts` gathers the
 * inventories read-only, prints this plan as a dry run, and applies it only against the digest a
 * human reviewed. Procedure: `docs/blueprint/architecture/pattern-ontology-engineering/neo4j-reconciliation.md`.
 *
 * Scope: retrieval nodes only (`:Chunk`, `:Entity` carrying `ownerId`). The catalog and demo
 * graphs (`:Resource`, `:Technology`, `:Showcase`, `:Layer`, `:Concept`) are never read or touched.
 *
 * Safety model. Neo4j is inventoried FIRST, Postgres second. A document's Postgres row is
 * committed before any of its graph data is written, so a footprint whose document is not live in
 * the later Postgres read can never become live: retirement is terminal and document ids are never
 * reused. Removing such a footprint is therefore safe while the application keeps running, and
 * every destructive statement re-checks its own condition when it executes. What concurrency CAN
 * change is the verification: the apply step re-inventories both stores in the same order and
 * reports what it finds per category. The digest binds the reviewed plan; it does not make the
 * two stores one atomic snapshot.
 */
import { GRAPH_WRITE_SETTLE_MS } from '../retrieval-shared/graph-write-config';

/** One Postgres document, metadata only (no title, no content). */
export interface PostgresDocument {
	id: string;
	ownerId: string;
	source: string;
	live: boolean;
	status: string;
	/** NULL: a legacy row, or a schema before M1 — unknown, treated as possibly mirrored. */
	graphMirror: string | null;
	/** A graph write that may still land (its lease plus the settle margin). NULL: pre-M1, unknown. */
	writeLeased: boolean | null;
	totalTokens: number;
}

/** What Neo4j holds for one (owner, document) pair. */
export interface GraphDocumentFootprint {
	ownerId: string;
	documentId: string;
	chunks: number;
	/** Entities listing this document in `sourceDocumentIds`. */
	entities: number;
	/** `RELATED_TO` edges listing this document in `sourceDocumentIds`. */
	relationships: number;
}

/** Facts recorded before provenance existed: they cannot be attributed to any document. */
export interface LegacyFootprint {
	ownerId: string;
	/** Entities without `sourceDocumentIds`. */
	entities: number;
	/** …of which no chunk mentions now: removed by rule 4 of every document removal. */
	unmentionedEntities: number;
	/** `RELATED_TO` edges without `sourceDocumentIds`. */
	relationships: number;
}

/** Facts whose recorded provenance does not have the shape the application writes. */
export interface MalformedFootprint {
	ownerId: string;
	/** Entities whose contribution lists differ in length. */
	entities: number;
	/** Relationships whose `sourceDocumentIds` and `sourceWeights` differ in length. */
	relationships: number;
	/** Relationships between entities of two different owners. */
	crossOwnerRelationships: number;
	/** Chunks without a `documentId`. */
	chunksWithoutDocument: number;
}

/** What one apply run is bound to, beyond the inventories. */
export interface ReconciliationScope {
	neo4jDatabase: string;
	/** SHA-256 of the Neo4j host (the URL itself is not printed). */
	neo4jHostDigest: string;
	postgres: 'prod' | 'rehearsal';
	/**
	 * The Postgres schema the inventory read (`detectInventorySchema`). Before M1 there is no
	 * mirror state and no write lease: every document's graph state is unknown, the plan is an
	 * inventory only, and `--apply` refuses it.
	 */
	schema: InventorySchema;
	/** The corpora whose documents may hold graph data (`GRAPH_CORPORA`). */
	graphCorpora: readonly string[];
	/** Also delete every fact without provenance, for the owners that have any. */
	purgeLegacy: boolean;
}

/** `m1`: the Stage 8A columns exist. `pre-m1`: production before migration M1. */
export type InventorySchema = 'pre-m1' | 'm1';

export type RemovalReason = 'retired_or_absent' | 'ineligible';

export interface ReconciliationPlan {
	scope: ReconciliationScope;
	/** Graph data no live, eligible document of the same owner supports: removed by `--apply`. */
	removals: Array<GraphDocumentFootprint & { reason: RemovalReason }>;
	/** Graph data whose document exists in Postgres under ANOTHER owner: reported, never removed. */
	ownerMismatches: Array<GraphDocumentFootprint & { postgresOwnerId: string }>;
	/** Graph data of live documents whose ingest has not finished: left alone. */
	inFlight: GraphDocumentFootprint[];
	/** Unattributable facts per owner: removed only with `purgeLegacy`. */
	legacy: LegacyFootprint[];
	/** Provenance of the wrong shape: reported, never removed by this procedure. */
	malformed: MalformedFootprint[];
	/** Retrieval nodes without an owner (written before tenancy): reported, never removed. */
	unowned: number;
	/** Live documents whose graph write never finished (`writing`, lease expired or absent). */
	stalledWrites: string[];
	/**
	 * Documents whose graph state nothing recorded (NULL mirror: written before M1, or a pre-M1
	 * schema). Unknown — possibly mirrored — never counted as clean.
	 */
	unknownMirrorState: { live: number; retired: number };
	/**
	 * Live graph documents with no attributable graph facts (legacy or never written): their
	 * graph would need a re-extraction. Reported with its input size; never run by this script.
	 */
	rebuildCandidates: { documents: number; totalTokens: number };
	/** Facts that are valid now: live, eligible, same owner. */
	valid: { documents: number; chunks: number; entityContributions: number; relationshipContributions: number };
	expected: {
		documents: number;
		chunks: number;
		entityContributions: number;
		relationshipContributions: number;
		/** Rule 4 of the removal clears unmentioned legacy entities of every owner it touches. */
		unmentionedLegacyEntities: number;
		/** With `purgeLegacy`: every legacy entity and relationship of the listed owners. */
		legacyEntities: number;
		legacyRelationships: number;
	};
	/** Categories with something left that THIS plan does not resolve. */
	unresolved: string[];
	/** Identity of the plan and its scope: the apply step refuses to run against any other. */
	digest: string;
}

/** A missing or malformed inventory answer: the run stops, it never reads as "nothing found". */
export class InventoryShapeError extends Error {
	constructor(readonly inventory: string) {
		super(`inventory ${inventory} has an unexpected shape`);
		this.name = 'InventoryShapeError';
	}
}

const isId = (v: unknown): v is string => typeof v === 'string' && v.length > 0 && v.length <= 200;
const isCount = (v: unknown): v is number => typeof v === 'number' && Number.isInteger(v) && v >= 0;

/** Validate rows of `{ ownerId, documentId, count }`. */
export function documentCounts(
	inventory: string,
	rows: unknown,
): Array<{ ownerId: string; documentId: string; count: number }> {
	if (!Array.isArray(rows)) throw new InventoryShapeError(inventory);
	return rows.map((r) => {
		const row = r as Record<string, unknown>;
		if (!isId(row?.ownerId) || !isId(row?.documentId) || !isCount(row?.count)) throw new InventoryShapeError(inventory);
		return { ownerId: row.ownerId, documentId: row.documentId, count: row.count };
	});
}

/** Validate rows of `{ ownerId, <count fields> }`. */
export function ownerCounts<K extends string>(
	inventory: string,
	rows: unknown,
	fields: readonly K[],
): Array<{ ownerId: string } & Record<K, number>> {
	if (!Array.isArray(rows)) throw new InventoryShapeError(inventory);
	return rows.map((r) => {
		const row = r as Record<string, unknown>;
		if (!isId(row?.ownerId) || !fields.every((f) => isCount(row[f]))) throw new InventoryShapeError(inventory);
		return Object.fromEntries([['ownerId', row.ownerId], ...fields.map((f) => [f, row[f]])]) as {
			ownerId: string;
		} & Record<K, number>;
	});
}

/** Validate a single-row `{ count }` answer. */
export function singleCount(inventory: string, rows: unknown): number {
	if (!Array.isArray(rows) || rows.length !== 1 || !isCount((rows[0] as Record<string, unknown>)?.count))
		throw new InventoryShapeError(inventory);
	return (rows[0] as { count: number }).count;
}

/** Validate the Postgres document inventory. */
export function postgresDocuments(rows: unknown): PostgresDocument[] {
	if (!Array.isArray(rows)) throw new InventoryShapeError('postgres');
	return rows.map((r) => {
		const row = r as Record<string, unknown>;
		const ok =
			isId(row?.id) &&
			isId(row?.ownerId) &&
			isId(row?.source) &&
			typeof row?.live === 'boolean' &&
			isId(row?.status) &&
			(row?.graphMirror === null || isId(row?.graphMirror)) &&
			(row?.writeLeased === null || typeof row?.writeLeased === 'boolean') &&
			isCount(row?.totalTokens);
		if (!ok) throw new InventoryShapeError('postgres');
		return row as unknown as PostgresDocument;
	});
}

const byKey = (a: { ownerId: string; documentId: string }, b: { ownerId: string; documentId: string }) =>
	a.ownerId.localeCompare(b.ownerId) || a.documentId.localeCompare(b.documentId);
const byOwner = (a: { ownerId: string }, b: { ownerId: string }) => a.ownerId.localeCompare(b.ownerId);

/**
 * Classify every graph footprint against the authority:
 * - its document is absent or retired in Postgres → `retired_or_absent` (removed);
 * - live, same owner, but not a graph corpus → `ineligible` (removed: no reader may see it);
 * - live, same owner, eligible, ingest finished → valid;
 * - live, same owner, eligible, ingest unfinished → in flight (left alone);
 * - present under another owner → owner mismatch (reported, never removed).
 */
export async function planGraphReconciliation(input: {
	postgres: readonly PostgresDocument[];
	footprints: readonly GraphDocumentFootprint[];
	legacy: readonly LegacyFootprint[];
	malformed: readonly MalformedFootprint[];
	unowned: number;
	scope: ReconciliationScope;
}): Promise<ReconciliationPlan> {
	const { scope } = input;
	const eligible = new Set(scope.graphCorpora);
	const byId = new Map(input.postgres.map((d) => [d.id, d]));
	const removals: ReconciliationPlan['removals'] = [];
	const ownerMismatches: ReconciliationPlan['ownerMismatches'] = [];
	const inFlight: GraphDocumentFootprint[] = [];
	const valid = { documents: 0, chunks: 0, entityContributions: 0, relationshipContributions: 0 };
	const attributed = new Set<string>();
	for (const f of input.footprints) {
		const doc = byId.get(f.documentId);
		if (doc && doc.ownerId !== f.ownerId) ownerMismatches.push({ ...f, postgresOwnerId: doc.ownerId });
		else if (!doc || !doc.live) removals.push({ ...f, reason: 'retired_or_absent' });
		else if (!eligible.has(doc.source)) removals.push({ ...f, reason: 'ineligible' });
		else if (doc.status !== 'ready') inFlight.push({ ...f });
		else {
			valid.documents++;
			valid.chunks += f.chunks;
			valid.entityContributions += f.entities;
			valid.relationshipContributions += f.relationships;
			if (f.entities + f.relationships > 0) attributed.add(f.documentId);
		}
	}
	removals.sort(byKey);
	ownerMismatches.sort(byKey);
	inFlight.sort(byKey);
	const legacy = input.legacy.filter((l) => l.entities + l.relationships > 0).sort(byOwner);
	const malformed = input.malformed
		.filter((m) => m.entities + m.relationships + m.crossOwnerRelationships + m.chunksWithoutDocument > 0)
		.sort(byOwner);

	const liveGraphDocs = input.postgres.filter((d) => d.live && eligible.has(d.source) && d.status === 'ready');
	const stalledWrites = input.postgres
		.filter((d) => d.live && d.graphMirror === 'writing' && !d.writeLeased)
		.map((d) => d.id)
		.sort();
	const rebuild = liveGraphDocs.filter((d) => !attributed.has(d.id) && d.graphMirror !== 'skipped');
	const rebuildCandidates = {
		documents: rebuild.length,
		totalTokens: rebuild.reduce((n, d) => n + d.totalTokens, 0),
	};

	const unknownMirrorState = {
		live: input.postgres.filter((d) => d.live && d.graphMirror === null).length,
		retired: input.postgres.filter((d) => !d.live && d.graphMirror === null).length,
	};

	const touched = new Set(removals.map((r) => r.ownerId));
	const expected = {
		documents: removals.length,
		chunks: removals.reduce((n, o) => n + o.chunks, 0),
		entityContributions: removals.reduce((n, o) => n + o.entities, 0),
		relationshipContributions: removals.reduce((n, o) => n + o.relationships, 0),
		unmentionedLegacyEntities: legacy
			.filter((l) => touched.has(l.ownerId))
			.reduce((n, l) => n + l.unmentionedEntities, 0),
		legacyEntities: scope.purgeLegacy ? legacy.reduce((n, l) => n + l.entities, 0) : 0,
		legacyRelationships: scope.purgeLegacy ? legacy.reduce((n, l) => n + l.relationships, 0) : 0,
	};

	const unresolved = [
		...(ownerMismatches.length > 0 ? ['owner_mismatches'] : []),
		...(inFlight.length > 0 ? ['in_flight'] : []),
		...(legacy.length > 0 && !scope.purgeLegacy ? ['legacy_unattributable'] : []),
		...(malformed.length > 0 ? ['malformed_provenance'] : []),
		...(input.unowned > 0 ? ['unowned_nodes'] : []),
		...(stalledWrites.length > 0 ? ['stalled_writes'] : []),
		...(rebuildCandidates.documents > 0 ? ['rebuild_candidates'] : []),
		// Before M1 nothing records whether a document was mirrored or is being written: that is
		// unknown, never "clean". A pre-M1 plan is an inventory; `--apply` refuses it.
		...(scope.schema === 'pre-m1' || unknownMirrorState.live + unknownMirrorState.retired > 0
			? ['mirror_state_unknown']
			: []),
		...(input.postgres.some((d) => d.live && d.writeLeased === null) ? ['write_state_unknown'] : []),
	];

	const bound = {
		scope: { ...scope, graphCorpora: [...scope.graphCorpora].sort() },
		removals,
		ownerMismatches,
		inFlight,
		legacy,
		malformed,
		unowned: input.unowned,
		stalledWrites,
		unknownMirrorState,
		rebuildCandidates,
	};
	const digest = await sha256(JSON.stringify(bound));
	return { ...bound, valid, expected, unresolved, digest };
}

/**
 * Merge per-document rows from the three inventory queries (chunks, entity contributions,
 * relationship contributions) into one footprint per (owner, document).
 */
export function mergeFootprints(
	chunks: ReadonlyArray<{ ownerId: string; documentId: string; count: number }>,
	entities: ReadonlyArray<{ ownerId: string; documentId: string; count: number }>,
	relationships: ReadonlyArray<{ ownerId: string; documentId: string; count: number }>,
): GraphDocumentFootprint[] {
	const merged = new Map<string, GraphDocumentFootprint>();
	const at = (ownerId: string, documentId: string) => {
		const key = `${ownerId}\u0000${documentId}`;
		let f = merged.get(key);
		if (!f) {
			f = { ownerId, documentId, chunks: 0, entities: 0, relationships: 0 };
			merged.set(key, f);
		}
		return f;
	};
	for (const r of chunks) at(r.ownerId, r.documentId).chunks += r.count;
	for (const r of entities) at(r.ownerId, r.documentId).entities += r.count;
	for (const r of relationships) at(r.ownerId, r.documentId).relationships += r.count;
	return [...merged.values()];
}

/**
 * Read-only inventory statements (retrieval labels only, owner-carrying nodes only). Each returns
 * identifiers and counts, never a name, a description or any other content.
 */
export const INVENTORY_STATEMENTS = {
	chunks: `MATCH (c:Chunk) WHERE c.ownerId IS NOT NULL AND c.documentId IS NOT NULL
	         RETURN c.ownerId AS ownerId, c.documentId AS documentId, count(c) AS count`,
	entities: `MATCH (n:Entity) WHERE n.ownerId IS NOT NULL AND n.sourceDocumentIds IS NOT NULL
	           UNWIND n.sourceDocumentIds AS documentId
	           RETURN n.ownerId AS ownerId, documentId, count(*) AS count`,
	relationships: `MATCH (a:Entity)-[r:RELATED_TO]->(:Entity) WHERE a.ownerId IS NOT NULL AND r.sourceDocumentIds IS NOT NULL
	                UNWIND r.sourceDocumentIds AS documentId
	                RETURN a.ownerId AS ownerId, documentId, count(*) AS count`,
	legacy: `MATCH (n:Entity) WHERE n.ownerId IS NOT NULL
	         WITH n.ownerId AS ownerId,
	              sum(CASE WHEN n.sourceDocumentIds IS NULL THEN 1 ELSE 0 END) AS entities,
	              sum(CASE WHEN n.sourceDocumentIds IS NULL AND NOT (n)<-[:MENTIONS]-() THEN 1 ELSE 0 END) AS unmentionedEntities
	         CALL {
	           WITH ownerId
	           MATCH (:Entity {ownerId: ownerId})-[r:RELATED_TO]->(:Entity)
	           WHERE r.sourceDocumentIds IS NULL
	           RETURN count(r) AS relationships
	         }
	         RETURN ownerId, entities, unmentionedEntities, relationships`,
	malformed: `MATCH (n:Entity) WHERE n.ownerId IS NOT NULL
	            WITH n.ownerId AS ownerId,
	                 sum(CASE WHEN n.sourceDocumentIds IS NOT NULL AND (size(coalesce(n.sourceTypes, [])) <> size(n.sourceDocumentIds)
	                     OR size(coalesce(n.sourceDescriptions, [])) <> size(n.sourceDocumentIds)) THEN 1 ELSE 0 END) AS entities
	            CALL {
	              WITH ownerId
	              MATCH (:Entity {ownerId: ownerId})-[r:RELATED_TO]->(b:Entity)
	              RETURN sum(CASE WHEN r.sourceDocumentIds IS NOT NULL AND size(coalesce(r.sourceWeights, [])) <> size(r.sourceDocumentIds) THEN 1 ELSE 0 END) AS relationships,
	                     sum(CASE WHEN b.ownerId IS NULL OR b.ownerId <> ownerId THEN 1 ELSE 0 END) AS crossOwnerRelationships
	            }
	            CALL {
	              WITH ownerId
	              MATCH (c:Chunk {ownerId: ownerId}) WHERE c.documentId IS NULL
	              RETURN count(c) AS chunksWithoutDocument
	            }
	            RETURN ownerId, entities, relationships, crossOwnerRelationships, chunksWithoutDocument`,
	unowned: `MATCH (n) WHERE (n:Chunk OR n:Entity) AND n.ownerId IS NULL RETURN count(n) AS count`,
} as const;

/** Removes every fact without provenance of one owner (`--purge-legacy` only). */
export const LEGACY_PURGE_STATEMENTS: readonly string[] = [
	`MATCH (:Entity {ownerId: $ownerId})-[r:RELATED_TO]->(:Entity) WHERE r.sourceDocumentIds IS NULL DELETE r`,
	`MATCH (n:Entity {ownerId: $ownerId}) WHERE n.sourceDocumentIds IS NULL DETACH DELETE n`,
];

/**
 * Which schema the inventory reads: the number of Stage 8A columns on `retrieval.document`
 * (3 after M1, 0 before; anything else is a partial migration and stops the run). Catalog only.
 */
export const INVENTORY_SCHEMA_PROBE = `SELECT count(*)::int AS count FROM information_schema.columns
	WHERE table_schema = 'retrieval' AND table_name = 'document'
	AND column_name IN ('graph_mirror', 'graph_write_lease_until', 'graph_generation')`;

export function inventorySchema(columns: number): InventorySchema {
	if (columns === 3) return 'm1';
	if (columns === 0) return 'pre-m1';
	throw new InventoryShapeError('schema (a partially applied M1)');
}

/** The Postgres inventory: metadata only (ids, owner, source, state, size), read READ ONLY. */
export const POSTGRES_INVENTORY_STATEMENTS: Record<InventorySchema, string> = {
	m1: `SELECT id, user_id AS "ownerId", source::text AS source,
	(deleted_at IS NULL) AS live, status::text AS status, graph_mirror::text AS "graphMirror",
	coalesce(graph_write_lease_until + make_interval(secs => ${GRAPH_WRITE_SETTLE_MS / 1000}) >= now(), false) AS "writeLeased", total_tokens AS "totalTokens"
	FROM retrieval.document`,
	// Before M1: the same metadata; mirror state and write lease do not exist, so both are unknown.
	'pre-m1': `SELECT id, user_id AS "ownerId", source::text AS source,
	(deleted_at IS NULL) AS live, status::text AS status, NULL::text AS "graphMirror",
	NULL::boolean AS "writeLeased", total_tokens AS "totalTokens"
	FROM retrieval.document`,
};

export async function sha256(text: string): Promise<string> {
	const bytes = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
	return [...new Uint8Array(bytes)].map((b) => b.toString(16).padStart(2, '0')).join('');
}
