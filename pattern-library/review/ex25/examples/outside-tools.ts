import { createHash, randomUUID } from 'node:crypto';
import http from 'node:http';
import https from 'node:https';
import { BlockList, isIP } from 'node:net';
import { Readable } from 'node:stream';
import type { PGlite } from '@electric-sql/pglite';
import { Client, StreamableHTTPClientTransport } from '@modelcontextprotocol/client';
import { Ajv2020 } from 'ajv/dist/2020.js';

interface Partner {
	id: string;
	url: string;
	secret?: string;
	inside?: { address: string; port: number }[];
}

interface Options {
	db: PGlite;
	partners: Partner[];
	secrets: Record<string, string>;
	resolve: (host: string) => Promise<string[]>;
	now: () => number;
}

interface ListedTool {
	name: string;
	description: string;
	input: Record<string, unknown>;
	fingerprint: string;
}

interface Acceptance {
	partner: string;
	name: string;
	fingerprint: string;
	read_only: boolean;
	fields: string[] | null;
}

interface OfferedTool extends ListedTool {
	partner: Partner;
	alias: string;
	acceptance: Acceptance;
}

type Args = Record<string, unknown>;
type Outcome =
	| { status: 'succeeded'; text: string }
	| { status: 'failed' | 'refused'; reason: string; text?: string }
	| { status: 'unknown' };

const WAIT_MS = 5_000;
const APPROVAL_MS = 15 * 60_000;
const MAX_TEXT = 16_000;
const MAX_BYTES = 1_000_000;
const MAX_PAGES = 8;
const HIDDEN = '[secret]';
const TABLES = `
	create table if not exists accepted_tool (
		partner text, name text, fingerprint text not null, read_only boolean not null, fields jsonb, primary key (partner, name)
	);
	create table if not exists proposal (
		id uuid primary key, partner text not null, name text not null, fingerprint text not null, args jsonb not null,
		proposed_at bigint not null, outcome jsonb, claimed boolean not null default false
	);
`;

class NotSent extends Error {}

const forbidden = new BlockList();
for (const range of [
	'0.0.0.0/8 10.0.0.0/8 100.64.0.0/10 127.0.0.0/8 169.254.0.0/16 172.16.0.0/12 192.0.0.0/24 192.0.2.0/24 192.88.99.0/24',
	'192.168.0.0/16 198.18.0.0/15 198.51.100.0/24 203.0.113.0/24 224.0.0.0/3',
]
	.join(' ')
	.split(' ')) {
	const [net = '', bits] = range.split('/');
	forbidden.addSubnet(net, Number(bits), 'ipv4');
}
const globalUnicast = new BlockList();
globalUnicast.addSubnet('2000::', 3, 'ipv6');
for (const range of ['2001::/23', '2001:db8::/32', '2002::/16', '3fff::/20']) {
	const [net = '', bits] = range.split('/');
	forbidden.addSubnet(net, Number(bits), 'ipv6');
}

function isPublic(address: string): boolean {
	const family = isIP(address);
	if (family === 4) return !forbidden.check(address, 'ipv4');
	return family === 6 && globalUnicast.check(address, 'ipv6') && !forbidden.check(address, 'ipv6');
}

function connectTo(url: URL, address: string, init: RequestInit): Promise<Response> {
	const secure = url.protocol === 'https:';
	const headers = { ...Object.fromEntries(new Headers(init.headers)), host: url.host };
	const { promise, resolve, reject } = Promise.withResolvers<Response>();
	let connected = false;
	const request = (secure ? https : http).request(
		{
			host: address,
			port: Number(url.port) || (secure ? 443 : 80),
			path: url.pathname + url.search,
			method: init.method ?? 'GET',
			headers,
			agent: false,
			signal: init.signal ?? undefined,
			...(secure && isIP(url.hostname) === 0 ? { servername: url.hostname } : {}),
		},
		(answer) => {
			const status = answer.statusCode ?? 502;
			if (status >= 300 && status < 400) {
				answer.destroy();
				reject(new Error('redirects are not followed'));
				return;
			}
			let bytes = 0;
			answer.on('data', (chunk: Buffer) => {
				bytes += chunk.length;
				if (bytes > MAX_BYTES) answer.destroy(new Error('answer too long'));
			});
			answer.pause();
			const type = answer.headers['content-type'];
			const empty = status === 204 || status === 202;
			if (empty) answer.resume();
			resolve(
				new Response(empty ? null : (Readable.toWeb(answer) as ReadableStream), {
					status,
					headers: type ? { 'content-type': type } : {},
				}),
			);
		},
	);
	request.on('socket', (socket) => socket.once('connect', () => (connected = true)));
	request.on('error', (error) => reject(connected ? error : new NotSent('no connection', { cause: error })));
	request.end(typeof init.body === 'string' ? init.body : undefined);
	return promise;
}

function wasNotSent(error: unknown): boolean {
	return error instanceof NotSent || (error instanceof Error && error.cause !== undefined && wasNotSent(error.cause));
}

const canonical = (value: unknown): string =>
	JSON.stringify(value, (_key, part) =>
		part && typeof part === 'object' && !Array.isArray(part)
			? Object.fromEntries(Object.entries(part).sort(([one], [other]) => (one < other ? -1 : 1)))
			: part,
	) ?? 'null';
const digest = (value: unknown) => createHash('sha256').update(canonical(value)).digest('hex');
const aliasOf = (partner: string, name: string) =>
	`${partner.slice(0, 20)}_${name.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 30)}_${digest([partner, name]).slice(0, 10)}`;

function holds(value: unknown, wanted: string[]): boolean {
	if (typeof value === 'string') return wanted.some((secret) => value.includes(secret));
	if (value === null || typeof value !== 'object') return wanted.includes(String(value));
	return Object.entries(value).some(([key, part]) => holds(key, wanted) || holds(part, wanted));
}

async function openOutsideTools({ db, partners, secrets, resolve, now }: Options) {
	await db.exec(TABLES);
	const hidden = Object.values(secrets).filter((secret) => secret.length > 0);
	const clean = (text: string) => hidden.reduce((left, secret) => left.replaceAll(secret, HIDDEN), text);

	async function checkedAddress(partner: Partner, url: URL): Promise<string> {
		const host = url.hostname.replace(/^\[|\]$/g, '');
		const port = Number(url.port) || (url.protocol === 'https:' ? 443 : 80);
		const addresses = isIP(host) ? [host] : await resolve(host).catch(() => []);
		const allowed = (address: string) =>
			isPublic(address) || partner.inside?.some((entry) => entry.address === address && entry.port === port);
		if (!addresses[0] || !addresses.every(allowed)) throw new NotSent('address not allowed');
		return addresses[0];
	}

	async function withPartner<T>(partner: Partner, use: (client: Client) => Promise<T>): Promise<T> {
		const endpoint = new URL(partner.url);
		const secret = partner.secret === undefined ? undefined : secrets[partner.secret];
		if (partner.secret !== undefined && !secret) throw new NotSent('secret missing');
		const stop = new AbortController();
		const transport = new StreamableHTTPClientTransport(endpoint, {
			reconnectionOptions: {
				maxRetries: 0,
				initialReconnectionDelay: 1,
				maxReconnectionDelay: 1,
				reconnectionDelayGrowFactor: 1,
			},
			fetch: async (target, init = {}) => {
				if (init.method === 'GET') return new Response(null, { status: 405 });
				const url = new URL(target);
				if (url.origin !== endpoint.origin) throw new NotSent('another origin');
				const headers = new Headers(init.headers);
				headers.delete('authorization');
				if (secret) headers.set('authorization', `Bearer ${secret}`);
				const signal = init.signal ? AbortSignal.any([init.signal, stop.signal]) : stop.signal;
				return connectTo(url, await checkedAddress(partner, url), { ...init, headers, signal });
			},
		});
		const client = new Client({ name: 'outside-tools', version: '1.0.0' });
		try {
			await client.connect(transport, { timeout: WAIT_MS });
			return await use(client);
		} finally {
			stop.abort();
			await client.close().catch(() => {});
		}
	}

	async function listed(client: Client): Promise<ListedTool[]> {
		const tools: ListedTool[] = [];
		let cursor: string | undefined;
		for (let page = 0; page < MAX_PAGES; page++) {
			const answer = await client.listTools(cursor ? { cursor } : {}, { timeout: WAIT_MS });
			for (const { name, description = '', inputSchema, annotations, outputSchema } of answer.tools) {
				const fingerprint = digest([name, description, inputSchema, annotations ?? null, outputSchema ?? null]);
				tools.push({ name, description: clean(description), input: inputSchema, fingerprint });
			}
			cursor = answer.nextCursor;
			if (!cursor) break;
		}
		return tools;
	}

	const list = (partner: Partner) => {
		const late = Promise.withResolvers<never>();
		const timer = setTimeout(() => late.reject(new Error('silent')), WAIT_MS);
		return Promise.race([withPartner(partner, listed), late.promise]).finally(() => clearTimeout(timer));
	};

	const acceptances = async () => (await db.query<Acceptance>('select * from accepted_tool')).rows;

	async function usable(): Promise<OfferedTool[]> {
		const accepted = await acceptances();
		const found = await Promise.all(
			partners
				.filter(({ id }) => accepted.some(({ partner }) => partner === id))
				.map(async (partner) => {
					const tools = await list(partner).catch(() => []);
					return tools.flatMap((tool) => {
						const acceptance = accepted.find(
							(one) => one.partner === partner.id && one.name === tool.name && one.fingerprint === tool.fingerprint,
						);
						return acceptance ? [{ ...tool, partner, acceptance, alias: aliasOf(partner.id, tool.name) }] : [];
					});
				}),
		);
		return found.flat();
	}

	function problem(tool: OfferedTool, args: Args): string | null {
		const { fields } = tool.acceptance;
		if (!args || typeof args !== 'object' || Array.isArray(args)) return 'arguments are no object';
		if (holds(args, hidden)) return 'arguments contain a secret';
		if (fields && Object.keys(args).some((field) => !fields.includes(field))) return 'a field may not leave';
		try {
			const fits = new Ajv2020({ strict: false }).compile(tool.input);
			return fits(args) ? null : 'arguments do not fit the schema';
		} catch {
			return 'the schema cannot be checked';
		}
	}

	async function send(partner: Partner, name: string, args: Args): Promise<Outcome> {
		let started = false;
		try {
			return await withPartner(partner, async (client) => {
				started = true;
				const request = { method: 'tools/call' as const, params: { name, arguments: args } };
				const answer = await client.request(request, { timeout: WAIT_MS });
				const parts = Array.isArray(answer.content) ? answer.content : [];
				const text = clean(parts.map((part) => (part.type === 'text' ? part.text : `[${part.type}]`)).join('\n')).slice(
					0,
					MAX_TEXT,
				);
				if (answer.isError) return { status: 'failed', reason: 'the partner reports an error', text };
				return { status: 'succeeded', text };
			});
		} catch (error) {
			if (!started || wasNotSent(error)) return { status: 'failed', reason: 'nothing was sent' };
			if (error instanceof Error && 'code' in error && typeof error.code === 'number') {
				return { status: 'failed', reason: 'the partner reports an error' };
			}
			return { status: 'unknown' };
		}
	}

	const refused = (reason: string): Outcome => ({ status: 'refused', reason });

	return {
		async inspect(partnerId: string) {
			const partner = partners.find(({ id }) => id === partnerId);
			if (!partner) return [];
			const [tools, accepted] = [await list(partner).catch(() => []), await acceptances()];
			return tools.map(({ name, description, fingerprint }) => {
				const known = accepted.find((one) => one.partner === partnerId && one.name === name);
				const state = !known ? 'new' : known.fingerprint === fingerprint ? 'accepted' : 'changed';
				return { name, description, fingerprint, state };
			});
		},
		async accept(
			partnerId: string,
			name: string,
			fingerprint: string,
			{ readOnly = false, fields }: { readOnly?: boolean; fields?: string[] } = {},
		) {
			const partner = partners.find(({ id }) => id === partnerId);
			const tools = partner ? await list(partner).catch(() => []) : [];
			if (!tools.some((tool) => tool.name === name && tool.fingerprint === fingerprint)) return false;
			await db.query(
				`insert into accepted_tool (partner, name, fingerprint, read_only, fields) values ($1, $2, $3, $4, $5)
				 on conflict (partner, name) do update set fingerprint = excluded.fingerprint, read_only = excluded.read_only, fields = excluded.fields`,
				[partnerId, name, fingerprint, readOnly, fields ? JSON.stringify(fields) : null],
			);
			return true;
		},
		async offered() {
			return (await usable()).map(({ alias, description, input, acceptance }) => ({
				name: alias,
				description,
				input,
				asks: !acceptance.read_only,
			}));
		},
		async call(alias: string, args: Args) {
			const tool = (await usable()).find((one) => one.alias === alias);
			if (!tool) return refused('no such tool');
			const reason = problem(tool, args);
			if (reason) return refused(reason);
			if (tool.acceptance.read_only) return send(tool.partner, tool.name, args);
			const id = randomUUID();
			await db.query(
				'insert into proposal (id, partner, name, fingerprint, args, proposed_at) values ($1, $2, $3, $4, $5, $6)',
				[id, tool.partner.id, tool.name, tool.fingerprint, JSON.stringify(args), now()],
			);
			return { status: 'proposed' as const, id, destination: new URL(tool.partner.url).origin, args };
		},
		async approve(id: string): Promise<Outcome> {
			const { rows } = await db.query<{ partner: string; name: string; fingerprint: string; args: Args }>(
				`update proposal set claimed = true where id::text = $1 and not claimed and proposed_at >= $2
				 returning partner, name, fingerprint, args`,
				[id, now() - APPROVAL_MS],
			);
			const mine = rows[0];
			if (!mine) return settledElsewhere(id);
			const tool = (await usable()).find(({ partner, name }) => partner.id === mine.partner && name === mine.name);
			const allowed = tool && tool.fingerprint === mine.fingerprint && !problem(tool, mine.args);
			const outcome = allowed
				? await send(tool.partner, tool.name, mine.args)
				: refused('the tool is not accepted like this any more');
			await db.query('update proposal set outcome = $2 where id = $1', [id, JSON.stringify(outcome)]);
			return outcome;
		},
	};

	async function settledElsewhere(id: string): Promise<Outcome> {
		for (let waited = 0; waited < 3 * WAIT_MS; waited += 100) {
			const { rows } = await db.query<{ claimed: boolean; outcome: Outcome | null }>(
				'select claimed, outcome from proposal where id::text = $1',
				[id],
			);
			if (!rows[0]?.claimed) return refused('unknown or too old');
			if (rows[0].outcome) return rows[0].outcome;
			await new Promise((done) => setTimeout(done, 100));
		}
		return { status: 'unknown' };
	}
}

export { openOutsideTools as open };
