import { and, desc, eq, inArray, isNull, ne, type SQL, sql } from 'drizzle-orm';
import type { DbHandle } from '#lib/server/db/index.ts';
import { tribe, tribeDecision, tribePost, tribeRating, type tribeReport } from '#lib/server/db/schema/tribe/index.ts';
import type { TribePostStatus } from '#lib/tribe/discussion.ts';
import type { TribeContentTarget, TribeReportTarget } from '#lib/tribe/reporting.ts';

export interface ReportedContent {
	authorId: string;
	status: TribePostStatus;
	isDeleted: boolean;
	changedAt: Date;
}

export async function loadContent(
	tx: DbHandle,
	tribeId: string,
	target: TribeContentTarget,
): Promise<ReportedContent | null> {
	if (target.kind === 'post') {
		const [post] = await tx
			.select()
			.from(tribePost)
			.where(and(eq(tribePost.id, target.postId), eq(tribePost.tribeId, tribeId)));
		if (!post) return null;
		return {
			authorId: post.authorId,
			status: post.status,
			isDeleted: post.deletedAt !== null,
			changedAt: post.editedAt ?? post.createdAt,
		};
	}
	const [rating] = await tx
		.select()
		.from(tribeRating)
		.where(and(eq(tribeRating.id, target.ratingId), eq(tribeRating.tribeId, tribeId)));
	if (!rating) return null;
	return {
		authorId: rating.userId,
		status: rating.critiqueStatus,
		isDeleted: rating.critique === null,
		changedAt: rating.updatedAt,
	};
}

export async function changeContentStatus(
	tx: DbHandle,
	tribeId: string,
	target: TribeContentTarget,
	from: TribePostStatus,
	to: TribePostStatus,
): Promise<void> {
	if (target.kind === 'critique') {
		await tx.update(tribeRating).set({ critiqueStatus: to }).where(eq(tribeRating.id, target.ratingId));
		return;
	}
	await tx.update(tribePost).set({ status: to }).where(eq(tribePost.id, target.postId));
	const visiblePosts = Number(to === 'visible') - Number(from === 'visible');
	if (visiblePosts === 0) return;
	await tx
		.update(tribe)
		.set({ postCount: sql`${tribe.postCount} + ${visiblePosts}` })
		.where(eq(tribe.id, tribeId));
}

export function targetColumns(target: TribeReportTarget): { postId: string | null; ratingId: string | null } {
	return {
		postId: target.kind === 'post' ? target.postId : null,
		ratingId: target.kind === 'critique' ? target.ratingId : null,
	};
}

export function aboutTarget(
	table: typeof tribeReport | typeof tribeDecision,
	tribeId: string,
	target: TribeReportTarget,
): SQL | undefined {
	if (target.kind === 'post') return and(eq(table.tribeId, tribeId), eq(table.postId, target.postId));
	if (target.kind === 'critique') return and(eq(table.tribeId, tribeId), eq(table.ratingId, target.ratingId));
	return and(eq(table.tribeId, tribeId), isNull(table.postId), isNull(table.ratingId));
}

export async function latestDecisionByPerson(tx: DbHandle, tribeId: string, target: TribeContentTarget) {
	const [decision] = await tx
		.select({ decidedAt: tribeDecision.decidedAt })
		.from(tribeDecision)
		.where(and(aboutTarget(tribeDecision, tribeId, target), ne(tribeDecision.decidedByAttribution, 'system')))
		.orderBy(desc(tribeDecision.decidedAt))
		.limit(1);
	return decision ?? null;
}

export async function latestWithholding(tx: DbHandle, tribeId: string, target: TribeContentTarget) {
	const [decision] = await tx
		.select()
		.from(tribeDecision)
		.where(and(aboutTarget(tribeDecision, tribeId, target), inArray(tribeDecision.type, ['hide', 'remove'])))
		.orderBy(desc(tribeDecision.decidedAt))
		.limit(1);
	return decision ?? null;
}

/** `now()` is the start of the transaction, which may lie before a decision this one waited for. */
export const decidedNow = sql`clock_timestamp()`;
