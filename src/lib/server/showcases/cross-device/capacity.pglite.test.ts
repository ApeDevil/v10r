import { describe, expect, it, vi } from 'vitest';

/**
 * Capacity is enforced by unique slot indexes, so it must hold when issuers race. Each test fires
 * more competing issuers than there is room for, across the paths that issue the same resource,
 * and checks that exactly the remaining room was granted.
 */
vi.mock('#lib/server/db/index.ts', async () => {
	const { createTestDb } = await import('#lib/server/test/db.ts');
	const { db } = await createTestDb();
	return { db };
});

const sessions = await import('./demo-sessions.ts');
const transfer = await import('./session-transfer.ts');
const { MAX_LIVE_DEMO_ACCOUNTS, MAX_LIVE_SESSIONS_PER_ACCOUNT } = await import('./config.ts');

async function signedIn() {
	const started = await sessions.startDemoAccount('Chrome on Windows');
	if (!started.ok) throw new Error('demo account refused');
	const session = await sessions.resolveSession(started.session.token);
	if (!session) throw new Error('session did not resolve');
	return session;
}

describe('session capacity across issuance paths', () => {
	it('grants exactly the free session slots when transfer redemptions and passkey sign-ins race', async () => {
		const first = await signedIn();
		const owner = { accountId: first.accountId, accountExpiresAt: first.expiresAt };
		const initiators = [first];
		for (let i = 0; i < 2; i++) {
			const extra = await sessions.issueSession(owner, 'passkey', 'Safari on macOS');
			if (!extra.ok) throw new Error('setup refused');
			const resolved = await sessions.resolveSession(extra.session.token);
			if (!resolved) throw new Error('setup failed');
			initiators.push(resolved);
		}
		const approved = [];
		for (const initiator of initiators) {
			const started = await transfer.startTransfer(initiator, '203.0.113.17');
			const claim = await transfer.claimTransfer(started.handle, '203.0.113.88', 'Safari on iPhone', null);
			if (!claim.ok) throw new Error('claim refused');
			await transfer.approveTransfer(initiator, started.transferId, claim.matchCode);
			approved.push(claim);
		}
		const room = MAX_LIVE_SESSIONS_PER_ACCOUNT - initiators.length;

		const results = await Promise.all([
			...approved.map((claim) =>
				transfer.redeemTransfer(
					claim.receiverSecret,
					{ account: claim.view.accountLabel, replacing: null },
					null,
					'Safari on iPhone',
				),
			),
			...Array.from({ length: room + 1 }, () => sessions.issueSession(owner, 'passkey', 'Chrome on Android')),
		]);

		expect(results.filter((result) => result.ok)).toHaveLength(room);
		expect(results.filter((result) => !result.ok).every((result) => result.reason === 'session-limit')).toBe(true);
		const slots = await sessions.takenSessionSlots(first.accountId);
		expect(slots).toHaveLength(MAX_LIVE_SESSIONS_PER_ACCOUNT);
		expect(new Set(slots).size).toBe(MAX_LIVE_SESSIONS_PER_ACCOUNT);
	});

	it('frees a slot when a session is revoked', async () => {
		const first = await signedIn();
		const owner = { accountId: first.accountId, accountExpiresAt: first.expiresAt };
		const issued = await Promise.all(
			Array.from({ length: MAX_LIVE_SESSIONS_PER_ACCOUNT }, () => sessions.issueSession(owner, 'passkey', 'x')),
		);
		const extra = issued.filter((result) => result.ok);
		expect(extra).toHaveLength(MAX_LIVE_SESSIONS_PER_ACCOUNT - 1);
		const victim = extra[0];
		if (!victim?.ok) throw new Error('setup failed');
		expect(await sessions.revokeSiblingSession(first, victim.session.sessionId)).toBe('revoked');
		expect((await sessions.issueSession(owner, 'passkey', 'x')).ok).toBe(true);
		expect((await sessions.issueSession(owner, 'passkey', 'x')).ok).toBe(false);
	});
});

describe('demo account capacity', () => {
	it('never holds more live demo accounts than the cap, however many starts race', async () => {
		await sessions.sweepExpiredDemoState(new Date(Date.now() + 365 * 24 * 60 * 60 * 1000));
		const results = await Promise.all(
			Array.from({ length: MAX_LIVE_DEMO_ACCOUNTS + 5 }, () => sessions.startDemoAccount('Chrome on Windows')),
		);
		expect(results.filter((result) => result.ok)).toHaveLength(MAX_LIVE_DEMO_ACCOUNTS);
		expect(results.filter((result) => !result.ok).every((result) => result.reason === 'capacity')).toBe(true);
	});
});
