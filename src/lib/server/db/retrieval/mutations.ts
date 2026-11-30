import { and, eq, inArray, isNull, ne, sql } from 'drizzle-orm';
import { db } from '../index';
import { chunk, document } from '../schema/retrieval';

/** Which live documents of one owner a retirement takes. */
export type RetirementTarget =
	| { ownerId: string; documentId: string }
	/**
	 * Every live copy of one source (all ingest states). With `keepDocumentId` (a replacement),
	 * only the copies created BEFORE the kept one: two concurrent replacements of the same
	 * source then never retire each other, and the newest copy is the one that survives.
	 */
	| { ownerId: string; sourceUri: string; keepDocumentId?: string }
	/** Every live document of the owner (the withdrawal fence of account erasure). */
	| { ownerId: string; everything: true };

/** A document this call retired, and whether its graph data is now an open cleanup obligation. */
export interface RetiredRow {
	id: string;
	ownerId: string;
	graphCleanupPending: boolean;
}

/** An open graph cleanup obligation as a cleanup worker observes it. */
export interface GraphCleanupObligation {
	id: string;
	ownerId: string;
	/** The generation observed; the obligation closes only while it is unchanged. */
	generation: number;
	/** A writer may still be writing: nothing observed now can settle the obligation. */
	writeLeased: boolean;
}

function retirementScope(target: RetirementTarget) {
	if ('documentId' in target) return eq(document.id, target.documentId);
	if ('everything' in target) return undefined;
	if (!target.keepDocumentId) return eq(document.sourceUri, target.sourceUri);
	const kept = db
		.select({ createdAt: document.createdAt })
		.from(document)
		.where(eq(document.id, target.keepDocumentId));
	return and(
		eq(document.sourceUri, target.sourceUri),
		ne(document.id, target.keepDocumentId),
		// Older than the kept copy (ties by id), never a newer concurrent one.
		sql`(${document.createdAt}, ${document.id}) < ((${kept}), ${target.keepDocumentId})`,
	);
}

/**
 * Logical retirement, in one Postgres transaction: tombstone the documents, hard-delete their
 * chunks (so no tier can return them, Neo4j up or down) and open the graph cleanup obligation
 * for any document that may have a graph representation. A document never mirrored
 * (`skipped`) or already cleaned (`removed`) keeps that state; a write lease is kept, so a
 * write still in flight holds its cleanup back until it ends or the lease expires.
 *
 * Retirement is terminal: a retired document never becomes live again and its id is never
 * reused, which is what lets every graph read authorize facts by the LIVE documents alone.
 * A copy still being ingested is retired too: its publish and its graph-write claim are
 * conditional on the document being live, so a delayed ingest cannot bring it back.
 */
export async function retireDocumentRows(target: RetirementTarget): Promise<RetiredRow[]> {
	return db.transaction(async (tx) => {
		const rows = await tx
			.update(document)
			.set({
				deletedAt: new Date(),
				updatedAt: new Date(),
				graphMirror: sql`CASE WHEN ${document.graphMirror} IN ('skipped', 'removed') THEN ${document.graphMirror} ELSE 'pending_removal'::retrieval.document_graph_mirror END`,
			})
			.where(and(eq(document.userId, target.ownerId), isNull(document.deletedAt), retirementScope(target)))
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
 * True while a document's graph write may still land: its lease, plus the settle margin the
 * caller names (`GRAPH_WRITE_SETTLE_MS`, `retrieval-shared/graph-write-config.ts`) — a lease's
 * end is not proof the remote statement stopped. The lease survives an uncertain outcome
 * (`recordGraphMirror`), so this holds after a lost answer exactly as during the write.
 */
export const graphWriteMayLand = (settleMs: number) =>
	sql<boolean>`coalesce(${document.graphWriteLeaseUntil} + make_interval(secs => ${settleMs / 1000}) >= now(), false)`;

/**
 * Claim the right to write a document's graph for one write phase: only a LIVE document in
 * `writing` can be claimed. The claim takes the write lease and bumps the generation. Returns
 * false when the document was retired meanwhile: the writer then writes nothing more.
 */
export async function claimGraphWrite(documentId: string, leaseMs: number): Promise<boolean> {
	const rows = await db
		.update(document)
		.set({
			graphWriteLeaseUntil: sql`now() + make_interval(secs => ${leaseMs / 1000})`,
			graphGeneration: sql`${document.graphGeneration} + 1`,
		})
		.where(and(eq(document.id, documentId), isNull(document.deletedAt), eq(document.graphMirror, 'writing')))
		.returning({ id: document.id });
	return rows.length > 0;
}

/**
 * Reopen a live document's failed graph derivation for a retry: `failed` → `writing`, at a new
 * generation. Only one caller wins (the row's own condition), and a retired document is never
 * reopened, so the write fence holds for the retry as for the first write. Refused while the
 * failed attempt's statements may still land (`graphWriteMayLand`): a retry never races the
 * write it replaces.
 */
export async function reopenFailedGraphWrite(documentId: string, settleMs: number): Promise<boolean> {
	const rows = await db
		.update(document)
		.set({
			graphMirror: 'writing',
			graphWriteLeaseUntil: null,
			graphGeneration: sql`${document.graphGeneration} + 1`,
		})
		.where(
			and(
				eq(document.id, documentId),
				isNull(document.deletedAt),
				eq(document.status, 'ready'),
				eq(document.graphMirror, 'failed'),
				sql`NOT ${graphWriteMayLand(settleMs)}`,
			),
		)
		.returning({ id: document.id });
	return rows.length > 0;
}

/**
 * How a graph write ended, as the writer knows it.
 * - `written`: every statement answered and the graph is complete (confirmed completion).
 * - `failed`: the write stopped, and every statement sent is known to have ended (the server
 *   answered, or the failure came before or between statements).
 * - `uncertain`: a statement's answer was lost (client timeout, dropped connection, gateway
 *   error). It may still be running and may still commit: the lease, and with it the settle
 *   deadline, is kept (R-1). Recorded as `failed`, retryable once the deadline has passed.
 */
export type GraphWriteOutcome = 'written' | 'failed' | 'uncertain';

/**
 * Record the outcome of a graph write. A confirmed outcome (`written`, `failed`) releases the
 * lease; an `uncertain` one keeps it, so cleanup, erasure and a retry still wait out the settle
 * margin. On a live document the outcome is the state. On a document retired during the write
 * the obligation is (re)opened instead, at a new generation, and false is returned: the write may
 * have landed after a cleanup observed the graph, so that observation can no longer settle it and
 * the caller must clean up again.
 */
export async function recordGraphMirror(documentId: string, outcome: GraphWriteOutcome): Promise<boolean> {
	// An uncertain outcome leaves the lease exactly as the last claim set it.
	const lease = outcome === 'uncertain' ? {} : { graphWriteLeaseUntil: null };
	const kept = await db
		.update(document)
		.set({
			graphMirror: outcome === 'written' ? 'written' : 'failed',
			...lease,
			graphGeneration: sql`${document.graphGeneration} + 1`,
		})
		.where(and(eq(document.id, documentId), isNull(document.deletedAt)))
		.returning({ id: document.id });
	if (kept.length > 0) return true;
	await db
		.update(document)
		.set({ graphMirror: 'pending_removal', ...lease, graphGeneration: sql`${document.graphGeneration} + 1` })
		.where(eq(document.id, documentId));
	return false;
}

/**
 * Record a finished graph cleanup: the obligation moves to `removed` only if it is still open
 * at the generation the cleanup observed and no writer holds a live lease. Returns false when
 * anything moved since the observation (a write landed, a claim was taken, another worker
 * settled it): the obligation then stays as it is and a later cleanup observes it afresh.
 */
export async function closeGraphCleanup(documentId: string, generation: number, settleMs: number): Promise<boolean> {
	const rows = await db
		.update(document)
		// An expired lease (a crashed writer) is cleared with it: a closed obligation has no writer.
		.set({ graphMirror: 'removed', graphWriteLeaseUntil: null })
		.where(
			and(
				eq(document.id, documentId),
				eq(document.graphMirror, 'pending_removal'),
				eq(document.graphGeneration, generation),
				sql`NOT ${graphWriteMayLand(settleMs)}`,
			),
		)
		.returning({ id: document.id });
	return rows.length > 0;
}

const obligationFields = (settleMs: number) => ({
	id: document.id,
	ownerId: document.userId,
	generation: document.graphGeneration,
	writeLeased: graphWriteMayLand(settleMs),
});

/** One document's open obligation as observed now, or null when none is open. */
export async function observeGraphCleanup(
	documentId: string,
	settleMs: number,
): Promise<GraphCleanupObligation | null> {
	const [row] = await db
		.select(obligationFields(settleMs))
		.from(document)
		.where(and(eq(document.id, documentId), eq(document.graphMirror, 'pending_removal')))
		.limit(1);
	return row ?? null;
}

/** Open graph cleanup obligations, oldest retirement first, as observed now. */
export async function listPendingGraphCleanups(limit: number, settleMs: number): Promise<GraphCleanupObligation[]> {
	return db
		.select(obligationFields(settleMs))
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
