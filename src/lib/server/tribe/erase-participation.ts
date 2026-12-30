import { and, eq, inArray, isNull, sql } from 'drizzle-orm';
import { union } from 'drizzle-orm/pg-core';
import type { DbHandle } from '#lib/server/db/index.ts';
import { user } from '#lib/server/db/schema/auth/_better-auth.ts';
import {
	tribe,
	tribeDecision,
	tribeMember,
	tribePost,
	tribeRating,
	tribeReport,
} from '#lib/server/db/schema/tribe/index.ts';

async function lockTribesOf(tx: DbHandle, userId: string): Promise<{ id: string }[]> {
	const counted = union(
		tx.select({ id: tribeMember.tribeId }).from(tribeMember).where(eq(tribeMember.userId, userId)),
		tx.select({ id: tribePost.tribeId }).from(tribePost).where(eq(tribePost.authorId, userId)),
		tx.select({ id: tribeRating.tribeId }).from(tribeRating).where(eq(tribeRating.userId, userId)),
	);
	return tx
		.select({ id: tribe.id })
		.from(tribe)
		.where(inArray(tribe.id, counted))
		.orderBy(tribe.id)
		.for('no key update');
}

/** Every act in a tribe locks the tribe and then the account, so an erasure in the other order would deadlock with it. */
export async function lockAccountForErasure(tx: DbHandle, userId: string): Promise<void> {
	await lockTribesOf(tx, userId);
	await tx.select({ id: user.id }).from(user).where(eq(user.id, userId)).for('update');
}

export async function eraseTribeParticipation(tx: DbHandle, userId: string): Promise<void> {
	const locked = await lockTribesOf(tx, userId);

	await tx.delete(tribePost).where(eq(tribePost.authorId, userId));
	await tx.delete(tribeRating).where(eq(tribeRating.userId, userId));
	await tx.delete(tribeMember).where(eq(tribeMember.userId, userId));
	await tx.update(tribeReport).set({ reporterId: null, note: null }).where(eq(tribeReport.reporterId, userId));
	await tx
		.update(tribeDecision)
		.set({ decidedBy: null, decidedByAttribution: 'erased' })
		.where(eq(tribeDecision.decidedBy, userId));

	if (locked.length === 0) return;
	const members = tx.$count(tribeMember, eq(tribeMember.tribeId, tribe.id));
	const visiblePosts = tx.$count(
		tribePost,
		and(eq(tribePost.tribeId, tribe.id), eq(tribePost.status, 'visible'), isNull(tribePost.deletedAt)),
	);
	const ratings = tx.$count(tribeRating, eq(tribeRating.tribeId, tribe.id));
	const stars = tx
		.select({ total: sql`coalesce(sum(${tribeRating.stars}), 0)` })
		.from(tribeRating)
		.where(eq(tribeRating.tribeId, tribe.id));
	await tx
		.update(tribe)
		.set({
			memberCount: sql`${members}`,
			postCount: sql`${visiblePosts}`,
			ratingCount: sql`${ratings}`,
			ratingTotal: sql`(${stars})`,
		})
		.where(
			inArray(
				tribe.id,
				locked.map(({ id }) => id),
			),
		);
}
