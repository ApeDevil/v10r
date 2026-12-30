import { and, asc, eq, inArray, isNotNull, isNull, or, sql } from 'drizzle-orm';
import { db } from '#lib/server/db/index.ts';
import { user } from '#lib/server/db/schema/auth/_better-auth.ts';
import { tribe, tribeDecision, tribePost, tribeRating, tribeReport } from '#lib/server/db/schema/tribe/index.ts';
import type { TribePostStatus } from '#lib/tribe/discussion.ts';
import {
	ADMIN_CONTENT_DECISIONS,
	type TribeDecisionType,
	type TribeReportReason,
	type TribeReportTarget,
} from '#lib/tribe/reporting.ts';
import type { TribeSeed } from '#lib/tribe/seed.ts';

export const REVIEW_CASES_SHOWN = 25;
export const REPORTS_SHOWN_PER_CASE = 5;
const DECISIONS_SHOWN_PER_CASE = 5;

export interface ReviewCase {
	key: string;
	seed: TribeSeed;
	target: TribeReportTarget;
	content: { text: string | null; status: TribePostStatus; authorName: string; isDeleted: boolean } | null;
	isUrgent: boolean;
	reportCount: number;
	reports: { reason: TribeReportReason; note: string | null; createdAt: string }[];
	appeal: { text: string; appealedAt: string } | null;
	decisions: {
		type: TribeDecisionType;
		decidedAt: string;
		decidedBy: string | null;
		isAutomatic: boolean;
		reason: TribeReportReason | null;
		explanation: string | null;
	}[];
}

export interface ReviewQueue {
	cases: ReviewCase[];
	hasMore: boolean;
}

interface TargetRow {
	tribeId: string;
	postId: string | null;
	ratingId: string | null;
}

const keyOf = ({ tribeId, postId, ratingId }: TargetRow) => postId ?? ratingId ?? tribeId;

export async function listReviewQueue(): Promise<ReviewQueue> {
	const targetOf = <T extends typeof tribeReport | typeof tribeDecision>(table: T) => ({
		tribeId: table.tribeId,
		postId: table.postId,
		ratingId: table.ratingId,
	});
	const isUrgent = sql<boolean>`bool_or(${tribeReport.reason} = 'child_safety')`;
	const [reported, appealed] = await Promise.all([
		db
			.select({ ...targetOf(tribeReport), isUrgent, reportCount: sql<number>`count(*)::int` })
			.from(tribeReport)
			.where(eq(tribeReport.status, 'open'))
			.groupBy(tribeReport.tribeId, tribeReport.postId, tribeReport.ratingId)
			.orderBy(sql`${isUrgent} DESC`, sql`min(${tribeReport.createdAt})`, sql`min(${tribeReport.id})`)
			.limit(REVIEW_CASES_SHOWN + 1),
		db
			.select({ ...targetOf(tribeDecision), appeal: tribeDecision.appeal, appealedAt: tribeDecision.appealedAt })
			.from(tribeDecision)
			.where(and(isNotNull(tribeDecision.appealedAt), isNull(tribeDecision.appealSettledAt)))
			.orderBy(asc(tribeDecision.appealedAt), asc(tribeDecision.id))
			.limit(REVIEW_CASES_SHOWN + 1),
	]);

	const urgent = reported.filter((row) => row.isUrgent);
	const targets = new Map<string, TargetRow>();
	for (const row of [...urgent, ...appealed, ...reported]) {
		if (!targets.has(keyOf(row))) targets.set(keyOf(row), row);
	}
	const shown = [...targets.values()].slice(0, REVIEW_CASES_SHOWN);
	if (shown.length === 0) return { cases: [], hasMore: false };

	const [tribes, posts, ratings, reports, decisions] = await Promise.all([
		readTribes(shown),
		readPosts(shown),
		readCritiques(shown),
		readOpenReports(shown),
		readDecisions(shown),
	]);

	const cases = shown.map((row): ReviewCase => {
		const key = keyOf(row);
		const seed = tribes.get(row.tribeId);
		if (!seed) throw new Error('A report points to a tribe that is gone');
		const appeal = appealed.find((candidate) => keyOf(candidate) === key);
		const own = reports.filter((report) => keyOf(report) === key);
		return {
			key,
			seed,
			target: row.postId
				? { kind: 'post', postId: row.postId }
				: row.ratingId
					? { kind: 'critique', ratingId: row.ratingId }
					: { kind: 'seed' },
			content: posts.get(key) ?? ratings.get(key) ?? null,
			isUrgent: own.some((report) => report.isUrgent),
			reportCount: own[0]?.reportCount ?? 0,
			reports: own.map(({ reason, note, createdAt }) => ({ reason, note, createdAt: createdAt.toISOString() })),
			appeal:
				appeal?.appeal && appeal.appealedAt
					? { text: appeal.appeal, appealedAt: appeal.appealedAt.toISOString() }
					: null,
			decisions: decisions
				.filter((decision) => keyOf(decision) === key)
				.map(({ type, decidedAt, decidedBy, attribution, reason, explanation }) => ({
					type,
					decidedAt: decidedAt.toISOString(),
					decidedBy,
					isAutomatic: attribution === 'system',
					reason,
					explanation,
				})),
		};
	});
	return { cases, hasMore: targets.size > REVIEW_CASES_SHOWN };
}

const idsOf = (rows: readonly TargetRow[], column: 'postId' | 'ratingId') => rows.flatMap((row) => row[column] ?? []);

function aboutAny(table: typeof tribeReport | typeof tribeDecision, rows: readonly TargetRow[]) {
	const seedTribes = rows.filter((row) => !row.postId && !row.ratingId).map((row) => row.tribeId);
	return or(
		inArray(table.postId, idsOf(rows, 'postId')),
		inArray(table.ratingId, idsOf(rows, 'ratingId')),
		and(inArray(table.tribeId, seedTribes), isNull(table.postId), isNull(table.ratingId)),
	);
}

async function readTribes(rows: readonly TargetRow[]): Promise<Map<string, TribeSeed>> {
	const found = await db
		.select({ id: tribe.id, seedType: tribe.seedType, seedId: tribe.seedId })
		.from(tribe)
		.where(
			inArray(
				tribe.id,
				rows.map((row) => row.tribeId),
			),
		);
	return new Map(found.map(({ id, seedType, seedId }) => [id, { type: seedType, id: seedId }]));
}

async function readPosts(rows: readonly TargetRow[]) {
	const ids = idsOf(rows, 'postId');
	if (ids.length === 0) return new Map<string, NonNullable<ReviewCase['content']>>();
	const found = await db
		.select({
			id: tribePost.id,
			text: tribePost.body,
			status: tribePost.status,
			authorName: user.name,
			isDeleted: sql<boolean>`${tribePost.deletedAt} IS NOT NULL`,
		})
		.from(tribePost)
		.innerJoin(user, eq(user.id, tribePost.authorId))
		.where(inArray(tribePost.id, ids));
	return new Map(found.map(({ id, ...content }) => [id, content]));
}

async function readCritiques(rows: readonly TargetRow[]) {
	const ids = idsOf(rows, 'ratingId');
	if (ids.length === 0) return new Map<string, NonNullable<ReviewCase['content']>>();
	const found = await db
		.select({
			id: tribeRating.id,
			text: tribeRating.critique,
			status: tribeRating.critiqueStatus,
			authorName: user.name,
			isDeleted: sql<boolean>`${tribeRating.critique} IS NULL`,
		})
		.from(tribeRating)
		.innerJoin(user, eq(user.id, tribeRating.userId))
		.where(inArray(tribeRating.id, ids));
	return new Map(found.map(({ id, ...content }) => [id, content]));
}

async function readOpenReports(rows: readonly TargetRow[]) {
	const sameTarget = sql`PARTITION BY ${tribeReport.tribeId}, ${tribeReport.postId}, ${tribeReport.ratingId}`;
	const gravestThenOldest = sql`${tribeReport.reason} <> 'child_safety', ${tribeReport.createdAt}, ${tribeReport.id}`;
	const ranked = db.$with('ranked').as(
		db
			.select({
				tribeId: tribeReport.tribeId,
				postId: tribeReport.postId,
				ratingId: tribeReport.ratingId,
				reason: tribeReport.reason,
				note: tribeReport.note,
				createdAt: tribeReport.createdAt,
				position: sql<number>`row_number() OVER (${sameTarget} ORDER BY ${gravestThenOldest})`.as('position'),
				reportCount: sql<number>`(count(*) OVER (${sameTarget}))::int`.as('report_count'),
				isUrgent: sql<boolean>`bool_or(${tribeReport.reason} = 'child_safety') OVER (${sameTarget})`.as('is_urgent'),
			})
			.from(tribeReport)
			.where(and(eq(tribeReport.status, 'open'), aboutAny(tribeReport, rows))),
	);
	return db
		.with(ranked)
		.select()
		.from(ranked)
		.where(sql`${ranked.position} <= ${REPORTS_SHOWN_PER_CASE}`)
		.orderBy(ranked.position);
}

async function readDecisions(rows: readonly TargetRow[]) {
	const sameTarget = sql`PARTITION BY ${tribeDecision.tribeId}, ${tribeDecision.postId}, ${tribeDecision.ratingId}`;
	const ranked = db.$with('ranked').as(
		db
			.select({
				tribeId: tribeDecision.tribeId,
				postId: tribeDecision.postId,
				ratingId: tribeDecision.ratingId,
				type: tribeDecision.type,
				decidedAt: tribeDecision.decidedAt,
				decidedBy: user.name,
				attribution: tribeDecision.decidedByAttribution,
				reason: tribeDecision.reason,
				explanation: tribeDecision.explanation,
				position: sql<number>`row_number() OVER (${sameTarget} ORDER BY ${tribeDecision.decidedAt} DESC)`.as(
					'position',
				),
			})
			.from(tribeDecision)
			.leftJoin(user, eq(user.id, tribeDecision.decidedBy))
			.where(and(inArray(tribeDecision.type, [...ADMIN_CONTENT_DECISIONS]), aboutAny(tribeDecision, rows))),
	);
	return db
		.with(ranked)
		.select()
		.from(ranked)
		.where(sql`${ranked.position} <= ${DECISIONS_SHOWN_PER_CASE}`)
		.orderBy(ranked.position);
}
