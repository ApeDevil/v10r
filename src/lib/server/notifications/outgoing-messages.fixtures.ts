import { expect } from 'vitest';

export type OutgoingChannel = 'email' | 'telegram' | 'discord';

const HOSTS: Record<string, OutgoingChannel> = {
	'api.resend.com': 'email',
	'api.telegram.org': 'telegram',
	'discord.com': 'discord',
};

interface OutgoingMessage {
	channel: OutgoingChannel;
	to: string;
	text: string;
}

/**
 * The three message providers behind one `fetch`: it keeps every message that leaves the app, and
 * answers for a channel in `refusing` with a server error.
 */
export function messageProviders() {
	const sent: OutgoingMessage[] = [];
	const refusing = new Set<OutgoingChannel>();
	const attempts: OutgoingChannel[] = [];

	async function answer(input: string | URL | Request, init?: RequestInit): Promise<Response | null> {
		const url = new URL(input instanceof Request ? input.url : input);
		const channel = HOSTS[url.hostname];
		if (!channel) return null;
		const body = JSON.parse(String(init?.body ?? '{}'));
		if (url.pathname.endsWith('/users/@me/channels')) return Response.json({ id: body.recipient_id });
		attempts.push(channel);
		if (refusing.has(channel)) return Response.json({ error_code: 500, message: 'unavailable' }, { status: 500 });
		if (channel === 'email') sent.push({ channel, to: body.to[0], text: `${body.subject} ${body.html}` });
		else if (channel === 'telegram') sent.push({ channel, to: body.chat_id, text: body.text });
		else sent.push({ channel, to: url.pathname.split('/').at(-2) ?? '', text: body.content });
		return Response.json({ id: 'provider-id', ok: true, result: { message_id: 1 } });
	}

	return {
		sent,
		refusing,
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
