import type { PGlite } from '@electric-sql/pglite';
import { asc, eq } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { user } from '#lib/server/db/schema/auth/_better-auth.ts';
import { notificationDeliveries } from '#lib/server/db/schema/notifications/deliveries.ts';
import { notificationSettings } from '#lib/server/db/schema/notifications/notification-settings.ts';
import { notifications } from '#lib/server/db/schema/notifications/notifications.ts';
import { userTelegramAccounts } from '#lib/server/db/schema/notifications/telegram.ts';
import { makeUser } from '#lib/server/test/fixtures.ts';

let testClient: PGlite;
const deferred: { name: string; run: () => unknown }[] = [];

vi.mock('#lib/server/db/index.ts', async () => {
	const { createTestDb } = await import('#lib/server/test/db.ts');
	const { db, client } = await createTestDb();
	testClient = client;
	return { db };
});
vi.mock('#lib/server/platform/index.ts', async (importOriginal) => ({
	...(await importOriginal<typeof import('#lib/server/platform/index.ts')>()),
	deferAfterResponse: (name: string, run: () => unknown) => {
		deferred.push({ name, run });
	},
}));
vi.mock('./deliver', () => ({ deliverNotification: async () => {} }));

const { sendNotification } = await import('./send');
const { claimDeliveries, createDeliveries, createDigestDelivery, markFailed, markSent } = await import('./outbox');
const { db } = await import('#lib/server/db/index.ts');

const ANNA = makeUser({ id: 'anna-scheduling' });
const BORIS = makeUser({ id: 'boris-scheduling' });

async function notifyWithoutRouting(userId: string) {
	deferred.length = 0;
	const { id } = await sendNotification({ userId, type: 'mention', messageKey: 'notif_mention' });
	const routing = deferred.find((task) => task.name === 'notifications:route-external');
	if (!routing) throw new Error('sendNotification deferred no routing');
	return { id, route: async () => routing.run() };
}

async function scheduledChannels(notificationId: string) {
	const rows = await db
		.select({ channel: notificationDeliveries.channel })
		.from(notificationDeliveries)
		.where(eq(notificationDeliveries.notificationId, notificationId))
		.orderBy(asc(notificationDeliveries.channel));
	return rows.map((r) => r.channel);
}

describe('delivery scheduling', () => {
	beforeAll(async () => {
		await db.insert(user).values([ANNA, BORIS]);
		await db
			.insert(userTelegramAccounts)
			.values([ANNA, BORIS].map(({ id }) => ({ id, userId: id, telegramChatId: `chat-of-${id}` })));
	});

	afterAll(async () => {
		await testClient?.close();
	});

	beforeEach(async () => {
		await db.delete(notifications);
		await db.delete(notificationSettings);
		await db.insert(notificationSettings).values(
			[ANNA, BORIS].map(({ id }) => ({
				userId: id,
				emailMention: true,
				telegramMention: true,
				discordMention: false,
				pushMention: false,
				digestFrequency: 'instant' as const,
			})),
		);
	});

	it('schedules once per channel when the deferred routing runs twice', async () => {
		const { id, route } = await notifyWithoutRouting(ANNA.id);
		await route();
		await route();
		expect(await scheduledChannels(id)).toEqual(['email', 'telegram']);
	});

	it('schedules once per channel when the deferred routing overlaps itself', async () => {
		const { id, route } = await notifyWithoutRouting(ANNA.id);
		await Promise.all([route(), route(), route(), route()]);
		expect(await scheduledChannels(id)).toEqual(['email', 'telegram']);
	});

	it('leaves a delivery that was sent, or is waiting for its retry, as it is when routing runs again', async () => {
		const { id, route } = await notifyWithoutRouting(ANNA.id);
		await route();
		const claims = await claimDeliveries(10);
		const email = claims.find((c) => c.channel === 'email');
		const telegram = claims.find((c) => c.channel === 'telegram');
		if (!email || !telegram) throw new Error('both channels should have been claimed');
		await markSent(email, 'provider-1');
		await markFailed(telegram, 'TIMEOUT', 'no answer', true);
		const before = await db.select().from(notificationDeliveries).orderBy(asc(notificationDeliveries.id));

		await route();

		expect(await scheduledChannels(id)).toEqual(['email', 'telegram']);
		expect(await db.select().from(notificationDeliveries).orderBy(asc(notificationDeliveries.id))).toEqual(before);
		expect(await claimDeliveries(10)).toEqual([]);
	});

	it('completes a partly scheduled notification without repeating the channel it already has', async () => {
		const { id, route } = await notifyWithoutRouting(ANNA.id);
		await createDeliveries(id, ['email']);
		await route();
		expect(await scheduledChannels(id)).toEqual(['email', 'telegram']);
	});

	it('keeps equal notifications to one recipient, and to two recipients, apart', async () => {
		const sent = [
			await notifyWithoutRouting(ANNA.id),
			await notifyWithoutRouting(ANNA.id),
			await notifyWithoutRouting(BORIS.id),
		];
		for (const { route } of sent) await route();
		for (const { id } of sent) expect(await scheduledChannels(id)).toEqual(['email', 'telegram']);
		expect(await claimDeliveries(10)).toHaveLength(6);
	});

	it('schedules nothing for a chat channel that is switched on but not connected', async () => {
		await db.update(notificationSettings).set({ discordMention: true });
		const { id, route } = await notifyWithoutRouting(ANNA.id);
		await route();
		expect(await scheduledChannels(id)).toEqual(['email', 'telegram']);
	});

	it('schedules a digest once per channel and keeps its first body', async () => {
		const { id } = await notifyWithoutRouting(ANNA.id);
		await createDigestDelivery(id, 'email', 'first');
		await createDigestDelivery(id, 'email', 'second');
		await createDigestDelivery(id, 'telegram', 'short');
		const claims = await claimDeliveries(10);
		expect(claims.map((c) => [c.channel, c.bodyOverride]).sort()).toEqual([
			['email', 'first'],
			['telegram', 'short'],
		]);
	});
});
