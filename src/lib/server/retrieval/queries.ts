/**
 * Shared read helpers for retrieval content — the tiers that fold parents and graph
 * neighbours back into a result read chunk bodies by id through here.
 */
import { sql } from 'drizzle-orm';
import { db } from '#lib/server/db/index.ts';
import type { DocumentSource } from './types';

/** A raw chunk with its document context. */
export type RawChunkRow = {
	chunkId: string;
	documentId: string;
	documentTitle: string;
	content: string;
};

/**
 * Fetch chunk content by IDs, user-scoped.
 * Uses COALESCE(context_prefix || content, content) so callers get the
 * contextualized chunk when a prefix exists. Ownership is enforced on the chunk
 * row itself (denormalized user_id); deleted/errored docs have no chunks, so the
 * document is joined only for its title.
 */
export async function fetchChunksByIds(
	chunkIds: string[],
	userId: string,
	source?: DocumentSource,
): Promise<Map<string, RawChunkRow>> {
	const map = new Map<string, RawChunkRow>();
	if (chunkIds.length === 0) return map;

	const result = await db.execute<RawChunkRow>(sql`
		SELECT
			c.id AS "chunkId",
			c.document_id AS "documentId",
			d.title AS "documentTitle",
			COALESCE(c.context_prefix || E'\n' || c.content, c.content) AS content
		FROM retrieval.chunk c
		JOIN retrieval.document d ON d.id = c.document_id
		WHERE c.id IN (${sql.join(
			chunkIds.map((id) => sql`${id}`),
			sql`, `,
		)})
		  AND c.user_id = ${userId}
		  AND d.deleted_at IS NULL
		  ${source ? sql`AND d.source = ${source}` : sql``}
	`);

	for (const row of result.rows) {
		map.set(row.chunkId, {
			chunkId: row.chunkId,
			documentId: row.documentId,
			documentTitle: row.documentTitle,
			content: row.content,
		});
	}
	return map;
}
