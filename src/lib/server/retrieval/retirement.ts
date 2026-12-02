/**
 * Document retirement — the one door through which a retrieval document leaves the corpus.
 *
 * Postgres is the authority and Neo4j a derived mirror; the two never share a transaction,
 * so retirement is four separate, observable steps:
 *
 * 1. **Logical retirement** (`retireDocuments`, one Postgres transaction): the document is
 *    tombstoned and its chunks deleted. Retirement is terminal, and it alone decides what may
 *    be shown: tiers 1–2 read live rows only, and every graph read admits a fact only while a
 *    LIVE, graph-eligible document supports it (`listGraphLiveDocumentIds`). Retired content is
 *    therefore unauthorized from this moment, whatever the graph still holds, Neo4j up or down,
 *    and whether or not a delayed write lands later.
 * 2. **Cleanup obligation**: the same transaction sets `graph_mirror = 'pending_removal'` for
 *    any document that may have a graph representation. The row is the durable record.
 * 3. **Physical deletion** (`settleGraphCleanup`): removes the document's chunks and its
 *    contributions to shared entities and relationships (`deleteDocumentGraph`).
 * 4. **Verified completion**: a read-back (`documentGraphRemains`) must find nothing before the
 *    obligation closes (`removed`), and it closes only at the generation observed BEFORE the
 *    deletion and only while no writer holds a lease. A graph write claims a lease and bumps
 *    the generation; its outcome bumps it again. So an observation taken while a write could
 *    still land never settles the obligation, and a cleanup never closes a newer one. A failed,
 *    partial or overtaken cleanup stays `pending_removal`; the `retrieval-graph-cleanup` job
 *    retries it, and the retention job keeps the row until then.
 *
 * Every entry point goes through here: the REST and admin deletes, Desk unpin and file delete,
 * empty content, replacement of a re-ingested copy, the Desk sync reconcile, and the
 * withdrawal fence of account erasure (`privacy/mutations.ts`), which then sweeps the owner's
 * whole graph.
 */

import {
	closeGraphCleanup,
	type GraphCleanupObligation,
	listPendingGraphCleanups,
	liveDocumentOwner,
	observeGraphCleanup,
	type RetiredRow,
	type RetirementTarget,
	retireDocumentRows,
} from '#lib/server/db/retrieval/mutations.ts';
import { graphFootprintStateWithin } from '#lib/server/db/retrieval/queries.ts';
import { describeFailure } from '#lib/server/errors/index.ts';
import { deleteDocumentGraph, documentGraphRemains } from '#lib/server/graph/index.ts';
import { GRAPH_WRITE_SETTLE_MS } from '../retrieval-shared/graph-write-config';

export type { RetirementTarget } from '#lib/server/db/retrieval/mutations.ts';

/**
 * How far a document's graph cleanup got: `removed` (verified and closed), `pending` (still
 * open: Neo4j failed, data remains, or the obligation moved since it was observed) or `leased`
 * (a writer may still write; nothing was closed).
 */
export type GraphCleanupOutcome = 'removed' | 'pending' | 'leased';

/**
 * Retire documents (step 1 and 2), then try their graph cleanup at once (steps 3 and 4).
 * Returns the retired document ids. A cleanup that fails here is not an error for the
 * caller: the content is already unauthorized and the obligation stays open for the job.
 */
export async function retireDocuments(target: RetirementTarget): Promise<string[]> {
	const retired = await retireDocumentRows(target);
	await settleRetired(retired);
	return retired.map((r) => r.id);
}

/**
 * Account erasure's withdrawal fence: retire every live document of the owner in one
 * transaction. From here no document of the owner can be published or claim a graph write, and
 * none of its graph facts is authorized. No per-document cleanup runs: erasure sweeps the
 * owner's whole graph next. Returns the number of documents withdrawn.
 */
export async function withdrawOwnerDocuments(ownerId: string): Promise<number> {
	return (await retireDocumentRows({ ownerId, everything: true })).length;
}

/** What Postgres knows about one owner's graph data, with the settle margin applied (erasure preflight and final check). */
export const ownerGraphFootprintState = (ownerId: string, conn?: Parameters<typeof graphFootprintStateWithin>[2]) =>
	graphFootprintStateWithin(ownerId, GRAPH_WRITE_SETTLE_MS, conn);

/** The admin door: retire one live document of any owner. Returns its title, or null. */
export async function retireDocumentAsAdmin(documentId: string): Promise<{ title: string } | null> {
	const owner = await liveDocumentOwner(documentId);
	if (!owner) return null;
	const retired = await retireDocuments({ ownerId: owner.ownerId, documentId });
	return retired.length > 0 ? { title: owner.title } : null;
}

async function settleRetired(rows: readonly RetiredRow[]): Promise<void> {
	for (const row of rows) {
		if (row.graphCleanupPending) await settleGraphCleanup(row.id);
	}
}

/**
 * Steps 3 and 4 for one document: observe the obligation, delete, read back, and close at the
 * observed generation only when the read-back is empty. Idempotent. Never throws: a Neo4j
 * failure leaves the obligation open.
 */
export async function settleGraphCleanup(documentId: string): Promise<GraphCleanupOutcome> {
	let observed: GraphCleanupObligation | null;
	try {
		observed = await observeGraphCleanup(documentId, GRAPH_WRITE_SETTLE_MS);
	} catch (err) {
		console.warn(`[retrieval:retire] graph cleanup deferred ${describeFailure(err, { documentId })}`);
		return 'pending';
	}
	if (!observed) return 'removed';
	return settleObserved(observed);
}

async function settleObserved(observed: GraphCleanupObligation): Promise<GraphCleanupOutcome> {
	const { id: documentId, ownerId } = observed;
	try {
		await deleteDocumentGraph(documentId, ownerId);
		// A writer may still land data after this deletion: delete what is there, but do not
		// close. The writer's outcome reopens the obligation at a new generation.
		if (observed.writeLeased) return 'leased';
		const left = await documentGraphRemains(documentId, ownerId);
		if (left.chunks + left.entities + left.relationships > 0) {
			console.warn(
				`[retrieval:retire] graph cleanup incomplete documentId=${documentId} chunks=${left.chunks} entities=${left.entities} relationships=${left.relationships}`,
			);
			return 'pending';
		}
		return (await closeGraphCleanup(documentId, observed.generation, GRAPH_WRITE_SETTLE_MS)) ? 'removed' : 'pending';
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
	for (const observed of await listPendingGraphCleanups(limit, GRAPH_WRITE_SETTLE_MS)) {
		if ((await settleObserved(observed)) === 'removed') closed++;
	}
	return closed;
}
