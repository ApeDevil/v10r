import type { PGlite } from '@electric-sql/pglite';
import { eq, sql } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { user } from '#lib/server/db/schema/auth/_better-auth.ts';
import { notificationDeliveries } from '#lib/server/db/schema/notifications/deliveries.ts';
import { notifications } from '#lib/server/db/schema/notifications/notifications.ts';
import { userTelegramAccounts } from '#lib/server/db/schema/notifications/telegram.ts';
import type { DeliveryPayload, DeliveryResult } from '#lib/server/notifications/channels/types.ts';
import {
	DELIVERY_BATCH_SIZE,
	DELIVERY_CLAIM_LEASE_MS,
	DELIVERY_DRAIN_BUDGET_MS,
} from '#lib/server/notifications/config.ts';
import { makeNotification, makeUser } from '#lib/server/test/fixtures.ts';

let testClient: PGlite;

vi.mock('#lib/server/db/index.ts', async () => {
	const { createTestDb } = await import('#lib/server/test/db.ts');
	const { db, client } = await createTestDb();
	testClient = client;
	return { db };
});

/** Scripted provider: each test sets `nextResult` (or makes send throw). */
let nextResult: DeliveryResult = { success: true, providerMessageId: 'ok-1' };
let sendImpl: (() => Promise<DeliveryResult>) | null = null;
let sendCalls = 0;
let knownChannels = new Set(['email', 'telegram', 'discord', 'push']);

const idempotencyKeys: (string | undefined)[] = [];

vi.mock('#lib/server/notifications/channels/index.ts', () => ({
	getChannel: (channel: string) =>
		knownChannels.has(channel)
			? {
					send: async (payload: DeliveryPayload) => {
						sendCalls++;
						idempotencyKeys.push(payload.idempotencyKey);
						if (sendImpl) return sendImpl();
						return nextResult;
					},
				}
			: undefined,
}));

const { notificationDelivery } = await import('./notification-delivery');
const { db } = await import('#lib/server/db/index.ts');

const USER_A = makeUser({ id: 'user-delivery' });

async function row(id: string) {
	const [r] = await db.select().from(notificationDeliveries).where(eq(notificationDeliveries.id, id));
	return r;
}

async function seedDelivery(channel: 'email' | 'telegram' | 'discord', notificationId: string) {
	const id = crypto.randomUUID();
	await db.insert(notificationDeliveries).values({ id, notificationId, channel });
	return id;
}

describe('notificationDelivery worker', () => {
	let notificationId: string;

	beforeAll(async () => {
		await db.insert(user).values(USER_A);
	});

	afterAll(async () => {
		await testClient?.close();
	});

	beforeEach(async () => {
		await db.delete(notificationDeliveries);
		await db.delete(notifications);
		await db.delete(userTelegramAccounts);

		const n = makeNotification({ userId: USER_A.id });
		await db.insert(notifications).values(n);
		notificationId = n.id;

		nextResult = { success: true, providerMessageId: 'ok-1' };
		sendImpl = null;
		sendCalls = 0;
		idempotencyKeys.length = 0;
		knownChannels = new Set(['email', 'telegram', 'discord', 'push']);
	});

	it('delivers a pending row and marks it sent', async () => {
		const id = await seedDelivery('email', notificationId);

		expect(await notificationDelivery()).toBe(1);

		const r = await row(id);
		expect(r.status).toBe('sent');
		expect(r.providerMessageId).toBe('ok-1');
		expect(r.attempts).toBe(1);
	});

	it('returns 0 when the queue is empty', async () => {
		expect(await notificationDelivery()).toBe(0);
		expect(sendCalls).toBe(0);
	});

	it('drains a queue longer than one batch in a single run', async () => {
		const queued = DELIVERY_BATCH_SIZE * 2 + 1;
		for (let i = 0; i < queued; i++) await seedDelivery('email', notificationId);

		expect(await notificationDelivery()).toBe(queued);
		expect(sendCalls).toBe(queued);
	});

	it('claims no further batch once the drain budget is spent, and the rest stays due', async () => {
		for (let i = 0; i < DELIVERY_BATCH_SIZE * 2; i++) await seedDelivery('email', notificationId);
		const clock = vi.spyOn(Date, 'now');
		const startedAt = Date.now();
		sendImpl = async () => {
			clock.mockReturnValue(startedAt + 2 * DELIVERY_DRAIN_BUDGET_MS);
			return { success: true };
		};

		try {
			expect(await notificationDelivery()).toBe(DELIVERY_BATCH_SIZE);
		} finally {
			clock.mockRestore();
		}
		const waiting = await db.select().from(notificationDeliveries).where(eq(notificationDeliveries.status, 'pending'));
		expect(waiting).toHaveLength(DELIVERY_BATCH_SIZE);
		expect(waiting.every((r) => r.attempts === 0)).toBe(true);
	});

	it('hands the channel the same idempotency key on every retry of a delivery', async () => {
		const id = await seedDelivery('email', notificationId);
		nextResult = { success: false, errorCode: 'NETWORK', retryable: true };
		await notificationDelivery();
		await db.update(notificationDeliveries).set({ nextAttemptAt: sql`now()` }).where(eq(notificationDeliveries.id, id));
		await notificationDelivery();

		expect(idempotencyKeys).toEqual([id, id]);
	});

	it('holds a failed row back until its backoff elapses', async () => {
		// Without backoff, the very next tick would re-pick the row and burn the
		// whole budget in seconds.
		const id = await seedDelivery('email', notificationId);
		nextResult = { success: false, errorCode: 'SMTP_ERR', errorMessage: 'refused', retryable: true };

		expect(await notificationDelivery()).toBe(1);
		expect((await row(id)).status).toBe('pending');

		const callsAfterFirst = sendCalls;
		expect(await notificationDelivery()).toBe(0);
		expect(sendCalls).toBe(callsAfterFirst);
	});

	it('counts the attempt when no channel is registered', async () => {
		// Were markFailed to run before markProcessing, this path would never
		// increment attempts — a row could fail forever at attempts = 0.
		knownChannels = new Set(['telegram']);
		const id = await seedDelivery('email', notificationId);

		await notificationDelivery();

		const r = await row(id);
		expect(r.status).toBe('failed');
		expect(r.errorCode).toBe('NO_CHANNEL');
		expect(r.attempts).toBe(1);
	});

	it('fails a row with no resolvable recipient', async () => {
		// No telegram account row exists for this user.
		const id = await seedDelivery('telegram', notificationId);

		await notificationDelivery();

		const r = await row(id);
		expect(r.status).toBe('failed');
		expect(r.errorCode).toBe('NO_RECIPIENT');
	});

	it('contains a throwing provider to its own row', async () => {
		// With real claims, an uncaught throw would strand every remaining claimed
		// row in 'processing' until the reaper.
		const first = await seedDelivery('email', notificationId);
		const second = await seedDelivery('email', notificationId);
		let call = 0;
		sendImpl = async () => {
			call++;
			if (call === 1) throw new Error('provider exploded');
			return { success: true, providerMessageId: 'ok-2' };
		};

		expect(await notificationDelivery()).toBe(2);

		const a = await row(first);
		const b = await row(second);
		const statuses = [a.status, b.status].sort();
		expect(statuses).toEqual(['pending', 'sent']);

		const failed = a.status === 'pending' ? a : b;
		expect(failed.errorCode).toBe('WORKER_ERROR');
		// The persisted failure is the safe diagnostic, never the provider's text.
		expect(failed.errorMessage).toBe('type=Error');
	});

	it('deactivates a telegram account on 403', async () => {
		await db.insert(userTelegramAccounts).values({
			id: crypto.randomUUID(),
			userId: USER_A.id,
			telegramChatId: '12345',
			isActive: true,
		});
		const id = await seedDelivery('telegram', notificationId);
		nextResult = { success: false, errorCode: '403', errorMessage: 'bot blocked', retryable: false };

		await notificationDelivery();

		expect((await row(id)).status).toBe('failed');
		const [account] = await db.select().from(userTelegramAccounts).where(eq(userTelegramAccounts.userId, USER_A.id));
		expect(account.isActive).toBe(false);
	});

	it('reclaims a lapsed claim before draining', async () => {
		const id = await seedDelivery('email', notificationId);
		await db
			.update(notificationDeliveries)
			.set({
				status: 'processing',
				attempts: 1,
				attemptedAt: sql`now() - make_interval(secs => ${DELIVERY_CLAIM_LEASE_MS / 1000 + 60})`,
			})
			.where(eq(notificationDeliveries.id, id));

		// Reclaimed with a future next_attempt_at, so it is NOT re-sent this tick.
		expect(await notificationDelivery()).toBe(0);

		const r = await row(id);
		expect(r.status).toBe('pending');
		expect(r.errorCode).toBe('CLAIM_EXPIRED');
	});

	it('does not stack overlapping drains in one process', async () => {
		await seedDelivery('email', notificationId);
		let release: () => void = () => {};
		const gate = new Promise<void>((resolve) => {
			release = resolve;
		});
		sendImpl = async () => {
			await gate;
			return { success: true, providerMessageId: 'ok-slow' };
		};

		const first = notificationDelivery();
		const second = notificationDelivery();
		release();

		const [a, b] = await Promise.all([first, second]);
		expect([a, b].sort()).toEqual([0, 1]);
	});
});
