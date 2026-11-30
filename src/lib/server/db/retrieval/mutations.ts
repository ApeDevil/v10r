import { and, eq, inArray, isNull, ne, sql } from 'drizzle-orm';
import { db } from '../index';
import { chunk, document } from '../schema/retrieval';

/** Which live documents of one owner a retirement takes. */
export type RetirementTarget =
	| { ownerId: string; documentId: string }
	/** Every live copy of one source (all ingest states), except the copy being kept. */
	| { ownerId: string; sourceUri: string; keepDocumentId?: string };

/** A document this call retired, and whether its graph data is now an open cleanup obligation. */
export interface RetiredRow {
	id: string;
	ownerId: string;
	graphCleanupPending: boolean;
}

/**
 * Logical retirement, in one Postgres transaction: tombstone the documents, hard-delete their
 * chunks (so no tier can return them, Neo4j up or down) and open the graph cleanup obligation
 * for any document that may have a graph representation. A document never mirrored
 * (`skipped`) or already cleaned (`removed`) keeps that state.
 *
 * A copy still being ingested is retired too: the ingest's final step is conditional on the
 * document being live, so a delayed ingest cannot bring retired content back.
 */
export async function retireDocumentRows(target: RetirementTarget): Promise<RetiredRow[]> {
	const scope =
		'documentId' in target
			? eq(document.id, target.documentId)
			: and(
					eq(document.sourceUri, target.sourceUri),
					target.keepDocumentId ? ne(document.id, target.keepDocumentId) : undefined,
				);
	return db.transaction(async (tx) => {
		const rows = await tx
			.update(document)
			.set({
				deletedAt: new Date(),
				updatedAt: new Date(),
				graphMirror: sql`CASE WHEN ${document.graphMirror} IN ('skipped', 'removed') THEN ${document.graphMirror} ELSE 'pending_removal'::retrieval.document_graph_mirror END`,
			})
			.where(and(eq(document.userId, target.ownerId), isNull(document.deletedAt), scope))
			.returning({ id: document.id, ownerId: document.userId, graphMirror: document.graphMirror });
		if (rows.length > 0) {
			await tx.delete(chunk).where(
				inArray(
					chunk.documentId,
					rows.map((r) => r.id),
				),
			);
		}
		return rows.map((r) => ({
			id: r.id,
			ownerId: r.ownerId,
			graphCleanupPending: r.graphMirror === 'pending_removal',
		}));
	});
}

/** The owner of a live document, for the admin door (no owner scope from the caller). */
export async function liveDocumentOwner(documentId: string): Promise<{ ownerId: string; title: string } | null> {
	const [row] = await db
		.select({ ownerId: document.userId, title: document.title })
		.from(document)
		.where(and(eq(document.id, documentId), isNull(document.deletedAt)))
		.limit(1);
	return row ?? null;
}

/**
 * Record a finished graph cleanup: only a document whose obligation is still open moves to
 * `removed`. Returns false when the obligation was not open (already settled, or reopened).
 */
export async function closeGraphCleanup(documentId: string): Promise<boolean> {
	const rows = await db
		.update(document)
		.set({ graphMirror: 'removed' })
		.where(and(eq(document.id, documentId), eq(document.graphMirror, 'pending_removal')))
		.returning({ id: document.id });
	return rows.length > 0;
}

/**
 * Record the outcome of an ingest's graph write. Applies only to a live document; when the
 * document was retired while its graph was being written, the obligation is (re)opened instead
 * and false is returned: the write may have landed after a cleanup already ran.
 */
export async function recordGraphMirror(documentId: string, outcome: 'written' | 'failed'): Promise<boolean> {
	const kept = await db
		.update(document)
		.set({ graphMirror: outcome })
		.where(and(eq(document.id, documentId), isNull(document.deletedAt)))
		.returning({ id: document.id });
	if (kept.length > 0) return true;
	await db.update(document).set({ graphMirror: 'pending_removal' }).where(eq(document.id, documentId));
	return false;
}

/** Open graph cleanup obligations, oldest retirement first. */
export async function listPendingGraphCleanups(limit: number): Promise<Array<{ id: string; ownerId: string }>> {
	return db
		.select({ id: document.id, ownerId: document.userId })
		.from(document)
		.where(eq(document.graphMirror, 'pending_removal'))
		.orderBy(document.deletedAt)
		.limit(limit);
}

/**
 * Re-stamp a document whose derivation key still matches its source: the stored copy was
 * verified current now, so readers that compare index time to the source's edit time must
 * not report it as stale. Content and chunks are untouched.
 */
export async function markDocumentCurrent(id: string, userId: string): Promise<void> {
	await db
		.update(document)
		.set({ updatedAt: new Date() })
		.where(and(eq(document.id, id), eq(document.userId, userId), isNull(document.deletedAt)));
}
