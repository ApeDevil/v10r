/**
 * Document retirement — the one door through which a retrieval document leaves the corpus.
 *
 * Postgres is the authority and Neo4j a derived mirror; the two never share a transaction,
 * so retirement is four separate, observable steps:
 *
 * 1. **Logical retirement** (`retireDocuments`, one Postgres transaction): the document is
 *    tombstoned and its chunks deleted, so tiers 1–3 cannot return it even when Neo4j is down,
 *    and every graph read excludes it from then on (`listGraphRetiredDocumentIds`).
 * 2. **Cleanup obligation**: the same transaction sets `graph_mirror = 'pending_removal'`
 *    for any document that may have a graph representation. The row is the durable record.
 * 3. **Physical deletion** (`settleGraphCleanup`): removes the document's chunks and its
 *    contributions to shared entities and relationships (`deleteDocumentGraph`).
 * 4. **Verified completion**: a read-back (`documentGraphRemains`) must find nothing before the
 *    obligation closes (`removed`). A failed or partial cleanup stays `pending_removal` and the
 *    `retrieval-graph-cleanup` job retries it; the retention job keeps the row until then.
 *
 * Every entry point goes through here: the REST and admin deletes, Desk unpin and file delete,
 * empty content, replacement of a re-ingested copy and the Desk sync reconcile. Account erasure
 * deletes the owner's whole graph instead (`privacy/mutations.ts`).
 */
import {
	closeGraphCleanup,
	listPendingGraphCleanups,
	liveDocumentOwner,
	type RetiredRow,
	type RetirementTarget,
	retireDocumentRows,
} from '#lib/server/db/retrieval/mutations.ts';
import { describeFailure } from '#lib/server/errors/index.ts';
import { deleteDocumentGraph, documentGraphRemains } from '#lib/server/graph/index.ts';

export type { RetirementTarget } from '#lib/server/db/retrieval/mutations.ts';

/** How far a document's graph cleanup got. */
export type GraphCleanupOutcome = 'removed' | 'pending';

/**
 * Retire documents (step 1 and 2), then try their graph cleanup at once (steps 3 and 4).
 * Returns the retired document ids. A cleanup that fails here is not an error for the
 * caller: the content is already out of retrieval and the obligation stays open for the job.
 */
export async function retireDocuments(target: RetirementTarget): Promise<string[]> {
	const retired = await retireDocumentRows(target);
	await settleRetired(retired);
	return retired.map((r) => r.id);
}

/** The admin door: retire one live document of any owner. Returns its title, or null. */
export async function retireDocumentAsAdmin(documentId: string): Promise<{ title: string } | null> {
	const owner = await liveDocumentOwner(documentId);
	if (!owner) return null;
	const retired = await retireDocuments({ ownerId: owner.ownerId, documentId });
	return retired.length > 0 ? { title: owner.title } : null;
}

async function settleRetired(rows: readonly RetiredRow[]): Promise<void> {
	for (const row of rows) {
		if (row.graphCleanupPending) await settleGraphCleanup(row.id, row.ownerId);
	}
}

/**
 * Steps 3 and 4 for one document: delete, read back, and close the obligation only when the
 * read-back is empty. Idempotent. Never throws: a Neo4j failure leaves the obligation open.
 */
export async function settleGraphCleanup(documentId: string, ownerId: string): Promise<GraphCleanupOutcome> {
	try {
		await deleteDocumentGraph(documentId, ownerId);
		const left = await documentGraphRemains(documentId, ownerId);
		if (left.chunks + left.entities + left.relationships > 0) {
			console.warn(
				`[retrieval:retire] graph cleanup incomplete documentId=${documentId} chunks=${left.chunks} entities=${left.entities} relationships=${left.relationships}`,
			);
			return 'pending';
		}
		await closeGraphCleanup(documentId);
		return 'removed';
	} catch (err) {
		console.warn(`[retrieval:retire] graph cleanup deferred ${describeFailure(err, { documentId })}`);
		return 'pending';
	}
}

/**
 * The `retrieval-graph-cleanup` job: retry every open obligation (oldest first, bounded per run).
 * Returns the obligations closed this run; the rest stay open and visible.
 */
export async function settleGraphCleanups(limit = 200): Promise<number> {
	let closed = 0;
	for (const { id, ownerId } of await listPendingGraphCleanups(limit)) {
		if ((await settleGraphCleanup(id, ownerId)) === 'removed') closed++;
	}
	return closed;
}
