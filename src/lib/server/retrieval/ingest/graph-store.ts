/**
 * Graph store: persist entities and relationships to Neo4j.
 */
import { batchCreateChunks, type GraphWriteWindow, storeDocumentGraph } from '#lib/server/graph/index.ts';
import type { RawChunk } from '../types';
import type { ExtractionResult } from './entity-extract';

/**
 * Mirror a document's chunks as `:Chunk` nodes, the anchors `MENTIONS` edges hang from.
 * Chunk hierarchy and order stay in Postgres (`parent_id`, `position`), where tier 2 reads
 * them; the graph carries no copy nobody reads (R-4/R-6).
 */
export async function storeChunkNodes(
	documentId: string,
	chunks: Array<Pick<RawChunk, 'id' | 'level'>>,
	ownerId: string,
	window: GraphWriteWindow,
): Promise<void> {
	await batchCreateChunks(
		chunks.map((c) => ({ pgId: c.id, documentId, level: c.level, ownerId })),
		window,
	);
}

/**
 * Store extracted entities and relationships in Neo4j.
 * Links entities to their source chunks via MENTIONS edges.
 */
export async function storeEntitiesAndRelationships(
	documentId: string,
	extraction: ExtractionResult,
	chunkEntityMap: Array<{ chunkPgId: string; entityName: string; confidence: number }>,
	ownerId: string,
	window: GraphWriteWindow,
): Promise<{ entityCount: number; relationshipCount: number }> {
	return storeDocumentGraph(
		documentId,
		extraction.entities,
		extraction.relationships.map((r) => ({
			sourceName: r.source,
			targetName: r.target,
			type: r.type,
			weight: r.weight,
		})),
		chunkEntityMap,
		ownerId,
		window,
	);
}
