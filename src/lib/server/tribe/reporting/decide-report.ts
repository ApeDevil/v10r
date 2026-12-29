import { and, inArray, isNotNull, isNull } from 'drizzle-orm';
import type { DecideReportInput } from '#lib/schemas/tribe/reporting.ts';
import { type AuditEventInput, recordAuditEvent } from '#lib/server/admin/index.ts';
import { createId } from '#lib/server/db/id.ts';
import { type DbHandle, db } from '#lib/server/db/index.ts';
import { tribeDecision, tribeReport } from '#lib/server/db/schema/tribe/index.ts';
import type { TribePostStatus } from '#lib/tribe/discussion.ts';
import type { TribeReportTarget } from '#lib/tribe/reporting.ts';
import { openTribe } from '../open-tribe.ts';
import {
	aboutTarget,
	changeContentStatus,
	decidedNow,
	loadContent,
	type ReportedContent,
	targetColumns,
} from './reported-content.ts';
import { ReportingRefusedError } from './reporting-refusal.ts';

type Administrator = Pick<AuditEventInput, 'actorId' | 'actorEmail' | 'ipAddress'>;
type ContentDecision = DecideReportInput['type'];

export type AuthorNews = 'hidden' | 'removed' | 'restored' | 'appeal_rejected';

export interface RecordedDecision {
	decisionId: string;
	authorId: string | null;
	news: AuthorNews | null;
}

const STATUS_CHANGES: Partial<Record<ContentDecision, { from: readonly TribePostStatus[]; to: TribePostStatus }>> = {
	hide: { from: ['visible'], to: 'hidden' },
	restore: { from: ['hidden', 'removed'], to: 'visible' },
	remove: { from: ['visible', 'hidden'], to: 'removed' },
};

export async function decideReport(input: DecideReportInput, administrator: Administrator): Promise<RecordedDecision> {
	const { seed, target, type, reason, explanation } = input;
	return db.transaction(async (tx) => {
		const tribeId = await openTribe(tx, seed);
		const content = target.kind === 'seed' ? null : await loadContent(tx, tribeId, target);
		if (target.kind !== 'seed' && !content) throw new ReportingRefusedError('content_not_found');
		if (content && !fits(type, content)) throw new ReportingRefusedError('decision_outdated');

		const statusChange = STATUS_CHANGES[type];
		if (target.kind !== 'seed' && content && statusChange) {
			await changeContentStatus(tx, tribeId, target, content.status, statusChange.to);
		}
		const settledReports = await settleReports(tx, tribeId, target, type);
		const settledAppeals = await settleAppeals(tx, tribeId, target);
		if (!statusChange && settledReports + settledAppeals === 0) throw new ReportingRefusedError('nothing_to_decide');

		const decisionId = createId.tribeDecision();
		await tx.insert(tribeDecision).values({
			id: decisionId,
			tribeId,
			...targetColumns(target),
			type,
			decidedBy: administrator.actorId,
			decidedByAttribution: 'known',
			decidedAt: decidedNow,
			reason,
			explanation,
		});
		await recordAuditEvent(
			{ ...administrator, action: `tribe.${type}`, targetType: 'tribe.decision', targetId: decisionId },
			tx,
		);
		return { decisionId, authorId: content?.authorId ?? null, news: newsForAuthor(type, settledAppeals > 0) };
	});
}

function fits(type: ContentDecision, content: ReportedContent): boolean {
	if (type === 'uphold') return content.isDeleted || content.status !== 'visible';
	if (type === 'dismiss') return content.isDeleted || content.status === 'visible';
	return !content.isDeleted && !!STATUS_CHANGES[type]?.from.includes(content.status);
}

function newsForAuthor(type: ContentDecision, isAppealSettled: boolean): AuthorNews | null {
	if (type === 'hide') return 'hidden';
	if (type === 'remove') return 'removed';
	if (type === 'restore') return 'restored';
	return type === 'uphold' && isAppealSettled ? 'appeal_rejected' : null;
}

async function settleReports(tx: DbHandle, tribeId: string, target: TribeReportTarget, type: ContentDecision) {
	const reportersWereWrong = type === 'restore' || type === 'dismiss';
	const settled = await tx
		.update(tribeReport)
		.set({ status: reportersWereWrong ? 'dismissed' : 'upheld', settledAt: decidedNow })
		.where(
			and(
				aboutTarget(tribeReport, tribeId, target),
				inArray(tribeReport.status, type === 'restore' ? ['open', 'upheld'] : ['open']),
			),
		)
		.returning({ id: tribeReport.id });
	return settled.length;
}

async function settleAppeals(tx: DbHandle, tribeId: string, target: TribeReportTarget) {
	const settled = await tx
		.update(tribeDecision)
		.set({ appealSettledAt: decidedNow })
		.where(
			and(
				aboutTarget(tribeDecision, tribeId, target),
				isNotNull(tribeDecision.appealedAt),
				isNull(tribeDecision.appealSettledAt),
			),
		)
		.returning({ id: tribeDecision.id });
	return settled.length;
}
