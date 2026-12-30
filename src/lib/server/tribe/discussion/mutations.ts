import { and, eq, gte, isNull, type SQL, sql } from 'drizzle-orm';
import type { CreateTribePostInput } from '#lib/schemas/tribe/discussion.ts';
import { createId } from '#lib/server/db/id.ts';
import { type DbHandle, db } from '#lib/server/db/index.ts';
import { tribe, tribeMember, tribePost } from '#lib/server/db/schema/tribe/index.ts';
import { type PublicTribePost, TRIBE_POST_EDIT_WINDOW_MS } from '#lib/tribe/discussion.ts';
import type { TribeSeed } from '#lib/tribe/seed.ts';
import { seedIs } from '../age/community-age-level.ts';
import { joinTribe, openTribe } from '../open-tribe.ts';
import { admitToDiscussion } from './admission.ts';
import { postColumns, toPublicPost } from './public-post.ts';
import { DiscussionRefusedError } from './refusal.ts';

export interface PostAuthor {
	id: string;
	name: string;
}

const isStanding = (postId: string, authorId: string) =>
	and(eq(tribePost.id, postId), eq(tribePost.authorId, authorId), isNull(tribePost.deletedAt));

async function lockTribe(tx: DbHandle, which: SQL | undefined): Promise<string | undefined> {
	const [found] = await tx.select({ id: tribe.id }).from(tribe).where(which).for('no key update');
	return found?.id;
}

export async function createTribePost(
	{ seed, body, clientNonce }: CreateTribePostInput,
	author: PostAuthor,
	locale: string,
): Promise<{ post: PublicTribePost; isRepeat: boolean }> {
	await admitToDiscussion(seed, { viewerId: author.id, locale });

	return db.transaction(async (tx) => {
		const tribeId = await openTribe(tx, seed);
		const [written] = await tx
			.insert(tribePost)
			.values({ id: createId.tribePost(), tribeId, authorId: author.id, body, clientNonce })
			.onConflictDoNothing({ target: [tribePost.authorId, tribePost.tribeId, tribePost.clientNonce] })
			.returning(postColumns);

		if (!written) {
			const [earlier] = await tx
				.select(postColumns)
				.from(tribePost)
				.where(
					and(
						eq(tribePost.authorId, author.id),
						eq(tribePost.tribeId, tribeId),
						eq(tribePost.clientNonce, clientNonce),
						isNull(tribePost.deletedAt),
					),
				);
			if (!earlier) throw new DiscussionRefusedError('post_not_found');
			return { post: toPublicPost({ ...earlier, authorName: author.name }, author.id), isRepeat: true };
		}

		await joinTribe(tx, tribeId, author.id);
		await tx
			.update(tribe)
			.set({
				postCount: sql`${tribe.postCount} + 1`,
				lastActivityAt: sql`greatest(${tribe.lastActivityAt}, now())`,
			})
			.where(eq(tribe.id, tribeId));
		return { post: toPublicPost({ ...written, authorName: author.name }, author.id), isRepeat: false };
	});
}

export async function editOwnTribePost(
	postId: string,
	body: string,
	author: PostAuthor,
	locale: string,
): Promise<PublicTribePost> {
	const [current] = await db
		.select({ type: tribe.seedType, id: tribe.seedId })
		.from(tribePost)
		.innerJoin(tribe, eq(tribe.id, tribePost.tribeId))
		.where(isStanding(postId, author.id));
	if (!current) throw new DiscussionRefusedError('post_not_found');
	await admitToDiscussion(current, { viewerId: author.id, locale });

	const [edited] = await db
		.update(tribePost)
		.set({ body, editedAt: sql`now()` })
		.where(
			and(
				isStanding(postId, author.id),
				eq(tribePost.status, 'visible'),
				gte(tribePost.createdAt, new Date(Date.now() - TRIBE_POST_EDIT_WINDOW_MS)),
			),
		)
		.returning(postColumns);
	if (edited) return toPublicPost({ ...edited, authorName: author.name }, author.id);

	const [refused] = await db.select({ status: tribePost.status }).from(tribePost).where(isStanding(postId, author.id));
	if (!refused) throw new DiscussionRefusedError('post_not_found');
	throw new DiscussionRefusedError(refused.status === 'visible' ? 'edit_window_over' : 'post_moderated');
}

export async function deleteOwnTribePost(postId: string, authorId: string): Promise<void> {
	await db.transaction(async (tx) => {
		const tribeOfPost = tx.select({ id: tribePost.tribeId }).from(tribePost).where(isStanding(postId, authorId));
		const tribeId = await lockTribe(tx, eq(tribe.id, tribeOfPost));
		if (!tribeId) throw new DiscussionRefusedError('post_not_found');

		const [deleted] = await tx
			.update(tribePost)
			.set({ body: null, deletedAt: sql`now()` })
			.where(isStanding(postId, authorId))
			.returning({ status: tribePost.status });
		if (!deleted) throw new DiscussionRefusedError('post_not_found');
		if (deleted.status !== 'visible') return;
		await tx
			.update(tribe)
			.set({ postCount: sql`${tribe.postCount} - 1` })
			.where(eq(tribe.id, tribeId));
	});
}

export async function joinOpenTribe(seed: TribeSeed, userId: string, locale: string): Promise<void> {
	await admitToDiscussion(seed, { viewerId: userId, locale });
	await db.transaction(async (tx) => {
		const tribeId = await lockTribe(tx, seedIs(seed));
		if (!tribeId) throw new DiscussionRefusedError('tribe_not_open');
		await joinTribe(tx, tribeId, userId);
	});
}

export async function leaveTribe(seed: TribeSeed, userId: string): Promise<void> {
	await db.transaction(async (tx) => {
		const tribeId = await lockTribe(tx, seedIs(seed));
		if (!tribeId) return;
		const left = await tx
			.delete(tribeMember)
			.where(and(eq(tribeMember.tribeId, tribeId), eq(tribeMember.userId, userId)))
			.returning({ userId: tribeMember.userId });
		if (left.length === 0) return;
		await tx
			.update(tribe)
			.set({ memberCount: sql`${tribe.memberCount} - 1` })
			.where(eq(tribe.id, tribeId));
	});
}
