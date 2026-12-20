import { randomInt } from 'node:crypto';
import { and, eq, gt, inArray, isNotNull, lte, sql } from 'drizzle-orm';
import type { DeviceSignInStage } from '#lib/device-sign-in/device-sign-in-wire.ts';
import { db } from '#lib/server/db/index.ts';
import { deviceSignIn, session as sessionTable, user as userTable } from '#lib/server/db/schema/auth/index.ts';
import { DEVICE_SIGN_IN_TTL_MS, MAX_DEVICE_SIGN_INS_PER_ACCOUNT_PER_DAY, MAX_OPEN_DEVICE_SIGN_INS } from './config';
import {
	displaySignInCode,
	isBrowserSecretShaped,
	newBrowserSecret,
	newDeviceSignInId,
	newSignInCode,
	readEnteredSignInCode,
	signInDigest,
} from './device-sign-in-code';

const OPEN_STAGES = ['pending', 'claimed'] as const;
const LIVE_STAGES = ['pending', 'claimed', 'approved'] as const;
const TERMINAL_STAGES: readonly DeviceSignInStage[] = ['denied', 'redeemed', 'cancelled', 'expired'];
const DAY_MS = 24 * 60 * 60 * 1000;
const MAX_REQUESTER_DEVICE_LENGTH = 120;

export interface DeviceSignInApprover {
	userId: string;
	sessionId: string;
	isAdmin: boolean;
	freshlyVerified: boolean;
}

export type StartedDeviceSignIn =
	| { ok: true; requestId: string; code: string; browserSecret: string; expiresAt: Date }
	| { ok: false; reason: 'busy' };

export interface ApprovingAccount {
	name: string;
	email: string;
}

export interface RequesterView {
	stage: DeviceSignInStage;
	expiresAt: Date;
	approvingAccount: ApprovingAccount | null;
}

export interface ApproverView {
	requestId: string;
	requesterDevice: string;
	createdAt: Date;
	expiresAt: Date;
	needsFreshVerification: boolean;
}

export type CodeEntry = { ok: true; view: ApproverView } | { ok: false; reason: 'unavailable' };

export type ApprovalDecision = 'approve' | 'deny';

export type DeviceSignInDecision =
	| { outcome: 'approved' }
	| { outcome: 'denied' }
	| { outcome: 'verification-required' }
	| { outcome: 'limit-reached' }
	| { outcome: 'unavailable' };

export type Redeemable = { ok: true; requestId: string; userId: string } | { ok: false; reason: 'unavailable' };

function stageAt(stage: string, expiresAt: Date, now: Date): DeviceSignInStage {
	const known = stage as DeviceSignInStage;
	if (TERMINAL_STAGES.includes(known)) return known;
	return expiresAt <= now ? 'expired' : known;
}

function isUniqueViolation(error: unknown): boolean {
	let current: unknown = error;
	for (let depth = 0; depth < 3 && current && typeof current === 'object'; depth++) {
		if ((current as { code?: string }).code === '23505') return true;
		current = (current as { cause?: unknown }).cause;
	}
	return false;
}

function pickFreeSlot(taken: readonly number[]): number | null {
	const used = new Set(taken);
	const free: number[] = [];
	for (let slot = 0; slot < MAX_OPEN_DEVICE_SIGN_INS; slot++) if (!used.has(slot)) free.push(slot);
	return free.length === 0 ? null : free[randomInt(0, free.length)];
}

async function expireStaleRequests(now: Date): Promise<void> {
	await db
		.update(deviceSignIn)
		.set({ stage: 'expired' })
		.where(and(inArray(deviceSignIn.stage, [...LIVE_STAGES]), lte(deviceSignIn.expiresAt, now)));
}

async function takenSlots(): Promise<number[]> {
	const rows = await db
		.select({ slot: deviceSignIn.slot })
		.from(deviceSignIn)
		.where(inArray(deviceSignIn.stage, [...OPEN_STAGES]));
	return rows.map((row) => row.slot);
}

export function describeRequester(device: string): string {
	return device.slice(0, MAX_REQUESTER_DEVICE_LENGTH);
}

export async function startDeviceSignIn(
	requesterDevice: string,
	previousBrowserSecret: unknown,
	now = new Date(),
): Promise<StartedDeviceSignIn> {
	if (isBrowserSecretShaped(previousBrowserSecret)) {
		await cancelDeviceSignIn(previousBrowserSecret);
	}
	await expireStaleRequests(now);
	const expiresAt = new Date(now.getTime() + DEVICE_SIGN_IN_TTL_MS);
	for (let attempt = 0; attempt <= MAX_OPEN_DEVICE_SIGN_INS; attempt++) {
		const slot = pickFreeSlot(await takenSlots());
		if (slot === null) return { ok: false, reason: 'busy' };
		const code = newSignInCode();
		const browserSecret = newBrowserSecret();
		const requestId = newDeviceSignInId();
		try {
			await db.insert(deviceSignIn).values({
				id: requestId,
				codeDigest: signInDigest(code),
				browserDigest: signInDigest(browserSecret),
				requesterDevice: describeRequester(requesterDevice),
				slot,
				createdAt: now,
				expiresAt,
			});
			return { ok: true, requestId, code: displaySignInCode(code), browserSecret, expiresAt };
		} catch (error) {
			if (!isUniqueViolation(error)) throw error;
		}
	}
	return { ok: false, reason: 'busy' };
}

export async function readRequesterView(browserSecret: unknown, now = new Date()): Promise<RequesterView | null> {
	if (!isBrowserSecretShaped(browserSecret)) return null;
	const [row] = await db
		.select({
			stage: deviceSignIn.stage,
			expiresAt: deviceSignIn.expiresAt,
			name: userTable.name,
			email: userTable.email,
		})
		.from(deviceSignIn)
		.leftJoin(userTable, eq(userTable.id, deviceSignIn.approverUserId))
		.where(eq(deviceSignIn.browserDigest, signInDigest(browserSecret)))
		.limit(1);
	if (!row) return null;
	const stage = stageAt(row.stage, row.expiresAt, now);
	const showsAccount = (stage === 'approved' || stage === 'redeemed') && row.email !== null;
	return {
		stage,
		expiresAt: row.expiresAt,
		approvingAccount: showsAccount ? { name: row.name ?? '', email: row.email ?? '' } : null,
	};
}

export async function cancelDeviceSignIn(browserSecret: unknown): Promise<boolean> {
	if (!isBrowserSecretShaped(browserSecret)) return false;
	const cancelled = await db
		.update(deviceSignIn)
		.set({ stage: 'cancelled' })
		.where(
			and(eq(deviceSignIn.browserDigest, signInDigest(browserSecret)), inArray(deviceSignIn.stage, [...LIVE_STAGES])),
		)
		.returning({ id: deviceSignIn.id });
	return cancelled.length === 1;
}

function liveApproverSession(approver: DeviceSignInApprover, now: Date) {
	return sql`EXISTS (
		SELECT 1 FROM ${sessionTable} AS s
		WHERE s.id = ${approver.sessionId} AND s.user_id = ${approver.userId} AND s.expires_at > ${now}
	)`;
}

export async function bindSignInCode(
	approver: DeviceSignInApprover,
	entered: unknown,
	now = new Date(),
): Promise<CodeEntry> {
	const code = readEnteredSignInCode(entered);
	if (!code) return { ok: false, reason: 'unavailable' };
	const [claimed] = await db
		.update(deviceSignIn)
		.set({ stage: 'claimed', approverUserId: approver.userId, approverSessionId: approver.sessionId })
		.where(
			and(
				eq(deviceSignIn.codeDigest, signInDigest(code)),
				eq(deviceSignIn.stage, 'pending'),
				gt(deviceSignIn.expiresAt, now),
				liveApproverSession(approver, now),
			),
		)
		.returning({
			id: deviceSignIn.id,
			requesterDevice: deviceSignIn.requesterDevice,
			createdAt: deviceSignIn.createdAt,
			expiresAt: deviceSignIn.expiresAt,
		});
	if (!claimed) return { ok: false, reason: 'unavailable' };
	return {
		ok: true,
		view: {
			requestId: claimed.id,
			requesterDevice: claimed.requesterDevice,
			createdAt: claimed.createdAt,
			expiresAt: claimed.expiresAt,
			needsFreshVerification: approver.isAdmin && !approver.freshlyVerified,
		},
	};
}

export async function decideDeviceSignIn(
	approver: DeviceSignInApprover,
	requestId: string,
	decision: ApprovalDecision,
	now = new Date(),
): Promise<DeviceSignInDecision> {
	const awaitingDecision = and(
		eq(deviceSignIn.id, requestId),
		eq(deviceSignIn.stage, 'claimed'),
		eq(deviceSignIn.approverUserId, approver.userId),
		eq(deviceSignIn.approverSessionId, approver.sessionId),
		gt(deviceSignIn.expiresAt, now),
		liveApproverSession(approver, now),
	);
	if (decision === 'deny') {
		const denied = await db
			.update(deviceSignIn)
			.set({ stage: 'denied', decidedAt: now })
			.where(awaitingDecision)
			.returning({ id: deviceSignIn.id });
		return denied.length === 1 ? { outcome: 'denied' } : { outcome: 'unavailable' };
	}
	if (approver.isAdmin && !approver.freshlyVerified) return { outcome: 'verification-required' };

	const dayStart = new Date(now.getTime() - DAY_MS);
	const approved = await db.transaction(async (tx) => {
		await tx.execute(
			sql`SELECT pg_advisory_xact_lock(hashtextextended(${`device-sign-in-issuance:${approver.userId}`}, 0))`,
		);
		const issuedToday = sql`(
			SELECT count(*) FROM ${deviceSignIn} AS issued
			WHERE issued.approver_user_id = ${approver.userId}
				AND issued.stage IN ('approved', 'redeemed')
				AND issued.decided_at > ${dayStart}
		)`;
		return tx
			.update(deviceSignIn)
			.set({ stage: 'approved', decidedAt: now })
			.where(and(awaitingDecision, sql`${issuedToday} < ${MAX_DEVICE_SIGN_INS_PER_ACCOUNT_PER_DAY}`))
			.returning({ id: deviceSignIn.id });
	});
	if (approved.length === 1) return { outcome: 'approved' };

	const [stillAwaiting] = await db.select({ id: deviceSignIn.id }).from(deviceSignIn).where(awaitingDecision).limit(1);
	return stillAwaiting ? { outcome: 'limit-reached' } : { outcome: 'unavailable' };
}

function redeemableNow(now: Date) {
	return and(
		eq(deviceSignIn.stage, 'approved'),
		gt(deviceSignIn.expiresAt, now),
		isNotNull(deviceSignIn.approverSessionId),
		sql`EXISTS (
			SELECT 1 FROM ${sessionTable} AS s
			WHERE s.id = ${deviceSignIn.approverSessionId} AND s.expires_at > ${now}
		)`,
	);
}

export async function findRedeemableDeviceSignIn(browserSecret: unknown, now = new Date()): Promise<Redeemable> {
	if (!isBrowserSecretShaped(browserSecret)) return { ok: false, reason: 'unavailable' };
	const [found] = await db
		.select({ id: deviceSignIn.id, userId: deviceSignIn.approverUserId })
		.from(deviceSignIn)
		.where(and(eq(deviceSignIn.browserDigest, signInDigest(browserSecret)), redeemableNow(now)))
		.limit(1);
	if (!found?.userId) return { ok: false, reason: 'unavailable' };
	return { ok: true, requestId: found.id, userId: found.userId };
}

export async function redeemDeviceSignIn(
	requestId: string,
	userId: string,
	issuedSessionId: string,
	now = new Date(),
): Promise<boolean> {
	const redeemed = await db
		.update(deviceSignIn)
		.set({ stage: 'redeemed', issuedSessionId })
		.where(and(eq(deviceSignIn.id, requestId), eq(deviceSignIn.approverUserId, userId), redeemableNow(now)))
		.returning({ id: deviceSignIn.id });
	return redeemed.length === 1;
}
