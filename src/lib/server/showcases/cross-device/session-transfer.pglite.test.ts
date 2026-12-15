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
const { MAX_WRONG_CODES, TRANSFER_TTL_MS } = await import('./config.ts');

const DESKTOP_IP = '203.0.113.17';
const PHONE_IP = '203.0.113.88';

async function signedInDesktop() {
	const started = await sessions.startDemoAccount('Chrome on Windows');
	if (!started.ok) throw new Error('demo account refused');
	const resolved = await sessions.resolveSession(started.session.token);
	if (!resolved) throw new Error('fresh session did not resolve');
	return { token: started.session.token, session: resolved };
}

async function claimedTransfer(phoneSession: Awaited<ReturnType<typeof sessions.resolveSession>> = null) {
	const desktop = await signedInDesktop();
	const started = await transfer.startTransfer(desktop.session, DESKTOP_IP);
	const claim = await transfer.claimTransfer(started.handle, PHONE_IP, 'Safari on iPhone', phoneSession);
	if (!claim.ok) throw new Error('claim refused');
	return { desktop, started, claim };
}

async function approvedTransfer(phoneSession: Awaited<ReturnType<typeof sessions.resolveSession>> = null) {
	const flow = await claimedTransfer(phoneSession);
	const outcome = await transfer.approveTransfer(flow.desktop.session, flow.started.transferId, flow.claim.matchCode);
	expect(outcome).toEqual({ outcome: 'approved' });
	return flow;
}

function consentFor(claim: { view: { accountLabel: string; replacing: { sessionId: string } | null } }) {
	return { account: claim.view.accountLabel, replacing: claim.view.replacing?.sessionId ?? null };
}

function redeem(
	claim: { receiverSecret: string; view: { accountLabel: string; replacing: { sessionId: string } | null } },
	phoneSession: Awaited<ReturnType<typeof sessions.resolveSession>> = null,
	now?: Date,
) {
	return transfer.redeemTransfer(claim.receiverSecret, consentFor(claim), phoneSession, 'Safari on iPhone', now);
}

function wrongCodeFor(code: string): string {
	return code === '000000' ? '000001' : '000000';
}

async function liveSessionCount(accountId: string): Promise<number> {
	return (await sessions.takenSessionSlots(accountId)).length;
}

describe('session transfer', () => {
	it('gives the phone an independent session only after the desktop approved the matching code', async () => {
		const { desktop, started, claim } = await claimedTransfer();
		if (!claim.ok) return;

		const beforeApproval = await redeem(claim);
		expect(beforeApproval).toEqual({ ok: false, reason: 'unavailable' });

		const view = await transfer.readInitiatorTransfer(desktop.session, started.transferId);
		expect(view?.stage).toBe('claimed');
		expect(view?.codesLeft).toBe(MAX_WRONG_CODES);
		expect(JSON.stringify(view)).not.toContain(claim.matchCode);
		expect(claim.matchCode).toMatch(/^\d{6}$/);
		expect(view?.sameNetwork).toBe(true);
		expect(view?.receiverHint).toBe('Safari on iPhone');

		await transfer.approveTransfer(desktop.session, started.transferId, claim.matchCode);
		const redeemed = await redeem(claim);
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
		const redeemed = await redeem(claim);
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
		expect(await transfer.claimTransfer(started.handle, PHONE_IP, 'Chrome on Android', null)).toEqual({
			ok: false,
			reason: 'unavailable',
		});
		const first = await redeem(claim);
		expect(first.ok).toBe(true);
		expect(await redeem(claim)).toEqual({
			ok: false,
			reason: 'unavailable',
		});
	});

	it('lets exactly one of two competing scans claim the transfer', async () => {
		const desktop = await signedInDesktop();
		const started = await transfer.startTransfer(desktop.session, DESKTOP_IP);
		const claims = await Promise.all([
			transfer.claimTransfer(started.handle, PHONE_IP, 'Safari on iPhone', null),
			transfer.claimTransfer(started.handle, '198.51.100.4', 'Chrome on Android', null),
		]);
		expect(claims.filter((c) => c.ok)).toHaveLength(1);
	});

	it('lets exactly one of two competing redemptions win, and binds it to the claiming browser', async () => {
		const { desktop, claim } = await approvedTransfer();
		if (!claim.ok) return;
		const stranger = await transfer.redeemTransfer('A'.repeat(43), consentFor(claim), null, 'Chrome on Android');
		expect(stranger).toEqual({ ok: false, reason: 'unavailable' });
		const results = await Promise.all([redeem(claim), redeem(claim)]);
		expect(results.filter((r) => r.ok)).toHaveLength(1);
		expect(await liveSessionCount(desktop.session.accountId)).toBe(2);
	});

	it('closes the transfer after the allowed number of wrong codes', async () => {
		const { desktop, started, claim } = await claimedTransfer();
		if (!claim.ok) return;
		const wrong = wrongCodeFor(claim.matchCode);
		for (let attempt = 1; attempt < MAX_WRONG_CODES; attempt++) {
			expect(await transfer.approveTransfer(desktop.session, started.transferId, wrong)).toEqual({
				outcome: 'wrong-code',
				codesLeft: MAX_WRONG_CODES - attempt,
			});
		}
		expect(await transfer.approveTransfer(desktop.session, started.transferId, wrong)).toEqual({
			outcome: 'mismatched',
		});
		expect(await transfer.approveTransfer(desktop.session, started.transferId, claim.matchCode)).toEqual({
			outcome: 'unavailable',
		});
		expect((await transfer.readReceiverTransfer(claim.receiverSecret, null))?.stage).toBe('mismatched');
		expect(await redeem(claim)).toEqual({
			ok: false,
			reason: 'unavailable',
		});
	});

	it('only the initiating desktop session can approve', async () => {
		const { started, claim } = await claimedTransfer();
		if (!claim.ok) return;
		const other = await signedInDesktop();
		expect(await transfer.approveTransfer(other.session, started.transferId, claim.matchCode)).toEqual({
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
				cancelled.claim.matchCode,
			),
		).toEqual({ outcome: 'unavailable' });
		expect((await transfer.readReceiverTransfer(cancelled.claim.receiverSecret, null))?.stage).toBe('cancelled');

		const declined = await approvedTransfer();
		if (!declined.claim.ok) return;
		expect(await transfer.declineTransfer(declined.claim.receiverSecret)).toBe(true);
		expect(await redeem(declined.claim)).toEqual({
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
		expect(await transfer.claimTransfer(started.handle, PHONE_IP, 'Safari on iPhone', null, later)).toEqual({
			ok: false,
			reason: 'unavailable',
		});
		expect((await transfer.readInitiatorTransfer(desktop.session, started.transferId, later))?.stage).toBe('expired');

		const { desktop: d2, started: s2, claim } = await approvedTransfer();
		if (!claim.ok) return;
		const afterExpiry = new Date(Date.now() + TRANSFER_TTL_MS + 1000);
		expect(await redeem(claim, null, afterExpiry)).toEqual({
			ok: false,
			reason: 'unavailable',
		});
		expect((await transfer.readInitiatorTransfer(d2.session, s2.transferId, afterExpiry))?.stage).toBe('expired');
	});

	it('refuses redemption when the approving desktop signed out in between', async () => {
		const { desktop, claim } = await approvedTransfer();
		if (!claim.ok) return;
		await sessions.endSession(desktop.session);
		expect(await redeem(claim)).toEqual({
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
		const claim = await transfer.claimTransfer(started.handle, '2001:db8:aa::1', 'Chrome on Android', null);
		expect(claim.ok).toBe(true);
		expect((await transfer.readInitiatorTransfer(desktop.session, started.transferId))?.sameNetwork).toBe(false);
	});
});

describe('six-digit code on the phone, entered on the desktop', () => {
	it('shows the code only to the phone and stores only its digest', async () => {
		const { desktop, started, claim } = await claimedTransfer();
		const [row] = await db.select().from(crossDeviceTransfer).where(eq(crossDeviceTransfer.id, started.transferId));
		expect(JSON.stringify(row)).not.toContain(claim.matchCode);
		expect(JSON.stringify(await transfer.readInitiatorTransfer(desktop.session, started.transferId))).not.toContain(
			claim.matchCode,
		);
		expect(JSON.stringify(await transfer.readReceiverTransfer(claim.receiverSecret, null))).not.toContain(
			claim.matchCode,
		);
	});

	it('refuses malformed codes without spending an attempt', async () => {
		const { desktop, started, claim } = await claimedTransfer();
		for (const malformed of ['12345', '1234567', 'abcdef', ` ${claim.matchCode}`, 123456, null]) {
			expect(await transfer.approveTransfer(desktop.session, started.transferId, malformed)).toEqual({
				outcome: 'unavailable',
			});
		}
		expect((await transfer.readInitiatorTransfer(desktop.session, started.transferId))?.codesLeft).toBe(
			MAX_WRONG_CODES,
		);
	});

	it('approves once: a replayed approval finds nothing waiting', async () => {
		const { desktop, started, claim } = await approvedTransfer();
		expect(await transfer.approveTransfer(desktop.session, started.transferId, claim.matchCode)).toEqual({
			outcome: 'unavailable',
		});
	});

	it('never lets concurrent wrong codes exceed the attempt limit', async () => {
		const { desktop, started, claim } = await claimedTransfer();
		const wrong = wrongCodeFor(claim.matchCode);
		const outcomes = await Promise.all(
			Array.from({ length: MAX_WRONG_CODES + 3 }, () =>
				transfer.approveTransfer(desktop.session, started.transferId, wrong),
			),
		);
		expect(outcomes.filter((o) => o.outcome === 'wrong-code')).toHaveLength(MAX_WRONG_CODES - 1);
		expect(outcomes.filter((o) => o.outcome === 'mismatched')).toHaveLength(1);
		const [row] = await db.select().from(crossDeviceTransfer).where(eq(crossDeviceTransfer.id, started.transferId));
		expect(row.wrongCodes).toBe(MAX_WRONG_CODES);
		expect(row.stage).toBe('mismatched');
		expect(await transfer.approveTransfer(desktop.session, started.transferId, claim.matchCode)).toEqual({
			outcome: 'unavailable',
		});
	});

	it('settles a correct and a wrong code raced together into one approval', async () => {
		const { desktop, started, claim } = await claimedTransfer();
		const outcomes = await Promise.all([
			transfer.approveTransfer(desktop.session, started.transferId, claim.matchCode),
			transfer.approveTransfer(desktop.session, started.transferId, wrongCodeFor(claim.matchCode)),
		]);
		expect(outcomes.filter((o) => o.outcome === 'approved')).toHaveLength(1);
		expect((await transfer.readInitiatorTransfer(desktop.session, started.transferId))?.stage).toBe('approved');
	});

	it('does not accept the code of another transfer', async () => {
		const first = await claimedTransfer();
		const second = await claimedTransfer();
		if (first.claim.matchCode === second.claim.matchCode) return;
		expect(
			await transfer.approveTransfer(first.desktop.session, first.started.transferId, second.claim.matchCode),
		).toMatchObject({ outcome: 'wrong-code' });
	});
});

describe('explicit consent on the phone', () => {
	it('redeems nothing without consent and keeps the transfer waiting for it', async () => {
		const { desktop, claim } = await approvedTransfer();
		for (const consent of [undefined, null, true, {}, { account: '' }, { account: claim.view.accountLabel }]) {
			expect(await transfer.redeemTransfer(claim.receiverSecret, consent, null, 'Safari on iPhone')).toEqual({
				ok: false,
				reason: 'consent-required',
			});
		}
		expect(await liveSessionCount(desktop.session.accountId)).toBe(1);
		expect((await transfer.readReceiverTransfer(claim.receiverSecret, null))?.stage).toBe('approved');
		expect((await redeem(claim)).ok).toBe(true);
	});

	it('refuses consent given for another account than the transfer’s', async () => {
		const { desktop, claim } = await approvedTransfer();
		const answer = await transfer.redeemTransfer(
			claim.receiverSecret,
			{ account: `${claim.view.accountLabel}x`, replacing: null },
			null,
			'Safari on iPhone',
		);
		expect(answer).toEqual({ ok: false, reason: 'consent-stale' });
		expect(await liveSessionCount(desktop.session.accountId)).toBe(1);
	});

	it('names the session the phone already holds and replaces it only with consent that names it', async () => {
		const phone = await signedInDesktop();
		const { desktop, claim } = await approvedTransfer(phone.session);
		expect(claim.view.replacing).toEqual({
			sessionId: phone.session.sessionId,
			accountLabel: phone.session.accountLabel,
		});

		const silent = await transfer.redeemTransfer(
			claim.receiverSecret,
			{ account: claim.view.accountLabel, replacing: null },
			phone.session,
			'Safari on iPhone',
		);
		expect(silent).toEqual({ ok: false, reason: 'consent-stale' });
		expect(await sessions.resolveSession(phone.token)).not.toBeNull();

		const redeemed = await redeem(claim, phone.session);
		if (!redeemed.ok) throw new Error(`redeem refused: ${redeemed.reason}`);
		expect(redeemed.replacedSessionId).toBe(phone.session.sessionId);
		expect(await sessions.resolveSession(phone.token)).toBeNull();
		expect((await sessions.resolveSession(redeemed.session.token))?.accountId).toBe(desktop.session.accountId);
	});

	it('refuses consent that was given before the phone gained a session', async () => {
		const { claim } = await approvedTransfer();
		const appeared = await signedInDesktop();
		const answer = await transfer.redeemTransfer(claim.receiverSecret, consentFor(claim), appeared.session, 'x');
		expect(answer).toEqual({ ok: false, reason: 'consent-stale' });
		expect(await sessions.resolveSession(appeared.token)).not.toBeNull();
	});

	it('keeps the phone’s existing session when the phone declines, the desktop cancels or the transfer expires', async () => {
		const phone = await signedInDesktop();

		const declined = await approvedTransfer(phone.session);
		expect(await transfer.declineTransfer(declined.claim.receiverSecret)).toBe(true);
		expect(await redeem(declined.claim, phone.session)).toEqual({ ok: false, reason: 'unavailable' });

		const cancelled = await approvedTransfer(phone.session);
		await transfer.cancelTransfer(cancelled.desktop.session, cancelled.started.transferId);
		expect(await redeem(cancelled.claim, phone.session)).toEqual({ ok: false, reason: 'unavailable' });

		const expired = await approvedTransfer(phone.session);
		const later = new Date(Date.now() + TRANSFER_TTL_MS + 1000);
		expect(await redeem(expired.claim, phone.session, later)).toEqual({ ok: false, reason: 'unavailable' });

		expect(await sessions.resolveSession(phone.token)).not.toBeNull();
		for (const flow of [declined, cancelled, expired]) {
			expect(await liveSessionCount(flow.desktop.session.accountId)).toBe(1);
		}
	});

	it('reports success only with the session it actually issued', async () => {
		const { desktop, started, claim } = await approvedTransfer();
		const redeemed = await redeem(claim);
		if (!redeemed.ok) throw new Error('redeem refused');
		const [row] = await db.select().from(crossDeviceTransfer).where(eq(crossDeviceTransfer.id, started.transferId));
		expect(row.redeemedSessionId).toBe(redeemed.session.sessionId);
		const phone = await sessions.resolveSession(redeemed.session.token);
		expect(phone?.accountLabel).toBe(redeemed.accountLabel);
		expect(phone?.accountId).toBe(desktop.session.accountId);
	});
});

describe('demo sessions', () => {
	it('revokes the phone session while the desktop stays signed in', async () => {
		const { desktop, claim } = await approvedTransfer();
		if (!claim.ok) return;
		const redeemed = await redeem(claim);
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
		await redeem(claim);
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
		expect(await transfer.claimTransfer('not-a-handle', PHONE_IP, 'x', null)).toEqual({
			ok: false,
			reason: 'unavailable',
		});
	});
});
