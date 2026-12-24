export interface Provider {
	name: string;
	baseUrl: string;
	model: string;
	supports: ('chat' | 'tools' | 'vision')[];
}
export interface Pauses {
	get(name: string): Promise<number | null>;
	set(name: string, untilMs: number): Promise<void>;
}
export type Part = { type: 'text'; text: string } | { type: 'end'; provider: string; complete: boolean };
interface Question {
	messages: { role: string; content: string }[];
	needs?: 'chat' | 'tools' | 'vision';
	signal?: AbortSignal;
}

export class ChatUnavailable extends Error {
	readonly kind = 'unavailable';
	constructor(readonly retryAt: number | null) {
		super('No provider can answer now.');
	}
}

export function openChat({
	providers,
	pauses,
	firstTextMs = 10_000,
}: {
	providers: Provider[];
	pauses?: Pauses;
	firstTextMs?: number;
}) {
	const remembered = new Map<string, number>();

	async function pausedUntil(name: string): Promise<number> {
		const shared = await Promise.resolve(pauses?.get(name)).catch(() => null);
		return Math.max(shared ?? 0, remembered.get(name) ?? 0);
	}

	async function pause(name: string, retryAfter: string | null) {
		const until = retryTime(retryAfter);
		remembered.set(name, until);
		await Promise.resolve(pauses?.set(name, until)).catch(() => undefined);
	}

	async function* answer({ messages, needs = 'chat', signal }: Question): AsyncGenerator<Part, void, undefined> {
		const able = providers.filter(({ supports }) => supports.includes(needs));
		for (const { name, baseUrl, model } of able) {
			if (signal?.aborted) return;
			if ((await pausedUntil(name)) > Date.now()) continue;
			const giveUp = new AbortController();
			const timer = setTimeout(() => giveUp.abort(), firstTextMs);
			let begun = false;
			try {
				const response = await fetch(`${baseUrl}/chat/completions`, {
					method: 'POST',
					headers: { 'content-type': 'application/json' },
					body: JSON.stringify({ model, messages, stream: true }),
					signal: AbortSignal.any([giveUp.signal, ...(signal ? [signal] : [])]),
				});
				if (response.status === 429) await pause(name, response.headers.get('retry-after'));
				if (!response.ok || !response.body) continue;
				for await (const text of textsOf(response.body)) {
					clearTimeout(timer);
					begun = true;
					yield { type: 'text', text };
				}
				if (begun) return yield { type: 'end', provider: name, complete: true };
			} catch {
				if (signal?.aborted) return;
				if (begun) return yield { type: 'end', provider: name, complete: false };
			} finally {
				clearTimeout(timer);
				giveUp.abort();
			}
		}
		const times = (await Promise.all(able.map(({ name }) => pausedUntil(name)))).filter((time) => time > Date.now());
		throw new ChatUnavailable(times.length > 0 ? Math.min(...times) : null);
	}

	return { answer };
}

function retryTime(retryAfter: string | null): number {
	const now = Date.now();
	const until = /^\d+$/.test(retryAfter ?? '') ? now + Number(retryAfter) * 1000 : Date.parse(retryAfter ?? '');
	return until > now ? until : now + 60_000;
}

async function* textsOf(body: ReadableStream<Uint8Array>): AsyncGenerator<string> {
	let rest = '';
	let ended = false;
	for await (const chunk of body.pipeThrough(
		new TextDecoderStream() as unknown as ReadableWritablePair<string, Uint8Array>,
	)) {
		const lines = (rest + chunk).split('\n');
		rest = lines.pop() ?? '';
		for (const line of lines) {
			const data = line.startsWith('data:') ? line.slice(5).trim() : '';
			if (!data) continue;
			if (data === '[DONE]') return;
			const event = JSON.parse(data) as {
				error?: unknown;
				choices?: { delta?: { content?: string }; finish_reason?: string | null }[];
			};
			if (event.error) throw new Error('The provider reported an error.');
			const [choice] = event.choices ?? [];
			if (choice?.delta?.content) yield choice.delta.content;
			ended ||= Boolean(choice?.finish_reason);
		}
	}
	if (!ended) throw new Error('The stream broke off.');
}
