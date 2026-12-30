import { and, count, desc, eq, inArray, lte, ne } from 'drizzle-orm';
import type { FileTribeReportInput } from '#lib/schemas/tribe/reporting.ts';
import { createId } from '#lib/server/db/id.ts';
import { type DbHandle, db } from '#lib/server/db/index.ts';
import { tribeDecision, tribeMember, tribeReport } from '#lib/server/db/schema/tribe/index.ts';
import { reasonToHide, reportWeight, TRUSTED_AFTER_DAYS } from '#lib/tribe/report-trust.ts';
import type { TribeContentTarget } from '#lib/tribe/reporting.ts';
import { openTribe } from '../open-tribe.ts';
import {
	aboutTarget,
	changeContentStatus,
	decidedNow,
	latestDecisionByPerson,
	loadContent,
	type ReportedContent,
	targetColumns,
} from './reported-content.ts';
import { ReportingRefusedError } from './reporting-refusal.ts';

const DAY_MS = 24 * 60 * 60 * 1000;
const TRUSTED_REPORTS_WEIGHED = 50;

export interface FiledReport {
	alreadyReported: boolean;
	isNewChildSafetyCase: boolean;
	hiddenAuthorId: string | null;
}

interface Reporter {
	reporterId: string;
	seedAuthorId: string | null;
}

export async function fileReport(input: FileTribeReportInput, reporter: Reporter): Promise<FiledReport> {
	const { seed, target, reason } = input;
	return db.transaction(async (tx) => {
		const tribeId = await openTribe(tx, seed);
		const content = target.kind === 'seed' ? null : await loadContent(tx, tribeId, target);
		if (target.kind !== 'seed' && (!content || content.isDeleted)) throw new ReportingRefusedError('content_not_found');
		const authorId = content ? content.authorId : reporter.seedAuthorId;
		if (authorId === reporter.reporterId) throw new ReportingRefusedError('own_content');
		if (content?.status === 'removed') throw new ReportingRefusedError('content_removed');

		const reportId = await recordReport(tx, tribeId, input, reporter.reporterId);
		if (!reportId) return { alreadyReported: true, isNewChildSafetyCase: false, hiddenAuthorId: null };

		const isNewChildSafetyCase =
			reason === 'child_safety' && !(await hasOtherChildSafetyReport(tx, tribeId, input, reportId));
		const isHidden =
			target.kind !== 'seed' &&
			content?.status === 'visible' &&
			(await hideIfTrustedReportsSuffice(tx, tribeId, target, content, reporter.reporterId));
		return { alreadyReported: false, isNewChildSafetyCase, hiddenAuthorId: isHidden ? authorId : null };
	});
}

async function recordReport(
	tx: DbHandle,
	tribeId: string,
	{ target, reason, note }: FileTribeReportInput,
	reporterId: string,
): Promise<string | null> {
	const wording = { reason, note: note ?? null };
	const [filed] = await tx
		.insert(tribeReport)
		.values({ id: createId.tribeReport(), tribeId, ...targetColumns(target), reporterId, ...wording })
		.onConflictDoNothing()
		.returning({ id: tribeReport.id });
	if (filed) return filed.id;
	if (reason !== 'child_safety') return null;

	const [escalated] = await tx
		.update(tribeReport)
		.set({ ...wording, status: 'open', settledAt: null })
		.where(
			and(
				aboutTarget(tribeReport, tribeId, target),
				eq(tribeReport.reporterId, reporterId),
				ne(tribeReport.reason, 'child_safety'),
			),
		)
		.returning({ id: tribeReport.id });
	return escalated?.id ?? null;
}

async function hasOtherChildSafetyReport(
	tx: DbHandle,
	tribeId: string,
	{ target }: FileTribeReportInput,
	reportId: string,
): Promise<boolean> {
	const [other] = await tx
		.select({ id: tribeReport.id })
		.from(tribeReport)
		.where(
			and(
				aboutTarget(tribeReport, tribeId, target),
				eq(tribeReport.reason, 'child_safety'),
				eq(tribeReport.status, 'open'),
				ne(tribeReport.id, reportId),
			),
		)
		.limit(1);
	return other !== undefined;
}

async function hideIfTrustedReportsSuffice(
	tx: DbHandle,
	tribeId: string,
	target: TribeContentTarget,
	content: ReportedContent,
	newestReporterId: string,
): Promise<boolean> {
	const newest = await trustedReports(tx, tribeId, target, newestReporterId);
	if (!newest.some((report) => reportWeight(report) > 0)) return false;

	const personal = await latestDecisionByPerson(tx, tribeId, target);
	if (personal && personal.decidedAt >= content.changedAt) return false;

	const reason = reasonToHide(await trustedReports(tx, tribeId, target));
	if (!reason) return false;

	await changeContentStatus(tx, tribeId, target, 'visible', 'hidden');
	await tx.insert(tribeDecision).values({
		id: createId.tribeDecision(),
		tribeId,
		...targetColumns(target),
		type: 'hide',
		decidedByAttribution: 'system',
		decidedAt: decidedNow,
		reason,
	});
	return true;
}

async function trustedReports(tx: DbHandle, tribeId: string, target: TribeContentTarget, reporterId?: string) {
	const reports = await tx
		.select({ id: tribeReport.id, reporterId: tribeReport.reporterId, reason: tribeReport.reason })
		.from(tribeReport)
		.innerJoin(
			tribeMember,
			and(eq(tribeMember.tribeId, tribeReport.tribeId), eq(tribeMember.userId, tribeReport.reporterId)),
		)
		.where(
			and(
				aboutTarget(tribeReport, tribeId, target),
				eq(tribeReport.status, 'open'),
				lte(tribeMember.joinedAt, new Date(Date.now() - TRUSTED_AFTER_DAYS * DAY_MS)),
				reporterId ? eq(tribeReport.reporterId, reporterId) : undefined,
			),
		)
		.orderBy(desc(tribeReport.createdAt))
		.limit(TRUSTED_REPORTS_WEIGHED);
	if (reports.length === 0) return [];

	const settled = await tx
		.select({ reporterId: tribeReport.reporterId, status: tribeReport.status, reports: count() })
		.from(tribeReport)
		.where(
			and(
				inArray(
					tribeReport.reporterId,
					reports.flatMap((report) => report.reporterId ?? []),
				),
				ne(tribeReport.status, 'open'),
			),
		)
		.groupBy(tribeReport.reporterId, tribeReport.status);
	const settledAs = (id: string | null, status: 'upheld' | 'dismissed') =>
		settled.find((row) => row.reporterId === id && row.status === status)?.reports ?? 0;
	return reports.map((report) => ({
		reason: report.reason,
		upheld: settledAs(report.reporterId, 'upheld'),
		dismissed: settledAs(report.reporterId, 'dismissed'),
	}));
}
