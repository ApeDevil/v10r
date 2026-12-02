/**
 * GDPR Art 17 erasure — one canonical definition of "delete everything".
 *
 * Deleting the auth.user row IS the relational erasure: nearly every user-keyed
 * table references it with onDelete: 'cascade' (sessions, accounts, preferences,
 * conversations, desk, notification links, palettes, retrieval documents+chunks). Idempotent.
 *
 * Some references do NOT cascade, and each is handled explicitly inside the final transaction
 * before the user row goes (a bare DELETE would raise 23503):
 *
 * - **Historical actors are erased, never replaced** (Stage 8B, `actor-attribution.ts`). The
 *   reference becomes NULL and its attribution `erased`: `blog.post.author_id`,
 *   `blog.revision.author_id`, `auth.grant.granted_by` / `revoked_by`,
 *   `auth.grant_request.resolved_by`. The FKs are RESTRICT, so a path that forgets one fails
 *   instead of silently dropping who acted. No row is handed to another admin: that would
 *   fabricate authorship and grant provenance. The post and the grant survive (a grant is an
 *   act on a third party's account; published writing outlives its byline).
 * - **Folder placements** whose folder is about to cascade away are moved to root first
 *   (`desk.file`, `blog.asset`, and the erased author's posts). Each placement FK is a
 *   composite `(folder_id, owner)` with NO ACTION, so a folder that still holds rows cannot go.
 * - `blog.comment.author_id` (RESTRICT) → HARD-DELETED. A comment is the user's own speech
 *   under their own name, so Art 17 takes it.
 *
 * Feedback splits by status (`eraseSubmitterFeedback`, docs/blueprint/feedback/
 *   request-driven-development.md §R.1): a row that never held engineering state CASCADES
 *   with the user; a row in development or released is UNLINKED and cleared to a shell that
 *   keeps engineering continuity (status, category, route pattern, version) and nothing that
 *   identifies or correlates with the submitter.
 *
 * Everything under `retrieval.*` (documents, chunks, collections, corpus maps) cascades
 * from the user row; a RESTRICT junction that once needed a pre-delete here is gone.
 *
 * No admin is needed for any of this, so erasing the only configured admin is allowed. Admin
 * authority is the `ADMIN_USER_ID` list, not a column: erasing that account removes no data
 * the others depend on, and the operator updates the list.
 *
 * Analytics splits across the two lanes, and they erase differently:
 * - `analytics.user_events` IS erased, automatically. Its `user_id` FK cascades,
 *   which is exactly why that FK must stay 'cascade' and never become 'set null'.
 * - `analytics.events` / `analytics.sessions` are NOT erased and must not be.
 *   They are keyed by a hashed visitorId with no user reference, so there is
 *   nothing to match a user against — and manufacturing a match would require
 *   the re-identification path this architecture deliberately does not have.
 *   They age out on their own 60-day retention instead.
 * - `debugOwnerId` / `pairedAdminUserId` use 'set null': the event survives, the
 *   attribution to a since-deleted admin does not.
 *
 * Postgres CASCADE does not reach Neo4j or object storage, so erasure runs in stages, each
 * idempotent, and the account row (the only durable record of what is still owed) goes LAST:
 *
 * 1. **Withdrawal fence** (one transaction): every retrieval document of the user is retired.
 *    From here none of their graph facts is authorized, no in-flight ingest can publish, and no
 *    graph write can be claimed (R-1: claims need a live document).
 * 2. **Graph sweep**: the user's whole retrieval graph is deleted. It waits for nothing: if a
 *    graph write still holds its lease, erasure stops here and is retried. A deployment without
 *    graph configuration does not prove the graph holds nothing: if Postgres records any
 *    document that is or may be mirrored, erasure stops rather than forget it.
 * 3. **Object sweep**: the user's stored objects. A failed object delete stops the erasure too:
 *    the keys live only in rows the final step deletes.
 * 4. **Relational erasure** (one transaction, user row locked so no new document can reference
 *    it): a document that is or may become mirrored, or a write lease taken since the fence,
 *    means data could have reached the graph after the sweep, so the transaction aborts and the
 *    erasure is retried. Otherwise the actor erasures and deletes below run and the user row goes.
 *
 * A stop after stage 1 is reported honestly (`ErasureIncompleteError`): the account still
 * exists, and documents, graph data or objects may already be gone. Retrying resumes safely.
 */

import { DeleteObjectCommand } from '@aws-sdk/client-s3';
import { eq } from 'drizzle-orm';
import { db } from '#lib/server/db/index.ts';
import { user } from '#lib/server/db/schema/auth/_better-auth.ts';
import { grant } from '#lib/server/db/schema/auth/grant.ts';
import { grantRequest } from '#lib/server/db/schema/auth/grant-request.ts';
import { asset } from '#lib/server/db/schema/blog/asset.ts';
import { comment } from '#lib/server/db/schema/blog/comment.ts';
import { post } from '#lib/server/db/schema/blog/post.ts';
import { revision } from '#lib/server/db/schema/blog/revision.ts';
import { file as deskFile } from '#lib/server/db/schema/desk/file.ts';
import { imageAsset } from '#lib/server/db/schema/showcase/image-metadata.ts';
import { describeFailure } from '#lib/server/errors/index.ts';
import { eraseSubmitterFeedback } from '#lib/server/feedback/index.ts';
import { deleteUserGraph, graphConfigured } from '#lib/server/graph/index.ts';
import { ownerGraphFootprintState, withdrawOwnerDocuments } from '#lib/server/retrieval/index.ts';
import { deleteImagemetaObject } from '#lib/server/store/image.ts';
import { BUCKET, s3 } from '#lib/server/store/index.ts';

/**
 * Erasure stopped before the account row was deleted: the graph could not be swept (or its
 * absence could not be established), an object delete failed, or a write may have landed after
 * the sweep. The account still exists; some of its data may already have been removed. Call
 * sites map this to 503 and the user retries; every stage is idempotent.
 */
export class ErasureIncompleteError extends Error {
	readonly code = 'erasure_incomplete';

	constructor(
		/** Where it stopped (logged; never shown). */
		readonly stage: 'graph_unreachable' | 'graph_unconfigured' | 'write_in_flight' | 'objects',
		message = 'Account deletion could not finish. Your account still exists, and some of its data may already have been removed. Please try again later.',
	) {
		super(message);
		this.name = 'ErasureIncompleteError';
	}
}

/**
 * Delete the user's R2 objects.
 *
 * MUST run BEFORE the user delete: `image.asset` cascades on user delete, so once
 * the rows are gone the storage keys are unrecoverable and every object is
 * orphaned in the bucket forever — erasure that leaves the actual images behind.
 *
 * Returns how many deletes failed and which image keys were deleted. Erasure stops on any
 * failure (the keys live only in the rows the final step deletes), so a retry can still find and
 * delete them; and the final step refuses to delete a row whose object this sweep did not
 * delete (an upload that committed after the sweep), so its key is never lost either.
 *
 * Blog assets are deliberately NOT swept — `blog.asset.uploader_id` is
 * `SET NULL`, so those rows outlive the uploader by design.
 */
async function sweepUserObjects(userId: string): Promise<{ failed: number; swept: Set<string> }> {
	let failed = 0;
	const swept = new Set<string>();
	try {
		const rows = await db
			.select({ storageKey: imageAsset.storageKey })
			.from(imageAsset)
			.where(eq(imageAsset.userId, userId));

		for (const { storageKey } of rows) {
			try {
				await deleteImagemetaObject(storageKey);
				swept.add(storageKey);
			} catch (err) {
				failed++;
				console.error(`[privacy] R2 image delete failed ${describeFailure(err, { storageKey })}`);
			}
		}
	} catch (err) {
		failed++;
		console.error(`[privacy] R2 image sweep failed ${describeFailure(err)}`);
	}

	// Avatar keys are derived, not stored in their own table — read the current
	// pointer off the user row while it still exists.
	try {
		const [row] = await db.select({ image: user.image }).from(user).where(eq(user.id, userId)).limit(1);
		if (s3 && row?.image?.startsWith('/avatars/')) {
			await s3.send(new DeleteObjectCommand({ Bucket: BUCKET, Key: row.image.slice(1) }));
		}
	} catch (err) {
		failed++;
		console.error(`[privacy] R2 avatar delete failed ${describeFailure(err)}`);
	}
	return { failed, swept };
}

export async function deleteUserData(userId: string): Promise<void> {
	// 1. Withdrawal fence.
	await withdrawOwnerDocuments(userId);

	// 2. Graph sweep.
	const graph = await ownerGraphFootprintState(userId);
	if (graph.writesInFlight > 0) throw new ErasureIncompleteError('write_in_flight');
	if (graphConfigured()) {
		try {
			await deleteUserGraph(userId);
		} catch (err) {
			console.error(`[privacy] Neo4j graph sweep failed; erasure incomplete ${describeFailure(err)}`);
			throw new ErasureIncompleteError('graph_unreachable');
		}
	} else if (graph.mayHaveGraphData) {
		console.error('[privacy] graph not configured but documents may be mirrored; erasure incomplete');
		throw new ErasureIncompleteError('graph_unconfigured');
	}

	// 3. Object sweep. Order matters: object keys live in rows that the cascade is about to erase.
	const objects = await sweepUserObjects(userId);
	if (objects.failed > 0) throw new ErasureIncompleteError('objects');

	// 4. Relational erasure.
	await db.transaction(async (tx) => {
		// Lock the account: a document insert references it (FOR KEY SHARE) and now waits, then
		// fails once the row is gone. Anything committed before the lock is visible below.
		await tx.select({ id: user.id }).from(user).where(eq(user.id, userId)).for('update');
		const since = await ownerGraphFootprintState(userId, tx);
		if (since.liveMirrored > 0 || since.writesInFlight > 0) throw new ErasureIncompleteError('write_in_flight');
		// An object stored after the sweep: its row would cascade away below and its key with it.
		const stored = await tx
			.select({ storageKey: imageAsset.storageKey })
			.from(imageAsset)
			.where(eq(imageAsset.userId, userId));
		if (stored.some(({ storageKey }) => !objects.swept.has(storageKey))) throw new ErasureIncompleteError('objects');

		// Historical actors: erased, never reassigned (no fabricated authorship or provenance).
		await tx
			.update(post)
			.set({ authorId: null, authorAttribution: 'erased', folderId: null })
			.where(eq(post.authorId, userId));
		await tx.update(revision).set({ authorId: null, authorAttribution: 'erased' }).where(eq(revision.authorId, userId));
		await tx.update(grant).set({ grantedBy: null, grantedByAttribution: 'erased' }).where(eq(grant.grantedBy, userId));
		await tx.update(grant).set({ revokedBy: null, revokedByAttribution: 'erased' }).where(eq(grant.revokedBy, userId));
		await tx
			.update(grantRequest)
			.set({ resolvedBy: null, resolvedByAttribution: 'erased' })
			.where(eq(grantRequest.resolvedBy, userId));

		// Placements in folders that are about to cascade away move to root (NO ACTION FKs).
		await tx.update(asset).set({ folderId: null }).where(eq(asset.uploaderId, userId));
		await tx.update(deskFile).set({ folderId: null }).where(eq(deskFile.userId, userId));

		// Feedback first: in-development rows become shells that survive the cascade below.
		await eraseSubmitterFeedback(tx, userId);

		// The user's own speech — RESTRICT, so it must go explicitly. GDPR-correct: hard delete.
		await tx.delete(comment).where(eq(comment.authorId, userId));

		await tx.delete(user).where(eq(user.id, userId));
	});
}
