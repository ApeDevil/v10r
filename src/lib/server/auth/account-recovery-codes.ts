import { createHmac, randomInt } from 'node:crypto';
import { and, count, eq, isNull, min, or } from 'drizzle-orm';
import { db } from '#lib/server/db/index.ts';
import { user } from '#lib/server/db/schema/auth/_better-auth.ts';
import { accountRecoveryCode } from '#lib/server/db/schema/auth/account-recovery-code.ts';
import { deriveSubkey, SUBKEY_PURPOSES } from '#lib/server/security/subkey.ts';
import { ACCOUNT_RECOVERY_CODE_COUNT } from './config';

const CROCKFORD_BASE32 = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
const GROUPS = 4;
const GROUP_LENGTH = 5;
const CODE_SHAPE = new RegExp(`^[${CROCKFORD_BASE32}]{${GROUPS * GROUP_LENGTH}}$`);
const LONGEST_ENTRY = 64;

function newAccountRecoveryCode(): string {
	return Array.from({ length: GROUPS }, () =>
		Array.from({ length: GROUP_LENGTH }, () => CROCKFORD_BASE32[randomInt(CROCKFORD_BASE32.length)]).join(''),
	).join('-');
}

/** The digest an entered code would be stored under, or null when it cannot be a code. */
export function accountRecoveryCodeDigest(entered: string): string | null {
	if (entered.length > LONGEST_ENTRY) return null;
	const code = entered.toUpperCase().replace(/[\s-]/g, '').replace(/O/g, '0').replace(/[IL]/g, '1');
	if (!CODE_SHAPE.test(code)) return null;
	return createHmac('sha256', deriveSubkey(SUBKEY_PURPOSES.accountRecoveryCode)).update(code).digest('hex');
}

/** Replaces every code of the account and returns the new ones, which nothing can read again. */
export async function replaceAccountRecoveryCodes(userId: string): Promise<string[]> {
	const codes = Array.from({ length: ACCOUNT_RECOVERY_CODE_COUNT }, newAccountRecoveryCode);
	const rows = codes.map((code) => ({ codeDigest: accountRecoveryCodeDigest(code) as string, userId }));
	await db.transaction(async (tx) => {
		await tx.select({ id: user.id }).from(user).where(eq(user.id, userId)).for('update');
		await tx.delete(accountRecoveryCode).where(eq(accountRecoveryCode.userId, userId));
		await tx.insert(accountRecoveryCode).values(rows);
	});
	return codes;
}

export interface AccountRecoveryCodeSummary {
	left: number;
	createdAt: Date | null;
}

export async function accountRecoveryCodeSummary(userId: string): Promise<AccountRecoveryCodeSummary> {
	const [row] = await db
		.select({ left: count(), createdAt: min(accountRecoveryCode.createdAt) })
		.from(accountRecoveryCode)
		.where(eq(accountRecoveryCode.userId, userId));
	return { left: row?.left ?? 0, createdAt: row?.createdAt ?? null };
}

export interface UnusedAccountRecoveryCode {
	codeDigest: string;
	userId: string;
}

/** The unused code behind an entry. A banned account's code is indistinguishable from an unknown one. */
export async function findAccountRecoveryCode(entered: string): Promise<UnusedAccountRecoveryCode | null> {
	const codeDigest = accountRecoveryCodeDigest(entered);
	if (!codeDigest) return null;
	const [row] = await db
		.select({ codeDigest: accountRecoveryCode.codeDigest, userId: accountRecoveryCode.userId })
		.from(accountRecoveryCode)
		.innerJoin(user, eq(user.id, accountRecoveryCode.userId))
		.where(and(eq(accountRecoveryCode.codeDigest, codeDigest), or(isNull(user.banned), eq(user.banned, false))))
		.limit(1);
	return row ?? null;
}

/** Uses the code up; false when another request already did. */
export async function spendAccountRecoveryCode(codeDigest: string): Promise<boolean> {
	const spent = await db
		.delete(accountRecoveryCode)
		.where(eq(accountRecoveryCode.codeDigest, codeDigest))
		.returning({ userId: accountRecoveryCode.userId });
	return spent.length === 1;
}
