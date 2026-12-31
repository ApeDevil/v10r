import { isPlaceholderAddress } from '#lib/server/db/user/placeholder-address.ts';
import { describeFailure } from '#lib/server/errors/index.ts';
import { RESEND_API_KEY, RESEND_FROM_EMAIL } from '$app/env/private';
import { DELIVERY_SEND_TIMEOUT_MS } from '../config';
import { EMAIL_THEME } from '../email-theme-config';
import type { DeliveryChannel, DeliveryPayload, DeliveryResult } from './types';

/**
 * Escape before interpolating into the mail body.
 *
 * `notif_custom` is literally `"{text}"` and carries free user input, so
 * without this a notification message is an HTML injection into every
 * recipient's inbox.
 */
export function escapeHtml(text: string): string {
	return text
		.replace(/&/g, '&amp;')
		.replace(/</g, '&lt;')
		.replace(/>/g, '&gt;')
		.replace(/"/g, '&quot;')
		.replace(/'/g, '&#39;');
}

/**
 * `body` may be several lines — a digest is one line per notification. Multi-line
 * bodies render as a list; a single line stays a paragraph.
 */
function buildHtml(subject: string, body: string): string {
	const lines = body.split('\n').filter((l) => l.trim() !== '');
	const content =
		lines.length > 1
			? `<ul style="color: ${EMAIL_THEME.text}; line-height: 1.6; padding-left: 20px;">${lines
					.map((l) => `<li style="margin-bottom: 8px;">${escapeHtml(l)}</li>`)
					.join('')}</ul>`
			: `<p style="color: ${EMAIL_THEME.text}; line-height: 1.6;">${escapeHtml(body)}</p>`;

	return `<!DOCTYPE html>
<html>
<head><meta charset="utf-8"><title>${escapeHtml(subject)}</title></head>
<body style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif; max-width: 600px; margin: 0 auto; padding: 20px;">
  <h2 style="color: ${EMAIL_THEME.heading}; margin-bottom: 16px;">${escapeHtml(subject)}</h2>
  ${content}
  <hr style="border: none; border-top: 1px solid ${EMAIL_THEME.rule}; margin: 24px 0;">
  <p style="color: ${EMAIL_THEME.faint}; font-size: 12px;">This is an automated notification. You can manage your preferences in notification settings.</p>
</body>
</html>`;
}

export class EmailChannel implements DeliveryChannel {
	async send(payload: DeliveryPayload): Promise<DeliveryResult> {
		if (isPlaceholderAddress(payload.to)) {
			return { success: false, errorCode: 'NO_ADDRESS', errorMessage: 'No email address', retryable: false };
		}
		const apiKey = RESEND_API_KEY;
		const fromEmail = RESEND_FROM_EMAIL ?? 'notifications@example.com';

		if (!apiKey) {
			return {
				success: false,
				errorCode: 'NO_API_KEY',
				errorMessage: 'RESEND_API_KEY not configured',
				retryable: false,
			};
		}

		try {
			const res = await fetch('https://api.resend.com/emails', {
				method: 'POST',
				headers: {
					Authorization: `Bearer ${apiKey}`,
					'Content-Type': 'application/json',
					...(payload.idempotencyKey ? { 'Idempotency-Key': payload.idempotencyKey } : {}),
				},
				signal: AbortSignal.timeout(DELIVERY_SEND_TIMEOUT_MS),
				body: JSON.stringify({
					from: fromEmail,
					to: [payload.to],
					subject: payload.subject,
					html: buildHtml(payload.subject, payload.body),
				}),
			});

			if (res.ok) {
				const data = await res.json();
				return { success: true, providerMessageId: data.id };
			}

			const error = await res.json().catch(() => ({ message: res.statusText }));
			const retryable = res.status >= 500 || res.status === 429 || error.name === 'concurrent_idempotent_requests';

			return {
				success: false,
				errorCode: String(res.status),
				errorMessage: error.message ?? 'Unknown error',
				retryable,
			};
		} catch (err) {
			return {
				success: false,
				errorCode: 'NETWORK',
				errorMessage: `Network error (${describeFailure(err)})`,
				retryable: true,
			};
		}
	}
}
