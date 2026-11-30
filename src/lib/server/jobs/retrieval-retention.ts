import { and, isNotNull, isNull, lt, ne, or } from 'drizzle-orm';
import { db } from '#lib/server/db/index.ts';
import { document } from '#lib/server/db/schema/retrieval/index.ts';
import { retentionCutoff } from '#lib/server/retention/index.ts';

/**
 * Empty the retrieval trash: hard-delete documents soft-deleted longer ago than the
 * `retrieval-trash` window. Their chunks — embeddings, the bulk of the bytes — go with them
 * by FK `ON DELETE CASCADE`, so a tombstone whose chunks an older ingest left behind is
 * repaired here too. A live document (`deleted_at IS NULL`) is never a candidate, and neither
 * is one whose graph cleanup is still open (`graph_mirror = 'pending_removal'`): the row is the
 * durable record of that obligation, so it stays until `retrieval-graph-cleanup` closes it.
 *
 * Returns the documents deleted.
 */
export async function retrievalRetention(): Promise<number> {
	const cutoff = retentionCutoff('retrieval-trash');

	const deleted = await db
		.delete(document)
		.where(
			and(
				isNotNull(document.deletedAt),
				lt(document.deletedAt, cutoff),
				or(isNull(document.graphMirror), ne(document.graphMirror, 'pending_removal')),
			),
		)
		.returning({ id: document.id });

	return deleted.length;
}
