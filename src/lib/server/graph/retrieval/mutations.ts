import { Neo4jError } from '../errors';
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
 * Every derived fact records each document's contribution, because one fact can be supported
 * by several documents of the same owner, and its attributes are derived from those
 * contributions alone:
 * - an entity (identity: owner + name) keeps aligned lists `sourceDocumentIds`, `sourceTypes`,
 *   `sourceDescriptions`; its shown `type` and `description` are the latest contribution's;
 * - a `RELATED_TO` edge (identity: owner, source entity, target entity and relationship `type`,
 *   so two documents saying different things about one pair make two edges, never one edge
 *   with the first type) keeps aligned `sourceDocumentIds` and `sourceWeights`; its shown
 *   `weight` is the largest contribution's.
 * Retiring a document removes exactly its contributions (`deleteDocumentGraph`) and re-derives
 * what survives from the surviving contributions; reads derive the same from the LIVE ones.
 * One document's duplicates are merged here first (an entity's last description, a
 * relationship's largest weight), so a contribution list never holds a document twice.
 */
export async function storeDocumentGraph(
	documentId: string,
	entities: EntityInput[],
	relationships: RelationshipInput[],
	chunkEntityMap: Array<{ chunkPgId: string; entityName: string; confidence: number }>,
	ownerId: string,
): Promise<{ entityCount: number; relationshipCount: number }> {
	const uniqueEntities = [...new Map(entities.map((e) => [e.name, e])).values()];
	const strongest = new Map<string, RelationshipInput>();
	for (const r of relationships) {
		const key = JSON.stringify([r.sourceName, r.targetName, r.type]);
		const seen = strongest.get(key);
		if (!seen || r.weight > seen.weight) strongest.set(key, r);
	}
	const uniqueRelationships = [...strongest.values()];

	if (uniqueEntities.length > 0) {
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
			{ entities: uniqueEntities, ownerId, documentId },
		);
	}

	if (uniqueRelationships.length > 0) {
		await cypher(
			`UNWIND $rels AS r
			 MATCH (a:Entity {name: r.sourceName, ownerId: $ownerId})
			 MATCH (b:Entity {name: r.targetName, ownerId: $ownerId})
			 MERGE (a)-[rel:RELATED_TO {type: r.type}]->(b)
			 WITH rel, r, coalesce(rel.sourceDocumentIds, []) AS ids, coalesce(rel.sourceWeights, []) AS ws
			 WITH rel, r, ids, ws, [i IN range(0, size(ids) - 1) WHERE ids[i] <> $documentId] AS keep
			 WITH rel, [i IN keep | ids[i]] + $documentId AS nids, [i IN keep | ws[i]] + r.weight AS nws
			 SET rel.sourceDocumentIds = nids,
			     rel.sourceWeights = nws,
			     rel.weight = reduce(m = nws[0], w IN nws | CASE WHEN w > m THEN w ELSE m END)`,
			{ rels: uniqueRelationships, ownerId, documentId },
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
		entityCount: uniqueEntities.length,
		relationshipCount: uniqueRelationships.length,
	};
}

/**
 * Remove everything one document contributed to its owner's graph. Idempotent: a second run
 * finds nothing and changes nothing.
 *
 * 1. its chunks (and their `MENTIONS`);
 * 2. its contribution to each `RELATED_TO` edge; the edge's weight is re-derived from the
 *    surviving contributions, and an edge no surviving document supports is deleted;
 * 3. its contribution to each entity; an entity's shown type and description are rebuilt from
 *    the latest surviving contribution, and an entity no surviving document supports is deleted;
 * 4. entities from before provenance was recorded (no `sourceDocumentIds`) that no chunk mentions.
 *
 * Shared facts survive with what the other documents said; nothing the retired document alone
 * said remains. Facts recorded before provenance cannot be attributed: no read shows them, and
 * the reconciliation procedure reports and (on authorization) purges them.
 */
export async function deleteDocumentGraph(documentId: string, ownerId: string): Promise<void> {
	// Order matters: chunks (and their MENTIONS) first, so step 4 sees what is still mentioned.
	for (const statement of DOCUMENT_REMOVAL_STATEMENTS) await cypher(statement, { documentId, ownerId });
}

/** A count field of a read-back row: a missing or non-numeric value is never read as zero. */
function countField(row: Record<string, unknown> | undefined, field: string): number {
	const value = row?.[field];
	const n = typeof value === 'number' ? value : typeof value === 'string' && value !== '' ? Number(value) : Number.NaN;
	if (!Number.isInteger(n) || n < 0)
		throw new Neo4jError('malformed', `Read-back field ${field} is missing or not a count`);
	return n;
}

/**
 * What of one document is still in its owner's graph: the read-back that turns a cleanup
 * attempt into a verified one. All zero means the document is gone from the graph. A response
 * without exactly one row of three counts throws: an absent answer is not a zero.
 */
export async function documentGraphRemains(
	documentId: string,
	ownerId: string,
): Promise<{ chunks: number; entities: number; relationships: number }> {
	const rows = await cypher<Record<string, unknown>>(
		`CALL { MATCH (c:Chunk {documentId: $documentId, ownerId: $ownerId}) RETURN count(c) AS chunks }
		 CALL { MATCH (n:Entity {ownerId: $ownerId}) WHERE $documentId IN n.sourceDocumentIds RETURN count(n) AS entities }
		 CALL {
		   MATCH (:Entity {ownerId: $ownerId})-[r:RELATED_TO]->(:Entity {ownerId: $ownerId})
		   WHERE $documentId IN r.sourceDocumentIds RETURN count(r) AS relationships
		 }
		 RETURN chunks, entities, relationships`,
		{ documentId, ownerId },
	);
	if (rows.length !== 1) throw new Neo4jError('malformed', `Read-back returned ${rows.length} rows, expected 1`);
	return {
		chunks: countField(rows[0], 'chunks'),
		entities: countField(rows[0], 'entities'),
		relationships: countField(rows[0], 'relationships'),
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
