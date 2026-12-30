import { and, eq } from 'drizzle-orm';
import { type DbHandle, db } from '#lib/server/db/index.ts';
import { account, user } from '#lib/server/db/schema/auth/_better-auth.ts';
import { passkey } from '#lib/server/db/schema/auth/passkey.ts';
import { isSessionFreshlyAuthenticated, isSessionProvenWithoutEmail, isStepUpFresh } from './step-up';

/** What signs a person in without email or a recovery code: passkeys and linked providers. */
interface WaysIn {
	passkeyIds: string[];
	providerAccountIds: string[];
}

async function readWaysIn(userId: string, handle: DbHandle): Promise<WaysIn> {
	const passkeys = await handle.select({ id: passkey.id }).from(passkey).where(eq(passkey.userId, userId));
	const providers = await handle.select({ id: account.id }).from(account).where(eq(account.userId, userId));
	return { passkeyIds: passkeys.map(({ id }) => id), providerAccountIds: providers.map(({ id }) => id) };
}

function countWaysIn({ passkeyIds, providerAccountIds }: WaysIn): number {
	return passkeyIds.length + providerAccountIds.length;
}

/** What is left when the inbox is out of reach, or when the account has no address; a set of codes is one way. */
export function waysBesidesEmail(held: { passkeys: number; providers: number; recoveryCodesLeft: number }): number {
	return held.passkeys + held.providers + (held.recoveryCodesLeft > 0 ? 1 : 0);
}

export type WayInChangeStanding = 'allowed' | 'needs-second-factor' | 'needs-fresh-sign-in';

/**
 * Whether this session may change how the account is entered. An account that has something
 * stronger than its inbox asks for that, so an inbox alone never becomes a lasting way in.
 */
export async function wayInChangeStanding(userId: string, sessionId: string): Promise<WayInChangeStanding> {
	const [holder] = await db
		.select({ twoFactorEnabled: user.twoFactorEnabled })
		.from(user)
		.where(eq(user.id, userId))
		.limit(1);
	if (holder?.twoFactorEnabled) return (await isStepUpFresh(sessionId)) ? 'allowed' : 'needs-second-factor';
	const proven =
		countWaysIn(await readWaysIn(userId, db)) > 0
			? await isSessionProvenWithoutEmail(sessionId)
			: await isSessionFreshlyAuthenticated(sessionId);
	return proven ? 'allowed' : 'needs-fresh-sign-in';
}

export type WayInRemoval = 'removed' | 'not-found' | 'last-way-in';

async function removeWayIn(
	userId: string,
	isTheirs: (ways: WaysIn) => boolean,
	remove: (handle: DbHandle) => Promise<unknown>,
): Promise<WayInRemoval> {
	return db.transaction(async (tx) => {
		await tx.select({ id: user.id }).from(user).where(eq(user.id, userId)).for('update');
		const ways = await readWaysIn(userId, tx);
		if (!isTheirs(ways)) return 'not-found';
		if (countWaysIn(ways) === 1) return 'last-way-in';
		await remove(tx);
		return 'removed';
	});
}

export function removePasskey(userId: string, passkeyId: string): Promise<WayInRemoval> {
	return removeWayIn(
		userId,
		(ways) => ways.passkeyIds.includes(passkeyId),
		(handle) => handle.delete(passkey).where(and(eq(passkey.id, passkeyId), eq(passkey.userId, userId))),
	);
}

export function unlinkProvider(userId: string, providerAccountId: string): Promise<WayInRemoval> {
	return removeWayIn(
		userId,
		(ways) => ways.providerAccountIds.includes(providerAccountId),
		(handle) => handle.delete(account).where(and(eq(account.id, providerAccountId), eq(account.userId, userId))),
	);
}
