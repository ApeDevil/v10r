import type { PGlite } from '@electric-sql/pglite';
import { eq } from 'drizzle-orm';
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { DecideReportInput, FileTribeReportInput } from '#lib/schemas/tribe/reporting.ts';
import { adminAuditLog } from '#lib/server/db/schema/admin/index.ts';
import { user } from '#lib/server/db/schema/auth/_better-auth.ts';
import {
	tribe,
	tribeDecision,
	tribeMember,
	tribePost,
	tribeRating,
	tribeReport,
} from '#lib/server/db/schema/tribe/index.ts';
import { makeUser } from '#lib/server/test/fixtures.ts';
import type { TribeContentTarget } from '#lib/tribe/reporting.ts';

let testClient: PGlite;

vi.mock('#lib/server/db/index.ts', async () => {
	const { createTestDb } = await import('#lib/server/test/db.ts');
	const { db, client } = await createTestDb();
	testClient = client;
	return { db };
});

const { db } = await import('#lib/server/db/index.ts');
const { appealDecision, readDecisionNotice } = await import('./appeal.ts');
const { decideReport } = await import('./decide-report.ts');
const { fileReport } = await import('./file-report.ts');
const { listReviewQueue } = await import('./review-queue.ts');

const SEED = { type: 'pattern', id: 'comments' };
const TRIBE = 'trb_comments';
const POST = { kind: 'post', postId: 'tpo_1' } as const;
const CRITIQUE = { kind: 'critique', ratingId: 'trt_1' } as const;
const AUTHOR = 'author-1';
const ADMIN = { actorId: 'keeper-1', actorEmail: 'keeper@test.local' };
const LONG_AGO = new Date('2026-01-01T00:00:00Z');
const REGULARS = ['anna-reg', 'bert-reg', 'cleo-reg', 'dora-reg'];

afterAll(async () => {
	await testClient?.close();
});

beforeEach(async () => {
	for (const table of [tribeDecision, tribeReport, tribeRating, tribePost, tribeMember, tribe, adminAuditLog, user]) {
		await db.delete(table);
	}
	await db.insert(user).values([AUTHOR, ADMIN.actorId, ...REGULARS].map((id) => makeUser({ id, name: `Name ${id}` })));
	await db.insert(tribe).values({
		id: TRIBE,
		seedType: SEED.type,
		seedId: SEED.id,
		memberCount: 5,
		postCount: 1,
		ratingCount: 1,
		ratingTotal: 2,
	});
	await db
		.insert(tribeMember)
		.values([AUTHOR, ...REGULARS].map((userId) => ({ tribeId: TRIBE, userId, joinedAt: LONG_AGO })));
	await db.insert(tribePost).values({
		id: POST.postId,
		tribeId: TRIBE,
		authorId: AUTHOR,
		body: 'Buy my watches',
		clientNonce: 'aaaa-bbbb',
		createdAt: LONG_AGO,
	});
	await db.insert(tribeRating).values({
		id: CRITIQUE.ratingId,
		tribeId: TRIBE,
		userId: AUTHOR,
		stars: 2,
		critique: 'Weak',
		updatedAt: LONG_AGO,
	});
});

const report = (reporterId: string, overrides: Partial<FileTribeReportInput> = {}) =>
	fileReport({ seed: SEED, target: POST, reason: 'spam', ...overrides }, { reporterId, seedAuthorId: null });

const decide = (type: DecideReportInput['type'], overrides: Partial<DecideReportInput> = {}) =>
	decideReport(
		{
			seed: SEED,
			target: POST,
			type,
			reason: type === 'hide' || type === 'remove' ? 'spam' : undefined,
			explanation: `Because of ${type}`,
			...overrides,
		},
		ADMIN,
	);

async function reportsByRegulars(amount: number, overrides?: Partial<FileTribeReportInput>) {
	const outcomes = [];
	for (const reporterId of REGULARS.slice(0, amount)) outcomes.push(await report(reporterId, overrides));
	return outcomes;
}

const refusal = (attempt: Promise<unknown>) =>
	attempt.then(
		() => 'accepted',
		(error: { refusal?: string }) => error.refusal ?? error,
	);

const postNow = async () => (await db.select().from(tribePost))[0];
const tribeNow = async () => (await db.select().from(tribe))[0];
const reportStatuses = async () => (await db.select().from(tribeReport)).map(({ status }) => status);

async function noticeFor(target: TribeContentTarget = POST) {
	const notice = await readDecisionNotice(target, AUTHOR);
	if (!notice) throw new Error('The author got no notice');
	return notice;
}

describe('the threshold', () => {
	it('hides a post with the third trusted report, provisionally and with a reason', async () => {
		expect(await reportsByRegulars(2)).toEqual([
			{ alreadyReported: false, isNewChildSafetyCase: false, hiddenAuthorId: null },
			{ alreadyReported: false, isNewChildSafetyCase: false, hiddenAuthorId: null },
		]);
		expect(await postNow()).toMatchObject({ status: 'visible' });

		expect(await report(REGULARS[2])).toMatchObject({ hiddenAuthorId: AUTHOR });

		expect(await postNow()).toMatchObject({ status: 'hidden', body: 'Buy my watches' });
		expect(await tribeNow()).toMatchObject({ postCount: 0 });
		expect(await reportStatuses()).toEqual(['open', 'open', 'open']);
		expect(await db.select().from(tribeDecision)).toMatchObject([
			{ type: 'hide', postId: POST.postId, decidedBy: null, decidedByAttribution: 'system', reason: 'spam' },
		]);
	});

	it('hides a critique and leaves its stars in the total', async () => {
		await reportsByRegulars(3, { target: CRITIQUE });

		expect(await db.select().from(tribeRating)).toMatchObject([{ critiqueStatus: 'hidden', stars: 2 }]);
		expect(await tribeNow()).toMatchObject({ postCount: 1, ratingCount: 1, ratingTotal: 2 });
		expect(await postNow()).toMatchObject({ status: 'visible' });
	});

	it('hides nothing when only the seed is reported', async () => {
		await reportsByRegulars(4, { target: { kind: 'seed' } });
		expect(await db.select().from(tribeDecision)).toEqual([]);
		expect((await listReviewQueue()).cases).toMatchObject([{ target: { kind: 'seed' }, seed: SEED, reportCount: 4 }]);
	});

	it('counts one more report on a hidden post without a second decision', async () => {
		await reportsByRegulars(4);
		expect(await db.select().from(tribeDecision)).toHaveLength(1);
		expect(await tribeNow()).toMatchObject({ postCount: 0 });
	});
});

describe('repeated reports', () => {
	it('counts one person once', async () => {
		await report(REGULARS[0]);
		for (const reason of ['spam', 'harassment', 'other'] as const) {
			expect(await report(REGULARS[0], { reason })).toMatchObject({ alreadyReported: true, hiddenAuthorId: null });
		}
		expect(await db.select().from(tribeReport)).toMatchObject([{ reason: 'spam' }]);
		expect(await postNow()).toMatchObject({ status: 'visible' });
	});

	it('lets a person raise their own report to child safety, also after it was dismissed', async () => {
		await report(REGULARS[0]);
		await decide('dismiss');

		expect(await report(REGULARS[0], { reason: 'child_safety', note: 'Look again' })).toMatchObject({
			alreadyReported: false,
			isNewChildSafetyCase: true,
		});
		expect(await db.select().from(tribeReport)).toMatchObject([
			{ reason: 'child_safety', note: 'Look again', status: 'open', settledAt: null },
		]);
		expect(await report(REGULARS[0], { reason: 'child_safety' })).toMatchObject({ alreadyReported: true });
	});
});

describe('who carries weight', () => {
	it('lets no crowd of new accounts hide a post, inside or outside the tribe', async () => {
		const crowd = Array.from({ length: 12 }, (_, index) => `${String(index).padStart(2, '0')}-crowd-account`);
		await db.insert(user).values(crowd.map((id) => makeUser({ id })));
		await db.insert(tribeMember).values(crowd.slice(0, 6).map((userId) => ({ tribeId: TRIBE, userId })));

		for (const reporterId of crowd) await report(reporterId);

		expect(await postNow()).toMatchObject({ status: 'visible' });
		expect((await listReviewQueue()).cases).toMatchObject([{ reportCount: 12 }]);
		await reportsByRegulars(2);
		expect(await postNow()).toMatchObject({ status: 'visible' });
	});

	it('needs only two people when one of them has three upheld reports', async () => {
		await db.insert(tribeReport).values(await settledElsewhere(REGULARS[0], 'upheld', 3));
		await reportsByRegulars(2);
		expect(await postNow()).toMatchObject({ status: 'hidden' });
	});

	it('gives no weight to people whose reports were mostly dismissed', async () => {
		await db.insert(tribeReport).values(await settledElsewhere(REGULARS[0], 'dismissed', 3));
		await reportsByRegulars(3);
		expect(await postNow()).toMatchObject({ status: 'visible' });
		await report(REGULARS[3]);
		expect(await postNow()).toMatchObject({ status: 'hidden' });
	});

	async function settledElsewhere(reporterId: string, status: 'upheld' | 'dismissed', amount: number) {
		const tribes = Array.from({ length: amount }, (_, index) => ({
			id: `trb_other_${index}`,
			seedType: 'pattern',
			seedId: `other-${index}`,
		}));
		await db.insert(tribe).values(tribes);
		return tribes.map(({ id }, index) => ({
			id: `trp_other_${index}`,
			tribeId: id,
			reporterId,
			reason: 'spam' as const,
			status,
			settledAt: LONG_AGO,
		}));
	}
});

describe('what cannot be reported', () => {
	it('refuses your own words, your own seed, and what is gone or removed', async () => {
		expect(await refusal(report(AUTHOR))).toBe('own_content');
		expect(
			await refusal(
				fileReport(
					{ seed: SEED, target: { kind: 'seed' }, reason: 'spam' },
					{ reporterId: AUTHOR, seedAuthorId: AUTHOR },
				),
			),
		).toBe('own_content');
		expect(await refusal(report(REGULARS[0], { target: { kind: 'post', postId: 'tpo_2' } }))).toBe('content_not_found');
		await decide('remove');
		expect(await refusal(report(REGULARS[0]))).toBe('content_removed');
		await db.update(tribePost).set({ deletedAt: new Date(), body: null });
		expect(await refusal(report(REGULARS[0]))).toBe('content_not_found');
	});

	it('opens no tribe for a post that is not in it', async () => {
		const elsewhere = { type: 'pattern', id: 'drafts' };
		expect(await refusal(report(REGULARS[0], { seed: elsewhere }))).toBe('content_not_found');
		expect(await db.select().from(tribe)).toHaveLength(1);
	});
});

describe('the safety of children', () => {
	it('reaches an administrator with the first report, whoever files it, and once per case', async () => {
		await db.insert(user).values(makeUser({ id: 'stranger-1' }));
		await reportsByRegulars(1, { target: CRITIQUE });

		expect(await report('stranger-1', { reason: 'child_safety', note: 'A child is named' })).toMatchObject({
			isNewChildSafetyCase: true,
			hiddenAuthorId: null,
		});
		expect(await report(REGULARS[0], { reason: 'child_safety' })).toMatchObject({ isNewChildSafetyCase: false });

		const { cases } = await listReviewQueue();
		expect(cases.map(({ target, isUrgent }) => [target.kind, isUrgent])).toEqual([
			['post', true],
			['critique', false],
		]);
		expect(cases[0].reports[0]).toMatchObject({ reason: 'child_safety', note: 'A child is named' });
	});
});

describe('appeal and reversal', () => {
	it('shows the author the reason, takes one appeal, and nobody else may see or appeal it', async () => {
		await reportsByRegulars(3);
		const notice = await noticeFor();
		expect(notice).toMatchObject({ type: 'hide', reason: 'spam', isAutomatic: true, appeal: 'available' });
		expect(JSON.stringify(notice)).not.toMatch(/reg/);
		expect(await readDecisionNotice(POST, REGULARS[0])).toBeNull();

		const appeal = { decisionId: notice.decisionId, appeal: 'It is a real question' };
		expect(await refusal(appealDecision(appeal, REGULARS[0]))).toBe('decision_not_found');
		await appealDecision(appeal, AUTHOR);
		expect(await refusal(appealDecision(appeal, AUTHOR))).toBe('already_appealed');

		expect(await noticeFor()).toMatchObject({ appeal: 'open' });
		expect((await listReviewQueue()).cases).toMatchObject([
			{
				reportCount: 3,
				appeal: { text: 'It is a real question' },
				content: { status: 'hidden', text: 'Buy my watches' },
			},
		]);
	});

	it('an administrator reverses the hide: the post is back and the reports count against their authors', async () => {
		await reportsByRegulars(3);
		await appealDecision({ decisionId: (await noticeFor()).decisionId, appeal: 'Please look' }, AUTHOR);

		expect(await decide('restore')).toMatchObject({ authorId: AUTHOR, news: 'restored' });

		expect(await postNow()).toMatchObject({ status: 'visible' });
		expect(await tribeNow()).toMatchObject({ postCount: 1 });
		expect(await reportStatuses()).toEqual(['dismissed', 'dismissed', 'dismissed']);
		expect(await readDecisionNotice(POST, AUTHOR)).toBeNull();
		expect((await listReviewQueue()).cases).toEqual([]);
	});

	it('an administrator upholds the hide: the author reads why and cannot appeal again', async () => {
		await reportsByRegulars(3);
		const { decisionId } = await noticeFor();
		await appealDecision({ decisionId, appeal: 'Please look' }, AUTHOR);

		expect(await decide('uphold')).toMatchObject({ news: 'appeal_rejected' });

		expect(await reportStatuses()).toEqual(['upheld', 'upheld', 'upheld']);
		expect(await noticeFor()).toMatchObject({
			explanation: 'Because of uphold',
			isAutomatic: false,
			appeal: 'settled',
		});
		expect(await refusal(appealDecision({ decisionId, appeal: 'Again' }, AUTHOR))).toBe('already_appealed');
	});

	it('a removal can be appealed and reversed with its words intact', async () => {
		await report(REGULARS[0]);
		await decide('remove');
		expect(await tribeNow()).toMatchObject({ postCount: 0 });
		expect(await reportStatuses()).toEqual(['upheld']);

		await appealDecision({ decisionId: (await noticeFor()).decisionId, appeal: 'A mistake' }, AUTHOR);
		await decide('restore');

		expect(await postNow()).toMatchObject({ status: 'visible', body: 'Buy my watches' });
		expect(await tribeNow()).toMatchObject({ postCount: 1 });
		expect(await reportStatuses()).toEqual(['dismissed']);
	});

	it('refuses an appeal once a newer decision or a restore has replaced the old one', async () => {
		await reportsByRegulars(3);
		const { decisionId } = await noticeFor();
		await decide('remove');
		expect(await refusal(appealDecision({ decisionId, appeal: 'Late' }, AUTHOR))).toBe('appeal_closed');
		const removal = await noticeFor();
		await decide('restore');
		expect(await refusal(appealDecision({ decisionId: removal.decisionId, appeal: 'Late' }, AUTHOR))).toBe(
			'appeal_closed',
		);
	});
});

describe('the decision of a person is final', () => {
	it('keeps a restored post visible against further reports, until its author changes it', async () => {
		await db.insert(user).values(['ella-reg', 'finn-reg', 'gila-reg'].map((id) => makeUser({ id })));
		await db
			.insert(tribeMember)
			.values(['ella-reg', 'finn-reg', 'gila-reg'].map((userId) => ({ tribeId: TRIBE, userId, joinedAt: LONG_AGO })));
		await reportsByRegulars(3);
		await decide('restore');

		for (const reporterId of [REGULARS[3], 'ella-reg', 'finn-reg']) await report(reporterId);
		expect(await postNow()).toMatchObject({ status: 'visible' });

		await db.update(tribePost).set({ body: 'Buy more watches', editedAt: new Date(Date.now() + 1000) });
		await report('gila-reg');
		expect(await postNow()).toMatchObject({ status: 'hidden' });
	});

	it('records who decided, when and why, also in the audit log', async () => {
		await report(REGULARS[0]);
		const { decisionId } = await decide('dismiss');

		const [decision] = await db.select().from(tribeDecision).where(eq(tribeDecision.id, decisionId));
		expect(decision).toMatchObject({
			type: 'dismiss',
			decidedBy: ADMIN.actorId,
			decidedByAttribution: 'known',
			explanation: 'Because of dismiss',
		});
		expect(decision.decidedAt.getTime()).toBeGreaterThan(Date.now() - 60_000);
		expect(await db.select().from(adminAuditLog)).toMatchObject([
			{ action: 'tribe.dismiss', actorId: ADMIN.actorId, targetId: decisionId },
		]);
	});

	it('refuses a decision that no longer fits, and leaves nothing behind', async () => {
		expect(await refusal(decide('dismiss'))).toBe('nothing_to_decide');
		expect(await refusal(decide('restore'))).toBe('decision_outdated');
		expect(await refusal(decide('uphold'))).toBe('decision_outdated');
		await reportsByRegulars(3);
		expect(await refusal(decide('dismiss'))).toBe('decision_outdated');
		await decide('uphold');
		expect(await refusal(decide('uphold'))).toBe('nothing_to_decide');
		expect(await db.select().from(adminAuditLog)).toHaveLength(1);
		expect(await db.select().from(tribeDecision)).toHaveLength(2);
	});

	it('can close the reports about a post its author has deleted, and nothing else', async () => {
		await reportsByRegulars(2);
		await db.update(tribePost).set({ deletedAt: new Date(), body: null });
		await db.update(tribe).set({ postCount: 0 });
		expect(await refusal(decide('remove'))).toBe('decision_outdated');
		await decide('uphold');
		expect(await reportStatuses()).toEqual(['upheld', 'upheld']);
		expect(await tribeNow()).toMatchObject({ postCount: 0 });
	});
});

describe('the review queue', () => {
	it('puts urgent cases first, then appeals, then the oldest reports, and says when more wait', async () => {
		const ids = Array.from({ length: 27 }, (_, index) => `tpo_q${String(index).padStart(2, '0')}`);
		await db
			.insert(tribePost)
			.values(ids.map((id) => ({ id, tribeId: TRIBE, authorId: AUTHOR, body: id, clientNonce: `nonce-${id}` })));
		await db.insert(tribeReport).values(
			ids.map((postId, index) => ({
				id: `trp_${postId}`,
				tribeId: TRIBE,
				postId,
				reporterId: REGULARS[0],
				reason: index === 26 ? ('child_safety' as const) : ('spam' as const),
				createdAt: new Date(LONG_AGO.getTime() + index * 1000),
			})),
		);
		await reportsByRegulars(3);
		await appealDecision({ decisionId: (await noticeFor()).decisionId, appeal: 'Please look' }, AUTHOR);

		const { cases, hasMore } = await listReviewQueue();
		expect(hasMore).toBe(true);
		expect(cases).toHaveLength(25);
		expect(cases.slice(0, 4).map(({ key }) => key)).toEqual(['tpo_q26', POST.postId, 'tpo_q00', 'tpo_q01']);
		expect(cases[1]).toMatchObject({ reportCount: 3, decisions: [{ type: 'hide', isAutomatic: true }] });
	});
});
