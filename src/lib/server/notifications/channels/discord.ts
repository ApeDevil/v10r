import { describeFailure } from '#lib/server/errors/index.ts';
import { DISCORD_BOT_TOKEN } from '$app/env/private';
import { DELIVERY_SEND_TIMEOUT_MS } from '../config';
import type { DeliveryChannel, DeliveryPayload, DeliveryResult } from './types';

const DISCORD_NONCE_MAX_LENGTH = 25;

/** 50007: the person takes no direct messages from the bot. 50278: they share no server with it. */
const UNREACHABLE_CODES = new Set([50007, 50278]);

function discordNonce(idempotencyKey: string): string {
	return idempotencyKey.replaceAll('-', '').slice(0, DISCORD_NONCE_MAX_LENGTH);
}

export class DiscordChannel implements DeliveryChannel {
	async send(payload: DeliveryPayload): Promise<DeliveryResult> {
		const botToken = DISCORD_BOT_TOKEN;
		if (!botToken) {
			return {
				success: false,
				errorCode: 'NO_BOT_TOKEN',
				errorMessage: 'DISCORD_BOT_TOKEN not configured',
				retryable: false,
			};
		}

		const discordUserId = payload.to;
		const signal = AbortSignal.timeout(DELIVERY_SEND_TIMEOUT_MS);

		try {
			const channelRes = await fetch('https://discord.com/api/v10/users/@me/channels', {
				method: 'POST',
				headers: {
					Authorization: `Bot ${botToken}`,
					'Content-Type': 'application/json',
				},
				signal,
				body: JSON.stringify({ recipient_id: discordUserId }),
			});

			if (!channelRes.ok) {
				const errData = await channelRes.json().catch(() => ({}));

				if (channelRes.status === 403 || UNREACHABLE_CODES.has(errData.code)) {
					return { success: false, errorCode: '403', errorMessage: 'Cannot send DM to user', retryable: false };
				}

				return {
					success: false,
					errorCode: String(channelRes.status),
					errorMessage: errData.message ?? 'Failed to create DM channel',
					retryable: channelRes.status >= 500 || channelRes.status === 429,
				};
			}

			const channel = await channelRes.json();

			const msgRes = await fetch(`https://discord.com/api/v10/channels/${channel.id}/messages`, {
				method: 'POST',
				headers: {
					Authorization: `Bot ${botToken}`,
					'Content-Type': 'application/json',
				},
				signal,
				body: JSON.stringify({
					...(payload.idempotencyKey ? { nonce: discordNonce(payload.idempotencyKey), enforce_nonce: true } : {}),
					embeds: [
						{
							title: payload.subject,
							description: payload.body,
							color: 0x5865f2,
							timestamp: new Date().toISOString(),
						},
					],
				}),
			});

			if (msgRes.ok) {
				const msg = await msgRes.json();
				return { success: true, providerMessageId: msg.id };
			}

			const msgErr = await msgRes.json().catch(() => ({}));

			if (msgRes.status === 403 || UNREACHABLE_CODES.has(msgErr.code)) {
				return { success: false, errorCode: '403', errorMessage: 'Cannot send DM to user', retryable: false };
			}

			return {
				success: false,
				errorCode: String(msgRes.status),
				errorMessage: msgErr.message ?? 'Failed to send message',
				retryable: msgRes.status >= 500 || msgRes.status === 429,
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
