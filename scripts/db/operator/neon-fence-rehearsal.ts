/**
 * neon-fence-rehearsal — the operator's rehearsal of the Stage 8 database release mechanics on a
 * NEW DISPOSABLE Neon branch, through every real connection path. Runs only from a machine that
 * can reach Neon (the cloud sandbox cannot); credentials come from the local environment and
 * are never printed, logged or written to a file.
 *
 *   NEON_API_KEY=… bun run scripts/db/operator/neon-fence-rehearsal.ts \
 *     --project=<project id> --production-branch=<production branch id> [--keep]
 *
 * What it does, in order (each step prints `ok`/`FAIL` lines; nothing secret is printed):
 *   0. identity   the project and its production branch are the ones named; the new branch is
 *                 created FROM production, is not the default, and its endpoint belongs to it.
 *                 Refuses on any ambiguity, before any mutation. Production is never connected to.
 *   1. owner      resets the NEW branch's owner password (branch-scoped), adds a guard marker.
 *   2. migrate    Variant B (M1–M5, M7–M10; M6 held back) with every preflight and verify.
 *   3. runtime    creates the runtime role (password via \\getenv), grants the manifest, verifies.
 *   4. paths      as the runtime role, through: direct TCP, pooled TCP (PgBouncer), the app's
 *                 `@neondatabase/serverless` Pool (HTTP fetch for single queries, as the app
 *                 configures it, and a WebSocket client for transactions), on the direct and
 *                 the pooled host: application writes, the proposal lifecycle, a kNN read.
 *   5. fence      sessions opened BEFORE the fence on every path (one with an uncommitted
 *                 write), the privilege fence opened, then: in-flight work did not commit;
 *                 old and new sessions on every path are refused even after overriding the
 *                 read-only default; reads still work; the runner (owner) writes; the drain
 *                 answers; the close restores exactly the manifest and every path writes again.
 *   6. rotation   owner sessions opened on every path, the owner password reset through the
 *                 Neon API, then: whether those sessions survived; the OLD password refused on
 *                 the direct and the pooled host and over HTTP; owner-sessions.terminate.sql
 *                 ends what survived; the NEW password works direct and pooled.
 *   6a. restart   with the old owner clients still open (and a runtime-role control client), the
 *                 fence opened, the DISPOSABLE endpoint restarted (identity re-checked first), then
 *                 through the SAME old handles: no owner write, reconnects with the retired
 *                 password refused; new direct, pooled, HTTP and WebSocket connections with it
 *                 refused; the new owner password, data, grants, fence state and the runtime role
 *                 intact; the close restores exactly the manifest.
 *   7. cleanup    deletes exactly the branch it created (id re-checked), unless --keep.
 * Before every control-plane mutation the branch and endpoint identity is re-checked.
 * Exit 0 only when every check passed.
 */
import { spawnSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { resolve } from 'node:path';
import { neonConfig, Pool } from '@neondatabase/serverless';
import { SQL } from 'bun';

/**
 * A terminated session is the point of the fence and rotation checks: a pg-compatible client
 * emits 'error' when its backend ends, and an unhandled 'error' event would end this process.
 * The pool listens for 'error' only (any other listener, e.g. 'connect', makes the driver send
 * `pool.query` over WebSocket instead of HTTP), and every checked-out client listens itself.
 */
function serverlessPool(connectionString: string) {
	const pool = new Pool({ connectionString });
	pool.on('error', () => {});
	const connect = pool.connect.bind(pool) as () => Promise<import('@neondatabase/serverless').PoolClient>;
	Object.assign(pool, {
		connect: async () => {
			const client = await connect();
			client.on('error', () => {});
			return client;
		},
	});
	return pool;
}

/** Counts the driver's HTTP calls (`https://<host>/sql`), so an "HTTP" check proves its transport. */
let httpCalls = 0;
const realFetch = globalThis.fetch;
globalThis.fetch = Object.assign((input: Parameters<typeof fetch>[0], init?: Parameters<typeof fetch>[1]) => {
	if (/\/sql\b/.test(String(input instanceof Request ? input.url : input))) httpCalls++;
	return realFetch(input, init);
}, realFetch);

const args = new Map(
	process.argv.slice(2).map((a) => {
		const [k, v] = a.replace(/^--/, '').split('=');
		return [k, v ?? 'true'] as const;
	}),
);
const API_KEY = process.env.NEON_API_KEY;
const PROJECT = args.get('project');
const PRODUCTION = args.get('production-branch');
if (!API_KEY || !PROJECT || !PRODUCTION) {
	console.error(
		'usage: NEON_API_KEY=… bun run …/neon-fence-rehearsal.ts --project=<id> --production-branch=<id> [--keep]',
	);
	process.exit(2);
}
const ROOT = resolve(import.meta.dir, '../../..');
const DIR = resolve(ROOT, 'scripts/db/changes/poe-stage-8');
const RUNTIME_ROLE = 'v10r_app_poe_20261201';
const OWNER_ROLE = 'neondb_owner';
const DATABASE = 'neondb';

let failures = 0;
function check(section: string, name: string, observed: unknown, expected: unknown) {
	const ok = JSON.stringify(observed) === JSON.stringify(expected);
	if (!ok) failures++;
	console.log(
		`${ok ? '  ok  ' : '  FAIL'} [${section}] ${name} = ${JSON.stringify(observed)}${ok ? '' : ` (expected ${JSON.stringify(expected)})`}`,
	);
	return ok;
}
const note = (section: string, text: string) => console.log(`  note [${section}] ${text}`);

// ── Neon API (the key is sent only as a header; responses are never printed) ──
async function api<T>(method: string, path: string, body?: unknown): Promise<T> {
	const res = await fetch(`https://console.neon.tech/api/v2${path}`, {
		method,
		headers: { Authorization: `Bearer ${API_KEY}`, Accept: 'application/json', 'Content-Type': 'application/json' },
		body: body ? JSON.stringify(body) : undefined,
	});
	if (!res.ok) throw new Error(`Neon API ${method} ${path.replace(/\/[a-z]+-[a-z0-9-]+/g, '/…')}: HTTP ${res.status}`);
	return (await res.json()) as T;
}
interface Operation {
	id: string;
	status: string;
}
async function settle(operations: Operation[] = []) {
	for (const op of operations) {
		for (let i = 0; i < 120; i++) {
			const { operation } = await api<{ operation: Operation }>('GET', `/projects/${PROJECT}/operations/${op.id}`);
			if (operation.status === 'finished') break;
			if (['failed', 'error', 'cancelled'].includes(operation.status))
				throw new Error(`Neon operation ${operation.status}`);
			await Bun.sleep(1000);
		}
	}
}

// ── connections ──
const directHost = (ep: string) => ep;
const pooledHost = (ep: string) => ep.replace(/^([^.]+)/, '$1-pooler');
const url = (user: string, password: string, host: string) =>
	`postgresql://${encodeURIComponent(user)}:${encodeURIComponent(password)}@${host}/${DATABASE}?sslmode=require`;
const tcp = (u: string) => new SQL({ url: u, max: 1, prepare: false, idleTimeout: 0, tls: true });
neonConfig.poolQueryViaFetch = true; // as src/lib/server/db/index.ts

type Outcome = 'written' | 'denied' | 'read-only' | 'auth-failed' | 'terminated' | `error:${string}`;
function outcome(e: unknown): Outcome {
	const err = e as { errno?: string; code?: string; message?: string };
	const state = err?.errno ?? err?.code ?? '';
	const msg = String(err?.message ?? e);
	if (state === '42501' || /permission denied/.test(msg)) return 'denied';
	if (state === '25006' || /read-only transaction/.test(msg)) return 'read-only';
	if (state === '28P01' || /password authentication failed|SASL|authentication/i.test(msg)) return 'auth-failed';
	if (
		state === '57P01' ||
		/terminat|connection (closed|ended)|Connection terminated|socket|closed|not queryable/i.test(msg)
	)
		return 'terminated';
	return `error:${state || msg.slice(0, 80)}`;
}
/** `attempt`, and the call must have gone over the driver's HTTP transport. */
async function overHttp(run: () => Promise<unknown>): Promise<Outcome> {
	const before = httpCalls;
	const result = await attempt(run);
	return httpCalls > before ? result : 'error:not sent over HTTP';
}
async function attempt(run: () => Promise<unknown>): Promise<Outcome> {
	try {
		await run();
		return 'written';
	} catch (e) {
		return outcome(e);
	}
}

function psql(
	file: string,
	password: string,
	host: string,
	vars: Record<string, string> = {},
	env: Record<string, string> = {},
) {
	const result = spawnSync(
		'psql',
		[
			'-X',
			'-q',
			'-At',
			'-v',
			'ON_ERROR_STOP=1',
			...Object.entries(vars).flatMap(([k, v]) => ['-v', `${k}=${v}`]),
			'-f',
			file,
		],
		{
			encoding: 'utf8',
			env: {
				...process.env,
				...env,
				PGHOST: host,
				PGUSER: OWNER_ROLE,
				PGPASSWORD: password,
				PGDATABASE: DATABASE,
				PGSSLMODE: 'require',
			},
		},
	);
	return { status: result.status ?? 1, out: `${result.stdout}${result.stderr}` };
}
/** The ERROR/FATAL lines of a psql run (server messages and the script's own RAISE; psql never echoes a password). */
const psqlErrors = (out: string) =>
	out
		.split('\n')
		.filter((l) => /\b(ERROR|FATAL)\b/.test(l))
		.slice(0, 5)
		.map((l) => `       ${l.trim()}`)
		.join('\n');
function psqlCommand(sql: string, password: string, host: string, user = OWNER_ROLE, options = '') {
	const result = spawnSync('psql', ['-X', '-q', '-At', '-v', 'ON_ERROR_STOP=1', '-c', sql], {
		encoding: 'utf8',
		env: {
			...process.env,
			PGHOST: host,
			PGUSER: user,
			PGPASSWORD: password,
			PGDATABASE: DATABASE,
			PGSSLMODE: 'require',
			PGOPTIONS: options,
		},
	});
	return { status: result.status ?? 1, out: `${result.stdout}${result.stderr}`.trim() };
}

let branchId: string | undefined;
try {
	// ── 0. identity ──
	const { project } = await api<{ project: { id: string; name: string; pg_version: number } }>(
		'GET',
		`/projects/${PROJECT}`,
	);
	check('identity', 'project id', project.id, PROJECT);
	const { branches } = await api<{ branches: { id: string; name: string; default: boolean; parent_id?: string }[] }>(
		'GET',
		`/projects/${PROJECT}/branches`,
	);
	const production = branches.find((b) => b.id === PRODUCTION);
	if (!check('identity', 'production branch exists and is the default', !!production?.default, true)) {
		throw new Error('the named production branch is not the project default: refusing');
	}
	note('identity', `PostgreSQL ${project.pg_version}; ${branches.length} branch(es) before`);
	const name = `poe-operator-${new Date().toISOString().slice(0, 16).replace(/[-:T]/g, '')}`;
	const created = await api<{
		branch: { id: string; parent_id: string; default: boolean; name: string };
		endpoints: { id: string; host: string; branch_id: string; type: string }[];
		operations: Operation[];
	}>('POST', `/projects/${PROJECT}/branches`, {
		branch: { parent_id: PRODUCTION, name },
		endpoints: [{ type: 'read_write' }],
	});
	branchId = created.branch.id;
	await settle(created.operations);
	const endpoint = created.endpoints[0];
	check('identity', 'new branch parent is production', created.branch.parent_id, PRODUCTION);
	check('identity', 'new branch is not the default', created.branch.default, false);
	check('identity', 'new branch is not production', branchId !== PRODUCTION, true);
	const { endpoint: ep } = await api<{ endpoint: { branch_id: string; host: string } }>(
		'GET',
		`/projects/${PROJECT}/endpoints/${endpoint.id}`,
	);
	if (!check('identity', 'endpoint belongs to the new branch', ep.branch_id, branchId) || ep.host !== endpoint.host) {
		throw new Error('endpoint identity is ambiguous: refusing before any mutation');
	}
	note('identity', `branch ${branchId}, endpoint ${endpoint.id}`);
	const DIRECT = directHost(endpoint.host);
	const POOLED = pooledHost(endpoint.host);
	const productionEndpoints = (
		await api<{ endpoints: { id: string }[] }>('GET', `/projects/${PROJECT}/branches/${PRODUCTION}/endpoints`)
	).endpoints.map((e) => e.id);
	/** Re-proves, before every control-plane mutation, that the target is this run's disposable branch and endpoint. */
	const assertDisposable = async (mutation: string) => {
		const { branch: b } = await api<{ branch: { id: string; name: string; parent_id: string; default: boolean } }>(
			'GET',
			`/projects/${PROJECT}/branches/${branchId}`,
		);
		const { endpoint: e } = await api<{ endpoint: { id: string; branch_id: string } }>(
			'GET',
			`/projects/${PROJECT}/endpoints/${endpoint.id}`,
		);
		const ok =
			b.id === branchId &&
			b.id !== PRODUCTION &&
			!b.default &&
			b.parent_id === PRODUCTION &&
			b.name === name &&
			e.branch_id === branchId &&
			!productionEndpoints.includes(e.id);
		check('identity', `${mutation}: target is the disposable branch and endpoint`, ok, true);
		if (!ok) throw new Error(`identity re-check failed before ${mutation}: refusing`);
	};

	// ── 1. owner credential (branch-scoped) and guard ──
	await assertDisposable('owner password reset');
	const reset = await api<{ role: { password: string }; operations: Operation[] }>(
		'POST',
		`/projects/${PROJECT}/branches/${branchId}/roles/${OWNER_ROLE}/reset_password`,
	);
	await settle(reset.operations);
	let ownerPassword = reset.role.password;
	const guard = psqlCommand('CREATE TABLE public.__poe_operator_marker (); SELECT 1', ownerPassword, DIRECT);
	check('owner', 'guard marker on the new branch', guard.out, '1');

	// ── 2. Variant B ──
	const sequence = spawnSync('bash', [resolve(DIR, 'sequence.sh'), '--defer', 'M6'], { encoding: 'utf8' })
		.stdout.split('\n')
		.filter(Boolean);
	for (const file of sequence) {
		const base = file.replace(/\.sql$/, '');
		const started = performance.now();
		if (await Bun.file(`${base}.preflight.sql`).exists()) {
			const pre = psql(
				`${base}.preflight.sql`,
				ownerPassword,
				DIRECT,
				{},
				{ PGOPTIONS: '-c default_transaction_read_only=on' },
			);
			check('migrate', `${base.split('/').pop()} preflight`, pre.status, 0);
		}
		const run = psql(file, ownerPassword, DIRECT);
		check('migrate', `${base.split('/').pop()} applied`, run.status, 0);
		if (await Bun.file(`${base}.verify.sql`).exists()) {
			const verify = psql(`${base}.verify.sql`, ownerPassword, DIRECT);
			// Each line is `check|value[|expected]`; expected defaults to 0 (rehearse-changes.sh).
			const off = verify.out
				.split('\n')
				.filter((l) => l.includes('|'))
				.filter((l) => {
					const [, value, expected = '0'] = l.split('|');
					return value !== expected;
				});
			check(
				'migrate',
				`${base.split('/').pop()} verify (checks off target)`,
				verify.status === 0 ? off.length : 'error',
				0,
			);
		}
		note('migrate', `${base.split('/').pop()} ${Math.round(performance.now() - started)} ms`);
	}

	// ── 3. runtime role ──
	const runtimePassword = randomBytes(24).toString('hex');
	const create = psql(
		resolve(DIR, 'runtime-role.create.sql'),
		ownerPassword,
		DIRECT,
		{},
		{
			V10R_RUNTIME_PASSWORD: runtimePassword,
		},
	);
	if (!check('runtime', 'created', create.status, 0)) console.log(psqlErrors(create.out));
	const grant = psql(resolve(DIR, 'runtime-role.grant.sql'), ownerPassword, DIRECT);
	if (!check('runtime', 'manifest granted', grant.status, 0)) console.log(psqlErrors(grant.out));
	const verify = psql(resolve(DIR, 'runtime-role.verify.sql'), ownerPassword, DIRECT, { expect: 'granted' });
	check('runtime', 'verify granted', verify.out.split('\n').includes('granted|0'), true);
	if (!verify.out.includes('granted|0'))
		console.log(
			verify.out
				.split('\n')
				.filter((l) => l.includes('|') && !l.startsWith('granted'))
				.slice(0, 20)
				.join('\n'),
		);

	// ── 4. application paths ──
	const runtimeUrl = (host: string) => url(RUNTIME_ROLE, runtimePassword, host);
	const paths = {
		'direct tcp': () => tcp(runtimeUrl(DIRECT)),
		'pooled tcp': () => tcp(runtimeUrl(POOLED)),
	};
	const serverless = {
		'serverless pooled host': () => serverlessPool(runtimeUrl(POOLED)),
		'serverless direct host': () => serverlessPool(runtimeUrl(DIRECT)),
	};
	const claim = (slug: string) =>
		`INSERT INTO jobs.job_claim (job_slug, claim_token, lease_until) VALUES ('${slug}', 'a', now() + interval '1 minute') ON CONFLICT (job_slug) DO UPDATE SET claim_token = 'b'`;
	for (const [label, open] of Object.entries(paths)) {
		const db = open();
		check('paths', `${label}: role`, (await db.unsafe('SELECT current_user AS u'))[0].u, RUNTIME_ROLE);
		check(
			'paths',
			`${label}: hnsw.iterative_scan`,
			(await db.unsafe('SHOW hnsw.iterative_scan'))[0]['hnsw.iterative_scan'],
			'relaxed_order',
		);
		check('paths', `${label}: write`, await attempt(() => db.unsafe(claim(`op-${label}`))), 'written');
		check(
			'paths',
			`${label}: audit update refused`,
			await attempt(() => db.unsafe('UPDATE admin.audit_log SET action = action WHERE false')),
			'denied',
		);
		await db.close();
	}
	for (const [label, open] of Object.entries(serverless)) {
		const pool = open();
		check(
			'paths',
			`${label}: HTTP single query role`,
			await (async () => {
				const before = httpCalls;
				const u = (await pool.query('SELECT current_user AS u')).rows[0].u;
				return httpCalls > before ? u : 'not sent over HTTP';
			})(),
			RUNTIME_ROLE,
		);
		check('paths', `${label}: HTTP write`, await overHttp(() => pool.query(claim(`op-${label}`))), 'written');
		const client = await pool.connect();
		const lifecycle = await attempt(async () => {
			const id = `op-${label.replace(/\W/g, '')}`;
			await client.query('BEGIN');
			await client.query(`INSERT INTO auth."user" (id, name, email) VALUES ('${id}', 'op', '${id}@rehearsal.invalid')`);
			await client.query(
				`INSERT INTO auth.session (id, expires_at, token, user_id) VALUES ('${id}', now() + interval '1 day', '${id}', '${id}')`,
			);
			await client.query(
				`UPDATE auth.session SET expires_at = now() + interval '2 days', updated_at = now() WHERE id = '${id}'`,
			);
			await client.query(`INSERT INTO ai.conversation (id, user_id) VALUES ('${id}', '${id}')`);
			await client.query(
				`INSERT INTO ai.message (id, conversation_id, role, content) VALUES ('${id}', '${id}', 'user', 'synthetic')`,
			);
			await client.query(
				`INSERT INTO ai.agent_proposal (id, conversation_id, message_id, user_id, payload, expires_at) VALUES ('${id}', '${id}', '${id}', '${id}', '{}', now() + interval '1 hour')`,
			);
			await client.query(
				`UPDATE ai.agent_proposal SET status = 'approved', approved_at = now(), approved_by = '${id}' WHERE id = '${id}'`,
			);
			await client.query(`UPDATE ai.agent_proposal SET status = 'executing' WHERE id = '${id}'`);
			await client.query(`UPDATE ai.agent_proposal SET status = 'executed', executed_at = now() WHERE id = '${id}'`);
			await client.query('ROLLBACK');
		});
		if (lifecycle !== 'written') await client.query('ROLLBACK').catch(() => {});
		check(
			'paths',
			`${label}: WebSocket transaction, proposal lifecycle (the earlier FK observation)`,
			lifecycle,
			'written',
		);
		const knn = await client.query(
			`EXPLAIN (COSTS OFF) SELECT id FROM retrieval.chunk WHERE embedding IS NOT NULL ORDER BY embedding <=> (SELECT embedding FROM retrieval.chunk WHERE embedding IS NOT NULL LIMIT 1) LIMIT 5`,
		);
		check(
			'paths',
			`${label}: kNN uses the HNSW index`,
			knn.rows.some((r) => String(r['QUERY PLAN']).includes('hnsw')),
			true,
		);
		client.release();
		await pool.end();
	}

	// ── 5. privilege fence through every path ──
	const before = {
		direct: tcp(runtimeUrl(DIRECT)),
		pooled: tcp(runtimeUrl(POOLED)),
		ws: serverlessPool(runtimeUrl(POOLED)),
	};
	const inflight = await before.direct.reserve();
	await inflight.unsafe('BEGIN');
	await inflight.unsafe(claim('op-inflight'));
	await before.pooled.unsafe('SELECT 1');
	const wsClient = await before.ws.connect();
	await wsClient.query('SELECT 1');
	const opened = psql(resolve(DIR, 'privilege-fence.open.sql'), ownerPassword, DIRECT);
	check('fence', 'open (verified fenced)', opened.out.split('\n').includes('fenced|0'), true);
	check(
		'fence',
		'in-flight direct transaction cannot commit',
		await attempt(() => inflight.unsafe('COMMIT')),
		'terminated',
	);
	inflight.release();
	const override = (slug: string) => `SET default_transaction_read_only = off; ${claim(slug)}`;
	check(
		'fence',
		'pooled session from before: override + write',
		await attempt(() => before.pooled.unsafe(override('op-pre-pooled'))),
		'denied',
	);
	check(
		'fence',
		'WebSocket session from before: override + write',
		await attempt(() => wsClient.query(override('op-pre-ws'))),
		'denied',
	);
	for (const [label, open] of Object.entries(paths)) {
		const db = open();
		check(
			'fence',
			`${label}, new session: override + write`,
			await attempt(() => db.unsafe(override(`op-new-${label}`))),
			'denied',
		);
		check(
			'fence',
			`${label}, new session: BEGIN READ WRITE + write`,
			await (async () => {
				// one reserved connection, rolled back after the refusal, so the pool never hands
				// an aborted transaction to the next check
				const conn = await db.reserve();
				const result = await attempt(() => conn.unsafe(`BEGIN READ WRITE; ${claim('op-rw')}; COMMIT`));
				await conn.unsafe('ROLLBACK').catch(() => {});
				conn.release();
				return result;
			})(),
			'denied',
		);
		check(
			'fence',
			`${label}, new session: reads`,
			(await db.unsafe('SELECT count(*) >= 0 AS ok FROM retrieval.document'))[0].ok,
			true,
		);
		await db.close();
	}
	for (const [label, open] of Object.entries(serverless)) {
		const pool = open();
		check('fence', `${label}, HTTP: write`, await overHttp(() => pool.query(claim(`op-http-${label}`))), 'denied');
		const client = await pool.connect();
		check(
			'fence',
			`${label}, WebSocket: override + write`,
			await attempt(() => client.query(override(`op-ws-${label}`))),
			'denied',
		);
		client.release();
		await pool.end();
	}
	check(
		'fence',
		'runner (owner) writes',
		psqlCommand(
			`${claim('op-runner')}; DELETE FROM jobs.job_claim WHERE job_slug = 'op-runner'; SELECT 1`,
			ownerPassword,
			DIRECT,
		).out,
		'1',
	);
	const drain = psql(
		resolve(DIR, 'privilege-fence.drain.sql'),
		ownerPassword,
		DIRECT,
		{},
		{ PGOPTIONS: '-c default_transaction_read_only=on' },
	);
	check('fence', 'drain answers every count', drain.out.split('\n').filter((l) => /^[a-z_]+\|\d+$/.test(l)).length, 6);
	const closed = psql(resolve(DIR, 'privilege-fence.close.sql'), ownerPassword, DIRECT);
	check('fence', 'close (verified granted: exactly the manifest)', closed.out.split('\n').includes('granted|0'), true);
	check(
		'fence',
		'pooled session from during the fence writes after the close',
		await attempt(() => before.pooled.unsafe(claim('op-after-pooled'))),
		'written',
	);
	check(
		'fence',
		'WebSocket session from during the fence writes after the close',
		await attempt(() => wsClient.query(claim('op-after-ws'))),
		'written',
	);
	wsClient.release();
	await before.ws.end().catch(() => {});
	await before.pooled.close().catch(() => {});
	await before.direct.close().catch(() => {});
	check(
		'fence',
		'nothing in flight committed',
		psqlCommand(
			"SELECT count(*) FROM jobs.job_claim WHERE job_slug IN ('op-inflight', 'op-pre-pooled', 'op-pre-ws')",
			ownerPassword,
			DIRECT,
		).out,
		'0',
	);

	// ── 6. owner credential rotation ──
	const oldPassword = ownerPassword;
	const ownerBefore = {
		direct: tcp(url(OWNER_ROLE, oldPassword, DIRECT)),
		pooled: tcp(url(OWNER_ROLE, oldPassword, POOLED)),
		ws: serverlessPool(url(OWNER_ROLE, oldPassword, POOLED)),
	};
	await ownerBefore.direct.unsafe('SELECT 1');
	await ownerBefore.pooled.unsafe('SELECT 1');
	const ownerWs = await ownerBefore.ws.connect();
	await ownerWs.query('SELECT 1');
	const runtimeControl = tcp(runtimeUrl(POOLED)); // a restricted client kept open across rotation and restart
	await runtimeControl.unsafe('SELECT 1');
	await assertDisposable('owner password rotation');
	const rotated = await api<{ role: { password: string }; operations: Operation[] }>(
		'POST',
		`/projects/${PROJECT}/branches/${branchId}/roles/${OWNER_ROLE}/reset_password`,
	);
	await settle(rotated.operations);
	ownerPassword = rotated.role.password;
	const rotatedAt = psqlCommand('SELECT clock_timestamp()', ownerPassword, DIRECT).out;
	await Bun.sleep(3000);
	const alive = async (run: () => Promise<unknown>) => ((await attempt(run)) === 'written' ? 'alive' : 'ended');
	note(
		'rotation',
		`existing direct session after rotation: ${await alive(() => ownerBefore.direct.unsafe('SELECT 1'))}`,
	);
	note(
		'rotation',
		`existing pooled session after rotation: ${await alive(() => ownerBefore.pooled.unsafe('SELECT 1'))}`,
	);
	note('rotation', `existing WebSocket session after rotation: ${await alive(() => ownerWs.query('SELECT 1'))}`);
	check(
		'rotation',
		'old password, direct',
		await attempt(async () => {
			const d = tcp(url(OWNER_ROLE, oldPassword, DIRECT));
			try {
				await d.unsafe('SELECT 1');
			} finally {
				await d.close().catch(() => {});
			}
		}),
		'auth-failed',
	);
	check(
		'rotation',
		'old password, pooled',
		await attempt(async () => {
			const d = tcp(url(OWNER_ROLE, oldPassword, POOLED));
			try {
				await d.unsafe('SELECT 1');
			} finally {
				await d.close().catch(() => {});
			}
		}),
		'auth-failed',
	);
	check(
		'rotation',
		'old password, HTTP (serverless)',
		await overHttp(async () => {
			const p = serverlessPool(url(OWNER_ROLE, oldPassword, POOLED));
			try {
				await p.query('SELECT 1');
			} finally {
				await p.end().catch(() => {});
			}
		}),
		'auth-failed',
	);
	const ended = psql(resolve(DIR, 'owner-sessions.terminate.sql'), ownerPassword, DIRECT, { rotated_at: rotatedAt });
	check(
		'rotation',
		'owner-sessions.terminate: none from before the rotation',
		ended.out.includes('owner sessions from before the rotation: 0'),
		true,
	);
	check('rotation', 'old direct session ended', await alive(() => ownerBefore.direct.unsafe('SELECT 1')), 'ended');
	note(
		'rotation',
		`old WebSocket client (pooled host) after termination: ${await alive(() => ownerWs.query('SELECT 1'))} (as the pooled TCP client below)`,
	);
	note(
		'rotation',
		`old pooled client after termination: ${await alive(() => ownerBefore.pooled.unsafe('SELECT 1'))} (a pooler may re-establish its server side; the client stays authenticated to the pooler)`,
	);
	const ownerBackends = () =>
		psqlCommand(
			`SELECT count(*) FROM pg_stat_activity WHERE usename = '${OWNER_ROLE}' AND backend_type = 'client backend' AND pid <> pg_backend_pid() AND backend_start < '${rotatedAt}'::timestamptz`,
			ownerPassword,
			DIRECT,
		).out;
	note('rotation', `owner backends from before the rotation, after termination: ${ownerBackends()} (server side)`);
	const pooledWrite = await attempt(() => ownerBefore.pooled.unsafe(claim('op-old-pooled-write')));
	const wsWrite = await attempt(() => ownerWs.query(claim('op-old-ws-write')));
	note('rotation', `old pooled TCP client, owner write after termination: ${pooledWrite} (client side)`);
	note('rotation', `old pooled WebSocket client, owner write after termination: ${wsWrite} (client side)`);

	// ── 6a. endpoint restart (disposable endpoint only) ──
	const marker = psqlCommand(
		"SELECT count(*) FROM jobs.job_claim WHERE job_slug LIKE 'op-%'",
		ownerPassword,
		DIRECT,
	).out;
	const fenceOpen = psql(resolve(DIR, 'privilege-fence.open.sql'), ownerPassword, DIRECT);
	check('restart', 'fence opened before the restart', fenceOpen.out.split('\n').includes('fenced|0'), true);
	await assertDisposable('endpoint restart');
	const restarted = await api<{ operations: Operation[] }>(
		'POST',
		`/projects/${PROJECT}/endpoints/${endpoint.id}/restart`,
	);
	await settle(restarted.operations);
	for (let i = 0; i < 60 && psqlCommand('SELECT 1', ownerPassword, DIRECT).out !== '1'; i++) await Bun.sleep(1000);
	note('restart', 'restart operation finished; the endpoint answers the NEW owner password directly');
	await Bun.sleep(2000);
	// the SAME client handles established before the rotation (no new client substituted). A handle
	// may fail its first statement as `terminated` and then reconnect on its own with the retired
	// password; both attempts must be refused, the second (reconnect) by authentication or closure.
	const refused = (o: Outcome) => o === 'terminated' || o === 'auth-failed';
	const sameHandle = async (label: string, run: (slug: string) => Promise<unknown>) => {
		const first = await attempt(() => run(`op-r-${label}-1`));
		const second = await attempt(() => run(`op-r-${label}-2`));
		check('restart', `same old ${label} handle: owner write refused (${first})`, refused(first), true);
		check(
			'restart',
			`same old ${label} handle: reconnect with the retired password refused (${second})`,
			refused(second),
			true,
		);
	};
	await sameHandle('pooled-tcp', (slug) => ownerBefore.pooled.unsafe(claim(slug)));
	await sameHandle('direct-tcp', (slug) => ownerBefore.direct.unsafe(claim(slug)));
	await sameHandle('websocket-client', (slug) => ownerWs.query(claim(slug)));
	ownerWs.release(true as never);
	check(
		'restart',
		'same old serverless pool: WebSocket reconnect with the retired password',
		await attempt(async () => {
			const c = await ownerBefore.ws.connect();
			try {
				await c.query(claim('op-r-ws2'));
			} finally {
				c.release();
			}
		}),
		'auth-failed',
	);
	check(
		'restart',
		'same old serverless pool: HTTP query with the retired password',
		await overHttp(() => ownerBefore.ws.query(claim('op-r-http'))),
		'auth-failed',
	);
	// new connections with the retired password
	const retired = (host: string) => url(OWNER_ROLE, oldPassword, host);
	for (const [label, host] of [
		['direct', DIRECT],
		['pooled', POOLED],
	] as const) {
		check(
			'restart',
			`new ${label} TCP, retired password: owner write`,
			await attempt(async () => {
				const d = tcp(retired(host));
				try {
					await d.unsafe(claim(`op-n-${label}`));
				} finally {
					await d.close().catch(() => {});
				}
			}),
			'auth-failed',
		);
		check(
			'restart',
			`new ${label} host serverless HTTP, retired password: owner write`,
			await overHttp(async () => {
				const p = serverlessPool(retired(host));
				try {
					await p.query(claim(`op-nh-${label}`));
				} finally {
					await p.end().catch(() => {});
				}
			}),
			'auth-failed',
		);
		check(
			'restart',
			`new ${label} host serverless WebSocket, retired password: owner write`,
			await attempt(async () => {
				const p = serverlessPool(retired(host));
				try {
					const c = await p.connect();
					try {
						await c.query(claim(`op-nw-${label}`));
					} finally {
						c.release();
					}
				} finally {
					await p.end().catch(() => {});
				}
			}),
			'auth-failed',
		);
	}
	check(
		'restart',
		'no owner write through any retired path landed',
		psqlCommand(
			"SELECT count(*) FROM jobs.job_claim WHERE job_slug LIKE 'op-r-%' OR job_slug LIKE 'op-n%'",
			ownerPassword,
			DIRECT,
		).out,
		'0',
	);
	note(
		'restart',
		`owner writes after termination and before the restart (for the record): ${psqlCommand("SELECT count(*) FROM jobs.job_claim WHERE job_slug IN ('op-old-pooled-write', 'op-old-ws-write')", ownerPassword, DIRECT).out}`,
	);
	// administrative recovery access, state, grants, fence
	check('restart', 'new owner password, direct', psqlCommand('SELECT 1', ownerPassword, DIRECT).out, '1');
	check('restart', 'new owner password, pooled', psqlCommand('SELECT 1', ownerPassword, POOLED).out, '1');
	check(
		'restart',
		'database state preserved (rows written before the restart)',
		psqlCommand(
			"SELECT count(*) FROM jobs.job_claim WHERE job_slug LIKE 'op-%' AND job_slug NOT LIKE 'op-r-%' AND job_slug NOT LIKE 'op-n%'",
			ownerPassword,
			DIRECT,
		).out,
		marker,
	);
	const fencedAfter = psql(resolve(DIR, 'runtime-role.verify.sql'), ownerPassword, DIRECT, { expect: 'fenced' });
	check(
		'restart',
		'fence state preserved (runtime role still fenced, 0 differences)',
		fencedAfter.out.split('\n').includes('fenced|0'),
		true,
	);
	check(
		'restart',
		'same runtime control handle: reads while fenced',
		await attempt(() => runtimeControl.unsafe('SELECT count(*) FROM retrieval.document')).then((o) =>
			o === 'terminated' ? attempt(() => runtimeControl.unsafe('SELECT count(*) FROM retrieval.document')) : o,
		),
		'written',
	);
	check(
		'restart',
		'same runtime control handle: write refused while fenced',
		await attempt(() => runtimeControl.unsafe(claim('op-rt-fenced'))),
		'denied',
	);
	const closedAgain = psql(resolve(DIR, 'privilege-fence.close.sql'), ownerPassword, DIRECT);
	check('restart', 'close restores exactly the manifest', closedAgain.out.split('\n').includes('granted|0'), true);
	check(
		'restart',
		'same runtime control handle: writes after the close',
		await attempt(() => runtimeControl.unsafe(claim('op-rt-after'))),
		'written',
	);
	check(
		'restart',
		'runtime role: hnsw.iterative_scan kept',
		(await runtimeControl.unsafe('SHOW hnsw.iterative_scan'))[0]['hnsw.iterative_scan'],
		'relaxed_order',
	);
	check(
		'restart',
		'new runtime session, direct: write',
		psqlCommand(claim('op-final'), runtimePassword, DIRECT, RUNTIME_ROLE).status,
		0,
	);
	await Promise.allSettled([
		ownerBefore.direct.close(),
		ownerBefore.pooled.close(),
		ownerBefore.ws.end(),
		runtimeControl.close(),
	]);
} catch (e) {
	failures++;
	console.log(`  FAIL [run] stopped: ${(e as Error).message}`);
} finally {
	if (branchId && args.get('keep') !== 'true') {
		if (branchId === PRODUCTION) {
			console.log('  FAIL [cleanup] refusing to delete: the id is the production branch');
			failures++;
		} else {
			const { branch } = await api<{ branch: { id: string; name: string; parent_id: string } }>(
				'GET',
				`/projects/${PROJECT}/branches/${branchId}`,
			);
			if (branch.name.startsWith('poe-operator-') && branch.parent_id === PRODUCTION) {
				const deleted = await api<{ operations: Operation[] }>('DELETE', `/projects/${PROJECT}/branches/${branchId}`);
				await settle(deleted.operations).catch(() => {});
				const { branches } = await api<{ branches: { id: string }[] }>('GET', `/projects/${PROJECT}/branches`);
				check(
					'cleanup',
					'disposable branch still listed',
					branches.some((b) => b.id === branchId),
					false,
				);
				check(
					'cleanup',
					'production branch still present',
					branches.some((b) => b.id === PRODUCTION),
					true,
				);
				note('cleanup', `${branches.length} branch(es) after`);
			} else {
				console.log('  FAIL [cleanup] the branch is not the one this run created: left for the operator');
				failures++;
			}
		}
	}
}
console.log(failures === 0 ? '== operator rehearsal passed' : `== operator rehearsal: ${failures} failure(s)`);
process.exit(failures === 0 ? 0 : 1);
