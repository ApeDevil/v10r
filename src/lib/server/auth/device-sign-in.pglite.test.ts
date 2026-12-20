import { randomBytes } from 'node:crypto';
import { eq } from 'drizzle-orm';
import { describe, expect, it, vi } from 'vitest';
import { deviceSignIn, session, user } from '#lib/server/db/schema/auth/index.ts';

vi.mock('#lib/server/db/index.ts', async () => {
	const { createTestDb } = await import('#lib/server/test/db.ts');
	const { db } = await createTestDb();
	return { db };
});

const signIn = await import('./device-sign-in.ts');
const { sessionCleanup } = await import('#lib/server/jobs/session-cleanup.ts');
const { db } = await import('#lib/server/db/index.ts');
const { DEVICE_SIGN_IN_TTL_MS, MAX_DEVICE_SIGN_INS_PER_ACCOUNT_PER_DAY, MAX_OPEN_DEVICE_SIGN_INS } = await import(
	'./config.ts'
);

const LAPTOP = 'Firefox on Linux';
type Approver = Parameters<typeof signIn.bindSignInCode>[0];

function uid(prefix: string): string {
	return `${prefix}_${randomBytes(8).toString('hex')}`;
}

async function signedInAccount(options: { isAdmin?: boolean; freshlyVerified?: boolean } = {}): Promise<Approver> {
	const userId = uid('usr');
	await db.insert(user).values({ id: userId, name: `Maki ${userId}`, email: `${userId}@example.test` });
	return {
		...(await anotherSessionOf(userId)),
		isAdmin: options.isAdmin ?? false,
		freshlyVerified: options.freshlyVerified ?? false,
	};
}

async function anotherSessionOf(userId: string): Promise<{ userId: string; sessionId: string }> {
	const sessionId = uid('ses');
	await db.insert(session).values({
		id: sessionId,
		userId,
		token: randomBytes(24).toString('hex'),
		expiresAt: new Date(Date.now() + 60 * 60 * 1000),
	});
	return { userId, sessionId };
}

async function started() {
	const request = await signIn.startDeviceSignIn(LAPTOP, undefined);
	if (!request.ok) throw new Error('start refused');
	return request;
}

async function claimed(approver?: Approver) {
	const by = approver ?? (await signedInAccount());
	const request = await started();
	const entry = await signIn.bindSignInCode(by, request.code);
	if (!entry.ok) throw new Error('code refused');
	return { approver: by, request, entry };
}

async function approved(approver?: Approver) {
	const flow = await claimed(approver);
	expect(await signIn.decideDeviceSignIn(flow.approver, flow.request.requestId, 'approve')).toEqual({
		outcome: 'approved',
	});
	return flow;
}

async function redeem(browserSecret: unknown, now = new Date()) {
	const found = await signIn.findRedeemableDeviceSignIn(browserSecret, now);
	if (!found.ok) return found;
	const issued = await anotherSessionOf(found.userId);
	const redeemed = await signIn.redeemDeviceSignIn(found.requestId, found.userId, issued.sessionId, now);
	return redeemed
		? { ...found, issuedSessionId: issued.sessionId }
		: { ok: false as const, reason: 'unavailable' as const };
}

async function stored(requestId: string) {
	const [row] = await db.select().from(deviceSignIn).where(eq(deviceSignIn.id, requestId));
	return row;
}

describe('device sign-in request', () => {
	it('shows a short code on the requesting browser and keeps only digests at rest', async () => {
		const request = await started();
		expect(request.code).toMatch(/^[BCDFGHJKLMNPQRSTVWXZ]{4}-[BCDFGHJKLMNPQRSTVWXZ]{4}$/);
		expect(request.browserSecret).not.toContain(request.code.replace('-', ''));
		const row = await stored(request.requestId);
		const persisted = JSON.stringify(row);
		expect(persisted).not.toContain(request.code.replace('-', ''));
		expect(persisted).not.toContain(request.browserSecret);
		expect(row.stage).toBe('pending');
		expect(row.expiresAt.getTime() - row.createdAt.getTime()).toBe(DEVICE_SIGN_IN_TTL_MS);
	});

	it('issues to the requesting browser only after the signed-in account entered the code and approved', async () => {
		const { approver, request, entry } = await claimed();
		if (!entry.ok) return;
		expect(entry.view.requesterDevice).toBe(LAPTOP);
		expect(entry.view.needsFreshVerification).toBe(false);
		expect(await redeem(request.browserSecret)).toEqual({ ok: false, reason: 'unavailable' });
		expect((await signIn.readRequesterView(request.browserSecret))?.approvingAccount).toBeNull();

		expect(await signIn.decideDeviceSignIn(approver, request.requestId, 'approve')).toEqual({ outcome: 'approved' });
		const view = await signIn.readRequesterView(request.browserSecret);
		expect(view?.stage).toBe('approved');
		expect(view?.approvingAccount?.email).toBe(`${approver.userId}@example.test`);

		const redeemed = await redeem(request.browserSecret);
		expect(redeemed).toMatchObject({ ok: true, requestId: request.requestId, userId: approver.userId });
		const row = await stored(request.requestId);
		expect(row.stage).toBe('redeemed');
		expect(row.issuedSessionId).toBe(redeemed.ok ? redeemed.issuedSessionId : null);
	});

	it('accepts the code typed in lower case, with spaces or without the dash', async () => {
		const approver = await signedInAccount();
		const request = await started();
		const typed = ` ${request.code.replace('-', ' ').toLowerCase()} `;
		expect((await signIn.bindSignInCode(approver, typed)).ok).toBe(true);
	});

	it('refuses a browser that does not hold the secret, and a replayed redemption', async () => {
		const { request } = await approved();
		const other = await started();
		expect(await redeem(other.browserSecret)).toEqual({ ok: false, reason: 'unavailable' });
		expect(await redeem('not-a-secret')).toEqual({ ok: false, reason: 'unavailable' });
		expect((await redeem(request.browserSecret)).ok).toBe(true);
		expect(await redeem(request.browserSecret)).toEqual({ ok: false, reason: 'unavailable' });
	});

	it('lets only the session that entered the code decide, never another account or another session', async () => {
		const { approver, request } = await claimed();
		const stranger = await signedInAccount();
		const sameAccountOtherDevice = { ...approver, ...(await anotherSessionOf(approver.userId)) };
		expect(await signIn.decideDeviceSignIn(stranger, request.requestId, 'approve')).toEqual({ outcome: 'unavailable' });
		expect(await signIn.decideDeviceSignIn(sameAccountOtherDevice, request.requestId, 'approve')).toEqual({
			outcome: 'unavailable',
		});
		expect(await signIn.bindSignInCode(stranger, request.code)).toEqual({ ok: false, reason: 'unavailable' });
		expect((await stored(request.requestId)).approverUserId).toBe(approver.userId);
	});

	it('refuses a code entered by a session that no longer exists', async () => {
		const approver = await signedInAccount();
		await db.delete(session).where(eq(session.id, approver.sessionId));
		const request = await started();
		expect(await signIn.bindSignInCode(approver, request.code)).toEqual({ ok: false, reason: 'unavailable' });
	});

	it('denial ends the request and nothing can be issued from it', async () => {
		const { approver, request } = await claimed();
		expect(await signIn.decideDeviceSignIn(approver, request.requestId, 'deny')).toEqual({ outcome: 'denied' });
		expect(await signIn.decideDeviceSignIn(approver, request.requestId, 'approve')).toEqual({ outcome: 'unavailable' });
		expect(await redeem(request.browserSecret)).toEqual({ ok: false, reason: 'unavailable' });
		expect((await signIn.readRequesterView(request.browserSecret))?.stage).toBe('denied');
	});

	it('expires: no code entry, decision or redemption after the request lifetime', async () => {
		const approver = await signedInAccount();
		const request = await started();
		const late = new Date(request.expiresAt.getTime() + 1);
		expect(await signIn.bindSignInCode(approver, request.code, late)).toEqual({ ok: false, reason: 'unavailable' });
		expect((await signIn.readRequesterView(request.browserSecret, late))?.stage).toBe('expired');

		const flow = await approved();
		const lateRedeem = new Date(flow.request.expiresAt.getTime() + 1);
		expect(await redeem(flow.request.browserSecret, lateRedeem)).toEqual({
			ok: false,
			reason: 'unavailable',
		});

		const pendingDecision = await claimed();
		const lateDecision = new Date(pendingDecision.request.expiresAt.getTime() + 1);
		expect(
			await signIn.decideDeviceSignIn(
				pendingDecision.approver,
				pendingDecision.request.requestId,
				'approve',
				lateDecision,
			),
		).toEqual({ outcome: 'unavailable' });
	});

	it('cancel by the requesting browser stops every later step', async () => {
		const { approver, request } = await claimed();
		expect(await signIn.cancelDeviceSignIn(request.browserSecret)).toBe(true);
		expect(await signIn.decideDeviceSignIn(approver, request.requestId, 'approve')).toEqual({ outcome: 'unavailable' });
		expect(await redeem(request.browserSecret)).toEqual({ ok: false, reason: 'unavailable' });
		expect(await signIn.cancelDeviceSignIn(request.browserSecret)).toBe(false);
	});

	it('starting again from the same browser cancels its earlier request', async () => {
		const first = await started();
		const second = await signIn.startDeviceSignIn(LAPTOP, first.browserSecret);
		expect(second.ok).toBe(true);
		expect((await stored(first.requestId)).stage).toBe('cancelled');
		expect(await signIn.bindSignInCode(await signedInAccount(), first.code)).toEqual({
			ok: false,
			reason: 'unavailable',
		});
	});

	it('an approved request can still be cancelled by its browser or run out, and then issues nothing', async () => {
		const cancelled = await approved();
		expect(await signIn.cancelDeviceSignIn(cancelled.request.browserSecret)).toBe(true);
		expect(await redeem(cancelled.request.browserSecret)).toEqual({ ok: false, reason: 'unavailable' });

		const lapsed = await approved();
		const late = new Date(lapsed.request.expiresAt.getTime() + 1);
		expect((await signIn.startDeviceSignIn(LAPTOP, undefined, late)).ok).toBe(true);
		expect((await stored(lapsed.request.requestId)).stage).toBe('expired');
	});

	it('refuses redemption once the approving session has ended', async () => {
		const { approver, request } = await approved();
		await db.delete(session).where(eq(session.id, approver.sessionId));
		expect(await redeem(request.browserSecret)).toEqual({ ok: false, reason: 'unavailable' });
	});

	it('malformed codes match nothing and never reach a request', async () => {
		const approver = await signedInAccount();
		for (const entered of [null, 42, '', 'AAAA-AAAA', 'BCDF-GHJ', 'BCDF-GHJKL', 'x'.repeat(200)]) {
			expect(await signIn.bindSignInCode(approver, entered)).toEqual({ ok: false, reason: 'unavailable' });
		}
	});
});

describe('administrators', () => {
	it('must have verified freshly before approving; a stale admin can still deny', async () => {
		const stale = await signedInAccount({ isAdmin: true, freshlyVerified: false });
		const { request, entry } = await claimed(stale);
		if (!entry.ok) return;
		expect(entry.view.needsFreshVerification).toBe(true);
		expect(await signIn.decideDeviceSignIn(stale, request.requestId, 'approve')).toEqual({
			outcome: 'verification-required',
		});
		expect((await stored(request.requestId)).stage).toBe('claimed');

		const fresh = { ...stale, freshlyVerified: true };
		expect(await signIn.decideDeviceSignIn(fresh, request.requestId, 'approve')).toEqual({ outcome: 'approved' });

		const another = await claimed(stale);
		expect(await signIn.decideDeviceSignIn(stale, another.request.requestId, 'deny')).toEqual({ outcome: 'denied' });
	});
});

describe('limits and races', () => {
	it('caps the sign-ins one account approves per day', async () => {
		const approver = await signedInAccount();
		for (let i = 0; i < MAX_DEVICE_SIGN_INS_PER_ACCOUNT_PER_DAY; i++) await approved(approver);
		const over = await claimed(approver);
		expect(await signIn.decideDeviceSignIn(approver, over.request.requestId, 'approve')).toEqual({
			outcome: 'limit-reached',
		});
		expect(await signIn.decideDeviceSignIn(approver, over.request.requestId, 'deny')).toEqual({ outcome: 'denied' });
	});

	it('bounds open anonymous requests site-wide, and freed or expired ones make room', async () => {
		await db.delete(deviceSignIn);
		const now = new Date();
		const opened = await Promise.all(
			Array.from({ length: MAX_OPEN_DEVICE_SIGN_INS + 5 }, () => signIn.startDeviceSignIn(LAPTOP, undefined, now)),
		);
		expect(opened.filter((r) => r.ok)).toHaveLength(MAX_OPEN_DEVICE_SIGN_INS);
		expect(opened.filter((r) => !r.ok)).toHaveLength(5);
		expect(opened.find((r) => !r.ok)).toEqual({ ok: false, reason: 'busy' });

		const first = opened.find((r) => r.ok);
		if (!first?.ok) return;
		await signIn.cancelDeviceSignIn(first.browserSecret);
		expect((await signIn.startDeviceSignIn(LAPTOP, undefined, now)).ok).toBe(true);
		expect((await signIn.startDeviceSignIn(LAPTOP, undefined, now)).ok).toBe(false);

		const later = new Date(now.getTime() + DEVICE_SIGN_IN_TTL_MS + 1);
		expect((await signIn.startDeviceSignIn(LAPTOP, undefined, later)).ok).toBe(true);
		await db.delete(deviceSignIn);
	});

	it('two accounts racing for one code: exactly one binds it', async () => {
		const request = await started();
		const contenders = await Promise.all([signedInAccount(), signedInAccount(), signedInAccount()]);
		const entries = await Promise.all(contenders.map((a) => signIn.bindSignInCode(a, request.code)));
		expect(entries.filter((e) => e.ok)).toHaveLength(1);
	});

	it('approve raced with deny settles in one decision', async () => {
		const { approver, request } = await claimed();
		const outcomes = await Promise.all([
			signIn.decideDeviceSignIn(approver, request.requestId, 'approve'),
			signIn.decideDeviceSignIn(approver, request.requestId, 'deny'),
		]);
		const decided = outcomes.filter((o) => o.outcome === 'approved' || o.outcome === 'denied');
		expect(decided).toHaveLength(1);
		const row = await stored(request.requestId);
		expect(row.stage).toBe(decided[0]?.outcome);
	});

	it('racing redemptions record exactly one issued session, and the losers are told unavailable', async () => {
		const { approver, request } = await approved();
		const found = await signIn.findRedeemableDeviceSignIn(request.browserSecret);
		if (!found.ok) throw new Error('not redeemable');
		const candidates = await Promise.all(Array.from({ length: 4 }, () => anotherSessionOf(approver.userId)));
		const results = await Promise.all(
			candidates.map((c) => signIn.redeemDeviceSignIn(found.requestId, approver.userId, c.sessionId)),
		);
		expect(results.filter(Boolean)).toHaveLength(1);
		const winner = candidates[results.indexOf(true)];
		expect((await stored(request.requestId)).issuedSessionId).toBe(winner?.sessionId);
		expect(await signIn.findRedeemableDeviceSignIn(request.browserSecret)).toEqual({
			ok: false,
			reason: 'unavailable',
		});
	});

	it('redeems only for the approving account and only while the request is still approved', async () => {
		const { approver, request } = await approved();
		const found = await signIn.findRedeemableDeviceSignIn(request.browserSecret);
		if (!found.ok) throw new Error('not redeemable');
		const stranger = await signedInAccount();
		expect(await signIn.redeemDeviceSignIn(found.requestId, stranger.userId, stranger.sessionId)).toBe(false);
		await signIn.cancelDeviceSignIn(request.browserSecret);
		const late = await anotherSessionOf(approver.userId);
		expect(await signIn.redeemDeviceSignIn(found.requestId, approver.userId, late.sessionId)).toBe(false);
		expect((await stored(request.requestId)).issuedSessionId).toBeNull();
	});

	it('a request is redeemed only together with its issued session, and the sweep deletes only requests past retention', async () => {
		const { request } = await approved();
		const redeemed = await redeem(request.browserSecret);
		if (!redeemed.ok) throw new Error('redeem refused');
		expect((await stored(request.requestId)).issuedSessionId).toBe(redeemed.issuedSessionId);

		await db.delete(session).where(eq(session.id, redeemed.issuedSessionId));
		expect((await stored(request.requestId)).issuedSessionId).toBeNull();

		await sessionCleanup(new Date());
		expect(await stored(request.requestId)).toBeDefined();
		await sessionCleanup(new Date(Date.now() + 2 * 24 * 60 * 60 * 1000));
		expect(await stored(request.requestId)).toBeUndefined();
	});

	it('approvals of distinct requests racing at the daily cap never exceed it', async () => {
		const approver = await signedInAccount();
		for (let i = 0; i < MAX_DEVICE_SIGN_INS_PER_ACCOUNT_PER_DAY - 2; i++) await approved(approver);
		const waiting = await Promise.all(Array.from({ length: 6 }, () => claimed(approver)));
		const outcomes = await Promise.all(
			waiting.map((w) => signIn.decideDeviceSignIn(approver, w.request.requestId, 'approve')),
		);
		expect(outcomes.filter((o) => o.outcome === 'approved')).toHaveLength(2);
		expect(outcomes.filter((o) => o.outcome === 'limit-reached')).toHaveLength(4);
	});
});
