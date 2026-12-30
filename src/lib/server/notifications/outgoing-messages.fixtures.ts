import { expect } from 'vitest';

export type OutgoingChannel = 'email' | 'telegram' | 'discord';

const HOSTS: Record<string, OutgoingChannel> = {
	'api.resend.com': 'email',
	'api.telegram.org': 'telegram',
	'discord.com': 'discord',
};

/** What each service answers for a person its bot may not write to. */
const TURNED_AWAY = {
	telegram: { ok: false, error_code: 403, description: 'Forbidden: bot was blocked by the user' },
	discord: { code: 50278, message: 'Cannot send messages to this user due to having no mutual guilds' },
};

interface OutgoingMessage {
	channel: OutgoingChannel;
	to: string;
	text: string;
}

/**
 * The three message providers behind one `fetch`: it keeps every message that leaves the app, and
 * answers for a channel in `refusing` with a server error, and for one in `turnedAway` with a final no.
 */
export function messageProviders() {
	const sent: OutgoingMessage[] = [];
	const refusing = new Set<OutgoingChannel>();
	const turnedAway = new Set<keyof typeof TURNED_AWAY>();
	const attempts: OutgoingChannel[] = [];

	async function answer(input: string | URL | Request, init?: RequestInit): Promise<Response | null> {
		const url = new URL(input instanceof Request ? input.url : input);
		const channel = HOSTS[url.hostname];
		if (!channel) return null;
		const body = JSON.parse(String(init?.body ?? '{}'));
		if (url.pathname.endsWith('/users/@me/channels')) return Response.json({ id: body.recipient_id });
		attempts.push(channel);
		if (refusing.has(channel)) return Response.json({ error_code: 500, message: 'unavailable' }, { status: 500 });
		if (channel !== 'email' && turnedAway.has(channel)) return Response.json(TURNED_AWAY[channel], { status: 403 });
		if (channel === 'email') sent.push({ channel, to: body.to[0], text: `${body.subject} ${body.html}` });
		else if (channel === 'telegram') sent.push({ channel, to: body.chat_id, text: body.text });
		else sent.push({ channel, to: url.pathname.split('/').at(-2) ?? '', text: JSON.stringify(body.embeds) });
		return Response.json({ id: 'provider-id', ok: true, result: { message_id: 1 } });
	}

	return {
		sent,
		refusing,
		turnedAway,
		attempts,
		answer,
		fetch: async (input: string | URL | Request, init?: RequestInit) => {
			const response = await answer(input, init);
			if (!response) throw new Error(`unexpected request to ${input}`);
			return response;
		},
		channels: () => sent.map(({ channel }) => channel).sort(),
		clear() {
			sent.length = 0;
			attempts.length = 0;
			refusing.clear();
			turnedAway.clear();
		},
	};
}

/** Work a request handed to the platform. `finish` is the moment before Vercel freezes the instance. */
export function requestTail() {
	const handedOver: Promise<unknown>[] = [];
	return {
		waitUntil: (work: Promise<unknown>) => void handedOver.push(work),
		async finish() {
			while (handedOver.length > 0) await handedOver.shift();
		},
	};
}

export function expectNoLinks(messages: readonly OutgoingMessage[]) {
	for (const { text } of messages) expect(text.replaceAll('<!DOCTYPE html>', '')).not.toMatch(/https?:|href=|www\./);
}
