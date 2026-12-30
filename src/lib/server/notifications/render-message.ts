import * as m from '#lib/paraglide/messages.js';
import type { NotificationParams } from '#lib/server/db/schema/notifications/notifications.ts';
import type { NotificationType } from '#lib/types/db-enums.ts';

type AnyMessageFn = (params?: Record<string, unknown>, options?: { locale?: string }) => string;

const NOTIFICATION_MESSAGES = {
	notif_mention: m.notif_mention,
	notif_comment: m.notif_comment,
	notif_system: m.notif_system,
	notif_success: m.notif_success,
	notif_security: m.notif_security,
	notif_follow: m.notif_follow,
	notif_custom: m.notif_custom,
	notif_channel_test_subject: m.notif_channel_test_subject,
	notif_channel_test_body: m.notif_channel_test_body,
	notif_digest_subject: m.notif_digest_subject,
	notif_digest_intro: m.notif_digest_intro,
	notif_push_mention: m.notif_push_mention,
	notif_push_comment: m.notif_push_comment,
	notif_push_system: m.notif_push_system,
	notif_push_security: m.notif_push_security,
	notif_tribe_hidden: m.notif_tribe_hidden,
	notif_tribe_removed: m.notif_tribe_removed,
	notif_tribe_restored: m.notif_tribe_restored,
	notif_tribe_appeal_rejected: m.notif_tribe_appeal_rejected,
	notif_tribe_child_safety: m.notif_tribe_child_safety,
	tribe_follow_notice: m.tribe_follow_notice,
	tribe_follow_notice_unnamed: m.tribe_follow_notice_unnamed,
	notif_push_follow: m.notif_push_follow,
	notif_security_2fa_disabled: m.notif_security_2fa_disabled,
	notif_security_2fa_enabled: m.notif_security_2fa_enabled,
	notif_security_advice: m.notif_security_advice,
	notif_security_channel_linked: m.notif_security_channel_linked,
	notif_security_channel_unlinked: m.notif_security_channel_unlinked,
	notif_security_passkey_added: m.notif_security_passkey_added,
	notif_security_passkey_removed: m.notif_security_passkey_removed,
	notif_security_provider_linked: m.notif_security_provider_linked,
	notif_security_provider_unlinked: m.notif_security_provider_unlinked,
	notif_security_push_device_added: m.notif_security_push_device_added,
	notif_security_recovery_code_used: m.notif_security_recovery_code_used,
	notif_security_recovery_codes_created: m.notif_security_recovery_codes_created,
	notif_security_subject: m.notif_security_subject,
};

export type NotificationMessageKey = keyof typeof NOTIFICATION_MESSAGES;

export function renderNotification(messageKey: string, params: NotificationParams, locale: string): string {
	const messages = NOTIFICATION_MESSAGES as unknown as Record<string, AnyMessageFn | undefined>;
	const fn = Object.hasOwn(messages, messageKey) ? messages[messageKey] : undefined;
	if (typeof fn !== 'function') {
		// Unknown key — surface the key so the missing translation is visible.
		return messageKey;
	}
	return fn(params, { locale });
}

/**
 * One notification as a channel message. A security notice about the reader's own account says what happened and what to do; it
 * names no link, because a message that asks to be clicked cannot be told from a forged one.
 */
export function messageOf(
	{ type, messageKey, messageParams }: DigestItem & { type: NotificationType },
	locale: string,
): { subject: string; body: string } {
	const text = renderNotification(messageKey, messageParams, locale);
	if (type !== 'security' || !messageKey.startsWith('notif_security')) return { subject: text, body: text };
	return {
		subject: renderNotification('notif_security_subject', {}, locale),
		body: `${text} ${renderNotification('notif_security_advice', {}, locale)}`,
	};
}

export interface DigestItem {
	messageKey: string;
	messageParams: NotificationParams;
}

export const DIGEST_BODY_MAX_CHARS = 100_000;

/**
 * Render N notifications as one message.
 *
 * Returns a newline-separated body — `DeliveryPayload` is a single string and
 * every channel already formats one, so the digest stays inside the existing
 * contract instead of growing a parallel multi-item path. Overflow is REPORTED
 * in the body ("+N more"), never silently dropped.
 */
export function renderDigest(
	items: DigestItem[],
	locale: string,
	maxChars: number = DIGEST_BODY_MAX_CHARS,
): { body: string } {
	// Routed through renderNotification so the locale stays a plain string —
	// the generated message functions take a narrowed locale union. The subject is the
	// carrier notification's own `notif_digest_subject` (db/notifications/mutations.ts).
	const intro = renderNotification('notif_digest_intro', {}, locale);

	const lines: string[] = [];
	let used = intro.length;
	let shown = 0;

	for (const item of items) {
		const line = `• ${renderNotification(item.messageKey, item.messageParams, locale)}`;
		// Reserve room for the overflow line so the cap can never be blown by it.
		if (used + line.length + 32 > maxChars) break;
		lines.push(line);
		used += line.length + 1;
		shown++;
	}

	const omitted = items.length - shown;
	const body = [intro, '', ...lines, ...(omitted > 0 ? [`… +${omitted} more`] : [])].join('\n');

	return { body };
}
