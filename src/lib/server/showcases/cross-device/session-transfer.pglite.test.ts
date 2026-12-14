import { eq } from 'drizzle-orm';
import { describe, expect, it, vi } from 'vitest';
import { crossDeviceAccount, crossDeviceSession, crossDeviceTransfer } from '#lib/server/db/schema/index.ts';

/**
 * The session transfer is a state machine whose safety is the SQL: every transition is a guarded
 * UPDATE, so a replayed, raced, expired or mismatched step must lose in the database, not in
 * TypeScript. These run against real Postgres (PGlite) with the production schema.
 */
vi.mock('#lib/server/db/index.ts', async () => {
	const { createTestDb } = await import('#lib/server/test/db.ts');
	const { db } = await createTestDb();
	return { db };
});

const transfer = await import('./session-transfer.ts');
const sessions = await import('./demo-sessions.ts');
const { db } = await import('#lib/server/db/index.ts');
const { MAX_WRONG_CHOICES, TRANSFER_TTL_MS } = await import('./config.ts');

const DESKTOP_IP = '203.0.113.17';
const PHONE_IP = '203.0.113.88';

async function signedInDesktop() {
	const started = await sessions.startDemoAccount('Chrome on Windows');
	if (!started.ok) throw new Error('demo account refused');
	const resolved = await sessions.resolveSession(started.session.token);
	if (!resolved) throw new Error('fresh session did not resolve');
	return { token: started.session.token, session: resolved };
}

async function claimedTransfer() {
	const desktop = await signedInDesktop();
	const started = await transfer.startTransfer(desktop.session, DESKTOP_IP);
	const claim = await transfer.claimTransfer(started.handle, PHONE_IP, 'Safari on iPhone');
	if (!claim.ok) throw new Error('claim refused');
	return { desktop, started, claim };
}

async function approvedTransfer() {
	const flow = await claimedTransfer();
	const outcome = await transfer.approveTransfer(
		flow.desktop.session,
		flow.started.transferId,
		flow.claim.view.matchCode,
	);
	expect(outcome).toEqual({ outcome: 'approved' });
	return flow;
}

function wrongChoiceFor(code: string): string {
	return code === '10' ? '11' : '10';
}

describe('session transfer', () => {
	it('gives the phone an independent session only after the desktop approved the matching code', async () => {
		const { desktop, started, claim } = await claimedTransfer();
		if (!claim.ok) return;

		const beforeApproval = await transfer.redeemTransfer(claim.receiverSecret, 'Safari on iPhone');
		expect(beforeApproval).toEqual({ ok: false, reason: 'unavailable' });

		const view = await transfer.readInitiatorTransfer(desktop.session, started.transferId);
		expect(view?.stage).toBe('claimed');
		expect(view?.choices).toHaveLength(3);
		expect(view?.choices).toContain(claim.view.matchCode);
		expect(view?.sameNetwork).toBe(true);
		expect(view?.receiverHint).toBe('Safari on iPhone');

		await transfer.approveTransfer(desktop.session, started.transferId, claim.view.matchCode);
		const redeemed = await transfer.redeemTransfer(claim.receiverSecret, 'Safari on iPhone');
		if (!redeemed.ok) throw new Error(`redeem refused: ${redeemed.reason}`);

		const phone = await sessions.resolveSession(redeemed.session.token);
		expect(phone?.accountId).toBe(desktop.session.accountId);
		expect(phone?.sessionId).not.toBe(desktop.session.sessionId);
		expect(redeemed.session.token).not.toBe(desktop.token);

		const [row] = await db.select().from(crossDeviceTransfer).where(eq(crossDeviceTransfer.id, started.transferId));
		expect(row.stage).toBe('redeemed');
		expect(row.redeemedSessionId).toBe(redeemed.session.sessionId);
		const [phoneRow] = await db
			.select()
			.from(crossDeviceSession)
			.where(eq(crossDeviceSession.id, redeemed.session.sessionId));
		expect(phoneRow.origin).toBe('transfer');
	});

	it('stores only digests: no handle, receiver secret or session token is readable from the database', async () => {
		const { started, claim } = await approvedTransfer();
		if (!claim.ok) return;
		const redeemed = await transfer.redeemTransfer(claim.receiverSecret, 'Safari on iPhone');
		if (!redeemed.ok) throw new Error('redeem refused');
		const dump = JSON.stringify([
			await db.select().from(crossDeviceTransfer),
			await db.select().from(crossDeviceSession),
		]);
		for (const secret of [started.handle, claim.receiverSecret, redeemed.session.token]) {
			expect(dump).not.toContain(secret);
		}
		expect(dump).not.toContain(DESKTOP_IP);
		expect(dump).not.toContain(PHONE_IP);
	});

	it('refuses a replayed scan and a replayed redemption', async () => {
		const { started, claim } = await approvedTransfer();
		if (!claim.ok) return;
		expect(await transfer.claimTransfer(started.handle, PHONE_IP, 'Chrome on Android')).toEqual({
			ok: false,
			reason: 'unavailable',
		});
		const first = await transfer.redeemTransfer(claim.receiverSecret, 'Safari on iPhone');
		expect(first.ok).toBe(true);
		expect(await transfer.redeemTransfer(claim.receiverSecret, 'Safari on iPhone')).toEqual({
			ok: false,
			reason: 'unavailable',
		});
	});

	it('lets exactly one of two competing scans claim the transfer', async () => {
		const desktop = await signedInDesktop();
		const started = await transfer.startTransfer(desktop.session, DESKTOP_IP);
		const claims = await Promise.all([
			transfer.claimTransfer(started.handle, PHONE_IP, 'Safari on iPhone'),
			transfer.claimTransfer(started.handle, '198.51.100.4', 'Chrome on Android'),
		]);
		expect(claims.filter((c) => c.ok)).toHaveLength(1);
	});

	it('lets exactly one of two competing redemptions win, and binds it to the claiming browser', async () => {
		const { desktop, claim } = await approvedTransfer();
		if (!claim.ok) return;
		const stranger = await transfer.redeemTransfer('A'.repeat(43), 'Chrome on Android');
		expect(stranger).toEqual({ ok: false, reason: 'unavailable' });
		const results = await Promise.all([
			transfer.redeemTransfer(claim.receiverSecret, 'Safari on iPhone'),
			transfer.redeemTransfer(claim.receiverSecret, 'Safari on iPhone'),
		]);
		expect(results.filter((r) => r.ok)).toHaveLength(1);
		expect(await sessions.countLiveSessions(desktop.session.accountId)).toBe(2);
	});

	it('closes the transfer after the allowed number of wrong choices', async () => {
		const { desktop, started, claim } = await claimedTransfer();
		if (!claim.ok) return;
		const wrong = wrongChoiceFor(claim.view.matchCode);
		for (let attempt = 1; attempt < MAX_WRONG_CHOICES; attempt++) {
			expect(await transfer.approveTransfer(desktop.session, started.transferId, wrong)).toEqual({
				outcome: 'wrong-choice',
				choicesLeft: MAX_WRONG_CHOICES - attempt,
			});
		}
		expect(await transfer.approveTransfer(desktop.session, started.transferId, wrong)).toEqual({
			outcome: 'mismatched',
		});
		expect(await transfer.approveTransfer(desktop.session, started.transferId, claim.view.matchCode)).toEqual({
			outcome: 'unavailable',
		});
		expect((await transfer.readReceiverTransfer(claim.receiverSecret))?.stage).toBe('mismatched');
		expect(await transfer.redeemTransfer(claim.receiverSecret, 'Safari on iPhone')).toEqual({
			ok: false,
			reason: 'unavailable',
		});
	});

	it('only the initiating desktop session can approve', async () => {
		const { started, claim } = await claimedTransfer();
		if (!claim.ok) return;
		const other = await signedInDesktop();
		expect(await transfer.approveTransfer(other.session, started.transferId, claim.view.matchCode)).toEqual({
			outcome: 'unavailable',
		});
		expect(await transfer.readInitiatorTransfer(other.session, started.transferId)).toBeNull();
	});

	it('honours cancellation on the desktop and decline on the phone', async () => {
		const cancelled = await claimedTransfer();
		if (!cancelled.claim.ok) return;
		expect(await transfer.cancelTransfer(cancelled.desktop.session, cancelled.started.transferId)).toBe(true);
		expect(
			await transfer.approveTransfer(
				cancelled.desktop.session,
				cancelled.started.transferId,
				cancelled.claim.view.matchCode,
			),
		).toEqual({ outcome: 'unavailable' });
		expect((await transfer.readReceiverTransfer(cancelled.claim.receiverSecret))?.stage).toBe('cancelled');

		const declined = await approvedTransfer();
		if (!declined.claim.ok) return;
		expect(await transfer.declineTransfer(declined.claim.receiverSecret)).toBe(true);
		expect(await transfer.redeemTransfer(declined.claim.receiverSecret, 'Safari on iPhone')).toEqual({
			ok: false,
			reason: 'unavailable',
		});
		expect((await transfer.readInitiatorTransfer(declined.desktop.session, declined.started.transferId))?.stage).toBe(
			'declined',
		);
	});

	it('refuses every step once the transfer expired', async () => {
		const desktop = await signedInDesktop();
		const started = await transfer.startTransfer(desktop.session, DESKTOP_IP);
		const later = new Date(Date.now() + TRANSFER_TTL_MS + 1000);
		expect(await transfer.claimTransfer(started.handle, PHONE_IP, 'Safari on iPhone', later)).toEqual({
			ok: false,
			reason: 'unavailable',
		});
		expect((await transfer.readInitiatorTransfer(desktop.session, started.transferId, later))?.stage).toBe('expired');

		const { desktop: d2, started: s2, claim } = await approvedTransfer();
		if (!claim.ok) return;
		const afterExpiry = new Date(Date.now() + TRANSFER_TTL_MS + 1000);
		expect(await transfer.redeemTransfer(claim.receiverSecret, 'Safari on iPhone', afterExpiry)).toEqual({
			ok: false,
			reason: 'unavailable',
		});
		expect((await transfer.readInitiatorTransfer(d2.session, s2.transferId, afterExpiry))?.stage).toBe('expired');
	});

	it('refuses redemption when the approving desktop signed out in between', async () => {
		const { desktop, claim } = await approvedTransfer();
		if (!claim.ok) return;
		await sessions.endSession(desktop.session);
		expect(await transfer.redeemTransfer(claim.receiverSecret, 'Safari on iPhone')).toEqual({
			ok: false,
			reason: 'unavailable',
		});
	});

	it('starting a new transfer cancels the open one of the same desktop', async () => {
		const { desktop, started, claim } = await claimedTransfer();
		if (!claim.ok) return;
		await transfer.startTransfer(desktop.session, DESKTOP_IP);
		expect((await transfer.readInitiatorTransfer(desktop.session, started.transferId))?.stage).toBe('cancelled');
	});

	it('flags a phone on another network without blocking it', async () => {
		const desktop = await signedInDesktop();
		const started = await transfer.startTransfer(desktop.session, DESKTOP_IP);
		const claim = await transfer.claimTransfer(started.handle, '2001:db8:aa::1', 'Chrome on Android');
		expect(claim.ok).toBe(true);
		expect((await transfer.readInitiatorTransfer(desktop.session, started.transferId))?.sameNetwork).toBe(false);
	});
});

describe('demo sessions', () => {
	it('revokes the phone session while the desktop stays signed in', async () => {
		const { desktop, claim } = await approvedTransfer();
		if (!claim.ok) return;
		const redeemed = await transfer.redeemTransfer(claim.receiverSecret, 'Safari on iPhone');
		if (!redeemed.ok) throw new Error('redeem refused');

		expect(await sessions.revokeSiblingSession(desktop.session, redeemed.session.sessionId)).toBe('revoked');
		expect(await sessions.resolveSession(redeemed.session.token)).toBeNull();
		expect(await sessions.resolveSession(desktop.token)).not.toBeNull();
		expect(await sessions.revokeSiblingSession(desktop.session, redeemed.session.sessionId)).toBe('not-found');
	});

	it('cannot revoke its own session through revocation, nor another account’s', async () => {
		const a = await signedInDesktop();
		const b = await signedInDesktop();
		expect(await sessions.revokeSiblingSession(a.session, a.session.sessionId)).toBe('own-session');
		expect(await sessions.revokeSiblingSession(a.session, b.session.sessionId)).toBe('not-found');
		expect(await sessions.resolveSession(b.token)).not.toBeNull();
	});

	it('lists the account’s live sessions and marks the current one', async () => {
		const { desktop, claim } = await approvedTransfer();
		if (!claim.ok) return;
		await transfer.redeemTransfer(claim.receiverSecret, 'Safari on iPhone');
		const record = await sessions.describeDemoAccount(desktop.session);
		expect(record.sessions.map((s) => [s.origin, s.current])).toEqual([
			['demo-start', true],
			['transfer', false],
		]);
	});

	it('sweeps expired demo accounts and everything that hangs off them', async () => {
		const { desktop } = await approvedTransfer();
		const farFuture = new Date(Date.now() + 365 * 24 * 60 * 60 * 1000);
		await sessions.sweepExpiredDemoState(farFuture);
		const left = await db.select().from(crossDeviceAccount).where(eq(crossDeviceAccount.id, desktop.session.accountId));
		expect(left).toHaveLength(0);
		expect(await sessions.resolveSession(desktop.token)).toBeNull();
	});

	it('refuses malformed tokens without touching the database shape', async () => {
		expect(await sessions.resolveSession(undefined)).toBeNull();
		expect(await sessions.resolveSession('short')).toBeNull();
		expect(await transfer.claimTransfer('not-a-handle', PHONE_IP, 'x')).toEqual({ ok: false, reason: 'unavailable' });
	});
});
