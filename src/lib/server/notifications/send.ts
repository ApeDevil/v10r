/**
 * Sending a notification: create the in-app row, push it over SSE, and route it to the
 * user's external channels.
 */

import { eq } from 'drizzle-orm';
import { BRAND_NAME } from '#lib/branding.ts';
import { db } from '#lib/server/db/index.ts';
import { createNotification, getOrCreateSettings } from '#lib/server/db/notifications/mutations.ts';
import { getReachableMessagingChannels } from '#lib/server/db/notifications/queries.ts';
import type { NotificationParams } from '#lib/server/db/schema/notifications/notifications.ts';
import { userPreferences } from '#lib/server/db/schema/personalization/user-preferences.ts';
import { getEmailAddress } from '#lib/server/db/user/index.ts';
import { describeFailure } from '#lib/server/errors/index.ts';
import { deferAfterResponse } from '#lib/server/platform/index.ts';
import type { NotificationType } from '#lib/types/db-enums.ts';
import { getChannel } from './channels';
import { deliverNotification } from './deliver';
import { createDeliveries } from './outbox';
import { isQuietNow } from './quiet-hours';
import { type NotificationMessageKey, renderNotification } from './render-message';
import { channelsForSettings, emailWaitsForDigest, type NotificationChannel } from './router';
import { notifyUser } from './stream';

interface SendInput {
	userId: string;
	actorId?: string;
	type: NotificationType;
	/** Paraglide message key — rendered at viewer/delivery time using the recipient's locale. */
	messageKey: NotificationMessageKey;
	messageParams?: NotificationParams;
	actionUrl?: string;
	/** A channel this very event has just added: the notice goes to those that were there before. */
	exceptChannel?: NotificationChannel;
}

async function reachableChannels(userId: string, channels: NotificationChannel[]): Promise<NotificationChannel[]> {
	const [messaging, emailAddress] = await Promise.all([
		channels.includes('telegram') || channels.includes('discord') ? getReachableMessagingChannels(userId) : null,
		channels.includes('email') ? getEmailAddress(userId) : null,
	]);
	return channels.filter((channel) => {
		if (channel === 'email') return emailAddress !== null;
		return (channel !== 'telegram' && channel !== 'discord') || !!messaging?.has(channel);
	});
}

async function routeExternal(notificationId: string, { userId, type, exceptChannel }: SendInput) {
	const settings = await getOrCreateSettings(userId);
	if (!settings) return;

	const wanted = channelsForSettings(settings, type).filter(
		(channel) =>
			channel !== exceptChannel && !(channel === 'email' && type !== 'security' && emailWaitsForDigest(settings)),
	);
	if (wanted.length === 0) return;
	const channels = await reachableChannels(userId, wanted);

	// Recipient preferences, read ONCE here rather than inside sendPushNow —
	// quiet hours needs the timezone and push needs the locale, from the same
	// row. Quiet hours therefore costs no extra query.
	const [prefs] = await db
		.select({ locale: userPreferences.locale, timeZone: userPreferences.timezone })
		.from(userPreferences)
		.where(eq(userPreferences.userId, userId))
		.limit(1);
	const locale = prefs?.locale ?? 'en';

	// Quiet hours — decided HERE, at enqueue time, so it covers push (which
	// never touches the outbox) with the same check and does not touch the
	// claim SQL the delivery worker depends on.
	//
	// The behaviour is DROP, not defer: the in-app notification and its live SSE
	// frame have already been delivered by send(), so the user still sees it the
	// moment they look. Only the interrupting channels are suppressed. Security
	// alerts are exempt (see channelsForSettings).
	if (type !== 'security' && isQuietNow(settings.quietStart, settings.quietEnd, prefs?.timeZone)) {
		return;
	}

	const messageChannels = channels.filter((channel) => channel !== 'push');
	const outcomes = await Promise.allSettled([
		channels.includes('push') ? sendPushNow(notificationId, userId, type, locale) : undefined,
		messageChannels.length > 0
			? createDeliveries(notificationId, messageChannels).then(() => deliverNotification(notificationId, locale))
			: undefined,
	]);
	for (const outcome of outcomes) {
		if (outcome.status === 'rejected') {
			console.error('[notifications] external send failed:', describeFailure(outcome.reason));
		}
	}
}

/**
 * Synchronous web-push delivery. Payload rule (lock screens): no PII, no
 * content — a generic localized category line; the tap opens the inbox where
 * the real content loads behind session auth.
 */
async function sendPushNow(notificationId: string, userId: string, type: NotificationType, locale: string) {
	const channel = getChannel('push');
	if (!channel) return;

	const result = await channel.send({
		to: userId, // the push channel fans out over the user's devices itself
		subject: BRAND_NAME,
		body: renderNotification(`notif_push_${type}`, {}, locale),
		navigate: `/account/notifications?n=${notificationId}`,
		lang: locale,
	});

	// Push writes no delivery rows (outbox bypass), so this log line is the
	// only per-send record — Vercel function logs are the monitoring surface.
	// NO_SUBSCRIPTIONS is the normal no-devices case, not a failure.
	if (result.success) {
		console.log(`[notifications] push ${type}: ${result.providerMessageId ?? 'sent'}`);
	} else if (result.errorCode !== 'NO_SUBSCRIPTIONS') {
		console.error(
			`[notifications] push ${type} failed: ${result.errorCode ?? 'UNKNOWN'}${result.errorMessage ? ` — ${result.errorMessage}` : ''}`,
		);
	}
}

async function recordNotification({ exceptChannel: _, ...input }: SendInput) {
	const notification = await createNotification(input);
	deferAfterResponse('notifications:live-notify', () =>
		notifyUser(input.userId, {
			type: 'new',
			notification: {
				id: notification.id,
				type: notification.type,
				messageKey: notification.messageKey,
				messageParams: notification.messageParams,
				actionUrl: notification.actionUrl,
				createdAt: notification.createdAt.toISOString(),
			},
		}),
	);
	return notification;
}

/** The in-app row is what the caller waits for; every other channel leaves right after the response. */
export async function sendNotification(input: SendInput) {
	const notification = await recordNotification(input);
	deferAfterResponse('notifications:route-external', () => routeExternal(notification.id, input));
	return notification;
}

/** For a notice that has to be out before the caller goes on, because the next step removes a channel. */
export async function sendNotificationAndWait(input: SendInput): Promise<void> {
	const notification = await recordNotification(input);
	await routeExternal(notification.id, input);
}
