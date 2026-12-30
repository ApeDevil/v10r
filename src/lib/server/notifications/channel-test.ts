import type { SetupChannel } from '#lib/account-setup/account-setup.ts';
import { getPreferences } from '#lib/server/db/preferences/index.ts';
import { describeFailure } from '#lib/server/errors/index.ts';
import { isMessagingChannel, linkedChatAddress, recordReached, recordRefused } from './channel-reach';
import { getChannel } from './channels';
import { renderNotification } from './render-message';

/** `accepted`: the provider took the message. `refused`: it never will as things stand. `unanswered`: worth another try. */
export type ChannelTestOutcome = 'accepted' | 'refused' | 'unanswered' | 'not-linked';

/**
 * Send the message that shows what a real alert looks like, and wait for the provider's answer.
 * It skips the outbox, because the person is looking at the page that reports the answer, and it
 * never throws, because the link it follows stands either way.
 */
export async function sendChannelTest(
	userId: string,
	channel: SetupChannel,
	pushEndpoint?: string,
): Promise<ChannelTestOutcome> {
	try {
		return await sendAndRecord(userId, channel, pushEndpoint);
	} catch (error) {
		console.error('[channel-test] no answer recorded:', describeFailure(error));
		return 'unanswered';
	}
}

async function sendAndRecord(
	userId: string,
	channel: SetupChannel,
	pushEndpoint: string | undefined,
): Promise<ChannelTestOutcome> {
	const address = isMessagingChannel(channel) ? await linkedChatAddress(channel, userId) : userId;
	if (!address) return 'not-linked';

	const locale = (await getPreferences(userId))?.locale ?? 'en';
	const result = await getChannel(channel)?.send({
		to: address,
		subject: renderNotification('notif_channel_test_subject', {}, locale),
		body: renderNotification('notif_channel_test_body', {}, locale),
		navigate: '/account/overview',
		lang: locale,
		endpoint: pushEndpoint,
	});

	if (result?.success) {
		if (isMessagingChannel(channel)) await recordReached(channel, userId, address);
		return 'accepted';
	}
	if (result?.errorCode === 'NO_SUBSCRIPTIONS') return 'not-linked';
	if (result?.errorCode === '403' && isMessagingChannel(channel)) await recordRefused(channel, userId, address);
	return result?.errorCode === '403' || result?.errorCode === 'ALL_PRUNED' ? 'refused' : 'unanswered';
}
