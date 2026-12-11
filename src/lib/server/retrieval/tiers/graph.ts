/**
 * Tier 3: Neo4j graph traversal.
 * Seeds from vector search, then expands through entity relationships.
 * Graph hops capped at 2 (non-negotiable).
 */
import { type SQL, sql } from 'drizzle-orm';
import { db } from '#lib/server/db/index.ts';
import { USER_TIMEOUT_MS } from '#lib/server/graph/config.ts';
import { expandViaGraph, getEntitiesForChunks } from '#lib/server/graph/index.ts';
import { liveGraphDocuments } from '../graph-views';
import { fetchChunksByIds } from '../queries';
import type { DocumentSource, RankedChunk, RetrievedEntity } from '../types';
import { sourceScope } from './source-scope';

/**
 * The seed query: the query embedding is bound once. Ordering by the `distance` output column
 * is ordering by the same `<=>` expression (Postgres resolves the alias to its select-list
 * entry), so the HNSW index stays usable, as in tiers 1–2, without sending the 1536-float
 * vector text a second time.
 */
export function graphSeedQuery(
	queryEmbedding: number[],
	seedCount: number,
	userId: string,
	source: DocumentSource | undefined,
): SQL {
	const embeddingStr = `[${queryEmbedding.join(',')}]`;
	return sql`
		SELECT
			c.id AS "chunkId",
			c.embedding <=> ${embeddingStr}::vector AS distance
		FROM retrieval.chunk c
		WHERE c.user_id = ${userId}
		  AND c.embedding IS NOT NULL
		  ${sourceScope(userId, source)}
		ORDER BY distance
		LIMIT ${seedCount}
	`;
}

/** Vector search for seed chunks (top 3 for graph seeding). */
async function getSeeds(
	queryEmbedding: number[],
	seedCount: number,
	userId: string,
	source: DocumentSource | undefined,
): Promise<Array<{ chunkId: string; score: number }>> {
	const result = await db.execute<{ chunkId: string; distance: number }>(
		graphSeedQuery(queryEmbedding, seedCount, userId, source),
	);

	return result.rows.map((r) => ({
		chunkId: r.chunkId,
		score: 1 - Number(r.distance),
	}));
}

/**
 * Tier 3: Graph-expanded retrieval — seeds + entity traversal. The corpus boundary (`source`)
 * applies to the seeds and to every chunk the graph discovers, exactly as in tiers 1–2, and the
 * traversal admits only facts the owner's live graph documents support (`liveGraphDocuments`).
 */
export async function searchGraph(
	queryEmbedding: number[],
	limit: number,
	maxHops: number,
	userId: string,
	source?: DocumentSource,
): Promise<RankedChunk[]> {
	// Step 1: Get seed chunks via vector search
	const seeds = await getSeeds(queryEmbedding, 3, userId, source);
	if (seeds.length === 0) return [];

	const seedIds = seeds.map((s) => s.chunkId);

	// Step 2: Expand via graph traversal. Scope entity traversal to the same owner
	// as the seeds (the user's own corpus) — defense-in-depth on top of the PG
	// re-scope in fetchChunksByIds below.
	let graphResults: Array<{ pgId: string; entityName: string; entityType: string; relType: string }> = [];
	try {
		const live = await liveGraphDocuments([userId]);
		graphResults = await expandViaGraph(seedIds, [userId], live, Math.min(maxHops, 2), USER_TIMEOUT_MS);
	} catch {
		// Graph unavailable — graceful degradation to seeds only
	}

	// Step 3: Fetch content for graph-discovered chunks
	const graphChunkIds = graphResults.map((r) => r.pgId);
	const allChunkIds = [...new Set([...seedIds, ...graphChunkIds])];
	const chunkContent = await fetchChunksByIds(allChunkIds, userId, source);

	// Step 4: Build ranked results
	const results: RankedChunk[] = [];

	// Seeds get their original vector scores
	for (const seed of seeds) {
		const content = chunkContent.get(seed.chunkId);
		if (!content) continue;

		results.push({
			chunkId: seed.chunkId,
			documentId: content.documentId,
			documentTitle: content.documentTitle,
			content: content.content,
			score: seed.score,
			source: 'vector',
			tier: 3,
		});
	}

	// Graph-discovered chunks get a decayed score from their seed
	const bestSeedScore = seeds[0]?.score ?? 0;
	for (const graphResult of graphResults) {
		if (seedIds.includes(graphResult.pgId)) continue; // Skip seeds already added
		const content = chunkContent.get(graphResult.pgId);
		if (!content) continue;

		results.push({
			chunkId: graphResult.pgId,
			documentId: content.documentId,
			documentTitle: content.documentTitle,
			content: content.content,
			score: bestSeedScore * 0.7, // Decay for graph-discovered chunks
			source: 'graph',
			tier: 3,
		});
	}

	return results.sort((a, b) => b.score - a.score).slice(0, limit);
}

/** Get entity context for visualization (tenant-scoped to the caller). */
export async function getGraphEntities(chunkIds: string[], ownerIds: string[]): Promise<RetrievedEntity[]> {
	if (chunkIds.length === 0) return [];
	try {
		const entities = await getEntitiesForChunks(
			chunkIds,
			ownerIds,
			await liveGraphDocuments(ownerIds),
			USER_TIMEOUT_MS,
		);
		return entities.map((e) => ({
			elementId: e.elementId,
			name: e.name,
			type: e.type,
			related: e.related ?? [],
		}));
	} catch {
		return [];
	}
}
