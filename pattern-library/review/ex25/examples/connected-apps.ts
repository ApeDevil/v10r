import { randomUUID } from 'node:crypto';
import type { PGlite } from '@electric-sql/pglite';
import { createLocalJWKSet, errors, type JSONWebKeySet, type JWTPayload, jwtVerify } from 'jose';

interface Options {
	db: PGlite;
	origin: string;
	issuer: string;
	keys: () => Promise<{ keys: JsonWebKey[] }>;
	now: () => number;
	log: (line: string) => void;
}

interface Caller {
	personId: string;
	clientId: string;
}

interface RpcMessage {
	jsonrpc?: string;
	id?: string | number;
	method?: string;
	params?: Record<string, unknown>;
}

const SCOPE = 'notes:use';
const PATH = '/mcp';
const METADATA_PATH = `/.well-known/oauth-protected-resource${PATH}`;
const VERSIONS = ['2025-11-25', '2025-06-18', '2025-03-26'];
const CALLS_PER_MINUTE = 30;
const MINUTE = 60_000;
const WAIT_MS = 2_000;
const MAX_NAME = 80;
const TABLE = `create table if not exists tool_call_count (
	person_id text not null references person(id) on delete cascade, minute bigint not null, calls int not null, primary key (person_id, minute)
)`;
const TOOLS = [
	{
		name: 'list_notes',
		description: 'All notes of the signed-in person',
		inputSchema: { type: 'object', properties: {}, additionalProperties: false },
	},
	{
		name: 'add_note',
		description: 'Adds a note for the signed-in person',
		inputSchema: {
			type: 'object',
			properties: { text: { type: 'string' } },
			required: ['text'],
			additionalProperties: false,
		},
	},
];

class Unavailable extends Error {}

function inTime<T>(work: Promise<T>): Promise<T> {
	const late = Promise.withResolvers<never>();
	const timer = setTimeout(() => late.reject(new Unavailable()), WAIT_MS);
	return Promise.race([work, late.promise])
		.catch((error) => {
			throw new Unavailable('dependency failed', { cause: error });
		})
		.finally(() => clearTimeout(timer));
}

const json = (status: number, body: unknown, headers: Record<string, string> = {}) =>
	new Response(JSON.stringify(body), {
		status,
		headers: { 'content-type': 'application/json', 'cache-control': 'no-store', ...headers },
	});

const printable = (name: string) =>
	[...name.replace(/[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/gu, '')].join('').trim().slice(0, MAX_NAME).toWellFormed();

function domainOf(clientId: string): string | null {
	if (!URL.canParse(clientId)) return null;
	const { protocol, hostname, username, password } = new URL(clientId);
	return protocol === 'https:' && !username && !password ? hostname : null;
}

async function openConnectedApps({ db, origin, issuer, keys, now, log }: Options) {
	await db.exec(TABLE);
	const resource = `${origin}${PATH}`;

	function challenge(status: 401 | 403, error?: 'invalid_token' | 'insufficient_scope') {
		log(JSON.stringify({ event: 'mcp_refused', status, error: error ?? 'no_token' }));
		const parts = [`resource_metadata="${origin}${METADATA_PATH}"`, `scope="${SCOPE}"`];
		if (error) parts.unshift(`error="${error}"`);
		return json(status, { error: error ?? 'unauthorized' }, { 'www-authenticate': `Bearer ${parts.join(', ')}` });
	}

	async function verified(token: string): Promise<JWTPayload | null> {
		const current = await inTime(keys());
		try {
			const { payload } = await jwtVerify(token, createLocalJWKSet(current as JSONWebKeySet), {
				issuer,
				audience: resource,
				algorithms: ['ES256'],
				requiredClaims: ['sub', 'client_id', 'exp'],
				currentDate: new Date(now()),
			});
			return payload;
		} catch (error) {
			if (error instanceof errors.JOSEError) return null;
			throw error;
		}
	}

	async function admit(request: Request): Promise<Caller | Response> {
		const [, token] = /^Bearer +([^\s]+)$/i.exec(request.headers.get('authorization') ?? '') ?? [];
		if (!token) return challenge(401);
		const payload = await verified(token);
		if (!payload) return challenge(401, 'invalid_token');
		const scopes = typeof payload.scope === 'string' ? payload.scope.split(' ') : [];
		if (!scopes.includes(SCOPE)) return challenge(403, 'insufficient_scope');
		const caller = { personId: String(payload.sub), clientId: String(payload.client_id) };
		const { rows } = await inTime(
			db.query(
				`select 1 from authorization_grant g join person p on p.id = g.person_id
				 where g.person_id = $1 and g.client_id = $2 and $3 = any(g.scopes) and not p.banned`,
				[caller.personId, caller.clientId, SCOPE],
			),
		);
		return rows.length > 0 ? caller : challenge(401, 'invalid_token');
	}

	async function countedCall(personId: string): Promise<Response | null> {
		const minute = Math.floor(now() / MINUTE);
		const { rows } = await inTime(
			db.query<{ calls: number }>(
				`insert into tool_call_count (person_id, minute, calls) values ($1, $2, 1)
				 on conflict (person_id, minute) do update set calls = tool_call_count.calls + 1 returning calls`,
				[personId, minute],
			),
		);
		if ((rows[0]?.calls ?? 1) <= CALLS_PER_MINUTE) return null;
		const wait = Math.max(1, Math.ceil(((minute + 1) * MINUTE - now()) / 1000));
		return json(429, { error: 'too_many_requests' }, { 'retry-after': String(wait) });
	}

	async function runTool({ personId }: Caller, params: Record<string, unknown> = {}) {
		const input = (params.arguments ?? {}) as Record<string, unknown>;
		const said = (text: string, isError = false) => ({ content: [{ type: 'text', text }], isError });
		if (params.name === 'list_notes') {
			const { rows } = await inTime(db.query('select id, text from note where person_id = $1 order by id', [personId]));
			return said(JSON.stringify(rows));
		}
		if (params.name !== 'add_note') return null;
		if (typeof input.text !== 'string') return said('text is missing', true);
		const id = randomUUID();
		await inTime(db.query('insert into note (id, person_id, text) values ($1, $2, $3)', [id, personId, input.text]));
		return said(id);
	}

	async function answer(caller: Caller, message: RpcMessage): Promise<Response> {
		const { id, method, params } = message;
		if (id === undefined) return new Response(null, { status: 202 });
		const result = (value: unknown) => json(200, { jsonrpc: '2.0', id, result: value });
		const error = (code: number, text: string) => json(200, { jsonrpc: '2.0', id, error: { code, message: text } });
		if (method === 'initialize') {
			const protocolVersion = VERSIONS.find((version) => version === params?.protocolVersion) ?? VERSIONS[0];
			return result({
				protocolVersion,
				capabilities: { tools: {} },
				serverInfo: { name: 'notes', version: '1.0.0' },
			});
		}
		if (method === 'ping') return result({});
		if (method === 'tools/list') return result({ tools: TOOLS });
		if (method !== 'tools/call') return error(-32601, 'Method not found');
		const refusal = await countedCall(caller.personId);
		if (refusal) return refusal;
		const outcome = await runTool(caller, params);
		return outcome ? result(outcome) : error(-32602, 'Unknown tool');
	}

	async function serve(request: Request): Promise<Response> {
		const { pathname } = new URL(request.url);
		if (pathname === METADATA_PATH && request.method === 'GET') {
			return json(200, {
				resource,
				authorization_servers: [issuer],
				scopes_supported: [SCOPE],
				bearer_methods_supported: ['header'],
			});
		}
		if (pathname !== PATH) return json(404, { error: 'not_found' });
		const caller = await admit(request);
		if (caller instanceof Response) return caller;
		if (request.method !== 'POST') return json(405, { error: 'method_not_allowed' }, { allow: 'POST' });
		const message = await request.json().catch(() => null);
		if (!message || typeof message !== 'object' || Array.isArray(message) || typeof message.method !== 'string') {
			return json(400, { jsonrpc: '2.0', id: null, error: { code: -32600, message: 'Invalid request' } });
		}
		return answer(caller, message);
	}

	return {
		async handle(request: Request): Promise<Response> {
			try {
				return await serve(request);
			} catch (error) {
				log(JSON.stringify({ event: 'mcp_unavailable', kind: error instanceof Unavailable ? 'dependency' : 'fault' }));
				return json(503, { error: 'temporarily_unavailable' }, { 'retry-after': '5' });
			}
		},
		async connections(personId: string) {
			const { rows } = await db.query<{ id: string; name: string; scopes: string[] }>(
				`select c.id, c.name, g.scopes from authorization_grant g join client c on c.id = g.client_id
				 where g.person_id = $1 order by g.created_at, c.id`,
				[personId],
			);
			return rows.map(({ id, name, scopes }) => ({
				clientId: id,
				name: printable(name),
				verifiedDomain: domainOf(id),
				scopes,
			}));
		},
		revoke(personId: string, clientId: string): Promise<boolean> {
			return db.transaction(async (tx) => {
				const grant = await tx.query(
					'delete from authorization_grant where person_id = $1 and client_id = $2 returning 1',
					[personId, clientId],
				);
				const tokens = await tx.query('delete from refresh_token where person_id = $1 and client_id = $2 returning 1', [
					personId,
					clientId,
				]);
				return grant.rows.length + tokens.rows.length > 0;
			});
		},
	};
}

export { openConnectedApps as open };
