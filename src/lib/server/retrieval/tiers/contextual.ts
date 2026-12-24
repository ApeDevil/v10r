/**
 * Tier 1: Contextual retrieval — pgvector cosine similarity + Postgres BM25, fused by
 * reciprocal rank fusion.
 *
 * One statement ranks first and materializes late: each search walks its own index and
 * carries only chunk ids into the fusion, and content, place and document are read for the
 * fused `limit` alone. The overfetched candidates (`limit × OVERFETCH_MULTIPLIER` per search)
 * never leave the database, both searches read one snapshot, and the order is exactly the
 * one `reciprocalRankFusion` gives the two lists: fused score, then first seen — every vector
 * hit in vector order before any text-only hit in text order.
 */
import { sql } from 'drizzle-orm';
import { db } from '#lib/server/db/index.ts';
import type { ChunkLevel } from '#lib/types/turn-trace.ts';
import { OVERFETCH_MULTIPLIER, RRF_K } from '../config';
import { reciprocalRankContribution } from '../rank';
import type { DocumentSource, RankedChunk } from '../types';
import { sourceScope } from './source-scope';

interface FusedRow {
	chunkId: string;
	documentId: string;
	documentTitle: string;
	content: string;
	parentId: string | null;
	level: ChunkLevel;
	position: number;
	contentHash: string;
	sourceUri: string | null;
	resourceKey: string | null;
	vectorPlace: number | string | null;
	textPlace: number | string | null;
	[key: string]: unknown;
}

function fusedScore(row: FusedRow): number {
	let score = 0;
	for (const place of [row.vectorPlace, row.textPlace]) {
		if (place !== null) score += reciprocalRankContribution(Number(place) - 1);
	}
	return score;
}

/** Tier 1: Contextual hybrid retrieval (vector + BM25 → RRF). */
export async function searchContextual(
	query: string,
	queryEmbedding: number[],
	limit: number,
	userId: string,
	source?: DocumentSource,
): Promise<RankedChunk[]> {
	const overfetch = limit * OVERFETCH_MULTIPLIER;
	const embeddingStr = `[${queryEmbedding.join(',')}]`;

	const result = await db.execute<FusedRow>(sql`
		WITH vector_hits AS (
			SELECT c.id, c.embedding <=> ${embeddingStr}::vector AS distance
			FROM retrieval.chunk c
			WHERE c.user_id = ${userId}
			  AND c.embedding IS NOT NULL
			  ${sourceScope(userId, source)}
			ORDER BY distance
			LIMIT ${overfetch}
		),
		text_hits AS (
			SELECT c.id, ts_rank_cd(c.search_vector, plainto_tsquery('english', ${query})) AS rank
			FROM retrieval.chunk c
			WHERE c.user_id = ${userId}
			  AND c.embedding IS NOT NULL
			  AND c.search_vector @@ plainto_tsquery('english', ${query})
			  ${sourceScope(userId, source)}
			ORDER BY rank DESC
			LIMIT ${overfetch}
		),
		vector_places AS (
			SELECT id, row_number() OVER (ORDER BY distance) AS place FROM vector_hits
		),
		text_places AS (
			SELECT id, row_number() OVER (ORDER BY rank DESC) AS place FROM text_hits
		),
		fused AS (
			SELECT
				COALESCE(v.id, t.id) AS id,
				v.place AS vector_place,
				t.place AS text_place,
				COALESCE(1::float8 / (${RRF_K}::int + v.place), 0)
					+ COALESCE(1::float8 / (${RRF_K}::int + t.place), 0) AS score
			FROM vector_places v
			FULL JOIN text_places t ON t.id = v.id
			ORDER BY score DESC, v.place IS NULL, COALESCE(v.place, t.place)
			LIMIT ${limit}
		)
		SELECT
			c.id AS "chunkId",
			c.document_id AS "documentId",
			d.title AS "documentTitle",
			COALESCE(c.context_prefix || E'\n' || c.content, c.content) AS content,
			c.parent_id AS "parentId",
			c.level AS level,
			c.position AS position,
			c.content_hash AS "contentHash",
			d.source_uri AS "sourceUri",
			d.resource_key AS "resourceKey",
			f.vector_place AS "vectorPlace",
			f.text_place AS "textPlace"
		FROM fused f
		JOIN retrieval.chunk c ON c.id = f.id AND c.user_id = ${userId}
		JOIN retrieval.document d ON d.id = c.document_id
		ORDER BY f.score DESC, f.vector_place IS NULL, COALESCE(f.vector_place, f.text_place)
	`);

	return result.rows.map((row) => ({
		chunkId: row.chunkId,
		documentId: row.documentId,
		documentTitle: row.documentTitle,
		content: row.content,
		score: fusedScore(row),
		source: row.vectorPlace !== null ? ('vector' as const) : ('bm25' as const),
		tier: 1 as const,
		parentId: row.parentId,
		level: row.level,
		position: Number(row.position),
		contentHash: row.contentHash,
		sourceUri: row.sourceUri,
		resourceKey: row.resourceKey,
	}));
}
