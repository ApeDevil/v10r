/**
 * Paraglide v2 message functions accept an options bag with `locale` to
 * override the ambient resolution per call. Index access by string key is
 * narrowed with a runtime check + sensible fallback.
 */

import type { NotificationParams } from '#lib/server/db/schema/notifications/notifications.ts';
import type { NotificationType } from '#lib/types/db-enums.ts';
import { NOTIFICATION_MESSAGES } from './notification-messages';

type AnyMessageFn = (params?: Record<string, unknown>, options?: { locale?: string }) => string;

export function renderNotification(messageKey: string, params: NotificationParams, locale: string): string {
	const registry = NOTIFICATION_MESSAGES as unknown as Record<string, AnyMessageFn | undefined>;
	const fn = registry[messageKey];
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
