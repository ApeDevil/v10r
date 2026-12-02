import type { KnowledgeData } from '#lib/types/knowledge.ts';
import { cypher } from '../index';
import type { Neo4jNodeRecord, Neo4jRelRecord } from '../types';
import { toKnowledgeData } from '../types';

/**
 * Retrieval graph reads are tenant-scoped. Every function takes `ownerIds` — typically
 * `[user.id, SYSTEM_DOCS_USER_ID]` so a user sees their own corpus plus the shared
 * system docs. Entities and chunks carry `ownerId` (per-tenant), so an attacker
 * passing another tenant's elementId/pgId gets an empty result, not a leak.
 */

/**
 * Graph facts are authorized by Postgres, never by the graph's own state. Every read takes
 * `live`: the documents of the reading owners that are live, published and of a graph corpus,
 * each with its owner (`listGraphLiveDocuments`). A fact is visible only while one of ITS OWN
 * recorded contributions comes from such a document of the fact's own owner:
 * - a retired document's contributions are invisible at once, while cleanup is pending, after
 *   it closes, and if a delayed write lands later;
 * - a document of a corpus with no graph reader (Desk, docs) contributes nothing;
 * - a fact with no recorded provenance (`sourceDocumentIds` absent, written before provenance
 *   existed) is invisible: unknown provenance is not provenance;
 * - attributes are derived from the live contributions only (`visibleNode`, `visibleRel`), so a
 *   surviving fact never shows what a retired document said.
 */
export type LiveGraphDocuments = Record<string, string>;

/** A node is supported when a live document of its own owner contributed it. */
const supported = (v: string) => `any(d IN coalesce(${v}.sourceDocumentIds, []) WHERE $live[d] = ${v}.ownerId)`;

/** A relationship is supported when a live document of its endpoints' owner contributed it. */
const supportedRel = (v: string) =>
	`any(d IN coalesce(${v}.sourceDocumentIds, []) WHERE $live[d] = startNode(${v}).ownerId AND $live[d] = endNode(${v}).ownerId)`;

/** A chunk is visible when its document is live under the chunk's own owner. */
const liveChunk = (v: string) => `$live[${v}.documentId] = ${v}.ownerId`;

/** Indices of the live contributions of a fact owned by `owner`. */
const liveIndices = (v: string, owner: string) =>
	`[i IN range(0, size(coalesce(${v}.sourceDocumentIds, [])) - 1) WHERE $live[${v}.sourceDocumentIds[i]] = ${owner}]`;

/** An entity's type as its live contributions say it (the latest one). */
const visibleType = (v: string) => `last([i IN ${liveIndices(v, `${v}.ownerId`)} | ${v}.sourceTypes[i]])`;

/** The entity as the live documents describe it: never a retired document's words. */
const visibleNode = (v: string) => `{
	elementId: elementId(${v}),
	labels: labels(${v}),
	properties: {
		name: ${v}.name,
		type: ${visibleType(v)},
		description: last([i IN ${liveIndices(v, `${v}.ownerId`)} | ${v}.sourceDescriptions[i]])
	}
}`;

/** A relationship as KnowledgeData reads it: its type (identity) and the largest live weight. */
const visibleRel = (v: string) =>
	`{elementId: elementId(${v}), type: type(${v}), properties: {type: ${v}.type,
	  weight: reduce(m = null, w IN [i IN ${liveIndices(v, `startNode(${v}).ownerId`)} | ${v}.sourceWeights[i]] |
	          CASE WHEN m IS NULL OR w > m THEN w ELSE m END)}}`;

interface GraphChunkResult {
	pgId: string;
	entityName: string;
	entityType: string;
	relType: string;
}

/**
 * Expand from seed chunk IDs through entity relationships.
 * Returns chunk pgIds discovered via graph traversal (max 2 hops).
 */
const HOP_PATTERNS: Record<number, string> = { 1: '*1..1', 2: '*1..2' };

export async function expandViaGraph(
	seedChunkIds: string[],
	ownerIds: string[],
	live: LiveGraphDocuments,
	maxHops: number = 2,
	/** Per-query Neo4j timeout. Omit to inherit the 30s ingest/admin default; user-facing
	 *  retrieval passes USER_TIMEOUT_MS so a slow Aura instance can't block a response. */
	timeoutMs?: number,
): Promise<GraphChunkResult[]> {
	const hops = Math.min(maxHops, 2); // Hard cap at 2
	const hopPattern = HOP_PATTERNS[hops];
	if (!hopPattern) throw new Error(`Invalid hops value: ${hops}. Must be 1 or 2.`);

	return cypher<GraphChunkResult>(
		`UNWIND $seedChunkIds AS seedId
		 MATCH (seed:Chunk {pgId: seedId})
		 WHERE seed.ownerId IN $ownerIds AND ${liveChunk('seed')}
		 MATCH (seed)-[:MENTIONS]->(e:Entity)
		 WHERE e.ownerId IN $ownerIds AND ${supported('e')}
		 MATCH p = (e)-[:RELATED_TO${hopPattern}]->(related:Entity)
		 WHERE all(n IN nodes(p) WHERE n.ownerId IN $ownerIds AND ${supported('n')})
		   AND all(r IN relationships(p) WHERE ${supportedRel('r')})
		 MATCH (related)<-[:MENTIONS]-(relChunk:Chunk)
		 WHERE relChunk.ownerId IN $ownerIds AND NOT relChunk.pgId IN $seedChunkIds AND ${liveChunk('relChunk')}
		 RETURN DISTINCT relChunk.pgId AS pgId,
		        related.name AS entityName,
		        ${visibleType('related')} AS entityType,
		        'RELATED_TO' AS relType
		 LIMIT 20`,
		{ seedChunkIds, ownerIds, live },
		timeoutMs !== undefined ? { timeoutMs } : undefined,
	);
}

interface EntityInfo {
	elementId: string;
	name: string;
	type: string;
	description: string;
	related: Array<{ elementId: string; name: string }>;
}

/** Get entities mentioned in specific chunks (tenant-scoped). */
export async function getEntitiesForChunks(
	chunkPgIds: string[],
	ownerIds: string[],
	live: LiveGraphDocuments,
	/** Per-query Neo4j timeout. Omit to inherit the 30s default; user-facing retrieval
	 *  passes USER_TIMEOUT_MS to keep the response path from blocking on Aura. */
	timeoutMs?: number,
): Promise<EntityInfo[]> {
	return cypher<EntityInfo>(
		`UNWIND $chunkPgIds AS chunkId
		 MATCH (c:Chunk {pgId: chunkId})-[:MENTIONS]->(e:Entity)
		 WHERE c.ownerId IN $ownerIds AND ${liveChunk('c')} AND e.ownerId IN $ownerIds AND ${supported('e')}
		 OPTIONAL MATCH (e)-[rel:RELATED_TO]-(related:Entity)
		 WHERE related.ownerId IN $ownerIds AND ${supportedRel('rel')} AND ${supported('related')}
		 WITH e, collect(DISTINCT related) AS relatedNodes
		 WITH e, relatedNodes, ${visibleNode('e')} AS shown
		 RETURN DISTINCT shown.elementId AS elementId,
		        shown.properties.name AS name,
		        shown.properties.type AS type,
		        shown.properties.description AS description,
		        [r IN relatedNodes WHERE r IS NOT NULL | {elementId: elementId(r), name: r.name}] AS related`,
		{ chunkPgIds, ownerIds, live },
		timeoutMs !== undefined ? { timeoutMs } : undefined,
	);
}

/** Lightweight graph corpus stats for the retrieval overview (tenant-scoped). */
export async function getRetrievalGraphStats(
	ownerIds: string[],
	live: LiveGraphDocuments,
): Promise<{ nodes: number; edges: number }> {
	const [nodeCount, edgeCount] = await Promise.all([
		cypher<{ c: number }>(`MATCH (n:Entity) WHERE n.ownerId IN $ownerIds AND ${supported('n')} RETURN count(n) AS c`, {
			ownerIds,
			live,
		}),
		cypher<{ c: number }>(
			`MATCH (e1:Entity)-[r:RELATED_TO]->(e2:Entity)
			 WHERE e1.ownerId IN $ownerIds AND e2.ownerId IN $ownerIds
			   AND ${supported('e1')} AND ${supported('e2')} AND ${supportedRel('r')}
			 RETURN count(r) AS c`,
			{ ownerIds, live },
		),
	]);
	return {
		nodes: Number(nodeCount[0]?.c ?? 0),
		edges: Number(edgeCount[0]?.c ?? 0),
	};
}

/** Get all retrieval entities and their relationships as KnowledgeData for visualization (tenant-scoped). */
export async function getAllRetrievalEntities(ownerIds: string[], live: LiveGraphDocuments): Promise<KnowledgeData> {
	const [nodeRows, relRows] = await Promise.all([
		cypher<{ n: Neo4jNodeRecord }>(
			`MATCH (n:Entity) WHERE n.ownerId IN $ownerIds AND ${supported('n')} RETURN ${visibleNode('n')} AS n LIMIT 500`,
			{ ownerIds, live },
		),
		cypher<{ r: Neo4jRelRecord; startId: string; endId: string }>(
			`MATCH (e1:Entity)-[r:RELATED_TO]->(e2:Entity)
			 WHERE e1.ownerId IN $ownerIds AND e2.ownerId IN $ownerIds
			   AND ${supported('e1')} AND ${supported('e2')} AND ${supportedRel('r')}
			 RETURN ${visibleRel('r')} AS r, elementId(e1) AS startId, elementId(e2) AS endId
			 LIMIT 1000`,
			{ ownerIds, live },
		),
	]);
	return toKnowledgeData(
		nodeRows.map((row) => row.n),
		relRows.map((row) => ({ ...row.r, startNodeElementId: row.startId, endNodeElementId: row.endId })),
	);
}

/** Get a single entity node and its immediate neighbors as KnowledgeData (tenant-scoped). */
export async function getEntityNeighborhood(
	elementId: string,
	ownerIds: string[],
	live: LiveGraphDocuments,
): Promise<KnowledgeData> {
	const [nodeRows, relRows] = await Promise.all([
		cypher<{ n: Neo4jNodeRecord }>(
			`MATCH (center:Entity) WHERE elementId(center) = $id AND center.ownerId IN $ownerIds AND ${supported('center')}
			 OPTIONAL MATCH (center)-[r:RELATED_TO]-(neighbor:Entity)
			 WHERE neighbor.ownerId IN $ownerIds AND ${supportedRel('r')} AND ${supported('neighbor')}
			 WITH center, collect(DISTINCT neighbor) AS neighbors
			 UNWIND (neighbors + [center]) AS n
			 WITH DISTINCT n WHERE n IS NOT NULL
			 RETURN ${visibleNode('n')} AS n`,
			{ id: elementId, ownerIds, live },
		),
		cypher<{ r: Neo4jRelRecord; startId: string; endId: string }>(
			`MATCH (center:Entity) WHERE elementId(center) = $id AND center.ownerId IN $ownerIds AND ${supported('center')}
			 MATCH (center)-[r:RELATED_TO]-(neighbor:Entity)
			 WHERE neighbor.ownerId IN $ownerIds AND ${supportedRel('r')} AND ${supported('neighbor')}
			 RETURN ${visibleRel('r')} AS r, elementId(startNode(r)) AS startId, elementId(endNode(r)) AS endId`,
			{ id: elementId, ownerIds, live },
		),
	]);
	return toKnowledgeData(
		nodeRows.map((row) => row.n),
		relRows.map((row) => ({ ...row.r, startNodeElementId: row.startId, endNodeElementId: row.endId })),
	);
}

/**
 * Find the shortest RELATED_TO path between two entities (tenant-scoped).
 * Both endpoints and every node on the path must be owned by the caller.
 * Returns null if no path exists within maxHops.
 */
export async function findShortestPath(
	fromId: string,
	toId: string,
	ownerIds: string[],
	live: LiveGraphDocuments,
	maxHops: number = 4,
): Promise<{ data: KnowledgeData; nodeIds: string[]; edgeKeys: string[] } | null> {
	const hops = Math.max(1, Math.min(maxHops, 6));

	// One statement returns the path's nodes and relationships together: two separate
	// shortestPath calls could pick two different paths of equal length.
	const rows = await cypher<{
		nodes: Neo4jNodeRecord[];
		rels: Array<{ r: Neo4jRelRecord; startId: string; endId: string }>;
	}>(
		`MATCH (a:Entity) WHERE elementId(a) = $fromId AND a.ownerId IN $ownerIds AND ${supported('a')}
		 MATCH (b:Entity) WHERE elementId(b) = $toId AND b.ownerId IN $ownerIds AND ${supported('b')}
		 MATCH p = shortestPath((a)-[:RELATED_TO*..${hops}]-(b))
		 WHERE all(node IN nodes(p) WHERE node.ownerId IN $ownerIds AND ${supported('node')})
		   AND all(rel IN relationships(p) WHERE ${supportedRel('rel')})
		 WITH p LIMIT 1
		 RETURN [n IN nodes(p) | ${visibleNode('n')}] AS nodes,
		        [r IN relationships(p) | {r: ${visibleRel('r')}, startId: elementId(startNode(r)), endId: elementId(endNode(r))}] AS rels`,
		{ fromId, toId, ownerIds, live },
	);
	const nodeRows = (rows[0]?.nodes ?? []).map((n) => ({ n }));
	const relRows = (rows[0]?.rels ?? []).map((row) => ({ r: row.r, startId: row.startId, endId: row.endId }));

	if (nodeRows.length === 0) return null;

	const data = toKnowledgeData(
		nodeRows.map((row) => row.n),
		relRows.map((row) => ({ ...row.r, startNodeElementId: row.startId, endNodeElementId: row.endId })),
	);
	const nodeIds = nodeRows.map((row) => row.n.elementId);
	const edgeKeys = relRows.map((row) => `${row.startId}→${row.endId}`);
	return { data, nodeIds, edgeKeys };
}
