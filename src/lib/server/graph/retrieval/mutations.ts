import { cypher } from '../index';
import { DOCUMENT_REMOVAL_STATEMENTS } from './statements';

interface EntityInput {
	name: string;
	type: string;
	description: string;
}

interface RelationshipInput {
	sourceName: string;
	targetName: string;
	type: string;
	weight: number;
}

/**
 * Batch-create Chunk nodes.
 *
 * Every chunk carries `ownerId` (the owning user, or SYSTEM_DOCS_USER_ID for the
 * system corpus) so all reads can scope by tenant. `ON MATCH` re-stamps ownerId
 * so a re-ingest backfills nodes created before tenancy existed.
 */
export async function batchCreateChunks(
	chunks: Array<{ pgId: string; documentId: string; level: string; ownerId: string }>,
): Promise<void> {
	if (chunks.length === 0) return;
	await cypher(
		`UNWIND $chunks AS c
		 MERGE (ch:Chunk {pgId: c.pgId})
		 ON CREATE SET ch.documentId = c.documentId, ch.level = c.level, ch.ownerId = c.ownerId
		 ON MATCH SET ch.ownerId = c.ownerId`,
		{ chunks },
	);
}

/** Batch-create HAS_CHILD edges between parent and child chunks. */
export async function batchCreateHasChild(
	edges: Array<{ parentPgId: string; childPgId: string; position: number }>,
): Promise<void> {
	if (edges.length === 0) return;
	await cypher(
		`UNWIND $edges AS e
		 MATCH (p:Chunk {pgId: e.parentPgId})
		 MATCH (c:Chunk {pgId: e.childPgId})
		 MERGE (p)-[r:HAS_CHILD]->(c)
		 ON CREATE SET r.position = e.position`,
		{ edges },
	);
}

/** Batch-create NEXT_CHUNK edges for sequential ordering. */
export async function batchCreateNextChunk(edges: Array<{ fromPgId: string; toPgId: string }>): Promise<void> {
	if (edges.length === 0) return;
	await cypher(
		`UNWIND $edges AS e
		 MATCH (a:Chunk {pgId: e.fromPgId})
		 MATCH (b:Chunk {pgId: e.toPgId})
		 MERGE (a)-[:NEXT_CHUNK]->(b)`,
		{ edges },
	);
}

/**
 * Batch-create entities, relationships, and mentions for a document.
 *
 * Entities are per-tenant: the MERGE key is `{name, ownerId}` so one user's
 * ingest can never read or overwrite another user's entity description (the
 * cross-tenant integrity bug that name-only MERGE allowed).
 *
 * Every derived fact records the document it came from, because one entity can be supported
 * by several documents of the same owner:
 * - an entity keeps one contribution per document in three aligned lists
 *   (`sourceDocumentIds`, `sourceTypes`, `sourceDescriptions`); its `type` and `description`
 *   are the latest contribution's;
 * - a `RELATED_TO` edge keeps `sourceDocumentIds`.
 * Retiring a document then removes exactly its contributions (`deleteDocumentGraph`) and
 * rebuilds the shown description from what the surviving documents said.
 */
export async function storeDocumentGraph(
	documentId: string,
	entities: EntityInput[],
	relationships: RelationshipInput[],
	chunkEntityMap: Array<{ chunkPgId: string; entityName: string; confidence: number }>,
	ownerId: string,
): Promise<{ entityCount: number; relationshipCount: number }> {
	if (entities.length > 0) {
		await cypher(
			`UNWIND $entities AS e
			 MERGE (n:Entity {name: e.name, ownerId: $ownerId})
			 WITH n, e, coalesce(n.sourceDocumentIds, []) AS ids,
			      coalesce(n.sourceTypes, []) AS ts, coalesce(n.sourceDescriptions, []) AS ds
			 WITH n, e, ids, ts, ds, [i IN range(0, size(ids) - 1) WHERE ids[i] <> $documentId] AS keep
			 SET n.sourceDocumentIds = [i IN keep | ids[i]] + $documentId,
			     n.sourceTypes = [i IN keep | ts[i]] + e.type,
			     n.sourceDescriptions = [i IN keep | ds[i]] + e.description,
			     n.type = e.type,
			     n.description = e.description`,
			{ entities, ownerId, documentId },
		);
	}

	if (relationships.length > 0) {
		await cypher(
			`UNWIND $rels AS r
			 MATCH (a:Entity {name: r.sourceName, ownerId: $ownerId})
			 MATCH (b:Entity {name: r.targetName, ownerId: $ownerId})
			 MERGE (a)-[rel:RELATED_TO]->(b)
			 ON CREATE SET rel.type = r.type, rel.weight = r.weight
			 ON MATCH SET rel.weight = CASE WHEN rel.weight < r.weight THEN r.weight ELSE rel.weight END
			 SET rel.sourceDocumentIds = [d IN coalesce(rel.sourceDocumentIds, []) WHERE d <> $documentId] + $documentId`,
			{ rels: relationships, ownerId, documentId },
		);
	}

	if (chunkEntityMap.length > 0) {
		await cypher(
			`UNWIND $mentions AS m
			 MATCH (c:Chunk {pgId: m.chunkPgId})
			 MATCH (e:Entity {name: m.entityName, ownerId: $ownerId})
			 MERGE (c)-[r:MENTIONS]->(e)
			 ON CREATE SET r.confidence = m.confidence`,
			{ mentions: chunkEntityMap, ownerId },
		);
	}

	return {
		entityCount: entities.length,
		relationshipCount: relationships.length,
	};
}

/**
 * Remove everything one document contributed to its owner's graph. Idempotent: a second run
 * finds nothing and changes nothing.
 *
 * 1. its chunks (and their `MENTIONS`);
 * 2. its support on `RELATED_TO` edges; an edge no surviving document supports is deleted;
 * 3. its contribution to each entity; an entity's shown type and description are rebuilt from
 *    the latest surviving contribution, and an entity no surviving document supports is deleted;
 * 4. entities from before provenance was recorded (no `sourceDocumentIds`) that no chunk mentions.
 *
 * Shared facts survive with what the other documents said; nothing the retired document alone
 * said remains. Edges recorded before provenance cannot be attributed: they go only with an
 * endpoint (the reconciliation procedure reports them).
 */
export async function deleteDocumentGraph(documentId: string, ownerId: string): Promise<void> {
	// Order matters: chunks (and their MENTIONS) first, so step 4 sees what is still mentioned.
	for (const statement of DOCUMENT_REMOVAL_STATEMENTS) await cypher(statement, { documentId, ownerId });
}

/**
 * What of one document is still in its owner's graph: the read-back that turns a cleanup
 * attempt into a verified one. All zero means the document is gone from the graph.
 */
export async function documentGraphRemains(
	documentId: string,
	ownerId: string,
): Promise<{ chunks: number; entities: number; relationships: number }> {
	const [row] = await cypher<{ chunks: number; entities: number; relationships: number }>(
		`CALL { MATCH (c:Chunk {documentId: $documentId, ownerId: $ownerId}) RETURN count(c) AS chunks }
		 CALL { MATCH (n:Entity {ownerId: $ownerId}) WHERE $documentId IN n.sourceDocumentIds RETURN count(n) AS entities }
		 CALL {
		   MATCH (:Entity {ownerId: $ownerId})-[r:RELATED_TO]->(:Entity {ownerId: $ownerId})
		   WHERE $documentId IN r.sourceDocumentIds RETURN count(r) AS relationships
		 }
		 RETURN chunks, entities, relationships`,
		{ documentId, ownerId },
	);
	return {
		chunks: Number(row?.chunks ?? 0),
		entities: Number(row?.entities ?? 0),
		relationships: Number(row?.relationships ?? 0),
	};
}

/**
 * Purge ALL of a user's retrieval graph (chunks + entities) — the Neo4j half of GDPR
 * erasure. Postgres CASCADE deletes the relational rows; this removes their graph
 * mirror so deleted-user content can't resurface via topology. Entities are
 * per-tenant, so deleting the owner's entities outright is safe (no shared nodes).
 */
export async function deleteUserGraph(ownerId: string): Promise<void> {
	await cypher(`MATCH (c:Chunk {ownerId: $ownerId}) DETACH DELETE c`, { ownerId });
	await cypher(`MATCH (e:Entity {ownerId: $ownerId}) DETACH DELETE e`, { ownerId });
}
