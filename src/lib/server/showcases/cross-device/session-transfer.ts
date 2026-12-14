import { and, eq, gt, inArray, sql } from 'drizzle-orm';
import { db } from '#lib/server/db/index.ts';
import { rowsOf } from '#lib/server/db/rows.ts';
import { crossDeviceAccount, crossDeviceSession, crossDeviceTransfer } from '#lib/server/db/schema/index.ts';
import type { TransferStage } from '#lib/showcases/cross-device/cross-device-view.ts';
import { DEMO_SESSION_TTL_MS, MAX_WRONG_CHOICES, TRANSFER_TTL_MS } from './config.ts';
import { digestOf, isSecretShaped, newDemoId, newSecret, randomBelow } from './demo-secret.ts';
import { hasSessionRoom, type IssuedSession, type ResolvedSession } from './demo-sessions.ts';
import { networkDigest } from './network-proximity.ts';

const OPEN_STAGES = ['pending', 'claimed', 'approved'] as const;
const TERMINAL_STAGES: readonly TransferStage[] = ['redeemed', 'cancelled', 'declined', 'mismatched', 'expired'];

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
	choices: string[] | null;
	wrongChoices: number;
	choicesLeft: number;
}

export interface ReceiverTransferView {
	stage: TransferStage;
	expiresAt: Date;
	accountLabel: string;
	matchCode: string;
}

export type TransferClaim =
	| { ok: true; receiverSecret: string; view: ReceiverTransferView }
	| { ok: false; reason: 'unavailable' };

export type TransferApproval =
	| { outcome: 'approved' }
	| { outcome: 'wrong-choice'; choicesLeft: number }
	| { outcome: 'mismatched' }
	| { outcome: 'unavailable' };

export type TransferRedemption =
	| { ok: true; session: IssuedSession; accountLabel: string }
	| { ok: false; reason: 'unavailable' | 'session-limit' };

function stageAt(stage: string, expiresAt: Date, now: Date): TransferStage {
	const known = stage as TransferStage;
	if (TERMINAL_STAGES.includes(known)) return known;
	return expiresAt <= now ? 'expired' : known;
}

function matchChoices(): { matchCode: string; choices: string[] } {
	const picked = new Set<number>();
	while (picked.size < 3) picked.add(10 + randomBelow(90));
	const codes = [...picked].map(String);
	const matchCode = codes[0];
	for (let i = codes.length - 1; i > 0; i--) {
		const j = randomBelow(i + 1);
		[codes[i], codes[j]] = [codes[j], codes[i]];
	}
	return { matchCode, choices: codes };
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
	now = new Date(),
): Promise<TransferClaim> {
	if (!isSecretShaped(handle)) return { ok: false, reason: 'unavailable' };
	const handleDigest = digestOf(handle);
	const receiverSecret = newSecret();
	const { matchCode, choices } = matchChoices();
	const [claimed] = await db
		.update(crossDeviceTransfer)
		.set({
			stage: 'claimed',
			receiverDigest: digestOf(receiverSecret),
			receiverHint,
			sameNetwork: sql`${crossDeviceTransfer.initiatorNetworkDigest} = ${networkDigest(clientIp, handleDigest)}`,
			matchCode,
			choices,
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
		view: { stage: 'claimed', expiresAt: claimed.expiresAt, accountLabel: account?.label ?? '', matchCode },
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
	const stage = stageAt(row.stage, row.expiresAt, now);
	return {
		stage,
		expiresAt: row.expiresAt,
		receiverHint: row.receiverHint,
		sameNetwork: row.sameNetwork,
		choices: stage === 'claimed' ? row.choices : null,
		wrongChoices: row.wrongChoices,
		choicesLeft: MAX_WRONG_CHOICES - row.wrongChoices,
	};
}

export async function approveTransfer(
	initiator: ResolvedSession,
	transferId: string,
	choice: unknown,
	now = new Date(),
): Promise<TransferApproval> {
	if (typeof choice !== 'string' || !/^\d{2}$/.test(choice)) return { outcome: 'unavailable' };
	const awaitingChoice = and(
		eq(crossDeviceTransfer.id, transferId),
		eq(crossDeviceTransfer.initiatorSessionId, initiator.sessionId),
		eq(crossDeviceTransfer.stage, 'claimed'),
		gt(crossDeviceTransfer.expiresAt, now),
	);
	const [approved] = await db
		.update(crossDeviceTransfer)
		.set({ stage: 'approved' })
		.where(and(awaitingChoice, eq(crossDeviceTransfer.matchCode, choice)))
		.returning({ id: crossDeviceTransfer.id });
	if (approved) return { outcome: 'approved' };

	const [missed] = await db
		.update(crossDeviceTransfer)
		.set({
			wrongChoices: sql`${crossDeviceTransfer.wrongChoices} + 1`,
			stage: sql`CASE WHEN ${crossDeviceTransfer.wrongChoices} + 1 >= ${MAX_WRONG_CHOICES} THEN 'mismatched' ELSE ${crossDeviceTransfer.stage} END`,
		})
		.where(awaitingChoice)
		.returning({ stage: crossDeviceTransfer.stage, wrongChoices: crossDeviceTransfer.wrongChoices });
	if (!missed) return { outcome: 'unavailable' };
	if (missed.stage === 'mismatched') return { outcome: 'mismatched' };
	return { outcome: 'wrong-choice', choicesLeft: MAX_WRONG_CHOICES - missed.wrongChoices };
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
	now = new Date(),
): Promise<ReceiverTransferView | null> {
	if (!isSecretShaped(receiverSecret)) return null;
	const [row] = await db
		.select({
			stage: crossDeviceTransfer.stage,
			expiresAt: crossDeviceTransfer.expiresAt,
			matchCode: crossDeviceTransfer.matchCode,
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
		matchCode: row.matchCode ?? '',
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

export async function redeemTransfer(
	receiverSecret: string | undefined,
	receiverHint: string,
	now = new Date(),
): Promise<TransferRedemption> {
	if (!isSecretShaped(receiverSecret)) return { ok: false, reason: 'unavailable' };
	const receiverDigest = digestOf(receiverSecret);
	const [candidate] = await db
		.select({ accountId: crossDeviceTransfer.accountId })
		.from(crossDeviceTransfer)
		.where(and(eq(crossDeviceTransfer.receiverDigest, receiverDigest), eq(crossDeviceTransfer.stage, 'approved')))
		.limit(1);
	if (!candidate) return { ok: false, reason: 'unavailable' };
	if (!(await hasSessionRoom(candidate.accountId, now))) return { ok: false, reason: 'session-limit' };

	const sessionId = newDemoId('xds');
	const token = newSecret();
	const result = await db.execute<{ session_id: string; expires_at: Date | string; label: string }>(sql`
		WITH won AS (
			UPDATE ${crossDeviceTransfer} AS t
			SET stage = 'redeemed', redeemed_session_id = ${sessionId}
			WHERE t.receiver_digest = ${receiverDigest}
				AND t.stage = 'approved'
				AND t.expires_at > ${now}
				AND EXISTS (
					SELECT 1 FROM ${crossDeviceSession} AS s
					WHERE s.id = t.initiator_session_id AND s.revoked_at IS NULL AND s.expires_at > ${now}
				)
			RETURNING t.account_id
		),
		account AS (
			SELECT a.id, a.label, a.expires_at FROM ${crossDeviceAccount} AS a JOIN won ON won.account_id = a.id
		)
		INSERT INTO ${crossDeviceSession} (id, account_id, token_digest, origin, device_hint, created_at, expires_at)
		SELECT ${sessionId}, account.id, ${digestOf(token)}, 'transfer', ${receiverHint}, ${now},
			LEAST(account.expires_at, ${new Date(now.getTime() + DEMO_SESSION_TTL_MS)}::timestamptz)
		FROM account
		RETURNING id AS session_id, expires_at, (SELECT label FROM account) AS label
	`);
	const [issued] = rowsOf<{ session_id: string; expires_at: Date | string; label: string }>(result);
	if (!issued) return { ok: false, reason: 'unavailable' };
	return {
		ok: true,
		session: { sessionId: issued.session_id, token, expiresAt: new Date(issued.expires_at) },
		accountLabel: issued.label,
	};
}
