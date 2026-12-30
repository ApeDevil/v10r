import { normalizeIpKey } from '#lib/server/abuse/index.ts';
import { createLimiter } from '#lib/server/http/rate-limit.ts';
import { linkTelegramAccount, sendTelegramMessage } from '#lib/server/notifications/index.ts';
import { secretsEqual } from '#lib/server/security/index.ts';
import { TELEGRAM_BOT_TOKEN, TELEGRAM_WEBHOOK_SECRET } from '$app/env/private';
import type { RequestHandler } from './$types';

// Telegram delivers updates one at a time per chat; 120/min is far above real
// traffic and far below what a guessing loop needs.
const limiter = createLimiter('rl:webhook:telegram', 120, '1 m');

type TelegramUpdate = {
	message?: {
		text?: string;
		chat: { id: number | string };
		from?: { username?: string | null };
	};
};

export const POST: RequestHandler = async ({ request, locals }) => {
	// Limit BEFORE the secret compare, matching /api/mcp/admin and the cron
	// route: a shared secret with nothing in front of it is an unbounded
	// guessing surface. Telegram's real delivery rate sits far under this.
	const { success } = await limiter.limit(normalizeIpKey(locals.clientIp) ?? 'anon');
	if (!success) return Response.json({ ok: false }, { status: 429 });

	const botToken = TELEGRAM_BOT_TOKEN;
	if (!botToken) {
		return Response.json({ ok: false }, { status: 503 });
	}

	const webhookSecret = TELEGRAM_WEBHOOK_SECRET;
	if (!webhookSecret) {
		return Response.json({ ok: false }, { status: 503 });
	}
	const secretHeader = request.headers.get('x-telegram-bot-api-secret-token');
	if (!secretHeader || !secretsEqual(secretHeader, webhookSecret)) {
		return Response.json({ ok: false }, { status: 401 });
	}

	const rawBody = await request.text().catch(() => '');
	let body: TelegramUpdate | null = null;
	try {
		body = rawBody ? (JSON.parse(rawBody) as TelegramUpdate) : null;
	} catch {
		// Malformed JSON from a secret-token holder — ack so Telegram stops retrying.
		return Response.json({ ok: true });
	}
	if (!body?.message?.text) {
		return Response.json({ ok: true });
	}

	const chatId = String(body.message.chat.id);
	const text = body.message.text;
	const username = body.message.from?.username ?? null;

	if (!text.startsWith('/start ')) {
		return Response.json({ ok: true });
	}

	const token = text.slice(7).trim();
	if (!token) {
		await sendTelegramMessage(botToken, chatId, 'Invalid token. Please use the link from your notification settings.');
		return Response.json({ ok: true });
	}

	const result = await linkTelegramAccount({ token, chatId, username });

	if (result.status === 'expired') {
		await sendTelegramMessage(
			botToken,
			chatId,
			'Token expired or invalid. Please generate a new link from notification settings.',
		);
		return Response.json({ ok: true });
	}

	if (result.status === 'already_linked') {
		await sendTelegramMessage(
			botToken,
			chatId,
			'Another Telegram chat is already connected to your account. Disconnect it in your notification settings first, then open this link again.',
		);
		return Response.json({ ok: true });
	}

	if (result.status === 'chat_taken') {
		await sendTelegramMessage(
			botToken,
			chatId,
			'This chat is already connected to another account. Disconnect it there first, or use another chat.',
		);
		return Response.json({ ok: true });
	}

	await sendTelegramMessage(botToken, chatId, 'Connected! You will now receive notifications here.');
	return Response.json({ ok: true });
};
