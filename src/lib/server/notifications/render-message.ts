import * as m from '#lib/paraglide/messages.js';
import type { NotificationParams } from '#lib/server/db/schema/notifications/notifications.ts';

type AnyMessageFn = (params?: Record<string, unknown>, options?: { locale?: string }) => string;

const NOTIFICATION_MESSAGES = {
	notif_mention: m.notif_mention,
	notif_comment: m.notif_comment,
	notif_system: m.notif_system,
	notif_success: m.notif_success,
	notif_security: m.notif_security,
	notif_follow: m.notif_follow,
	notif_custom: m.notif_custom,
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
} as unknown as Record<string, AnyMessageFn | undefined>;

export function renderNotification(messageKey: string, params: NotificationParams, locale: string): string {
	const fn = Object.hasOwn(NOTIFICATION_MESSAGES, messageKey) ? NOTIFICATION_MESSAGES[messageKey] : undefined;
	if (typeof fn !== 'function') {
		// Unknown key — surface the key so the missing translation is visible.
		return messageKey;
	}
	return fn(params, { locale });
}

export interface DigestItem {
	messageKey: string;
	messageParams: NotificationParams;
}

/**
 * Per-channel body budget, in characters.
 *
 * Telegram hard-caps a sendMessage at 4096 and Discord an embed description at
 * 4096 (2000 for plain content) — exceeding either is a rejected send, not a
 * truncated one. Email has no such limit. `maxChars` is deliberately a caller
 * argument: the renderer must not know which channel it is feeding.
 */
export const DIGEST_BODY_LIMITS = { email: 100_000, telegram: 3500, discord: 1800 } as const;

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
	maxChars: number = DIGEST_BODY_LIMITS.email,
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
