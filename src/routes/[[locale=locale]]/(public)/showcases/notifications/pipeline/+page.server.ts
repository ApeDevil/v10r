import { redirect } from '@sveltejs/kit';
import { desc, eq } from 'drizzle-orm';
import { localizeHref } from '#lib/i18n/index.ts';
import { db } from '#lib/server/db/index.ts';
import { notificationDeliveries } from '#lib/server/db/schema/notifications/deliveries.ts';
import { notifications } from '#lib/server/db/schema/notifications/notifications.ts';
import { renderNotification } from '#lib/server/notifications/render-message.ts';
import type { Actions, PageServerLoad } from './$types';
import { SAMPLE_DELIVERIES } from './sample-deliveries';

type DeliveryBadgeVariant = 'success' | 'secondary' | 'warning' | 'error';

interface ChannelDelivery {
	status: string;
	variant: DeliveryBadgeVariant;
}

interface GroupedNotification {
	id: string;
	type: string;
	title: string;
	age: string;
	channels: (ChannelDelivery | null)[];
}

const PAGE_TITLE = 'Pipeline - Notifications - Showcases';

const signInFirst = () =>
	localizeHref(`/auth/login?returnTo=${encodeURIComponent('/showcases/notifications/pipeline')}`);

const EXTERNAL_CHANNELS = ['email', 'telegram', 'discord'];

const DELIVERY_VARIANT: Record<string, DeliveryBadgeVariant> = {
	processing: 'warning',
	sent: 'success',
	failed: 'error',
};

const channelDelivery = (status: string): ChannelDelivery => ({
	status,
	variant: DELIVERY_VARIANT[status] ?? 'secondary',
});

const sampleNotifications = (locale: string): GroupedNotification[] =>
	SAMPLE_DELIVERIES.map(({ type, messageKey, age, statuses }, index) => ({
		id: `sample-${index}`,
		type,
		title: renderNotification(messageKey, {}, locale),
		age,
		channels: statuses.map((status) => (status ? channelDelivery(status) : null)),
	}));

function age(createdAt: Date, now: number): string {
	const mins = Math.floor((now - createdAt.getTime()) / 60000);
	if (mins < 1) return 'just now';
	if (mins < 60) return `${mins}m ago`;
	const hours = Math.floor(mins / 60);
	if (hours < 24) return `${hours}h ago`;
	return `${Math.floor(hours / 24)}d ago`;
}

async function loadRecentNotifications(userId: string, locale: string): Promise<GroupedNotification[]> {
	const rows = await db
		.select({
			id: notifications.id,
			type: notifications.type,
			messageKey: notifications.messageKey,
			messageParams: notifications.messageParams,
			createdAt: notifications.createdAt,
			deliveryChannel: notificationDeliveries.channel,
			deliveryStatus: notificationDeliveries.status,
		})
		.from(notifications)
		.leftJoin(notificationDeliveries, eq(notificationDeliveries.notificationId, notifications.id))
		.where(eq(notifications.userId, userId))
		.orderBy(desc(notifications.createdAt))
		.limit(100);

	const now = Date.now();
	const map = new Map<string, GroupedNotification>();

	for (const row of rows) {
		let grouped = map.get(row.id);
		if (!grouped) {
			grouped = {
				id: row.id,
				type: row.type,
				title: renderNotification(row.messageKey, row.messageParams, locale),
				age: age(row.createdAt, now),
				channels: EXTERNAL_CHANNELS.map(() => null),
			};
			map.set(row.id, grouped);
		}

		const slot = row.deliveryChannel ? EXTERNAL_CHANNELS.indexOf(row.deliveryChannel) : -1;
		if (slot >= 0 && !grouped.channels[slot]) {
			grouped.channels[slot] = channelDelivery(row.deliveryStatus ?? 'pending');
		}
	}

	return [...map.values()].slice(0, 20);
}

export const load: PageServerLoad = async ({ locals }) => {
	if (!locals.user)
		return { title: PAGE_TITLE, signedOut: true, recentNotifications: sampleNotifications(locals.locale) };

	const recentNotifications = await loadRecentNotifications(locals.user.id, locals.locale);

	return { title: PAGE_TITLE, signedOut: false, recentNotifications };
};

export const actions: Actions = {
	refresh: async ({ locals }) => {
		if (!locals.user) redirect(303, signInFirst());

		const recentNotifications = await loadRecentNotifications(locals.user.id, locals.locale);

		return { recentNotifications };
	},
};

export const prerender = false;
