/**
 * production-window — the Stage 8 production maintenance window, runbook phase 4 steps 2–12
 * (`--part=open`) and step 14 with its compatibility checks (`--part=close`), as authorized by
 * ApeDevil in "POE — Production Step 1 Acceptance and Release Authorization" (2026-12-01).
 * Runs on the operator machine. Every credential stays in this process, in Neon's control plane
 * or in Vercel: nothing secret is printed, logged or written to a file.
 *
 *   bash scripts/db/operator/final-verification.sh --window [--from=<stage>]
 *   bash scripts/db/operator/final-verification.sh --window-close --ship=<main commit>
 *
 * --part=open, in order; each stage proves its result before the next one starts and the run
 * stops at the first failed check, leaving the safest state reached so far:
 *   freeze     (steps 2–3) production CRON_SECRET removed (the cron routes then refuse every
 *              call), the Vercel project paused (the production deployment stops serving), the
 *              generated deployment URLs proven behind Vercel Authentication.
 *   neon-key   (step 4) the previous (personal) Neon API key revoked in the Neon console, proven by
 *              the retired key being refused; NEON_API_KEY removed from the production environment.
 *   owner      (steps 5–7) owner clients held open, owner password rotated, old owner sessions
 *              terminated, the positively identified production read-write endpoint restarted,
 *              sessions terminated again; the SAME old handles, their reconnects and every new
 *              path with the retired password refused (TCP direct/pooled, serverless HTTP and
 *              WebSocket on both hosts); new owner password, runtime role, data and grants intact.
 *   aura       (step 8) Aura password rotated (ALTER CURRENT USER) and written to the production
 *              environment; the retired password refused; legacy graph drain observed (D-84).
 *   fence      (step 9) `privilege-fence.open.sql -v allow_absent=1`; reads and refused writes
 *              verified as the runtime role over every application path.
 *   drain      (step 10) `privilege-fence.drain.sql` until every in-flight count is 0; the graph
 *              drain observed again after the fence.
 *   recovery   (step 11) a Neon branch `recovery-poe-20261201` from production, opened and
 *              verified: fenced, new owner password only, same data and schema.
 *   migrate    (step 12) preflight under the fence, Variant B (M1–M5, M7–M10) each followed by its
 *              verify, SELECT on `jobs.job_claim` after M9, strict fenced verification, every
 *              constraint validated, the schema equal to the Variant B reference plus exactly the
 *              accepted pre-existing production drift.
 * --from=<stage> resumes at that stage after a stop (the earlier stages' results are re-checked).
 *
 * --part=close (after the candidate is deployed): the served commit, `privilege-fence.close.sql`,
 * strict granted verification, read-only compatibility checks, the production environment's
 * credentials, then the read-only graph inventory (`neo4j-reconcile.ts`, dry run).
 *
 * Inputs: NEON_API_KEY (the NEW operator key), NEON_API_KEY_RETIRED (the previous key, until it is
 * revoked), NEON_DATABASE_URL_PROD (the owner URL as it was: its host, and its password as the
 * RETIRED one once rotated), VERCEL_TOKEN, NEO4J_URI/USERNAME/PASSWORD (the password as it was).
 */
import { spawnSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { neonConfig, Pool, type PoolClient } from '@neondatabase/serverless';
import { SQL } from 'bun';

const args = new Map(
	process.argv.slice(2).map((a) => {
		const [k, ...v] = a.replace(/^--/, '').split('=');
		return [k, v.join('=') || 'true'] as const;
	}),
);
const PART = args.get('part');
const STAGES = ['freeze', 'neon-key', 'owner', 'aura', 'fence', 'drain', 'recovery', 'migrate'] as const;
type Stage = (typeof STAGES)[number];
const FROM = (args.get('from') ?? 'freeze') as Stage;
const SHIP = args.get('ship');
if (
	!(PART === 'open' || PART === 'close') ||
	!STAGES.includes(FROM) ||
	(PART === 'close' && !/^[0-9a-f]{40}$/.test(SHIP ?? ''))
) {
	console.error('usage: production-window.ts --part=open [--from=<stage>] | --part=close --ship=<40-hex main commit>');
	process.exit(2);
}
const from = (s: Stage) => STAGES.indexOf(s) >= STAGES.indexOf(FROM);

const PROJECT = 'broad-night-71900850';
const PRODUCTION = 'br-lingering-hat-aghwnu5y';
const RECOVERY_BRANCH = 'recovery-poe-20261201';
const VERCEL_PROJECT = 'prj_1ILTSUSPcSVo9rmLA9IhIod6zzcN';
const VERCEL_TEAM = 'team_IVXwC6zuqs8ydqkq9advPv4w';
const SITE = 'https://v10r.dev';
// The apex answers 308 to the canonical host; the close checks read the canonical host.
const LIVE = 'https://www.v10r.dev';
const PIN = '62ceb2030b13b310ba1b7256eef9aff28bafa60d';
const PIN_TREE = 'a0cb6a80ed3a8846811300632b069951eb05b857';
const REGISTRY_DIGEST = '92539222b57eeedf';
const RUNTIME_ROLE = 'v10r_app_poe_20261201';
const OWNER_ROLE = 'neondb_owner';
const DATABASE = 'neondb';
const ROOT = resolve(import.meta.dir, '../../..');
const DIR = resolve(ROOT, 'scripts/db/changes/poe-stage-8');
const REF = resolve(import.meta.dir, 'reference');

// ── reporting ──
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
function must(section: string, name: string, observed: unknown, expected: unknown) {
	if (!check(section, name, observed, expected)) throw new Error(`${section}: ${name}`);
}
function gate(section: string) {
	if (failures > 0) throw new Error(`${section}: ${failures} failed check(s)`);
	console.log(`== ${section}: passed`);
}
const env = (name: string) => {
	const v = process.env[name];
	if (!v) {
		console.error(`[production-window] ${name} is not set`);
		process.exit(2);
	}
	return v;
};

// ── control planes (keys only in headers; bodies never printed) ──
async function neonAs<T>(
	key: string,
	method: string,
	path: string,
	body?: unknown,
): Promise<{ status: number; data: T }> {
	const res = await fetch(`https://console.neon.tech/api/v2${path}`, {
		method,
		headers: { Authorization: `Bearer ${key}`, Accept: 'application/json', 'Content-Type': 'application/json' },
		body: body ? JSON.stringify(body) : undefined,
	});
	return { status: res.status, data: (await res.json().catch(() => null)) as T };
}
async function neon<T>(method: string, path: string, body?: unknown): Promise<T> {
	const { status, data } = await neonAs<T>(env('NEON_API_KEY'), method, path, body);
	if (status < 200 || status >= 300)
		throw new Error(`Neon API ${method} ${path.split('/').slice(0, 4).join('/')}…: HTTP ${status}`);
	return data;
}
async function settle(operations: { id: string }[] = []) {
	for (const op of operations) {
		for (let i = 0; i < 240; i++) {
			const { operation } = await neon<{ operation: { status: string } }>(
				'GET',
				`/projects/${PROJECT}/operations/${op.id}`,
			);
			if (operation.status === 'finished') break;
			if (['failed', 'error', 'cancelled'].includes(operation.status))
				throw new Error(`Neon operation ${operation.status}`);
			await Bun.sleep(1000);
		}
	}
}
interface VercelEnv {
	id: string;
	key: string;
	target: string[];
	type: string;
}
async function vercel<T>(method: string, path: string, body?: unknown): Promise<T> {
	const sep = path.includes('?') ? '&' : '?';
	const res = await fetch(`https://api.vercel.com${path}${sep}teamId=${VERCEL_TEAM}`, {
		method,
		headers: { Authorization: `Bearer ${env('VERCEL_TOKEN')}`, 'Content-Type': 'application/json' },
		body: body ? JSON.stringify(body) : undefined,
	});
	if (!res.ok) throw new Error(`Vercel API ${method} ${path.split('?')[0]}: HTTP ${res.status}`);
	return (await res.json()) as T;
}
const productionEnvs = async () =>
	(await vercel<{ envs: VercelEnv[] }>('GET', `/v10/projects/${VERCEL_PROJECT}/env`)).envs.filter((e) =>
		e.target.includes('production'),
	);
/** The decrypted value of an `encrypted` record, kept in memory only. */
const envValue = async (id: string) =>
	(await vercel<{ value: string }>('GET', `/v1/projects/${VERCEL_PROJECT}/env/${id}`)).value;

// ── PostgreSQL ──
interface Conn {
	host: string;
	user: string;
	password: string;
}
const pooled = (host: string) => (host.includes('-pooler') ? host : host.replace(/^([^.]+)/, '$1-pooler'));
const direct = (host: string) => host.replace('-pooler', '');
const urlOf = (c: Conn, params = '?sslmode=require') =>
	`postgresql://${encodeURIComponent(c.user)}:${encodeURIComponent(c.password)}@${c.host}/${DATABASE}${params}`;
function psql(conn: Conn, args: string[], input?: string, extraEnv: Record<string, string> = {}, options = '') {
	const result = spawnSync('psql', ['-X', '-q', '-At', '-v', 'ON_ERROR_STOP=1', ...args], {
		encoding: 'utf8',
		input,
		cwd: DIR,
		maxBuffer: 64 * 1024 * 1024,
		env: {
			...process.env,
			...extraEnv,
			PGHOST: conn.host,
			PGUSER: conn.user,
			PGPASSWORD: conn.password,
			PGDATABASE: DATABASE,
			PGSSLMODE: 'require',
			PGOPTIONS: options,
		},
	});
	const out = `${result.stdout}${result.stderr}`.trim();
	return { status: result.status ?? 1, out, errors: out.split('\n').filter((l) => /\b(ERROR|FATAL)\b/.test(l)) };
}
const sql = (c: Conn, statement: string) => psql(c, ['-c', statement]);
const file = (c: Conn, path: string, vars: Record<string, string> = {}, options = '') =>
	psql(c, [...Object.entries(vars).flatMap(([k, v]) => ['-v', `${k}=${v}`]), '-f', path], undefined, {}, options);
const READ_ONLY = '-c default_transaction_read_only=on';
const firstError = (r: { errors: string[]; out: string }) =>
	r.errors[0]?.trim() ?? r.out.split('\n').at(-1) ?? 'no output';

/** Per application table, its row count: equal before and after an operation means no row changed in number. */
const rowFingerprint = (c: Conn) =>
	psql(
		c,
		['-f', '-'],
		`SELECT md5(string_agg(schemaname || '.' || tablename || '=' || (xpath('/row/n/text()', query_to_xml(format('SELECT count(*) AS n FROM %I.%I', schemaname, tablename), false, true, '')))[1]::text, ',' ORDER BY schemaname, tablename)) || ' rows=' || sum((xpath('/row/n/text()', query_to_xml(format('SELECT count(*) AS n FROM %I.%I', schemaname, tablename), false, true, '')))[1]::text::bigint) FROM pg_tables WHERE schemaname NOT IN ('pg_catalog', 'information_schema');\n`,
		{},
		READ_ONLY,
	).out;
const schemaFacts = (c: Conn) => {
	const r = file(c, resolve(import.meta.dir, 'schema-facts.sql'), {}, READ_ONLY);
	if (r.status !== 0) throw new Error(`schema facts: ${firstError(r)}`);
	return r.out.split('\n').filter(Boolean);
};
const refLines = (name: string) => readFileSync(resolve(REF, name), 'utf8').split('\n').filter(Boolean);
/** `< ` only in production, `> ` only in the reference, C order: the format of the drift files. */
function drift(prod: string[], ref: string[]) {
	const p = new Set(prod);
	const r = new Set(ref);
	return [
		...prod.filter((l) => !r.has(l)).map((l) => `< ${l}`),
		...ref.filter((l) => !p.has(l)).map((l) => `> ${l}`),
	].sort((a, b) => Buffer.compare(Buffer.from(a.slice(2)), Buffer.from(b.slice(2))) || a.localeCompare(b));
}
function schemaCheck(section: string, c: Conn, reference: string) {
	const observed = drift(schemaFacts(c), refLines(reference));
	const accepted = refLines('preexisting-drift.facts');
	const extra = observed.filter((l) => !accepted.includes(l));
	const missing = accepted.filter((l) => !observed.includes(l));
	for (const l of [...extra.map((l) => `unexpected ${l}`), ...missing.map((l) => `expected but absent ${l}`)].slice(
		0,
		40,
	))
		note(section, l.slice(0, 220));
	return check(
		section,
		`schema = ${reference} + the ${accepted.length} accepted pre-existing drift lines, nothing else`,
		{ unexpected: extra.length, absent: missing.length },
		{ unexpected: 0, absent: 0 },
	);
}

// ── application connection paths ──
neonConfig.poolQueryViaFetch = true; // as src/lib/server/db/index.ts
const tcp = (u: string) => new SQL({ url: u, max: 1, prepare: false, idleTimeout: 0, tls: true });
function serverlessPool(connectionString: string) {
	const pool = new Pool({ connectionString });
	pool.on('error', () => {}); // error only: any other listener switches pool.query to WebSocket
	const connect = pool.connect.bind(pool) as () => Promise<PoolClient>;
	Object.assign(pool, {
		connect: async () => {
			const client = await connect();
			client.on('error', () => {});
			return client;
		},
	});
	return pool;
}
let httpCalls = 0;
const realFetch = globalThis.fetch;
globalThis.fetch = Object.assign((input: Parameters<typeof fetch>[0], init?: Parameters<typeof fetch>[1]) => {
	if (/\/sql\b/.test(String(input instanceof Request ? input.url : input))) httpCalls++;
	return realFetch(input, init);
}, realFetch);
type Outcome = 'succeeded' | 'denied' | 'read-only' | 'auth-failed' | 'terminated' | `error:${string}`;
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
async function attempt(run: () => Promise<unknown>): Promise<Outcome> {
	try {
		await run();
		return 'succeeded';
	} catch (e) {
		return outcome(e);
	}
}
async function overHttp(run: () => Promise<unknown>): Promise<Outcome> {
	const before = httpCalls;
	const result = await attempt(run);
	return httpCalls > before ? result : 'error:not sent over HTTP';
}
/** One statement over each application path as `c`: TCP and serverless HTTP/WebSocket on both hosts. */
async function everyPath(c: Conn, statement: string) {
	const results: Record<string, Outcome> = {};
	for (const [label, host] of [
		['direct', direct(c.host)],
		['pooled', pooled(c.host)],
	] as const) {
		const u = urlOf({ ...c, host });
		results[`${label} TCP`] = await attempt(async () => {
			const d = tcp(u);
			try {
				await d.unsafe(statement);
			} finally {
				await d.close().catch(() => {});
			}
		});
		results[`${label} HTTP`] = await overHttp(async () => {
			const p = serverlessPool(u);
			try {
				await p.query(statement);
			} finally {
				await p.end().catch(() => {});
			}
		});
		results[`${label} WebSocket`] = await attempt(async () => {
			const p = serverlessPool(u);
			try {
				const client = await p.connect();
				try {
					await client.query(statement);
				} finally {
					client.release();
				}
			} finally {
				await p.end().catch(() => {});
			}
		});
	}
	return results;
}
const all = (results: Record<string, Outcome>, expected: Outcome) =>
	Object.entries(results)
		.filter(([, o]) => o !== expected)
		.map(([path, o]) => `${path}: ${o}`);

// ── graph (HTTP Query API, as the application) ──
const neoHost = () =>
	env('NEO4J_URI')
		.replace(/^neo4j\+s:\/\//, 'https://')
		.replace(/^neo4j:\/\//, 'http://')
		.replace(/:7687$/, ':7474');
async function cypher(
	password: string,
	statement: string,
	parameters: Record<string, unknown> = {},
	database = process.env.NEO4J_DATABASE ?? 'neo4j',
	accessMode = 'Read',
) {
	const res = await fetch(`${neoHost()}/db/${database}/query/v2`, {
		method: 'POST',
		headers: {
			'Content-Type': 'application/json',
			Accept: 'application/json',
			Authorization: `Basic ${Buffer.from(`${env('NEO4J_USERNAME')}:${password}`).toString('base64')}`,
		},
		body: JSON.stringify({ statement, parameters, accessMode }),
		signal: AbortSignal.timeout(30_000),
	}).catch(() => null);
	if (!res) return { status: 0, code: 'unreachable', rows: [] as Record<string, unknown>[] };
	const body = (await res.json().catch(() => null)) as {
		data?: { fields: string[]; values: unknown[][] };
		errors?: { code: string }[];
	} | null;
	const { fields = [], values = [] } = body?.data ?? {};
	return {
		status: res.status,
		code: body?.errors?.[0]?.code ?? null,
		rows: values.map((v) => Object.fromEntries(fields.map((f, i) => [f, v[i]]))),
	};
}
const graphAccepts = async (password: string) => {
	const r = await cypher(password, 'RETURN 1 AS one');
	return r.status >= 200 && r.status < 300 && !r.code
		? 'accepted'
		: /Unauthorized|Security/.test(r.code ?? '') || r.status === 401
			? 'refused'
			: `error:${r.status}:${r.code}`;
};
/** Transactions other than this observation itself (the application and the operator share one user). */
async function graphTransactions(password: string) {
	const r = await cypher(
		password,
		`SHOW TRANSACTIONS YIELD transactionId, currentQuery, elapsedTime
		 WHERE NOT currentQuery STARTS WITH 'SHOW TRANSACTIONS'
		 RETURN count(*) AS others, max(elapsedTime.seconds) AS oldestSeconds`,
	);
	if (r.code || r.rows.length !== 1) return { visible: false, others: -1, oldestSeconds: null as number | null };
	return {
		visible: true,
		others: Number(r.rows[0].others),
		oldestSeconds: (r.rows[0].oldestSeconds as number | null) ?? null,
	};
}
/** D-84: the legacy graph writer holds no lease, so its drain is observed, never waited out. */
async function observeGraphDrain(section: string, password: string) {
	let consecutive = 0;
	for (let i = 0; i < 120 && consecutive < 3; i++) {
		const t = await graphTransactions(password);
		if (!t.visible) {
			check(section, 'graph transactions visible (SHOW TRANSACTIONS)', false, true);
			return;
		}
		if (t.others === 0) consecutive++;
		else {
			consecutive = 0;
			note(section, `graph: ${t.others} transaction(s) from other sessions still running (oldest ${t.oldestSeconds}s)`);
		}
		if (consecutive < 3) await Bun.sleep(10_000);
	}
	check(
		section,
		'graph: no transaction other than the observation, in 3 consecutive observations 10 s apart',
		consecutive,
		3,
	);
}

// ── HTTP ──
async function get(url: string) {
	const res = await fetch(url, { redirect: 'manual', signal: AbortSignal.timeout(30_000) }).catch(() => null);
	return {
		status: res?.status ?? 0,
		text: res ? await res.text().catch(() => '') : '',
		location: res?.headers.get('location') ?? '',
	};
}

const secret = (bytes = 24) => randomBytes(bytes).toString('hex');
const blob = (path: string, ref?: string) =>
	spawnSync(
		'git',
		['-c', `safe.directory=${ROOT}`, ...(ref ? ['rev-parse', `${ref}:${path}`] : ['hash-object', path])],
		{
			cwd: ROOT,
			encoding: 'utf8',
		},
	).stdout.trim();

const sessions: { close: () => Promise<unknown> }[] = [];
try {
	// ── 0. pin and identity (read-only) ──
	const files = spawnSync(
		'git',
		['-c', `safe.directory=${ROOT}`, 'ls-tree', '--name-only', PIN, 'scripts/db/changes/poe-stage-8/'],
		{
			cwd: ROOT,
			encoding: 'utf8',
		},
	)
		.stdout.split('\n')
		.filter(Boolean);
	must('pin', 'migration and maintenance files at the pin', files.length > 40, true);
	must(
		'pin',
		"every file under scripts/db/changes/poe-stage-8 is the approved candidate's",
		files.filter((f) => blob(f) !== blob(f, PIN)),
		[],
	);
	const owner = new URL(env('NEON_DATABASE_URL_PROD'));
	must('identity', 'owner URL user', decodeURIComponent(owner.username), OWNER_ROLE);
	must('identity', 'owner URL database', owner.pathname.slice(1), DATABASE);
	const ownerParams = owner.search || '?sslmode=require';
	const host = direct(owner.hostname);
	const retiredOwner: Conn = { host, user: OWNER_ROLE, password: decodeURIComponent(owner.password) };
	must(
		'identity',
		'NEON_API_KEY is a new key, not the retired one',
		env('NEON_API_KEY') !== env('NEON_API_KEY_RETIRED'),
		true,
	);
	const { project } = await neon<{ project: { id: string } }>('GET', `/projects/${PROJECT}`);
	must('identity', 'the new operator key reaches the project', project.id, PROJECT);
	const { branches } = await neon<{ branches: { id: string; name: string; default: boolean; parent_id?: string }[] }>(
		'GET',
		`/projects/${PROJECT}/branches`,
	);
	must(
		'identity',
		'production branch is the project default',
		branches.find((b) => b.id === PRODUCTION)?.default,
		true,
	);
	const { endpoints } = await neon<{ endpoints: { id: string; host: string; type: string; branch_id: string }[] }>(
		'GET',
		`/projects/${PROJECT}/branches/${PRODUCTION}/endpoints`,
	);
	const readWrite = endpoints.filter((e) => e.type === 'read_write');
	must('identity', 'production has exactly one read-write endpoint', readWrite.length, 1);
	const endpoint = readWrite[0];
	must('identity', "the owner URL's host is that endpoint", endpoint.host, host);
	must('identity', 'that endpoint belongs to the production branch', endpoint.branch_id, PRODUCTION);
	note('identity', `production endpoint ${endpoint.id}`);

	/** The owner's current password: the URL's until the rotation, then Neon's stored one (in memory). */
	const revealOwner = async (): Promise<Conn> => {
		const { password } = await neon<{ password: string }>(
			'GET',
			`/projects/${PROJECT}/branches/${PRODUCTION}/roles/${OWNER_ROLE}/reveal_password`,
		);
		return { host, user: OWNER_ROLE, password };
	};
	let ownerConn: Conn = await revealOwner();
	const ownerRotated = ownerConn.password !== retiredOwner.password;
	if (PART === 'open')
		must(
			'identity',
			from('owner') ? 'owner password not rotated yet' : 'owner password already rotated',
			ownerRotated,
			!from('owner'),
		);
	must('identity', 'owner access, direct', sql(ownerConn, 'SELECT current_user').out, OWNER_ROLE);
	must('identity', 'owner access, pooled', sql({ ...ownerConn, host: pooled(host) }, 'SELECT 1').out, '1');

	/** The runtime role's password is known only to Vercel (sensitive): set a new one when a stage needs to log in as it. */
	let runtime: Conn | undefined;
	const rotateRuntime = async (section: string) => {
		const password = secret(24);
		const r = psql(
			ownerConn,
			['-f', '-'],
			`\\getenv runtime_password V10R_RUNTIME_PASSWORD\nALTER ROLE ${RUNTIME_ROLE} PASSWORD :'runtime_password';\n`,
			{
				V10R_RUNTIME_PASSWORD: password,
			},
		);
		must(section, 'runtime role password set (owner, SQL; never printed)', r.status, 0);
		const record = (await productionEnvs()).find((e) => e.key === 'NEON_DATABASE_URL_PROD');
		must(section, 'production NEON_DATABASE_URL_PROD record exists', !!record, true);
		await vercel('PATCH', `/v9/projects/${VERCEL_PROJECT}/env/${record?.id}`, {
			value: urlOf({ host: owner.hostname, user: RUNTIME_ROLE, password }, ownerParams),
		});
		runtime = { host, user: RUNTIME_ROLE, password };
		must(
			section,
			'runtime role logs in with it (pooled)',
			sql({ ...runtime, host: pooled(host) }, 'SELECT current_user').out,
			RUNTIME_ROLE,
		);
	};

	if (PART === 'open') {
		// Never after the migrations: a rerun of this part would change the deployed runtime credential.
		must(
			'identity',
			'production not migrated yet',
			sql(ownerConn, "SELECT to_regclass('jobs.job_claim') IS NULL").out,
			't',
		);
		schemaCheck('identity', ownerConn, 'main.facts');
		// A resumed run re-checks what the earlier stages established.
		if (!from('freeze')) {
			check(
				'identity',
				'resume: production CRON_SECRET still absent',
				(await productionEnvs()).some((e) => e.key === 'CRON_SECRET'),
				false,
			);
			check('identity', 'resume: v10r.dev still not served', (await get(`${SITE}/`)).status !== 200, true);
		}
		if (!from('neon-key'))
			check(
				'identity',
				'resume: retired Neon key refused',
				(await neonAs(env('NEON_API_KEY_RETIRED'), 'GET', `/projects/${PROJECT}`)).status,
				401,
			);
		if (!from('owner'))
			check(
				'identity',
				'resume: retired owner password refused (direct)',
				sql(retiredOwner, 'SELECT 1').errors.length > 0,
				true,
			);
		if (!from('fence'))
			check(
				'identity',
				'resume: fenced (allow_absent)',
				file(ownerConn, resolve(DIR, 'runtime-role.verify.sql'), { expect: 'fenced', allow_absent: '1' })
					.out.split('\n')
					.includes('fenced|0'),
				true,
			);
		gate('identity');

		// ── 1. freeze: scheduled writers stopped, deploys frozen, old deployments unreachable ──
		if (from('freeze')) {
			const cron = (await productionEnvs()).find((e) => e.key === 'CRON_SECRET');
			if (cron) await vercel('DELETE', `/v9/projects/${VERCEL_PROJECT}/env/${cron.id}`);
			check(
				'freeze',
				'production CRON_SECRET removed (cron routes refuse every call; restored at writer resumption)',
				(await productionEnvs()).some((e) => e.key === 'CRON_SECRET'),
				false,
			);
			await vercel('POST', `/v1/projects/${VERCEL_PROJECT}/pause`);
			const project = await vercel<{
				ssoProtection?: { deploymentType?: string } | null;
				latestDeployments?: { url: string; target?: string }[];
			}>('GET', `/v9/projects/${VERCEL_PROJECT}`);
			for (let i = 0; i < 30 && (await get(`${SITE}/`)).status === 200; i++) await Bun.sleep(2000);
			const site = await get(`${SITE}/`);
			const www = await get('https://www.v10r.dev/');
			check(
				'freeze',
				'v10r.dev no longer served by the production deployment (paused)',
				site.status !== 200 && site.status !== 0,
				true,
			);
			note('freeze', `v10r.dev answers HTTP ${site.status}; www.v10r.dev HTTP ${www.status}`);
			check(
				'freeze',
				'generated deployment URLs behind Vercel Authentication',
				project.ssoProtection?.deploymentType,
				'all_except_custom_domains',
			);
			const { deployments } = await vercel<{ deployments: { url: string; target: string | null }[] }>(
				'GET',
				`/v6/deployments?projectId=${VERCEL_PROJECT}&limit=5`,
			);
			for (const d of deployments.slice(0, 3)) {
				const r = await get(`https://${d.url}/`);
				check(
					'freeze',
					`old ${d.target ?? 'preview'} deployment URL serves no content anonymously (HTTP ${r.status})`,
					r.status >= 300,
					true,
				);
			}
			gate('freeze');
		}

		// ── 2. the previous Neon API key ──
		if (from('neon-key')) {
			// The operator key is project-scoped (an organization key bound to this project): it cannot
			// list or revoke the previous PERSONAL key, so that key is revoked in the Neon console
			// (runbook step 4) and this stage proves the revocation: the retired key is refused.
			const retiredStatus = async () =>
				(await neonAs(env('NEON_API_KEY_RETIRED'), 'GET', `/projects/${PROJECT}`)).status;
			let status = await retiredStatus();
			if (status !== 401)
				note(
					'neon-key',
					'revoke the personal API key "v10r" (created 2026-06-20) in the Neon console now; waiting up to 15 minutes for it to be refused',
				);
			for (let i = 0; i < 180 && status !== 401; i++) {
				await Bun.sleep(5000);
				status = await retiredStatus();
			}
			check('neon-key', 'retired key refused by the Neon API', status, 401);
			const org = await neonAs<{ id: number; created_at: string; project_id?: string }[]>(
				env('NEON_API_KEY'),
				'GET',
				'/organizations/org-frosty-wave-41899619/api_keys',
			);
			if (org.status === 200)
				check(
					'neon-key',
					'organization keys: only the project-scoped operator key created for the window',
					org.data.map((k) => `${k.project_id ?? 'org-wide'} ${k.created_at.slice(0, 10)}`),
					[`${PROJECT} 2026-12-01`],
				);
			else
				note(
					'neon-key',
					`organization key list not readable with the project-scoped key (HTTP ${org.status}); the personal key list is checked from the cloud session`,
				);
			for (const e of (await productionEnvs()).filter((e) => e.key === 'NEON_API_KEY'))
				await vercel('DELETE', `/v9/projects/${VERCEL_PROJECT}/env/${e.id}`);
			check(
				'neon-key',
				'NEON_API_KEY absent from the production environment',
				(await productionEnvs()).some((e) => e.key === 'NEON_API_KEY'),
				false,
			);
			gate('neon-key');
		}

		// ── 3. owner credential retirement and the endpoint boundary ──
		if (from('owner')) {
			const rowsBefore = rowFingerprint(ownerConn);
			const grantsBefore = file(ownerConn, resolve(DIR, 'runtime-role.verify.sql'), {
				expect: 'granted',
				allow_absent: '1',
			}).out;
			check('owner', 'runtime grants before (allow_absent)', grantsBefore.split('\n').includes('granted|0'), true);
			await rotateRuntime('owner');
			// Clients authenticated with the password being retired, held open across rotation and restart.
			const held = {
				direct: tcp(urlOf(retiredOwner)),
				pooled: tcp(urlOf({ ...retiredOwner, host: pooled(host) })),
				ws: serverlessPool(urlOf({ ...retiredOwner, host: pooled(host) })),
			};
			sessions.push(held.direct, held.pooled, { close: () => held.ws.end() });
			await held.direct.unsafe('SELECT 1');
			await held.pooled.unsafe('SELECT 1');
			const heldWs = await held.ws.connect();
			await heldWs.query('SELECT 1');
			const runtimeControl = tcp(urlOf({ ...(runtime as Conn), host: pooled(host) }));
			sessions.push(runtimeControl);
			await runtimeControl.unsafe('SELECT 1');

			const rotated = await neon<{ role: { password: string }; operations: { id: string }[] }>(
				'POST',
				`/projects/${PROJECT}/branches/${PRODUCTION}/roles/${OWNER_ROLE}/reset_password`,
			);
			await settle(rotated.operations);
			ownerConn = { host, user: OWNER_ROLE, password: rotated.role.password };
			let rotatedAt = '';
			for (let i = 0; i < 30 && !/^\d{4}-/.test(rotatedAt); i++) {
				rotatedAt = sql(ownerConn, 'SELECT clock_timestamp()').out;
				if (!/^\d{4}-/.test(rotatedAt)) await Bun.sleep(2000);
			}
			must('owner', 'new owner password works (direct)', /^\d{4}-/.test(rotatedAt), true);
			note('owner', `owner password rotated at ${rotatedAt}`);
			const terminate = () =>
				file(ownerConn, resolve(DIR, 'owner-sessions.terminate.sql'), { rotated_at: rotatedAt }).out.includes(
					'owner sessions from before the rotation: 0',
				);
			check('owner', 'owner-sessions.terminate: none from before the rotation', terminate(), true);

			// 6a: the restart, on the endpoint identified again right before it.
			const { endpoint: target } = await neon<{
				endpoint: { id: string; host: string; type: string; branch_id: string };
			}>('GET', `/projects/${PROJECT}/endpoints/${endpoint.id}`);
			must(
				'owner',
				'restart target is the production read-write endpoint',
				`${target.branch_id} ${target.type} ${target.host}`,
				`${PRODUCTION} read_write ${host}`,
			);
			const restarted = await neon<{ operations: { id: string }[] }>(
				'POST',
				`/projects/${PROJECT}/endpoints/${endpoint.id}/restart`,
			);
			await settle(restarted.operations);
			for (let i = 0; i < 60 && sql(ownerConn, 'SELECT 1').out !== '1'; i++) await Bun.sleep(1000);
			note('owner', 'restart operation finished; the endpoint answers the new owner password');
			await Bun.sleep(2000);
			check('owner', 'owner-sessions.terminate after the restart: none from before the rotation', terminate(), true);

			// The SAME handles: read-only probes (nothing can persist); each must be refused twice
			// (the second attempt is the client's own reconnect with the retired password).
			const refused = (o: Outcome) => o === 'terminated' || o === 'auth-failed';
			for (const [label, run] of [
				['pooled TCP', () => held.pooled.unsafe('SELECT current_user')],
				['direct TCP', () => held.direct.unsafe('SELECT current_user')],
				['serverless WebSocket client', () => heldWs.query('SELECT current_user')],
			] as const) {
				const first = await attempt(run);
				const second = await attempt(run);
				check('owner', `same pre-rotation ${label} handle refused (${first})`, refused(first), true);
				check(
					'owner',
					`same pre-rotation ${label} handle: reconnect with the retired password refused (${second})`,
					refused(second),
					true,
				);
			}
			heldWs.release(true as never);
			check(
				'owner',
				'same pre-rotation serverless pool: new WebSocket with the retired password',
				await attempt(async () => {
					const c = await held.ws.connect();
					try {
						await c.query('SELECT 1');
					} finally {
						c.release();
					}
				}),
				'auth-failed',
			);
			check(
				'owner',
				'same pre-rotation serverless pool: HTTP with the retired password',
				await overHttp(() => held.ws.query('SELECT 1')),
				'auth-failed',
			);
			const retiredPaths = await everyPath(retiredOwner, 'SELECT current_user');
			check(
				'owner',
				'new connections with the retired password refused on every path (TCP, HTTP, WebSocket; direct and pooled)',
				all(retiredPaths, 'auth-failed'),
				[],
			);
			check('owner', 'new owner password, direct', sql(ownerConn, 'SELECT current_user').out, OWNER_ROLE);
			check(
				'owner',
				'new owner password, pooled',
				sql({ ...ownerConn, host: pooled(host) }, 'SELECT current_user').out,
				OWNER_ROLE,
			);
			const control = [
				await attempt(() => runtimeControl.unsafe('SELECT 1')),
				await attempt(() => runtimeControl.unsafe('SELECT 1')),
			];
			check(
				'owner',
				`runtime client from before the restart reconnects (${control.join(', ')})`,
				control[1],
				'succeeded',
			);
			check(
				'owner',
				'runtime role, every path: read works',
				all(await everyPath(runtime as Conn, 'SELECT current_user'), 'succeeded'),
				[],
			);
			check(
				'owner',
				'runtime role hnsw.iterative_scan',
				sql({ ...(runtime as Conn), host: pooled(host) }, 'SHOW hnsw.iterative_scan').out,
				'relaxed_order',
			);
			check('owner', 'row counts unchanged across rotation and restart', rowFingerprint(ownerConn), rowsBefore);
			check(
				'owner',
				'runtime grants unchanged (allow_absent)',
				file(ownerConn, resolve(DIR, 'runtime-role.verify.sql'), { expect: 'granted', allow_absent: '1' })
					.out.split('\n')
					.includes('granted|0'),
				true,
			);
			for (const s of sessions.splice(0)) await s.close().catch(() => {});
			gate('owner');
		}

		// ── 4. the graph credential ──
		let graphPassword = '';
		const graphRecord = async () => {
			const r = (await productionEnvs()).find((e) => e.key === 'NEO4J_PASSWORD');
			must('aura', 'production NEO4J_PASSWORD record (readable type)', `${!!r} ${r?.type}`, 'true encrypted');
			return r as VercelEnv;
		};
		if (from('aura')) {
			const record = await graphRecord();
			const retiredGraph = env('NEO4J_PASSWORD');
			let current = await envValue(record.id);
			if (current === retiredGraph) {
				must(
					'aura',
					'the password being retired is the one Aura accepts now',
					await graphAccepts(retiredGraph),
					'accepted',
				);
				const next = secret(24);
				const changed = await cypher(
					retiredGraph,
					'ALTER CURRENT USER SET PASSWORD FROM $old TO $new',
					{ old: retiredGraph, new: next },
					'system',
					'Write',
				);
				if (changed.status < 200 || changed.status >= 300 || changed.code) {
					note(
						'aura',
						`ALTER CURRENT USER refused: HTTP ${changed.status} ${changed.code}. Reset the password in the Aura console, put the new one into the production NEO4J_PASSWORD record (Vercel), keep the old one in .env, then rerun with --from=aura`,
					);
					must('aura', 'Aura password rotated', false, true);
				}
				await vercel('PATCH', `/v9/projects/${VERCEL_PROJECT}/env/${record.id}`, { value: next, type: 'encrypted' });
				current = await envValue(record.id);
				must('aura', 'production NEO4J_PASSWORD holds the new password', current === next, true);
			} else note('aura', 'production NEO4J_PASSWORD already differs from the retired password (resumed run)');
			graphPassword = current;
			check('aura', 'retired graph password refused', await graphAccepts(retiredGraph), 'refused');
			check('aura', 'new graph password accepted', await graphAccepts(graphPassword), 'accepted');
			await observeGraphDrain('aura', graphPassword);
			gate('aura');
		} else graphPassword = await envValue((await graphRecord()).id);

		// ── 5. the privilege fence ──
		if (!runtime && from('fence')) await rotateRuntime('fence');
		if (from('fence')) {
			const fenceState = file(ownerConn, resolve(DIR, 'runtime-role.verify.sql'), {
				expect: 'fenced',
				allow_absent: '1',
			});
			if (!fenceState.out.split('\n').includes('fenced|0')) {
				const opened = file(ownerConn, resolve(DIR, 'privilege-fence.open.sql'), { allow_absent: '1' });
				check(
					'fence',
					`privilege-fence.open.sql (allow_absent)${opened.status ? `: ${firstError(opened)}` : ''}`,
					opened.status,
					0,
				);
				check(
					'fence',
					'opened: approved grant set confirmed, no runtime session from before the fence survives, fenced with 0 differences',
					opened.out.includes('approved grant set confirmed') && opened.out.split('\n').includes('fenced|0'),
					true,
				);
			} else note('fence', 'already fenced (resumed run)');
			const absent = psql(
				ownerConn,
				['-f', '-'],
				`\\set ON_ERROR_STOP on\n\\ir runtime-role.manifest.sql\nSELECT coalesce(string_agg(relation, ' ' ORDER BY relation), '') FROM runtime_manifest WHERE to_regclass(relation) IS NULL;\n`,
			)
				.out.split('\n')
				.at(-1);
			check('fence', 'absent manifest relations (only the M9 table)', absent, 'jobs.job_claim');
			const r = runtime as Conn;
			check(
				'fence',
				'runtime role, every path: reads work',
				all(await everyPath(r, 'SELECT count(*) FROM auth."user"'), 'succeeded'),
				[],
			);
			check(
				'fence',
				'runtime role, every path: INSERT refused',
				all(await everyPath(r, 'INSERT INTO auth.session SELECT * FROM auth.session WHERE false'), 'denied'),
				[],
			);
			check(
				'fence',
				'runtime role, every path: UPDATE refused',
				all(await everyPath(r, 'UPDATE auth.session SET updated_at = updated_at WHERE false'), 'denied'),
				[],
			);
			check(
				'fence',
				'runtime role, every path: DELETE refused',
				all(await everyPath(r, 'DELETE FROM admin.audit_log WHERE false'), 'denied'),
				[],
			);
			check(
				'fence',
				'runtime role: write refused even with the read-only default overridden',
				await attempt(async () => {
					const d = tcp(urlOf({ ...r, host: pooled(host) }));
					try {
						await d.unsafe('SET default_transaction_read_only = off');
						await d.unsafe('INSERT INTO auth.session SELECT * FROM auth.session WHERE false');
					} finally {
						await d.close().catch(() => {});
					}
				}),
				'denied',
			);
			gate('fence');
		}

		// ── 6. drain ──
		if (from('drain')) {
			const ZERO = ['external_operations_in_flight', 'proposals_executing', 'deliveries_processing'];
			let counts: Record<string, string> = {};
			for (let i = 0; i < 30; i++) {
				const r = file(ownerConn, resolve(DIR, 'privilege-fence.drain.sql'), {}, READ_ONLY);
				counts = Object.fromEntries(
					r.out
						.split('\n')
						.filter((l) => l.includes('|'))
						.map((l) => l.split('|') as [string, string]),
				);
				if (ZERO.every((k) => counts[k] === '0')) break;
				await Bun.sleep(10_000);
			}
			for (const k of ZERO) check('drain', k, counts[k], '0');
			check('drain', 'job_claims_held', counts.job_claims_held, 'absent (pre-M9)');
			note('drain', `graph_writes_in_flight: ${counts.graph_writes_in_flight} -> D-84 observation below`);
			note('drain', `other client sessions of the database: ${counts.other_client_sessions}`);
			await observeGraphDrain('drain', graphPassword);
			gate('drain');
		}

		// ── 7. recovery point ──
		if (from('recovery')) {
			const existing = (
				await neon<{ branches: { id: string; name: string; parent_id?: string }[] }>(
					'GET',
					`/projects/${PROJECT}/branches`,
				)
			).branches.filter((b) => b.name === RECOVERY_BRANCH);
			must('recovery', `at most one ${RECOVERY_BRANCH}`, existing.length <= 1, true);
			const prodRows = rowFingerprint(ownerConn);
			const prodFacts = schemaFacts(ownerConn).join('\n');
			let branchId = existing[0]?.id;
			if (!branchId) {
				const created = await neon<{ branch: { id: string }; operations: { id: string }[] }>(
					'POST',
					`/projects/${PROJECT}/branches`,
					{
						branch: { parent_id: PRODUCTION, name: RECOVERY_BRANCH },
						endpoints: [{ type: 'read_write' }],
					},
				);
				await settle(created.operations);
				branchId = created.branch.id;
			}
			const { branch } = await neon<{
				branch: { id: string; parent_id?: string; parent_lsn?: string; parent_timestamp?: string; created_at: string };
			}>('GET', `/projects/${PROJECT}/branches/${branchId}`);
			must('recovery', 'recovery branch is a child of production', branch.parent_id, PRODUCTION);
			note(
				'recovery',
				`recovery point: branch ${branch.id}, parent LSN ${branch.parent_lsn}, parent time ${branch.parent_timestamp}, created ${branch.created_at}`,
			);
			const { endpoints: rEndpoints } = await neon<{ endpoints: { id: string; host: string; branch_id: string }[] }>(
				'GET',
				`/projects/${PROJECT}/branches/${branchId}/endpoints`,
			);
			must(
				'recovery',
				'recovery endpoint is not a production endpoint',
				rEndpoints.length === 1 && rEndpoints[0].branch_id === branchId && rEndpoints[0].host !== host,
				true,
			);
			const rOwner: Conn = { ...ownerConn, host: rEndpoints[0].host };
			let opened = '';
			for (let i = 0; i < 30 && opened !== OWNER_ROLE; i++) {
				opened = sql(rOwner, 'SELECT current_user').out;
				if (opened !== OWNER_ROLE) await Bun.sleep(3000);
			}
			check('recovery', 'administrative recovery access: new owner password opens it', opened, OWNER_ROLE);
			check(
				'recovery',
				'retired owner password refused on it',
				(await everyPath({ ...retiredOwner, host: rEndpoints[0].host }, 'SELECT 1'))['direct TCP'],
				'auth-failed',
			);
			check(
				'recovery',
				'it comes back fenced (allow_absent)',
				file(rOwner, resolve(DIR, 'runtime-role.verify.sql'), { expect: 'fenced', allow_absent: '1' })
					.out.split('\n')
					.includes('fenced|0'),
				true,
			);
			check('recovery', 'same row counts as production', rowFingerprint(rOwner), prodRows);
			check('recovery', 'same schema as production', schemaFacts(rOwner).join('\n') === prodFacts, true);
			check(
				'recovery',
				'runtime role setting kept',
				sql(
					rOwner,
					`SELECT array_to_string(setconfig, ',') FROM pg_db_role_setting s JOIN pg_roles r ON r.oid = s.setrole WHERE r.rolname = '${RUNTIME_ROLE}'`,
				).out,
				'hnsw.iterative_scan=relaxed_order',
			);
			gate('recovery');
		}

		// ── 8. migrations ──
		if (from('migrate')) {
			const seq = spawnSync('bash', [resolve(DIR, 'sequence.sh'), '--defer', 'M6'], { encoding: 'utf8' });
			const migrations = seq.stdout.split('\n').filter(Boolean);
			must(
				'migrate',
				'Variant B sequence',
				migrations.map((m) => m.split('/').at(-1)?.slice(0, 2)),
				['01', '02', '03', '04', '05', '07', '08', '09', '10'],
			);
			check(
				'migrate',
				'fenced before the migrations (allow_absent)',
				file(ownerConn, resolve(DIR, 'runtime-role.verify.sql'), { expect: 'fenced', allow_absent: '1' })
					.out.split('\n')
					.includes('fenced|0'),
				true,
			);
			gate('migrate (precondition)');
			for (const migration of migrations) {
				const base = migration.replace(/\.sql$/, '');
				const name = base.split('/').at(-1) as string;
				if (spawnSync('test', ['-f', `${base}.preflight.sql`]).status === 0) {
					const pre = file(ownerConn, `${base}.preflight.sql`, {}, READ_ONLY);
					must('migrate', `${name} preflight ran`, pre.status, 0);
					const rows = pre.out
						.split('\n')
						.filter((l) => l.includes('|'))
						.map((l) => l.split('|'));
					note('migrate', `${name} preflight: ${rows.map(([k, v]) => `${k}=${v}`).join(' ')}`);
					must(
						'migrate',
						`${name} preflight: violations`,
						rows.filter(([k, v]) => k.startsWith('violation') && v !== '0').map(([k, v]) => `${k}=${v}`),
						[],
					);
					must(
						'migrate',
						`${name} preflight: not applied yet`,
						rows.filter(([k, v]) => k === 'already_applied' && v !== 'false').length,
						0,
					);
				}
				const started = Date.now();
				const applied = file(ownerConn, migration);
				must('migrate', `${name} applied${applied.status ? `: ${firstError(applied)}` : ''}`, applied.status, 0);
				note('migrate', `${name} applied in ${Date.now() - started} ms`);
				if (spawnSync('test', ['-f', `${base}.verify.sql`]).status === 0) {
					const v = file(ownerConn, `${base}.verify.sql`);
					must('migrate', `${name} verify ran`, v.status, 0);
					const wrong = v.out
						.split('\n')
						.filter((l) => l.includes('|'))
						.map((l) => l.split('|'))
						.filter(([, value, expected]) => value !== (expected || '0'));
					must(
						'migrate',
						`${name} verify: every value as expected`,
						wrong.map(([k, value, e]) => `${k}=${value} (expected ${e || '0'})`),
						[],
					);
				}
				if (name.startsWith('09')) {
					must(
						'migrate',
						'jobs.job_claim created by M9',
						sql(ownerConn, "SELECT to_regclass('jobs.job_claim') IS NOT NULL").out,
						't',
					);
					must(
						'migrate',
						'SELECT only on jobs.job_claim for the runtime role (fence stays)',
						sql(ownerConn, `GRANT SELECT ON jobs.job_claim TO ${RUNTIME_ROLE}`).status,
						0,
					);
				}
			}
			check(
				'migrate',
				'strict fenced verification (no absent relation)',
				file(ownerConn, resolve(DIR, 'runtime-role.verify.sql'), { expect: 'fenced' })
					.out.split('\n')
					.includes('fenced|0'),
				true,
			);
			check(
				'migrate',
				'jobs.job_claim: runtime role has no write privilege',
				sql(
					ownerConn,
					`SELECT has_table_privilege('${RUNTIME_ROLE}', 'jobs.job_claim', 'INSERT') OR has_table_privilege('${RUNTIME_ROLE}', 'jobs.job_claim', 'UPDATE') OR has_table_privilege('${RUNTIME_ROLE}', 'jobs.job_claim', 'DELETE') OR has_table_privilege('${RUNTIME_ROLE}', 'jobs.job_claim', 'TRUNCATE')`,
				).out,
				'f',
			);
			check(
				'migrate',
				'constraints not validated',
				sql(
					ownerConn,
					"SELECT count(*) FROM pg_constraint c JOIN pg_namespace n ON n.oid = c.connamespace WHERE NOT c.convalidated AND n.nspname NOT IN ('pg_catalog', 'information_schema')",
				).out,
				'0',
			);
			check(
				'migrate',
				'invalid indexes',
				sql(ownerConn, 'SELECT count(*) FROM pg_index WHERE NOT indisvalid').out,
				'0',
			);
			schemaCheck('migrate', ownerConn, 'variant-b.facts');
			const version = file(ownerConn, resolve(DIR, 'schema-version.preflight.sql'), {}, READ_ONLY);
			note('migrate', `schema-version.preflight: ${version.out.split('\n').join(' ')}`);
			gate('migrate');
		}
		console.log(
			'== window open part complete: production is fenced and migrated (Variant B); the candidate can be deployed',
		);
	} else {
		// ── close: after the deployment ──
		const shipTree = spawnSync('git', ['-c', `safe.directory=${ROOT}`, 'rev-parse', `${SHIP}^{tree}`], {
			cwd: ROOT,
			encoding: 'utf8',
		}).stdout.trim();
		check(
			'deploy',
			'the shipped main commit carries the pinned candidate tree (git fetch origin main first)',
			shipTree,
			PIN_TREE,
		);
		const apex = await get(`${SITE}/`);
		check(
			'deploy',
			'v10r.dev redirects to the canonical host',
			`${apex.status} ${apex.location.replace(/\/$/, '')}`,
			`308 ${LIVE}`,
		);
		const site = await get(`${LIVE}/`);
		check('deploy', 'www.v10r.dev serves', site.status, 200);
		check('deploy', 'www.v10r.dev serves the shipped commit', site.text.includes(SHIP as string), true);
		const explorer = await get(`${LIVE}/docs/pattern-library/explorer`);
		check(
			'deploy',
			'pattern explorer names the pinned registry digest',
			explorer.status === 200 && explorer.text.includes(`registry ${REGISTRY_DIGEST}`),
			true,
		);
		const envs = await productionEnvs();
		check(
			'deploy',
			'production environment holds no Neon management key',
			envs.some((e) => e.key === 'NEON_API_KEY'),
			false,
		);
		check(
			'deploy',
			'production environment holds no CRON_SECRET (writers suspended)',
			envs.some((e) => e.key === 'CRON_SECRET'),
			false,
		);
		const graphPassword = await envValue((envs.find((e) => e.key === 'NEO4J_PASSWORD') as VercelEnv).id);
		check('deploy', 'production NEO4J_PASSWORD is accepted by Aura', await graphAccepts(graphPassword), 'accepted');
		check(
			'deploy',
			'the retired graph password is still refused',
			await graphAccepts(env('NEO4J_PASSWORD')),
			'refused',
		);
		check('deploy', 'cron route refuses (no secret configured)', (await get(`${LIVE}/api/cron/due`)).status, 401);
		check(
			'deploy',
			'still fenced and migrated before the close (strict)',
			file(ownerConn, resolve(DIR, 'runtime-role.verify.sql'), { expect: 'fenced' })
				.out.split('\n')
				.includes('fenced|0'),
			true,
		);
		gate('deploy');

		const closed = file(ownerConn, resolve(DIR, 'privilege-fence.close.sql'));
		check('close', `privilege-fence.close.sql${closed.status ? `: ${firstError(closed)}` : ''}`, closed.status, 0);
		check(
			'close',
			'strict granted verification (no absent relation): 0 differences',
			file(ownerConn, resolve(DIR, 'runtime-role.verify.sql'), { expect: 'granted' })
				.out.split('\n')
				.includes('granted|0'),
			true,
		);
		check(
			'close',
			'audit and job-history exceptions',
			sql(
				ownerConn,
				`SELECT string_agg(t || ':' || p, ' ' ORDER BY t) FROM (SELECT table_schema || '.' || table_name AS t, string_agg(privilege_type, ',' ORDER BY privilege_type) AS p FROM information_schema.role_table_grants WHERE grantee = '${RUNTIME_ROLE}' AND table_schema || '.' || table_name IN ('admin.audit_log', 'jobs.job_execution') GROUP BY 1) x`,
			).out,
			'admin.audit_log:DELETE,INSERT,SELECT jobs.job_execution:DELETE,INSERT,SELECT',
		);
		check(
			'close',
			'runtime role: no memberships, owns nothing',
			sql(
				ownerConn,
				`SELECT (SELECT count(*) FROM pg_auth_members m JOIN pg_roles r ON r.oid = m.member WHERE r.rolname = '${RUNTIME_ROLE}') || ',' || (SELECT count(*) FROM pg_class c JOIN pg_roles r ON r.oid = c.relowner WHERE r.rolname = '${RUNTIME_ROLE}')`,
			).out,
			'0,0',
		);
		gate('close');

		for (const migration of spawnSync('bash', [resolve(DIR, 'sequence.sh'), '--defer', 'M6'], { encoding: 'utf8' })
			.stdout.split('\n')
			.filter(Boolean)) {
			const base = migration.replace(/\.sql$/, '');
			if (spawnSync('test', ['-f', `${base}.verify.sql`]).status !== 0) continue;
			const v = file(ownerConn, `${base}.verify.sql`, {}, READ_ONLY);
			const wrong = v.out
				.split('\n')
				.filter((l) => l.includes('|'))
				.map((l) => l.split('|'))
				.filter(([, value, expected]) => value !== (expected || '0'));
			check(
				'compatibility',
				`${base.split('/').at(-1)} verify (read-only)`,
				v.status === 0 ? wrong.map(([k, value]) => `${k}=${value}`) : [firstError(v)],
				[],
			);
		}
		schemaCheck('compatibility', ownerConn, 'variant-b.facts');
		check(
			'compatibility',
			'constraints not validated',
			sql(
				ownerConn,
				"SELECT count(*) FROM pg_constraint c JOIN pg_namespace n ON n.oid = c.connamespace WHERE NOT c.convalidated AND n.nspname NOT IN ('pg_catalog', 'information_schema')",
			).out,
			'0',
		);
		const sessionsByRole = sql(
			ownerConn,
			"SELECT coalesce(string_agg(usename || '=' || n, ' ' ORDER BY usename), '') FROM (SELECT usename, count(*) n FROM pg_stat_activity WHERE datname = current_database() AND backend_type = 'client backend' AND pid <> pg_backend_pid() GROUP BY 1) s",
		).out;
		note('compatibility', `database sessions by role: ${sessionsByRole || 'none'}`);
		for (const path of ['/', '/docs/pattern-library', '/docs/pattern-library/explorer', '/showcases', '/blog']) {
			const r = await get(`${LIVE}${path}`);
			check('compatibility', `GET ${path}`, r.status === 200 || (r.status >= 300 && r.status < 400), true);
		}
		gate('compatibility');

		console.log('== graph inventory (read-only dry run, neo4j-reconcile.ts)');
		const inventory = spawnSync('bun', ['run', resolve(ROOT, 'scripts/db/neo4j-reconcile.ts')], {
			encoding: 'utf8',
			stdio: ['ignore', 'inherit', 'inherit'],
			cwd: ROOT,
			env: { ...process.env, NEON_DATABASE_URL_PROD: urlOf(ownerConn, ownerParams), NEO4J_PASSWORD: graphPassword },
		});
		note('inventory', `neo4j-reconcile exit ${inventory.status}`);
		console.log('== window close part complete');
	}
	process.exit(0);
} catch (e) {
	for (const s of sessions) await s.close().catch(() => {});
	console.log(`  FAIL [run] stopped: ${(e as Error).message}`);
	console.log(`== window ${PART}: stopped with ${failures} failure(s); the state reached is kept, nothing is undone`);
	process.exit(1);
}
