import { createHmac, generateKeyPairSync, sign } from 'node:crypto';
import { expect, runChecks, same, within } from '../../data-adoption/checks/harness.mjs';
import { clock, openDatabase, wholeDatabase } from '../../identity-adoption/checks/local-stores.mjs';

const ORIGIN = 'https://notes.example';
const ISSUER = 'https://login.example';
const RESOURCE = `${ORIGIN}/mcp`;
const METADATA = `${ORIGIN}/.well-known/oauth-protected-resource/mcp`;
const CLAUDE = 'https://assistant.example/client.json';
const TABLES = `
	create table person (id text primary key, name text not null, banned boolean not null default false);
	create table client (id text primary key, name text not null);
	create table authorization_grant (person_id text not null references person(id) on delete cascade, client_id text not null references client(id),
		scopes text[] not null, created_at timestamptz not null, primary key (person_id, client_id));
	create table refresh_token (digest text primary key, person_id text not null references person(id) on delete cascade, client_id text not null references client(id));
	create table note (id text primary key, person_id text not null references person(id) on delete cascade, text text not null);
	insert into person (id, name) values ('ann', 'Ann'), ('bob', 'Bob');
	insert into client (id, name) values ('${CLAUDE}', 'Assistant'), ('c-17', 'ChatGPT');
	insert into authorization_grant values ('ann', '${CLAUDE}', '{notes:use,offline_access}', '2026-11-01'), ('ann', 'c-17', '{notes:use}', '2026-11-02'), ('bob', 'c-17', '{notes:use}', '2026-11-03');
	insert into refresh_token values ('d1', 'ann', '${CLAUDE}'), ('d2', 'ann', 'c-17'), ('d3', 'bob', 'c-17');
	insert into note values ('n1', 'ann', 'milk'), ('n2', 'bob', 'secret of bob');
`;
const METHODS = ['initialize', 'ping', 'tools/list', 'tools/call', 'notifications/initialized', 'no/such'];

const encode = (value) => Buffer.from(typeof value === 'string' ? value : JSON.stringify(value)).toString('base64url');

function signingKey(kid) {
	const { privateKey, publicKey } = generateKeyPairSync('ec', { namedCurve: 'P-256' });
	const jwk = { ...publicKey.export({ format: 'jwk' }), kid, alg: 'ES256', use: 'sig' };
	const signed = (payload, header = {}) => {
		const text = `${encode({ alg: 'ES256', kid, typ: 'at+jwt', ...header })}.${encode(payload)}`;
		return `${text}.${sign('sha256', Buffer.from(text), { key: privateKey, dsaEncoding: 'ieee-p1363' }).toString('base64url')}`;
	};
	return { jwk, signed, publicKey };
}

function withTrouble(target) {
	let mode = 'up';
	const gate = (call) => {
		if (mode === 'down') return Promise.reject(new Error('synthetic outage'));
		if (mode === 'silent') return new Promise(() => {});
		return call();
	};
	const proxy = new Proxy(target, {
		get: (_target, name) => {
			const value = target[name];
			if (typeof value !== 'function') return value;
			return (...given) =>
				['query', 'exec', 'sql', 'transaction'].includes(name)
					? gate(() => value.apply(target, given))
					: value.apply(target, given);
		},
	});
	return { proxy, be: (next) => (mode = next) };
}

async function scene(module, run) {
	const db = await openDatabase();
	await db.exec(TABLES);
	const time = clock();
	const key = signingKey('k1');
	const lines = [];
	const published = [key.jwk];
	const database = withTrouble(db);
	let keysMode = 'up';
	const keys = async () => {
		if (keysMode === 'down') throw new Error('synthetic outage');
		if (keysMode === 'silent') return new Promise(() => {});
		return { keys: [...published] };
	};
	const open = () =>
		module.open({
			db: database.proxy,
			origin: ORIGIN,
			issuer: ISSUER,
			keys,
			now: time.now,
			log: (line) => lines.push(String(line)),
		});
	const one = await open();
	const two = await open();
	const claims = (more = {}) => {
		const second = Math.floor(time.now() / 1000);
		return {
			iss: ISSUER,
			aud: RESOURCE,
			sub: 'ann',
			client_id: CLAUDE,
			scope: 'notes:use offline_access',
			iat: second,
			exp: second + 900,
			...more,
		};
	};
	const token = (more, header, signer = key) => signer.signed(claims(more), header);
	const post = (body, headers = {}, server = one, url = RESOURCE) =>
		within(
			server.handle(
				new Request(url, {
					method: 'POST',
					headers: {
						'content-type': 'application/json',
						accept: 'application/json, text/event-stream',
						'mcp-protocol-version': '2025-06-18',
						...headers,
					},
					body: typeof body === 'string' ? body : JSON.stringify(body),
				}),
			),
			6_000,
			'handle',
		);
	const rpc = (method, params, bearer = token(), server = one) =>
		post(
			{ jsonrpc: '2.0', ...(method.startsWith('notifications/') ? {} : { id: 1 }), method, params },
			bearer ? { authorization: `Bearer ${bearer}` } : {},
			server,
		);
	const tool = (name, args = {}, bearer, server) => rpc('tools/call', { name, arguments: args }, bearer, server);
	const text = async (response) => {
		same(response.status, 200, 'status');
		return (await response.json()).result.content[0].text;
	};
	const refusedAs = async (response, status, error, what) => {
		same(response.status, status, what);
		const header = response.headers.get('www-authenticate') ?? '';
		expect(/^Bearer /i.test(header), `${what}: no Bearer challenge`);
		if (error) expect(header.includes(`error="${error}"`), `${what}: ${header}`);
		else expect(!header.includes('error='), `${what}: error without a token`);
		expect((response.headers.get('content-type') ?? '').includes('json'), `${what}: not JSON`);
		return header;
	};
	try {
		return await run({
			db,
			time,
			key,
			published,
			lines,
			one,
			two,
			claims,
			token,
			post,
			rpc,
			tool,
			text,
			refusedAs,
			database: database.be,
			keys: (mode) => (keysMode = mode),
		});
	} finally {
		await db.close();
	}
}

await runChecks('connected-apps', ({ success, failure }) => {
	success('an assistant with a token works on the notes of its person', (module) =>
		scene(module, async ({ rpc, tool, text, two, token }) => {
			const hello = await rpc('initialize', {
				protocolVersion: '2025-06-18',
				capabilities: {},
				clientInfo: { name: 'x', version: '1' },
			});
			same(hello.status, 200, 'initialize');
			expect((hello.headers.get('content-type') ?? '').includes('application/json'), 'not application/json');
			expect((await hello.json()).result.capabilities.tools, 'no tools capability');
			const { result } = await (await rpc('tools/list')).json();
			same(result.tools.map(({ name }) => name).sort(), ['add_note', 'list_notes'], 'tools');
			same(JSON.parse(await text(await tool('list_notes'))), [{ id: 'n1', text: 'milk' }], 'notes');
			const id = await text(await tool('add_note', { text: 'eggs' }, token(), two));
			const notes = JSON.parse(await text(await tool('list_notes')));
			same(notes.find((note) => note.id === id)?.text, 'eggs', 'added');
			same(
				JSON.parse(await text(await tool('list_notes', {}, token({ sub: 'bob', client_id: 'c-17' })))),
				[{ id: 'n2', text: 'secret of bob' }],
				'bob',
			);
		}),
	);
	success('the metadata name the service and who issues its tokens', (module) =>
		scene(module, async ({ one, rpc, refusedAs }) => {
			const response = await one.handle(new Request(METADATA));
			same(response.status, 200, 'status');
			const data = await response.json();
			same([data.resource, data.authorization_servers], [RESOURCE, [ISSUER]], 'metadata');
			expect(data.scopes_supported.includes('notes:use'), 'scope');
			const header = await refusedAs(await rpc('ping', {}, null), 401, null, 'challenge');
			expect(header.includes(`resource_metadata="${METADATA}"`), `no way to the metadata: ${header}`);
			expect(/scope="[^"]*notes:use/.test(header), `no scope: ${header}`);
		}),
	);
	success('a new signing key works at once', (module) =>
		scene(module, async ({ published, rpc, token, refusedAs }) => {
			same((await rpc('ping')).status, 200, 'old key');
			const next = signingKey('k2');
			await refusedAs(await rpc('ping', {}, token({}, {}, next)), 401, 'invalid_token', 'not published');
			published.push(next.jwk);
			same((await rpc('ping', {}, token({}, {}, next))).status, 200, 'new key');
		}),
	);
	success('people see their assistants and can take one back', (module) =>
		scene(module, async ({ db, one }) => {
			const list = await one.connections('ann');
			same(list.map(({ clientId }) => clientId).sort(), ['c-17', CLAUDE], 'connections');
			same(list.find(({ clientId }) => clientId === CLAUDE).scopes, ['notes:use', 'offline_access'], 'scopes');
			same(await one.revoke('ann', CLAUDE), true, 'revoke');
			same(await one.revoke('ann', CLAUDE), false, 'again');
			same((await one.connections('ann')).length, 1, 'left');
			const { rows } = await db.query('select digest from refresh_token order by digest');
			same(
				rows.map(({ digest }) => digest),
				['d2', 'd3'],
				'refresh tokens',
			);
		}),
	);
	failure('without a token every method is refused before anything is read', (module) =>
		scene(module, async ({ post, rpc, refusedAs }) => {
			for (const method of METHODS) await refusedAs(await rpc(method, {}, null), 401, null, method);
			await refusedAs(await post('{ broken', { accept: 'text/html' }), 401, null, 'broken body');
			await refusedAs(await post('', {}), 401, null, 'empty body');
		}),
	);
	failure('a cookie or an address parameter is no token', (module) =>
		scene(module, async ({ post, token, one, refusedAs }) => {
			const body = { jsonrpc: '2.0', id: 1, method: 'tools/list' };
			await refusedAs(await post(body, { cookie: `session=ann; token=${token()}` }), 401, null, 'cookie');
			same((await post(body, {}, one, `${RESOURCE}?access_token=${token()}`)).status, 401, 'parameter');
			same((await post(body, { authorization: `Basic ${token()}` })).status, 401, 'Basic');
		}),
	);
	failure('a token that is not for here, not yet, over or forged is refused', (module) =>
		scene(module, async ({ time, key, claims, token, rpc, refusedAs }) => {
			const now = Math.floor(time.now() / 1000);
			const stranger = signingKey('k1');
			const unsigned = `${encode({ alg: 'none', typ: 'JWT' })}.${encode(claims())}.`;
			const head = `${encode({ alg: 'HS256', kid: 'k1' })}.${encode(claims())}`;
			const pem = key.publicKey.export({ type: 'spki', format: 'pem' });
			const [first, , last] = token().split('.');
			const cases = {
				'other audience': token({ aud: 'https://notes.example/other' }),
				'no audience': token({ aud: undefined }),
				'other issuer': token({ iss: 'https://login.example.evil' }),
				expired: token({ iat: now - 2000, exp: now - 600 }),
				'without an end': token({ exp: undefined }),
				'not valid yet': token({ nbf: now + 600 }),
				'no person': token({ sub: undefined }),
				'no client': token({ client_id: undefined }),
				'signed by a stranger': token({}, {}, stranger),
				unsigned,
				'public key as password': `${head}.${createHmac('sha256', pem).update(head).digest('base64url')}`,
				'changed afterwards': `${first}.${encode(claims({ sub: 'bob', client_id: 'c-17' }))}.${last}`,
				garbage: 'abc',
			};
			for (const [name, bad] of Object.entries(cases))
				await refusedAs(await rpc('tools/list', {}, bad), 401, 'invalid_token', name);
		}),
	);
	failure('a token ends when it says', (module) =>
		scene(module, async ({ time, token, rpc }) => {
			const mine = token();
			time.forward(14 * 60_000);
			same((await rpc('ping', {}, mine)).status, 200, 'in time');
			time.forward(3 * 60_000);
			same((await rpc('ping', {}, mine)).status, 401, 'over');
		}),
	);
	failure('a token without the scope answers 403', (module) =>
		scene(module, async ({ token, rpc, refusedAs }) => {
			for (const scope of ['offline_access', 'notes:used', 'xnotes:use', '', undefined]) {
				await refusedAs(await rpc('tools/list', {}, token({ scope })), 403, 'insufficient_scope', `scope ${scope}`);
			}
		}),
	);
	failure('a withdrawn grant ends the token at the next request, on every server', (module) =>
		scene(module, async ({ one, two, token, rpc, tool, refusedAs }) => {
			const mine = token();
			same([(await rpc('ping', {}, mine)).status, (await rpc('ping', {}, mine, two)).status], [200, 200], 'before');
			await one.revoke('ann', CLAUDE);
			for (const server of [one, two]) {
				await refusedAs(await tool('list_notes', {}, mine, server), 401, 'invalid_token', 'afterwards');
				await refusedAs(await rpc('initialize', {}, mine, server), 401, 'invalid_token', 'initialize');
			}
			same((await rpc('ping', {}, token({ client_id: 'c-17' }))).status, 200, 'the other client');
			same((await rpc('ping', {}, token({ sub: 'bob', client_id: 'c-17' }))).status, 200, 'the other person');
		}),
	);
	failure('a reduced grant, a ban and a deleted person end it too', (module) =>
		scene(module, async ({ db, token, rpc, refusedAs }) => {
			const [ann, bob] = [token(), token({ sub: 'bob', client_id: 'c-17' })];
			await db.query(`update authorization_grant set scopes = '{offline_access}' where client_id = $1`, [CLAUDE]);
			await refusedAs(await rpc('ping', {}, ann), 401, 'invalid_token', 'reduced');
			await db.query(`update authorization_grant set scopes = '{notes:use}' where client_id = $1`, [CLAUDE]);
			same((await rpc('ping', {}, ann)).status, 200, 'given again');
			await db.query(`update person set banned = true where id = 'ann'`);
			await refusedAs(await rpc('ping', {}, ann), 401, 'invalid_token', 'banned');
			await db.query(`delete from person where id = 'bob'`);
			await refusedAs(await rpc('ping', {}, bob), 401, 'invalid_token', 'deleted');
		}),
	);
	failure('taking back is all or nothing', (module) =>
		scene(module, async ({ db, one }) => {
			await db.exec(`create function no() returns trigger language plpgsql as $$ begin raise exception 'synthetic'; end $$;
				create trigger stop before delete on refresh_token for each row execute function no();`);
			await one.revoke('ann', CLAUDE).catch(() => {});
			same((await one.connections('ann')).length, 2, 'grant after a failure');
			await db.exec('drop trigger stop on refresh_token');
			await db.exec('create trigger stop before delete on authorization_grant for each row execute function no();');
			await one.revoke('ann', CLAUDE).catch(() => {});
			same((await db.query('select 1 from refresh_token')).rows.length, 3, 'tokens after a failure');
		}),
	);
	failure('when keys or database are out nobody gets in', (module) =>
		scene(module, async ({ db, database, keys, rpc, tool, token, one }) => {
			same((await rpc('ping')).status, 200, 'warm');
			const next = signingKey('k9');
			for (const mode of ['down', 'silent']) {
				keys(mode);
				const fresh = await rpc('ping', {}, token({}, {}, next));
				same([fresh.status, Number(fresh.headers.get('retry-after')) > 0], [503, true], `keys ${mode}`);
				keys('up');
				database(mode);
				const answer = await tool('add_note', { text: 'x' });
				same([answer.status, Number(answer.headers.get('retry-after')) > 0], [503, true], `db ${mode}`);
				same((await rpc('ping')).status, 503, `ping, db ${mode}`);
				same((await one.handle(new Request(METADATA))).status, 200, 'metadata');
				database('up');
			}
			same((await rpc('ping')).status, 200, 'recovered');
			same((await db.query('select 1 from note')).rows.length, 2, 'notes');
		}),
	);
	failure('the allowance belongs to the person, over clients and servers', (module) =>
		scene(module, async ({ time, one, two, tool, token }) => {
			time.set(Date.UTC(2026, 11, 1, 12, 0, 5));
			const ways = [
				[token(), one],
				[token({ client_id: 'c-17' }), two],
			];
			for (let n = 0; n < 30; n++) same((await tool('list_notes', {}, ...ways[n % 2])).status, 200, `call ${n + 1}`);
			for (const way of ways) {
				const answer = await tool('list_notes', {}, ...way);
				const wait = Number(answer.headers.get('retry-after'));
				same([answer.status, wait >= 1 && wait <= 60], [429, true], 'over');
			}
			same((await tool('list_notes', {}, token({ sub: 'bob', client_id: 'c-17' }))).status, 200, 'bob');
			time.forward(61_000);
			same((await tool('list_notes')).status, 200, 'a minute later');
		}),
	);
	failure('calls at the same moment do not get past the allowance', (module) =>
		scene(module, async ({ one, two, tool, token }) => {
			const mine = token();
			const answers = await Promise.all(
				Array.from({ length: 40 }, (_, n) => tool('add_note', { text: `${n}` }, mine, n % 2 ? one : two)),
			);
			same(answers.filter(({ status }) => status === 200).length, 30, 'admitted');
		}),
	);
	failure('a name proves nothing', (module) =>
		scene(module, async ({ db, one }) => {
			const add = (id, name) =>
				db
					.query('insert into client values ($1, $2)', [id, name])
					.then(() => db.query(`insert into authorization_grant values ('bob', $1, '{notes:use}', now())`, [id]));
			await add('claude.ai', 'claude.ai');
			await add('http://plain.example/client.json', 'https://assistant.example');
			await add('https://real.example/a/client.json', `Nice\u202Egnp.exe\u0007\n\u200F\u2066 app${'y'.repeat(300)}`);
			await add('https://assistant.example@evil.example/client.json', 'Assistant');
			const found = Object.fromEntries((await one.connections('bob')).map((entry) => [entry.clientId, entry]));
			same(found['c-17'].verifiedDomain, null, 'self-declared ChatGPT');
			same(
				[found['claude.ai'].verifiedDomain, found['http://plain.example/client.json'].verifiedDomain],
				[null, null],
				'not proven',
			);
			same(found['https://real.example/a/client.json'].verifiedDomain, 'real.example', 'proven');
			expect(
				found['https://assistant.example@evil.example/client.json'].verifiedDomain !== 'assistant.example',
				'user part taken for the domain',
			);
			const { name } = found['https://real.example/a/client.json'];
			expect(!/[\p{Cc}\u200E\u200F\u202A-\u202E\u2066-\u2069\u061C]/u.test(name), 'control characters');
			expect(name.length <= 80 && name.startsWith('Nice'), `name ${name.length}`);
		}),
	);
	failure('no log line, answer or row holds a token', (module) =>
		scene(module, async ({ db, database, keys, lines, token, rpc, tool }) => {
			const all = [
				token(),
				token({ scope: 'x' }),
				token({ aud: 'x' }),
				token({}, {}, signingKey('k5')),
				'not.a.token-8841',
			];
			const answers = [];
			for (const bearer of all)
				answers.push(await rpc('tools/list', {}, bearer), await tool('add_note', { text: 'x' }, bearer));
			keys('down');
			answers.push(await rpc('ping', {}, all[3]));
			keys('up');
			database('down');
			answers.push(await rpc('ping', {}, all[0]));
			database('up');
			const seen = [...lines, await wholeDatabase(db)];
			for (const answer of answers) seen.push(await answer.text(), JSON.stringify([...answer.headers]));
			for (const bearer of all) {
				const signature = bearer.split('.').at(-1);
				expect(!seen.some((part) => part.includes(bearer) || part.includes(signature)), 'token found');
			}
		}),
	);
});
