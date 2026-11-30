/**
 * GDPR Art 17 erasure — one canonical definition of "delete everything".
 *
 * Deleting the auth.user row IS the relational erasure: nearly every user-keyed
 * table references it with onDelete: 'cascade' (sessions, accounts, preferences,
 * conversations, desk, notification links, palettes, retrieval documents+chunks). Idempotent.
 *
 * FOUR tables do NOT cascade, and each is handled explicitly inside one transaction
 * before the user row goes — a bare DELETE raises 23503 → 500 for any user who ever
 * wrote a post, issued a grant, or commented:
 *
 * - `blog.post.author_id` (RESTRICT) → REASSIGNED to another configured admin.
 *   Published writing is not the erasing user's personal data alone; the article
 *   survives with a new owner.
 * - `auth.grant.granted_by` (RESTRICT) → REASSIGNED likewise. The grant is a record
 *   of an administrative act on a THIRD party's account; erasing it would revoke
 *   someone else's capability.
 * - `blog.comment.author_id` (RESTRICT — it does NOT cascade) → HARD-DELETED. A
 *   comment is the user's own speech under their own name, so Art 17 takes it.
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
 * Reassignment needs a destination. When the erasing user is the ONLY configured
 * admin there is nobody to hand the rows to, and silently deleting a third party's
 * grant is not an option — the erasure is refused with SoleAdminBlockedError
 * (surfaced as 409, not 500) until another admin is configured.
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
 *    erasure is retried. Otherwise the reassignments and deletes below run and the user row goes.
 *
 * A stop after stage 1 is reported honestly (`ErasureIncompleteError`): the account still
 * exists, and documents, graph data or objects may already be gone. Retrying resumes safely.
 */

import { DeleteObjectCommand } from '@aws-sdk/client-s3';
import { eq } from 'drizzle-orm';
import { getAdminUserIds } from '#lib/server/auth/admin-ids.ts';
import { db } from '#lib/server/db/index.ts';
import { user } from '#lib/server/db/schema/auth/_better-auth.ts';
import { grant } from '#lib/server/db/schema/auth/grant.ts';
import { comment } from '#lib/server/db/schema/blog/comment.ts';
import { post } from '#lib/server/db/schema/blog/post.ts';
import { imageAsset } from '#lib/server/db/schema/showcase/image-metadata.ts';
import { describeFailure } from '#lib/server/errors/index.ts';
import { eraseSubmitterFeedback } from '#lib/server/feedback/index.ts';
import { deleteUserGraph, graphConfigured } from '#lib/server/graph/index.ts';
import { ownerGraphFootprintState, withdrawOwnerDocuments } from '#lib/server/retrieval/index.ts';
import { deleteImagemetaObject } from '#lib/server/store/image.ts';
import { BUCKET, s3 } from '#lib/server/store/index.ts';

/**
 * Erasure refused: the user is the only configured admin AND owns rows that must be
 * reassigned rather than destroyed. Thrown from inside the transaction, so nothing is
 * deleted. Call sites map this to 409 — it is a resolvable configuration state, not a bug.
 */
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

export class SoleAdminBlockedError extends Error {
	readonly code = 'sole_admin_blocked';

	constructor(
		message = 'Cannot erase the last configured admin while blog posts or grants reference them. Add another admin to ADMIN_USER_ID first.',
	) {
		super(message);
		this.name = 'SoleAdminBlockedError';
	}
}

/**
 * Delete the user's R2 objects.
 *
 * MUST run BEFORE the user delete: `image.asset` cascades on user delete, so once
 * the rows are gone the storage keys are unrecoverable and every object is
 * orphaned in the bucket forever — erasure that leaves the actual images behind.
 *
 * Returns how many deletes failed. Erasure stops on any failure (the keys live only in the rows
 * the final step deletes), so a retry can still find and delete them.
 *
 * Blog assets are deliberately NOT swept — `blog.asset.uploader_id` is
 * `SET NULL`, so those rows outlive the uploader by design.
 */
async function sweepUserObjects(userId: string): Promise<number> {
	let failed = 0;
	try {
		const rows = await db
			.select({ storageKey: imageAsset.storageKey })
			.from(imageAsset)
			.where(eq(imageAsset.userId, userId));

		for (const { storageKey } of rows) {
			try {
				await deleteImagemetaObject(storageKey);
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
	return failed;
}

/** Whether a post or a grant still names the user (two cheap existence probes). */
async function referencesNeedingReassignment(conn: Pick<typeof db, 'select'>, userId: string): Promise<boolean> {
	const [blockingPost] = await conn.select({ id: post.id }).from(post).where(eq(post.authorId, userId)).limit(1);
	const [blockingGrant] = await conn.select({ id: grant.id }).from(grant).where(eq(grant.grantedBy, userId)).limit(1);
	return Boolean(blockingPost || blockingGrant);
}

export async function deleteUserData(userId: string): Promise<void> {
	// Never hand the rows to the user being erased — that would re-create the FK we are
	// clearing. `find` also gives us the first-listed admin, the canonical system author.
	const reassignTo = getAdminUserIds().find((id) => id !== userId) ?? null;
	// Refuse before anything is touched; the transaction below checks again under lock.
	if (!reassignTo && (await referencesNeedingReassignment(db, userId))) throw new SoleAdminBlockedError();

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
	if ((await sweepUserObjects(userId)) > 0) throw new ErasureIncompleteError('objects');

	// 4. Relational erasure.
	await db.transaction(async (tx) => {
		// Lock the account: a document insert references it (FOR KEY SHARE) and now waits, then
		// fails once the row is gone. Anything committed before the lock is visible below.
		await tx.select({ id: user.id }).from(user).where(eq(user.id, userId)).for('update');
		const since = await ownerGraphFootprintState(userId, tx);
		if (since.liveMirrored > 0 || since.writesInFlight > 0) throw new ErasureIncompleteError('write_in_flight');

		if (reassignTo) {
			await tx.update(post).set({ authorId: reassignTo }).where(eq(post.authorId, userId));
			await tx.update(grant).set({ grantedBy: reassignTo }).where(eq(grant.grantedBy, userId));
		} else {
			// Sole (or unconfigured) admin: erasure is only legal if nothing references them.
			if (await referencesNeedingReassignment(tx, userId)) throw new SoleAdminBlockedError();
		}

		// Feedback first: in-development rows become shells that survive the cascade below.
		await eraseSubmitterFeedback(tx, userId);

		// The user's own speech — RESTRICT, so it must go explicitly. GDPR-correct: hard delete.
		await tx.delete(comment).where(eq(comment.authorId, userId));

		await tx.delete(user).where(eq(user.id, userId));
	});
}
