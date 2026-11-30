/**
 * The retrieval graph as its owners may see it. Every read passes the owners' LIVE graph
 * documents (`liveGraphDocuments`): Postgres decides what is authorized, so a retired document,
 * a document of a corpus with no graph reader and a fact without recorded provenance are all
 * invisible, whatever Neo4j still holds. Adapters read the graph only through these functions,
 * never through the graph barrel's raw queries.
 */
import { listGraphLiveDocuments } from '#lib/server/db/retrieval/queries.ts';
import {
	findShortestPath,
	getAllRetrievalEntities,
	getEntityNeighborhood,
	getRetrievalGraphStats,
	type LiveGraphDocuments,
} from '#lib/server/graph/index.ts';
import { GRAPH_CORPORA } from './config';

/** The documents whose graph contributions these owners may see, each with its owner. */
export async function liveGraphDocuments(ownerIds: readonly string[]): Promise<LiveGraphDocuments> {
	const rows = await listGraphLiveDocuments(ownerIds, GRAPH_CORPORA);
	return Object.fromEntries(rows.map((r) => [r.id, r.ownerId]));
}

/** Every visible entity and relationship of these owners (capped, for the graph views). */
export async function readRetrievalGraph(ownerIds: string[]) {
	return getAllRetrievalEntities(ownerIds, await liveGraphDocuments(ownerIds));
}

/** One entity and its visible neighbours; empty when the entity is not visible. */
export async function readEntityNeighborhood(elementId: string, ownerIds: string[]) {
	return getEntityNeighborhood(elementId, ownerIds, await liveGraphDocuments(ownerIds));
}

/** The shortest visible path between two entities, or null. */
export async function readEntityPath(fromId: string, toId: string, ownerIds: string[], maxHops: number) {
	return findShortestPath(fromId, toId, ownerIds, await liveGraphDocuments(ownerIds), maxHops);
}

/** Visible entity and relationship counts. */
export async function readRetrievalGraphStats(ownerIds: string[]) {
	return getRetrievalGraphStats(ownerIds, await liveGraphDocuments(ownerIds));
}
