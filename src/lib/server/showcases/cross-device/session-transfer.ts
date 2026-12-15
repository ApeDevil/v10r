import { and, eq, gt, inArray, sql } from 'drizzle-orm';
import { db } from '#lib/server/db/index.ts';
import { rowsOf } from '#lib/server/db/rows.ts';
import { crossDeviceAccount, crossDeviceSession, crossDeviceTransfer } from '#lib/server/db/schema/index.ts';
import type { TransferStage } from '#lib/showcases/cross-device/cross-device-view.ts';
import { claimFreeSlot } from './capacity-slots.ts';
import {
	DEMO_SESSION_TTL_MS,
	MATCH_CODE_DIGITS,
	MAX_LIVE_SESSIONS_PER_ACCOUNT,
	MAX_WRONG_CODES,
	TRANSFER_TTL_MS,
} from './config.ts';
import { digestOf, isSecretShaped, newDemoId, newSecret, randomBelow } from './demo-secret.ts';
import { type IssuedSession, type ResolvedSession, takenSessionSlots } from './demo-sessions.ts';
import { networkDigest } from './network-proximity.ts';

const OPEN_STAGES = ['pending', 'claimed', 'approved'] as const;
const TERMINAL_STAGES: readonly TransferStage[] = ['redeemed', 'cancelled', 'declined', 'mismatched', 'expired'];
const MATCH_CODE_SHAPE = new RegExp(`^\\d{${MATCH_CODE_DIGITS}}$`);

export interface StartedTransfer {
	transferId: string;
	handle: string;
	expiresAt: Date;
}

export interface InitiatorTransferView {
	stage: TransferStage;
	expiresAt: Date;
	receiverHint: string | null;
	sameNetwork: boolean | null;
	codesLeft: number;
}

export interface PhoneSessionView {
	sessionId: string;
	accountLabel: string;
}

export interface ReceiverTransferView {
	stage: TransferStage;
	expiresAt: Date;
	accountLabel: string;
	replacing: PhoneSessionView | null;
}

export type TransferClaim =
	| { ok: true; receiverSecret: string; matchCode: string; view: ReceiverTransferView }
	| { ok: false; reason: 'unavailable' };

export type TransferApproval =
	| { outcome: 'approved' }
	| { outcome: 'wrong-code'; codesLeft: number }
	| { outcome: 'mismatched' }
	| { outcome: 'unavailable' };

export interface RedemptionConsent {
	account: string;
	replacing: string | null;
}

export type TransferRedemption =
	| { ok: true; session: IssuedSession; accountLabel: string; replacedSessionId: string | null }
	| { ok: false; reason: 'unavailable' | 'session-limit' | 'consent-required' | 'consent-stale' };

function stageAt(stage: string, expiresAt: Date, now: Date): TransferStage {
	const known = stage as TransferStage;
	if (TERMINAL_STAGES.includes(known)) return known;
	return expiresAt <= now ? 'expired' : known;
}

export function newMatchCode(): string {
	return String(randomBelow(10 ** MATCH_CODE_DIGITS)).padStart(MATCH_CODE_DIGITS, '0');
}

function matchCodeDigest(handleDigest: string, code: string): string {
	return digestOf(`${handleDigest}|${code}`);
}

function phoneSessionView(session: ResolvedSession | null): PhoneSessionView | null {
	return session ? { sessionId: session.sessionId, accountLabel: session.accountLabel } : null;
}

export function readConsent(value: unknown): RedemptionConsent | null {
	if (typeof value !== 'object' || value === null) return null;
	const { account, replacing } = value as Record<string, unknown>;
	if (typeof account !== 'string' || account.length === 0 || account.length > 64) return null;
	if (replacing !== null && (typeof replacing !== 'string' || replacing.length > 64)) return null;
	return { account, replacing };
}

export async function startTransfer(
	initiator: ResolvedSession,
	clientIp: string | null | undefined,
	now = new Date(),
): Promise<StartedTransfer> {
	await db
		.update(crossDeviceTransfer)
		.set({ stage: 'cancelled' })
		.where(
			and(
				eq(crossDeviceTransfer.initiatorSessionId, initiator.sessionId),
				inArray(crossDeviceTransfer.stage, [...OPEN_STAGES]),
			),
		);
	const handle = newSecret();
	const handleDigest = digestOf(handle);
	const transferId = newDemoId('xdt');
	const expiresAt = new Date(Math.min(now.getTime() + TRANSFER_TTL_MS, initiator.expiresAt.getTime()));
	await db.insert(crossDeviceTransfer).values({
		id: transferId,
		accountId: initiator.accountId,
		initiatorSessionId: initiator.sessionId,
		handleDigest,
		initiatorNetworkDigest: networkDigest(clientIp, handleDigest),
		expiresAt,
	});
	return { transferId, handle, expiresAt };
}

export async function claimTransfer(
	handle: unknown,
	clientIp: string | null | undefined,
	receiverHint: string,
	phoneSession: ResolvedSession | null,
	now = new Date(),
): Promise<TransferClaim> {
	if (!isSecretShaped(handle)) return { ok: false, reason: 'unavailable' };
	const handleDigest = digestOf(handle);
	const receiverSecret = newSecret();
	const matchCode = newMatchCode();
	const [claimed] = await db
		.update(crossDeviceTransfer)
		.set({
			stage: 'claimed',
			receiverDigest: digestOf(receiverSecret),
			receiverHint,
			sameNetwork: sql`${crossDeviceTransfer.initiatorNetworkDigest} = ${networkDigest(clientIp, handleDigest)}`,
			codeDigest: matchCodeDigest(handleDigest, matchCode),
		})
		.where(
			and(
				eq(crossDeviceTransfer.handleDigest, handleDigest),
				eq(crossDeviceTransfer.stage, 'pending'),
				gt(crossDeviceTransfer.expiresAt, now),
			),
		)
		.returning({ accountId: crossDeviceTransfer.accountId, expiresAt: crossDeviceTransfer.expiresAt });
	if (!claimed) return { ok: false, reason: 'unavailable' };
	const [account] = await db
		.select({ label: crossDeviceAccount.label })
		.from(crossDeviceAccount)
		.where(eq(crossDeviceAccount.id, claimed.accountId));
	return {
		ok: true,
		receiverSecret,
		matchCode,
		view: {
			stage: 'claimed',
			expiresAt: claimed.expiresAt,
			accountLabel: account?.label ?? '',
			replacing: phoneSessionView(phoneSession),
		},
	};
}

export async function readInitiatorTransfer(
	initiator: ResolvedSession,
	transferId: string,
	now = new Date(),
): Promise<InitiatorTransferView | null> {
	const [row] = await db
		.select()
		.from(crossDeviceTransfer)
		.where(and(eq(crossDeviceTransfer.id, transferId), eq(crossDeviceTransfer.initiatorSessionId, initiator.sessionId)))
		.limit(1);
	if (!row) return null;
	return {
		stage: stageAt(row.stage, row.expiresAt, now),
		expiresAt: row.expiresAt,
		receiverHint: row.receiverHint,
		sameNetwork: row.sameNetwork,
		codesLeft: MAX_WRONG_CODES - row.wrongCodes,
	};
}

export async function approveTransfer(
	initiator: ResolvedSession,
	transferId: string,
	code: unknown,
	now = new Date(),
): Promise<TransferApproval> {
	if (typeof code !== 'string' || !MATCH_CODE_SHAPE.test(code)) return { outcome: 'unavailable' };
	const awaitingCode = and(
		eq(crossDeviceTransfer.id, transferId),
		eq(crossDeviceTransfer.initiatorSessionId, initiator.sessionId),
		eq(crossDeviceTransfer.stage, 'claimed'),
		gt(crossDeviceTransfer.expiresAt, now),
	);
	const enteredDigest = sql`encode(sha256(convert_to(${crossDeviceTransfer.handleDigest} || '|' || ${code}::text, 'UTF8')), 'hex')`;
	const [approved] = await db
		.update(crossDeviceTransfer)
		.set({ stage: 'approved' })
		.where(and(awaitingCode, sql`${crossDeviceTransfer.codeDigest} = ${enteredDigest}`))
		.returning({ id: crossDeviceTransfer.id });
	if (approved) return { outcome: 'approved' };

	const [missed] = await db
		.update(crossDeviceTransfer)
		.set({
			wrongCodes: sql`${crossDeviceTransfer.wrongCodes} + 1`,
			stage: sql`CASE WHEN ${crossDeviceTransfer.wrongCodes} + 1 >= ${MAX_WRONG_CODES} THEN 'mismatched' ELSE ${crossDeviceTransfer.stage} END`,
		})
		.where(awaitingCode)
		.returning({ stage: crossDeviceTransfer.stage, wrongCodes: crossDeviceTransfer.wrongCodes });
	if (!missed) return { outcome: 'unavailable' };
	if (missed.stage === 'mismatched') return { outcome: 'mismatched' };
	return { outcome: 'wrong-code', codesLeft: MAX_WRONG_CODES - missed.wrongCodes };
}

export async function cancelTransfer(initiator: ResolvedSession, transferId: string): Promise<boolean> {
	const cancelled = await db
		.update(crossDeviceTransfer)
		.set({ stage: 'cancelled' })
		.where(
			and(
				eq(crossDeviceTransfer.id, transferId),
				eq(crossDeviceTransfer.initiatorSessionId, initiator.sessionId),
				inArray(crossDeviceTransfer.stage, [...OPEN_STAGES]),
			),
		)
		.returning({ id: crossDeviceTransfer.id });
	return cancelled.length === 1;
}

export async function readReceiverTransfer(
	receiverSecret: string | undefined,
	phoneSession: ResolvedSession | null,
	now = new Date(),
): Promise<ReceiverTransferView | null> {
	if (!isSecretShaped(receiverSecret)) return null;
	const [row] = await db
		.select({
			stage: crossDeviceTransfer.stage,
			expiresAt: crossDeviceTransfer.expiresAt,
			accountLabel: crossDeviceAccount.label,
		})
		.from(crossDeviceTransfer)
		.innerJoin(crossDeviceAccount, eq(crossDeviceAccount.id, crossDeviceTransfer.accountId))
		.where(eq(crossDeviceTransfer.receiverDigest, digestOf(receiverSecret)))
		.limit(1);
	if (!row) return null;
	return {
		stage: stageAt(row.stage, row.expiresAt, now),
		expiresAt: row.expiresAt,
		accountLabel: row.accountLabel,
		replacing: phoneSessionView(phoneSession),
	};
}

export async function declineTransfer(receiverSecret: string | undefined): Promise<boolean> {
	if (!isSecretShaped(receiverSecret)) return false;
	const declined = await db
		.update(crossDeviceTransfer)
		.set({ stage: 'declined' })
		.where(
			and(
				eq(crossDeviceTransfer.receiverDigest, digestOf(receiverSecret)),
				inArray(crossDeviceTransfer.stage, ['claimed', 'approved']),
			),
		)
		.returning({ id: crossDeviceTransfer.id });
	return declined.length === 1;
}

type RedeemedRow = {
	session_id: string;
	expires_at: Date | string;
	label: string;
	replaced_id: string | null;
};

export async function redeemTransfer(
	receiverSecret: string | undefined,
	consentInput: unknown,
	phoneSession: ResolvedSession | null,
	receiverHint: string,
	now = new Date(),
): Promise<TransferRedemption> {
	if (!isSecretShaped(receiverSecret)) return { ok: false, reason: 'unavailable' };
	const consent = readConsent(consentInput);
	if (!consent) return { ok: false, reason: 'consent-required' };
	const replacing = phoneSession?.sessionId ?? null;
	if (consent.replacing !== replacing) return { ok: false, reason: 'consent-stale' };

	const receiverDigest = digestOf(receiverSecret);
	const [candidate] = await db
		.select({ accountId: crossDeviceTransfer.accountId, label: crossDeviceAccount.label })
		.from(crossDeviceTransfer)
		.innerJoin(crossDeviceAccount, eq(crossDeviceAccount.id, crossDeviceTransfer.accountId))
		.where(and(eq(crossDeviceTransfer.receiverDigest, receiverDigest), eq(crossDeviceTransfer.stage, 'approved')))
		.limit(1);
	if (!candidate) return { ok: false, reason: 'unavailable' };
	if (candidate.label !== consent.account) return { ok: false, reason: 'consent-stale' };

	const sessionId = newDemoId('xds');
	const token = newSecret();
	const ttlEnd = new Date(now.getTime() + DEMO_SESSION_TTL_MS);
	const placed = await claimFreeSlot(
		() => takenSessionSlots(candidate.accountId),
		MAX_LIVE_SESSIONS_PER_ACCOUNT,
		async (slot) => {
			const result = await db.execute<RedeemedRow>(sql`
				WITH won AS (
					UPDATE ${crossDeviceTransfer} AS t
					SET stage = 'redeemed', redeemed_session_id = ${sessionId}
					WHERE t.receiver_digest = ${receiverDigest}
						AND t.stage = 'approved'
						AND t.expires_at > ${now}
						AND EXISTS (
							SELECT 1 FROM ${crossDeviceAccount} AS a
							WHERE a.id = t.account_id AND a.label = ${consent.account} AND a.expires_at > ${now}
						)
						AND EXISTS (
							SELECT 1 FROM ${crossDeviceSession} AS s
							WHERE s.id = t.initiator_session_id AND s.revoked_at IS NULL AND s.expires_at > ${now}
						)
					RETURNING t.account_id
				),
				account AS (
					SELECT a.id, a.label, a.expires_at FROM ${crossDeviceAccount} AS a JOIN won ON won.account_id = a.id
				),
				issued AS (
					INSERT INTO ${crossDeviceSession}
						(id, account_id, token_digest, origin, device_hint, slot, created_at, expires_at)
					SELECT ${sessionId}, account.id, ${digestOf(token)}, 'transfer', ${receiverHint}, ${slot}, ${now},
						LEAST(account.expires_at, ${ttlEnd}::timestamptz)
					FROM account
					RETURNING id, expires_at
				),
				replaced AS (
					UPDATE ${crossDeviceSession} AS old
					SET revoked_at = ${now}
					WHERE old.id = ${replacing} AND old.revoked_at IS NULL AND EXISTS (SELECT 1 FROM issued)
					RETURNING old.id
				)
				SELECT issued.id AS session_id, issued.expires_at, account.label,
					(SELECT id FROM replaced) AS replaced_id
				FROM issued CROSS JOIN account
			`);
			return rowsOf<RedeemedRow>(result)[0] ?? null;
		},
	);
	if (!placed.ok) return { ok: false, reason: 'session-limit' };
	const issued = placed.value;
	if (!issued) return { ok: false, reason: 'unavailable' };
	return {
		ok: true,
		session: { sessionId: issued.session_id, token, expiresAt: new Date(issued.expires_at) },
		accountLabel: issued.label,
		replacedSessionId: issued.replaced_id,
	};
}
