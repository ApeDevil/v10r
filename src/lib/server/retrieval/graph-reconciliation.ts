/**
 * Retrieval graph reconciliation — the plan, computed from two inventories and nothing else:
 * Postgres's live documents (the authority) and what Neo4j holds per document. Pure: no
 * database, no Neo4j, no clock. `scripts/db/neo4j-reconcile.ts` gathers the inventories
 * (read-only), prints this plan as a dry run, and applies it only against the digest a human
 * reviewed. Procedure: `docs/blueprint/architecture/pattern-ontology-engineering/neo4j-reconciliation.md`.
 *
 * Scope: retrieval nodes only (`:Chunk`, `:Entity` carrying `ownerId`). The catalog and demo
 * graphs (`:Resource`, `:Technology`, `:Showcase`, `:Layer`, `:Concept`) are never read or touched.
 */

/** A live Postgres document: the only thing allowed to keep graph data. */
export interface LiveDocument {
	id: string;
	ownerId: string;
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

/** Facts recorded before provenance existed: they cannot be attributed to a document. */
export interface LegacyFootprint {
	ownerId: string;
	/** Entities without `sourceDocumentIds`. */
	entities: number;
	/** …of which no chunk mentions now: removable by rule 4 of the removal statements. */
	unmentionedEntities: number;
	/** `RELATED_TO` edges without `sourceDocumentIds`. */
	relationships: number;
}

export interface ReconciliationPlan {
	/** Graph data of documents that are not live in Postgres under the same owner: to remove. */
	orphans: GraphDocumentFootprint[];
	/** Graph data whose document is live in Postgres under ANOTHER owner: reported, never removed. */
	ownerMismatches: Array<GraphDocumentFootprint & { postgresOwnerId: string }>;
	/** Unattributable facts per owner: reported; removing them needs a rebuild (see the procedure). */
	legacy: LegacyFootprint[];
	expected: {
		documents: number;
		chunks: number;
		entityContributions: number;
		relationshipContributions: number;
		/** Rule 4 of the removal also clears unmentioned legacy entities of every owner it touches. */
		unmentionedLegacyEntities: number;
	};
	/** Identity of the plan: the apply step refuses to run against any other. */
	digest: string;
}

const byKey = (a: { ownerId: string; documentId: string }, b: { ownerId: string; documentId: string }) =>
	a.ownerId.localeCompare(b.ownerId) || a.documentId.localeCompare(b.documentId);

/**
 * Compare the graph against the authority. A footprint is an orphan when its document is not
 * live in Postgres for that owner; when the document is live under another owner, that is a
 * tenancy anomaly to investigate, not something to delete.
 */
export async function planGraphReconciliation(
	live: readonly LiveDocument[],
	footprints: readonly GraphDocumentFootprint[],
	legacy: readonly LegacyFootprint[],
): Promise<ReconciliationPlan> {
	const ownerOf = new Map(live.map((d) => [d.id, d.ownerId]));
	const orphans: GraphDocumentFootprint[] = [];
	const ownerMismatches: ReconciliationPlan['ownerMismatches'] = [];
	for (const f of footprints) {
		const owner = ownerOf.get(f.documentId);
		if (owner === f.ownerId) continue;
		if (owner === undefined) orphans.push({ ...f });
		else ownerMismatches.push({ ...f, postgresOwnerId: owner });
	}
	orphans.sort(byKey);
	ownerMismatches.sort(byKey);
	const sortedLegacy = [...legacy].sort((a, b) => a.ownerId.localeCompare(b.ownerId));
	const expected = {
		documents: orphans.length,
		chunks: orphans.reduce((n, o) => n + o.chunks, 0),
		entityContributions: orphans.reduce((n, o) => n + o.entities, 0),
		relationshipContributions: orphans.reduce((n, o) => n + o.relationships, 0),
		unmentionedLegacyEntities: sortedLegacy
			.filter((l) => orphans.some((o) => o.ownerId === l.ownerId))
			.reduce((n, l) => n + Number(l.unmentionedEntities), 0),
	};
	const digest = await sha256(JSON.stringify({ orphans, ownerMismatches, legacy: sortedLegacy }));
	return { orphans, ownerMismatches, legacy: sortedLegacy, expected, digest };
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
	for (const r of chunks) at(r.ownerId, r.documentId).chunks += Number(r.count);
	for (const r of entities) at(r.ownerId, r.documentId).entities += Number(r.count);
	for (const r of relationships) at(r.ownerId, r.documentId).relationships += Number(r.count);
	return [...merged.values()];
}

/** Read-only inventory statements (retrieval labels only, owner-carrying nodes only). */
export const INVENTORY_STATEMENTS = {
	chunks: `MATCH (c:Chunk) WHERE c.ownerId IS NOT NULL AND c.documentId IS NOT NULL
	         RETURN c.ownerId AS ownerId, c.documentId AS documentId, count(c) AS count`,
	entities: `MATCH (n:Entity) WHERE n.ownerId IS NOT NULL AND n.sourceDocumentIds IS NOT NULL
	           UNWIND n.sourceDocumentIds AS documentId
	           RETURN n.ownerId AS ownerId, documentId, count(*) AS count`,
	relationships: `MATCH (a:Entity)-[r:RELATED_TO]->(:Entity) WHERE a.ownerId IS NOT NULL AND r.sourceDocumentIds IS NOT NULL
	                UNWIND r.sourceDocumentIds AS documentId
	                RETURN a.ownerId AS ownerId, documentId, count(*) AS count`,
	legacy: `MATCH (n:Entity) WHERE n.ownerId IS NOT NULL AND n.sourceDocumentIds IS NULL
	         WITH n.ownerId AS ownerId, count(n) AS entities,
	              sum(CASE WHEN NOT (n)<-[:MENTIONS]-() THEN 1 ELSE 0 END) AS unmentionedEntities
	         OPTIONAL MATCH (:Entity {ownerId: ownerId})-[r:RELATED_TO]->(:Entity {ownerId: ownerId})
	         WHERE r.sourceDocumentIds IS NULL
	         RETURN ownerId, entities, unmentionedEntities, count(r) AS relationships`,
	/** Retrieval nodes with no owner (written before tenancy): reported, never touched. */
	unowned: `MATCH (n) WHERE (n:Chunk OR n:Entity) AND n.ownerId IS NULL RETURN count(n) AS count`,
} as const;

async function sha256(text: string): Promise<string> {
	const bytes = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
	return [...new Uint8Array(bytes)].map((b) => b.toString(16).padStart(2, '0')).join('');
}
