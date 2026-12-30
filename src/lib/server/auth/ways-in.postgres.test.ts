import { eq } from 'drizzle-orm';
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type * as Schema from '#lib/server/db/schema/auth/index.ts';
import { makeUser } from '#lib/server/test/fixtures.ts';
import type { PostgresServer } from '#lib/server/test/local-postgres.fixture.ts';

type Tables = Pick<typeof Schema, 'authSchema' | 'user' | 'account' | 'passkey' | 'accountRecoveryCode'>;

const local = vi.hoisted(() => ({ postgres: undefined as unknown }));

vi.mock('#lib/server/db/index.ts', async () => {
	const { startLocalPostgres } = await import('#lib/server/test/local-postgres.fixture.ts');
	const { authSchema, user, account, passkey, accountRecoveryCode } = await import(
		'#lib/server/db/schema/auth/index.ts'
	);
	const postgres = await startLocalPostgres({ authSchema, user, account, passkey, accountRecoveryCode });
	local.postgres = postgres;
	return { db: postgres.db };
});
vi.mock('#lib/server/cache/index.ts', () => ({ redis: null }));

const { db } = await import('#lib/server/db/index.ts');
const { account, accountRecoveryCode, passkey, user } = await import('#lib/server/db/schema/auth/index.ts');
const { removePasskey, unlinkProvider } = await import('./ways-in');
const { findAccountRecoveryCode, replaceAccountRecoveryCodes, spendAccountRecoveryCode } = await import(
	'./account-recovery-codes'
);

const OWNER = 'owner-of-two-ways';
const ROUNDS = 25;

afterAll(async () => {
	await (local.postgres as PostgresServer<Tables> | undefined)?.close();
});

beforeEach(async () => {
	await db.delete(user);
	await db.insert(user).values(makeUser({ id: OWNER }));
});

async function giveTwoWaysIn() {
	await db.delete(passkey);
	await db.delete(account);
	await db.insert(passkey).values({
		id: 'phone',
		userId: OWNER,
		publicKey: 'key',
		credentialID: 'credential',
		counter: 0,
		deviceType: 'singleDevice',
		backedUp: false,
	});
	await db.insert(account).values({ id: 'github', accountId: '1', providerId: 'github', userId: OWNER });
}

const waysLeft = async () => (await db.select().from(passkey)).length + (await db.select().from(account)).length;

describe('two connections at once', () => {
	it('leave one way in when both remove one, and none without the lock', async () => {
		let lostWithoutLock = 0;
		for (let round = 0; round < ROUNDS; round++) {
			await giveTwoWaysIn();
			const answers = await Promise.all([removePasskey(OWNER, 'phone'), unlinkProvider(OWNER, 'github')]);
			expect(answers.toSorted()).toEqual(['last-way-in', 'removed']);
			expect(await waysLeft()).toBe(1);

			await giveTwoWaysIn();
			const bothCounted = Promise.withResolvers<void>();
			let counted = 0;
			const removeUnlocked = (remove: (tx: Parameters<Parameters<typeof db.transaction>[0]>[0]) => Promise<unknown>) =>
				db.transaction(async (tx) => {
					const ways = (await tx.select().from(passkey)).length + (await tx.select().from(account)).length;
					if (++counted === 2) bothCounted.resolve();
					await bothCounted.promise;
					if (ways > 1) await remove(tx);
				});
			await Promise.all([
				removeUnlocked((tx) => tx.delete(passkey).where(eq(passkey.id, 'phone'))),
				removeUnlocked((tx) => tx.delete(account).where(eq(account.id, 'github'))),
			]);
			if ((await waysLeft()) === 0) lostWithoutLock++;
		}
		expect(lostWithoutLock).toBe(ROUNDS);
	});

	it('spend one recovery code once', async () => {
		for (const code of await replaceAccountRecoveryCodes(OWNER)) {
			const found = await Promise.all(Array.from({ length: 8 }, () => findAccountRecoveryCode(code)));
			const spent = await Promise.all(found.map((unused) => unused && spendAccountRecoveryCode(unused.codeDigest)));
			expect(spent.filter(Boolean)).toHaveLength(1);
		}
		expect(await db.select().from(accountRecoveryCode)).toHaveLength(0);
	});

	it('keep one set of ten when codes are replaced twice at the same moment', async () => {
		const sets = await Promise.all([replaceAccountRecoveryCodes(OWNER), replaceAccountRecoveryCodes(OWNER)]);
		expect(await db.select().from(accountRecoveryCode)).toHaveLength(10);
		const usable = await Promise.all(sets.map(([first]) => findAccountRecoveryCode(first)));
		expect(usable.filter(Boolean)).toHaveLength(1);
	});
});
