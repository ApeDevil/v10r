import { and, desc, eq, gte, isNotNull, isNull } from 'drizzle-orm';
import type { AppealDecisionInput, DecisionNoticeQuery } from '#lib/schemas/tribe/reporting.ts';
import { db } from '#lib/server/db/index.ts';
import { tribe, tribeDecision, tribePost, tribeRating } from '#lib/server/db/schema/tribe/index.ts';
import type { AuthorDecisionNotice, TribeContentTarget } from '#lib/tribe/reporting.ts';
import { openTribe } from '../open-tribe.ts';
import { aboutTarget, decidedNow, latestWithholding, loadContent } from './reported-content.ts';
import { ReportingRefusedError } from './reporting-refusal.ts';

type StoredDecision = typeof tribeDecision.$inferSelect;

export async function appealDecision({ decisionId, appeal }: AppealDecisionInput, authorId: string): Promise<void> {
	await db.transaction(async (tx) => {
		const [found] = await tx
			.select({ decision: tribeDecision, seed: { type: tribe.seedType, id: tribe.seedId } })
			.from(tribeDecision)
			.innerJoin(tribe, eq(tribe.id, tribeDecision.tribeId))
			.where(eq(tribeDecision.id, decisionId));
		const target = found && decidedContent(found.decision);
		if (!target) throw new ReportingRefusedError('decision_not_found');

		const tribeId = await openTribe(tx, found.seed);
		const content = await loadContent(tx, tribeId, target);
		if (content?.authorId !== authorId) throw new ReportingRefusedError('decision_not_found');
		const current = await latestWithholding(tx, tribeId, target);
		if (content.status === 'visible' || content.isDeleted || current?.id !== decisionId) {
			throw new ReportingRefusedError('appeal_closed');
		}
		if (current.appealedAt) throw new ReportingRefusedError('already_appealed');
		await tx
			.update(tribeDecision)
			.set({ appeal, appealedAt: decidedNow })
			.where(and(eq(tribeDecision.id, decisionId), isNull(tribeDecision.appealedAt)));
	});
}

export async function readDecisionNotice(
	target: DecisionNoticeQuery,
	authorId: string,
): Promise<AuthorDecisionNotice | null> {
	const tribeId = await tribeWithheldFrom(target, authorId);
	if (!tribeId) return null;
	const withholding = await latestWithholding(db, tribeId, target);
	if (!withholding) return null;
	const [confirmation] = await db
		.select({ explanation: tribeDecision.explanation })
		.from(tribeDecision)
		.where(
			and(
				aboutTarget(tribeDecision, tribeId, target),
				eq(tribeDecision.type, 'uphold'),
				gte(tribeDecision.decidedAt, withholding.decidedAt),
			),
		)
		.orderBy(desc(tribeDecision.decidedAt))
		.limit(1);
	return {
		decisionId: withholding.id,
		type: withholding.type,
		reason: withholding.reason,
		explanation: confirmation?.explanation ?? withholding.explanation,
		isAutomatic: withholding.decidedByAttribution === 'system' && !confirmation,
		decidedAt: withholding.decidedAt.toISOString(),
		appeal: appealState(withholding),
	};
}

async function tribeWithheldFrom(target: TribeContentTarget, authorId: string): Promise<string | null> {
	if (target.kind === 'post') {
		const [post] = await db
			.select({ tribeId: tribePost.tribeId, status: tribePost.status })
			.from(tribePost)
			.where(and(eq(tribePost.id, target.postId), eq(tribePost.authorId, authorId), isNull(tribePost.deletedAt)));
		return post && post.status !== 'visible' ? post.tribeId : null;
	}
	const [rating] = await db
		.select({ tribeId: tribeRating.tribeId, status: tribeRating.critiqueStatus })
		.from(tribeRating)
		.where(and(eq(tribeRating.id, target.ratingId), eq(tribeRating.userId, authorId), isNotNull(tribeRating.critique)));
	return rating && rating.status !== 'visible' ? rating.tribeId : null;
}

function decidedContent({ postId, ratingId }: StoredDecision): TribeContentTarget | null {
	if (postId) return { kind: 'post', postId };
	return ratingId ? { kind: 'critique', ratingId } : null;
}

function appealState({ appealedAt, appealSettledAt }: StoredDecision): AuthorDecisionNotice['appeal'] {
	if (!appealedAt) return 'available';
	return appealSettledAt ? 'settled' : 'open';
}
