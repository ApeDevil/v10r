import { and, asc, eq, gt, inArray, isNull, lt, ne } from 'drizzle-orm';
import { db } from '#lib/server/db/index.ts';
import {
	crossDeviceAccount,
	crossDeviceChallenge,
	crossDevicePasskey,
	crossDeviceSession,
} from '#lib/server/db/schema/index.ts';
import type { DemoSessionOrigin } from '#lib/showcases/cross-device/cross-device-view.ts';
import { claimFreeSlot } from './capacity-slots.ts';
import {
	DEMO_ACCOUNT_TTL_MS,
	DEMO_SESSION_TTL_MS,
	MAX_LIVE_DEMO_ACCOUNTS,
	MAX_LIVE_SESSIONS_PER_ACCOUNT,
	SWEEP_BATCH,
} from './config.ts';
import { digestOf, isSecretShaped, newDemoId, newSecret, randomBelow } from './demo-secret.ts';

export interface IssuedSession {
	sessionId: string;
	token: string;
	expiresAt: Date;
}

export interface DemoAccountRecord {
	label: string;
	expiresAt: Date;
	sessions: { id: string; origin: DemoSessionOrigin; deviceHint: string; createdAt: Date; current: boolean }[];
	passkeys: {
		reference: string;
		deviceType: string;
		backedUp: boolean;
		transports: string[];
		createdAt: Date;
		lastUsedAt: Date | null;
	}[];
}

export interface ResolvedSession {
	sessionId: string;
	accountId: string;
	accountLabel: string;
	expiresAt: Date;
}

const LABEL_NAMES = ['Falcon', 'Heron', 'Lynx', 'Otter', 'Raven', 'Badger', 'Marten', 'Ibex', 'Osprey', 'Kestrel'];

function demoLabel(): string {
	return `${LABEL_NAMES[randomBelow(LABEL_NAMES.length)]} ${10 + randomBelow(90)}`;
}

export async function sweepExpiredDemoState(now = new Date()): Promise<number> {
	const accounts = await db
		.delete(crossDeviceAccount)
		.where(
			inArray(
				crossDeviceAccount.id,
				db
					.select({ id: crossDeviceAccount.id })
					.from(crossDeviceAccount)
					.where(lt(crossDeviceAccount.expiresAt, now))
					.limit(SWEEP_BATCH),
			),
		)
		.returning({ id: crossDeviceAccount.id });
	const challenges = await db
		.delete(crossDeviceChallenge)
		.where(
			inArray(
				crossDeviceChallenge.id,
				db
					.select({ id: crossDeviceChallenge.id })
					.from(crossDeviceChallenge)
					.where(lt(crossDeviceChallenge.expiresAt, now))
					.limit(SWEEP_BATCH),
			),
		)
		.returning({ id: crossDeviceChallenge.id });
	return accounts.length + challenges.length;
}

export type DemoAccountStart = { ok: true; session: IssuedSession } | { ok: false; reason: 'capacity' };

export type SessionIssue = { ok: true; session: IssuedSession } | { ok: false; reason: 'session-limit' };

export interface SessionOwner {
	accountId: string;
	accountExpiresAt: Date;
}

async function takenAccountSlots(): Promise<number[]> {
	const rows = await db.select({ slot: crossDeviceAccount.slot }).from(crossDeviceAccount);
	return rows.map((row) => row.slot);
}

export async function takenSessionSlots(accountId: string): Promise<number[]> {
	const rows = await db
		.select({ slot: crossDeviceSession.slot })
		.from(crossDeviceSession)
		.where(and(eq(crossDeviceSession.accountId, accountId), isNull(crossDeviceSession.revokedAt)));
	return rows.map((row) => row.slot);
}

export function sessionExpiry(owner: SessionOwner, now: Date): Date {
	const ttlEnd = now.getTime() + DEMO_SESSION_TTL_MS;
	return new Date(Math.min(ttlEnd, owner.accountExpiresAt.getTime()));
}

export async function startDemoAccount(deviceHint: string, now = new Date()): Promise<DemoAccountStart> {
	await sweepExpiredDemoState(now);
	const accountId = newDemoId('xda');
	const accountExpiresAt = new Date(now.getTime() + DEMO_ACCOUNT_TTL_MS);
	const placed = await claimFreeSlot(takenAccountSlots, MAX_LIVE_DEMO_ACCOUNTS, (slot) =>
		db.insert(crossDeviceAccount).values({ id: accountId, label: demoLabel(), slot, expiresAt: accountExpiresAt }),
	);
	if (!placed.ok) return { ok: false, reason: 'capacity' };
	const issued = await issueSession({ accountId, accountExpiresAt }, 'demo-start', deviceHint, now);
	if (!issued.ok) return { ok: false, reason: 'capacity' };
	return { ok: true, session: issued.session };
}

export async function issueSession(
	owner: SessionOwner,
	origin: DemoSessionOrigin,
	deviceHint: string,
	now = new Date(),
): Promise<SessionIssue> {
	const sessionId = newDemoId('xds');
	const token = newSecret();
	const expiresAt = sessionExpiry(owner, now);
	const placed = await claimFreeSlot(
		() => takenSessionSlots(owner.accountId),
		MAX_LIVE_SESSIONS_PER_ACCOUNT,
		(slot) =>
			db.insert(crossDeviceSession).values({
				id: sessionId,
				accountId: owner.accountId,
				tokenDigest: digestOf(token),
				origin,
				deviceHint,
				slot,
				createdAt: now,
				expiresAt,
			}),
	);
	if (!placed.ok) return { ok: false, reason: 'session-limit' };
	return { ok: true, session: { sessionId, token, expiresAt } };
}

export async function resolveSession(token: string | undefined, now = new Date()): Promise<ResolvedSession | null> {
	if (!isSecretShaped(token)) return null;
	const [row] = await db
		.select({
			sessionId: crossDeviceSession.id,
			accountId: crossDeviceSession.accountId,
			accountLabel: crossDeviceAccount.label,
			sessionExpiresAt: crossDeviceSession.expiresAt,
			accountExpiresAt: crossDeviceAccount.expiresAt,
		})
		.from(crossDeviceSession)
		.innerJoin(crossDeviceAccount, eq(crossDeviceAccount.id, crossDeviceSession.accountId))
		.where(
			and(
				eq(crossDeviceSession.tokenDigest, digestOf(token)),
				isNull(crossDeviceSession.revokedAt),
				gt(crossDeviceSession.expiresAt, now),
				gt(crossDeviceAccount.expiresAt, now),
			),
		)
		.limit(1);
	if (!row) return null;
	const expiresAt = row.sessionExpiresAt < row.accountExpiresAt ? row.sessionExpiresAt : row.accountExpiresAt;
	return { sessionId: row.sessionId, accountId: row.accountId, accountLabel: row.accountLabel, expiresAt };
}

export async function endSession(session: ResolvedSession, now = new Date()): Promise<void> {
	await db
		.update(crossDeviceSession)
		.set({ revokedAt: now })
		.where(and(eq(crossDeviceSession.id, session.sessionId), isNull(crossDeviceSession.revokedAt)));
}

export type SessionRevocation = 'revoked' | 'not-found' | 'own-session';

export async function revokeSiblingSession(
	session: ResolvedSession,
	targetSessionId: string,
	now = new Date(),
): Promise<SessionRevocation> {
	if (targetSessionId === session.sessionId) return 'own-session';
	const revoked = await db
		.update(crossDeviceSession)
		.set({ revokedAt: now })
		.where(
			and(
				eq(crossDeviceSession.id, targetSessionId),
				eq(crossDeviceSession.accountId, session.accountId),
				ne(crossDeviceSession.id, session.sessionId),
				isNull(crossDeviceSession.revokedAt),
			),
		)
		.returning({ id: crossDeviceSession.id });
	return revoked.length === 1 ? 'revoked' : 'not-found';
}

export async function describeDemoAccount(session: ResolvedSession, now = new Date()): Promise<DemoAccountRecord> {
	const [sessions, passkeys] = await Promise.all([
		db
			.select({
				id: crossDeviceSession.id,
				origin: crossDeviceSession.origin,
				deviceHint: crossDeviceSession.deviceHint,
				createdAt: crossDeviceSession.createdAt,
			})
			.from(crossDeviceSession)
			.where(
				and(
					eq(crossDeviceSession.accountId, session.accountId),
					isNull(crossDeviceSession.revokedAt),
					gt(crossDeviceSession.expiresAt, now),
				),
			)
			.orderBy(asc(crossDeviceSession.createdAt)),
		db
			.select({
				credentialId: crossDevicePasskey.credentialId,
				deviceType: crossDevicePasskey.deviceType,
				backedUp: crossDevicePasskey.backedUp,
				transports: crossDevicePasskey.transports,
				createdAt: crossDevicePasskey.createdAt,
				lastUsedAt: crossDevicePasskey.lastUsedAt,
			})
			.from(crossDevicePasskey)
			.where(eq(crossDevicePasskey.accountId, session.accountId))
			.orderBy(asc(crossDevicePasskey.createdAt)),
	]);
	return {
		label: session.accountLabel,
		expiresAt: session.expiresAt,
		sessions: sessions.map((row) => ({
			id: row.id,
			origin: row.origin as DemoSessionOrigin,
			deviceHint: row.deviceHint,
			createdAt: row.createdAt,
			current: row.id === session.sessionId,
		})),
		passkeys: passkeys.map((row) => ({
			reference: row.credentialId.slice(0, 8),
			deviceType: row.deviceType,
			backedUp: row.backedUp,
			transports: row.transports,
			createdAt: row.createdAt,
			lastUsedAt: row.lastUsedAt,
		})),
	};
}
