import { eq } from 'drizzle-orm';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { pairingCodes, sessions } from '#lib/server/db/schema/analytics/index.ts';
import { user } from '#lib/server/db/schema/auth/_better-auth.ts';
import { makeUser } from '#lib/server/test/fixtures.ts';

vi.mock('#lib/server/db/index.ts', async () => {
	const { createTestDb } = await import('#lib/server/test/db.ts');
	return { db: (await createTestDb()).db };
});
const draw = vi.hoisted(() => ({ next: [] as number[] }));
vi.mock('node:crypto', async (importOriginal) => {
	const original = await importOriginal<typeof import('node:crypto')>();
	const randomInt = (min: number, max: number) => draw.next.shift() ?? original.randomInt(min, max);
	return { ...original, randomInt, default: { ...original, randomInt } };
});

const { claimPairingCode, createPairingCode, MAX_ATTEMPTS, PAIRING_CODE_TTL_MS, revokePairing } = await import(
	'./codes'
);
const { db } = await import('#lib/server/db/index.ts');

const ADMIN = makeUser({ id: 'user-pairing-admin' });
const OTHER_ADMIN = makeUser({ id: 'user-other-admin' });

async function phone(id: string): Promise<string> {
	await db.insert(sessions).values({ id, visitorId: `v_${id}`, entryPath: '/' });
	return id;
}
const taggedAdmin = async (sessionId: string) =>
	(await db.select().from(sessions).where(eq(sessions.id, sessionId)))[0]?.pairedAdminUserId;

beforeEach(async () => {
	draw.next.length = 0;
	await db.delete(pairingCodes);
	await db.delete(sessions);
	await db.delete(user);
	await db.insert(user).values([ADMIN, OTHER_ADMIN]);
});
afterEach(() => {
	vi.useRealTimers();
});

describe('claiming a pairing code', () => {
	it('tags the claiming session with the admin, once', async () => {
		const { code } = await createPairingCode(ADMIN.id);
		const first = await phone('ses_first');
		const second = await phone('ses_second');

		expect(await claimPairingCode(code, first)).toEqual({ ok: true, adminUserId: ADMIN.id });
		expect(await claimPairingCode(code, second)).toEqual({ ok: false, reason: 'consumed' });
		expect(await taggedAdmin(first)).toBe(ADMIN.id);
		expect(await taggedAdmin(second)).toBeNull();
	});

	it('gives a code to one of two simultaneous claims', async () => {
		const { code } = await createPairingCode(ADMIN.id);
		const claims = await Promise.all([
			claimPairingCode(code, await phone('ses_left')),
			claimPairingCode(code, await phone('ses_right')),
		]);
		expect(claims.filter((claim) => claim.ok)).toHaveLength(1);
	});

	it('refuses an expired code', async () => {
		const { code } = await createPairingCode(ADMIN.id);
		vi.useFakeTimers({ toFake: ['Date'], now: Date.now() + PAIRING_CODE_TTL_MS + 1000 });
		expect(await claimPairingCode(code, await phone('ses_late'))).toEqual({ ok: false, reason: 'expired' });
	});

	it('keeps answering, with a reason, however often a spent code is retried', async () => {
		const { code } = await createPairingCode(ADMIN.id);
		const session = await phone('ses_retry');
		await claimPairingCode(code, session);
		for (let retry = 0; retry <= MAX_ATTEMPTS; retry++) {
			expect(await claimPairingCode(code, session)).toEqual({ ok: false, reason: 'consumed' });
		}
	});

	it('refuses an unknown or misshapen code', async () => {
		const session = await phone('ses_guess');
		expect(await claimPairingCode('222222', session)).toEqual({ ok: false, reason: 'invalid' });
		expect(await claimPairingCode('000000', session)).toEqual({ ok: false, reason: 'invalid' });
	});
});

describe('creating a pairing code', () => {
	it('draws again when the code is taken', async () => {
		draw.next.push(0, 0, 0, 0, 0, 0);
		expect((await createPairingCode(ADMIN.id)).code).toBe('222222');
		draw.next.push(0, 0, 0, 0, 0, 0, 1, 1, 1, 1, 1, 1);
		expect((await createPairingCode(OTHER_ADMIN.id)).code).toBe('333333');
	});
});

describe('revoking a pairing', () => {
	it('kills an unclaimed code, for its own admin only', async () => {
		const { code } = await createPairingCode(ADMIN.id);
		expect(await revokePairing(code, OTHER_ADMIN.id)).toBe(false);
		expect(await revokePairing(code, ADMIN.id)).toBe(true);
		expect((await claimPairingCode(code, await phone('ses_after'))).ok).toBe(false);
	});

	it('untags the phone that already claimed the code', async () => {
		const { code } = await createPairingCode(ADMIN.id);
		const session = await phone('ses_paired');
		await claimPairingCode(code, session);
		expect(await revokePairing(code, ADMIN.id)).toBe(true);
		expect(await taggedAdmin(session)).toBeNull();
	});
});
