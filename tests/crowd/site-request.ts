import { createHash } from 'node:crypto';
import { type IncomingMessage, request } from 'node:http';
import type { Resident } from '../../scripts/local-world/residents.ts';
import { SITE_ORIGIN, SITE_PORT } from '../../scripts/local-world/world-places.ts';

const ANSWER_DEADLINE_MS = 30_000;

export type Method = 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';

export interface Asked {
	resident?: Resident;
	method: Method;
	path: string;
	body?: unknown;
}

export interface Answer {
	status: number;
	/** The error code of a refusal, such as `rate_limited`. */
	refusal: string | null;
	retryAfter: string | null;
	data: unknown;
}

/** Every resident comes from an address of its own, as people do; all of 127.0.0.0/8 is this machine. */
function addressOf(resident?: Resident): string {
	const bytes = createHash('sha256')
		.update(resident?.id ?? 'a visitor')
		.digest();
	return `127.${bytes[0]}.${bytes[1]}.${1 + (bytes[2] % 254)}`;
}

async function textOf(incoming: IncomingMessage): Promise<string> {
	const chunks: Buffer[] = [];
	for await (const chunk of incoming) chunks.push(chunk as Buffer);
	return Buffer.concat(chunks).toString('utf8');
}

function answerOf(incoming: IncomingMessage, text: string): Answer {
	let parsed: { data?: unknown; error?: { code?: string } } = {};
	try {
		parsed = JSON.parse(text);
	} catch {}
	return {
		status: incoming.statusCode ?? 0,
		refusal: parsed.error?.code ?? null,
		retryAfter: incoming.headers['retry-after'] ?? null,
		data: parsed.data ?? null,
	};
}

export function askSite({ resident, method, path, body }: Asked): Promise<Answer> {
	const sent = body === undefined ? undefined : JSON.stringify(body);
	return new Promise((resolve, reject) => {
		const outgoing = request(
			{
				host: '127.0.0.1',
				port: SITE_PORT,
				localAddress: addressOf(resident),
				agent: false,
				method,
				path,
				timeout: ANSWER_DEADLINE_MS,
				headers: {
					host: `localhost:${SITE_PORT}`,
					origin: SITE_ORIGIN,
					accept: 'application/json',
					'user-agent': 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 Chrome/140.0.0.0 Safari/537.36',
					'x-requested-with': 'sveltekit',
					...(sent ? { 'content-type': 'application/json', 'content-length': Buffer.byteLength(sent) } : {}),
					...(resident ? { cookie: `${resident.cookie.name}=${resident.cookie.value}` } : {}),
				},
			},
			(incoming) => {
				textOf(incoming).then((text) => resolve(answerOf(incoming, text)), reject);
			},
		);
		outgoing.on('timeout', () => outgoing.destroy(new Error(`No answer to ${method} ${path}`)));
		outgoing.on('error', reject);
		outgoing.end(sent);
	});
}
