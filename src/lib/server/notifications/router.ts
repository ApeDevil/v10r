import { NOTIFICATION_TYPES, type NotificationType } from '#lib/types/db-enums.ts';

const NOTIFICATION_CHANNELS = ['email', 'telegram', 'discord', 'push'] as const;
export type NotificationChannel = (typeof NOTIFICATION_CHANNELS)[number];

/** The settings fields this module reads. Widened so callers can pass a row. */
type RoutableSettings = Record<string, unknown> & {
	mutedUntil?: Date | null;
	digestFrequency?: string | null;
};

const toggleOf = (channel: NotificationChannel, type: NotificationType) =>
	`${channel}${type.charAt(0).toUpperCase()}${type.slice(1)}`;

/**
 * Pure channel selection over an already-loaded settings row.
 *
 * A security notice goes to every channel whatever the row says: whoever holds a stolen
 * session could otherwise switch the alarm off first.
 */
export function channelsForSettings(settings: RoutableSettings, type: NotificationType): NotificationChannel[] {
	if (type === 'security') return [...NOTIFICATION_CHANNELS];
	if (settings.mutedUntil && settings.mutedUntil > new Date()) return [];
	if (settings.digestFrequency === 'never') return [];
	return NOTIFICATION_CHANNELS.filter((channel) => settings[toggleOf(channel, type)] === true);
}

/** Whether email waits for the digest job instead of leaving with the event. No other channel ever waits. */
export function emailWaitsForDigest(settings: RoutableSettings): boolean {
	return settings.digestFrequency === 'daily' || settings.digestFrequency === 'weekly';
}

/** The types a digest email reports. Security notices are left out: they were sent on their own at once. */
export function typesInDigest(settings: RoutableSettings): NotificationType[] {
	return NOTIFICATION_TYPES.filter(
		(type) => type !== 'security' && channelsForSettings(settings, type).includes('email'),
	);
}
