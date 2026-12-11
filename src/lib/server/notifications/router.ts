import type { NotificationType } from '#lib/types/db-enums.ts';

const emailSettingsMap: Record<NotificationType, string> = {
	mention: 'emailMention',
	comment: 'emailComment',
	system: 'emailSystem',
	success: 'emailSuccess',
	security: 'emailSecurity',
	follow: 'emailFollow',
};

/** The settings fields this module reads. Widened so callers can pass a row. */
type RoutableSettings = Record<string, unknown> & {
	mutedUntil?: Date | null;
	digestFrequency?: string | null;
};

/**
 * Pure channel selection over an already-loaded settings row — the callers (send, digest)
 * hold the row, so this never reads the database.
 *
 * SECURITY ALERTS ALWAYS DELIVER. `type === 'security'` bypasses the per-type
 * email toggle, the global mute, and the digest suppression alike. Checking
 * `mutedUntil` BEFORE the security force-send would let a global mute silently
 * suppress security alerts while an explicit `emailSecurity: false` did not —
 * two mutes disagreeing about the one category that matters most.
 */
export function channelsForSettings(settings: RoutableSettings, type: NotificationType): string[] {
	const channels: string[] = [];
	const isSecurity = type === 'security';

	if (!isSecurity) {
		if (settings.mutedUntil && settings.mutedUntil > new Date()) return [];
		// `digestFrequency: 'never'` is a permanent opt-out of external delivery.
		if (settings.digestFrequency === 'never') return [];
	}

	const emailKey = emailSettingsMap[type];
	if (isSecurity || settings[emailKey] === true) {
		channels.push('email');
	}

	const telegramKey = `telegram${type.charAt(0).toUpperCase() + type.slice(1)}`;
	if (telegramKey in settings && settings[telegramKey] === true) {
		channels.push('telegram');
	}

	const discordKey = `discord${type.charAt(0).toUpperCase() + type.slice(1)}`;
	if (discordKey in settings && settings[discordKey] === true) {
		channels.push('discord');
	}

	// Types without a push column (success/follow) never route here.
	const pushKey = `push${type.charAt(0).toUpperCase() + type.slice(1)}`;
	if (pushKey in settings && settings[pushKey] === true) {
		channels.push('push');
	}

	return channels;
}
