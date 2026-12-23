import * as m from '#lib/paraglide/messages.js';
import { getNotifications, getUnreadCount } from '#lib/server/db/notifications/queries.ts';
import { readPage } from '#lib/server/http/pagination.ts';
import { PAGE_SIZE } from '#lib/server/notifications/config.ts';
import { renderNotification } from '#lib/server/notifications/render-message.ts';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ locals, url, depends }) => {
	// Mark-read on the page invalidates this key so the list and the count re-render.
	depends('app:notifications');
	if (!locals.user) return { title: m.nav_notifications(), notifications: [], unreadCount: 0 };

	const page = readPage(url);
	const offset = (page - 1) * PAGE_SIZE;

	const [notifications, unreadCount] = await Promise.all([
		getNotifications(locals.user.id, PAGE_SIZE, offset),
		getUnreadCount(locals.user.id),
	]);

	// Render each notification's message in the viewer's request locale.
	// (Locale-rendering at delivery time uses recipient.preferences.locale instead — see
	// #lib/server/jobs/notification-delivery.ts.)
	return {
		title: m.nav_notifications(),
		notifications: notifications.map((n) => ({
			...n,
			title: renderNotification(n.messageKey, n.messageParams, locals.locale),
			body: null,
			createdAt: n.createdAt.toISOString(),
			readAt: n.readAt?.toISOString() ?? null,
			archivedAt: n.archivedAt?.toISOString() ?? null,
		})),
		unreadCount,
	};
};
