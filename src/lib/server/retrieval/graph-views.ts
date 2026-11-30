/**
 * The retrieval graph as its owners may see it. Every read here passes the owners' retired
 * documents (`graph_mirror = 'pending_removal'`), so a retirement whose Neo4j cleanup is
 * still pending already hides what that document contributed. Adapters read the graph only
 * through these functions, never through the graph barrel's raw queries.
 */
import { listGraphRetiredDocumentIds } from '#lib/server/db/retrieval/queries.ts';
import {
	findShortestPath,
	getAllRetrievalEntities,
	getEntityNeighborhood,
	getRetrievalGraphStats,
} from '#lib/server/graph/index.ts';

/** Every visible entity and relationship of these owners (capped, for the graph views). */
export async function readRetrievalGraph(ownerIds: string[]) {
	return getAllRetrievalEntities(ownerIds, await listGraphRetiredDocumentIds(ownerIds));
}

/** One entity and its visible neighbours; empty when the entity is not visible. */
export async function readEntityNeighborhood(elementId: string, ownerIds: string[]) {
	return getEntityNeighborhood(elementId, ownerIds, await listGraphRetiredDocumentIds(ownerIds));
}

/** The shortest visible path between two entities, or null. */
export async function readEntityPath(fromId: string, toId: string, ownerIds: string[], maxHops: number) {
	return findShortestPath(fromId, toId, ownerIds, await listGraphRetiredDocumentIds(ownerIds), maxHops);
}

/** Visible entity and relationship counts. */
export async function readRetrievalGraphStats(ownerIds: string[]) {
	return getRetrievalGraphStats(ownerIds, await listGraphRetiredDocumentIds(ownerIds));
}
