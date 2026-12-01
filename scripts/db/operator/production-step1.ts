/**
 * production-step1 — runbook phase 4, STEP 1 ONLY (ApeDevil, "POE — Final Release Acceptance and
 * Production Preparation", 2026-12-01 §2–§3): the restricted runtime role on PRODUCTION, a
 * schema-only preview database with synthetic data, and the Vercel environment split. Runs on the
 * operator machine. Every credential stays in this process and in Vercel: nothing secret is
 * printed, logged or written to a file. Nothing is deployed; existing deployments keep their
 * frozen environment.
 *
 *   NEON_API_KEY=… NEON_DATABASE_URL_PROD=<owner URL> VERCEL_TOKEN=… \
 *     bun run scripts/db/operator/production-step1.ts [--apply]
 *
 * Without --apply it is a read-only plan: identities, pin, the relations absent before the
 * migrations, the Vercel records it would change (names and targets only).
 *
 * With --apply, in this order (each stops the run on failure, before the next one):
 *   1. preview database   a SCHEMA-ONLY Neon branch `preview-synthetic` from production, created
 *                         BEFORE the production role exists (so the branch never copies it); its
 *                         owner password reset (branch-scoped); proven empty; synthetic seed;
 *                         Variant B (M1–M5, M7–M10); its own runtime role, verified with NO
 *                         absent relation.
 *   2. production role    `runtime-role.create.sql`, `runtime-role.grant.sql`, then
 *                         `runtime-role.verify.sql -v allow_absent=1`; the absent relations must be
 *                         exactly those the approved pending migrations create. Read-only checks
 *                         as the runtime role (no production write). Owner access re-checked.
 *   3. Vercel             every record shared by preview and production becomes production-only
 *                         (production values untouched, except `NEON_DATABASE_URL_PROD`, which
 *                         becomes the runtime role's URL); preview gets its own database URL,
 *                         its own generated secrets, placeholders where the app requires a name,
 *                         and nothing for the graph, Neon management, storage, cache, mail, bots
 *                         or push. Verified by listing names and targets.
 */
import { spawnSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { resolve } from 'node:path';

const APPLY = process.argv.includes('--apply');
const PROJECT = 'broad-night-71900850';
const PRODUCTION = 'br-lingering-hat-aghwnu5y';
const VERCEL_PROJECT = 'prj_1ILTSUSPcSVo9rmLA9IhIod6zzcN';
const VERCEL_TEAM = 'team_IVXwC6zuqs8ydqkq9advPv4w';
const PIN = '62ceb2030b13b310ba1b7256eef9aff28bafa60d';
const PREVIEW_BRANCH_NAME = 'preview-synthetic';
const RUNTIME_ROLE = 'v10r_app_poe_20261201';
const OWNER_ROLE = 'neondb_owner';
const DATABASE = 'neondb';
/** Relations of the manifest that only the approved pending migrations create. */
const EXPECTED_ABSENT = ['jobs.job_claim'];

const ROOT = resolve(import.meta.dir, '../../..');
const DIR = resolve(ROOT, 'scripts/db/changes/poe-stage-8');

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
	if (!check(section, name, observed, expected)) throw new Error(`${section}: ${name} failed, stopping`);
}

for (const name of ['NEON_API_KEY', 'NEON_DATABASE_URL_PROD', ...(APPLY ? ['VERCEL_TOKEN'] : [])]) {
	if (!process.env[name]) {
		console.error(`[production-step1] ${name} is not set`);
		process.exit(2);
	}
}

// ── control planes (keys only in headers; response bodies never printed) ──
async function neon<T>(method: string, path: string, body?: unknown): Promise<T> {
	const res = await fetch(`https://console.neon.tech/api/v2${path}`, {
		method,
		headers: {
			Authorization: `Bearer ${process.env.NEON_API_KEY}`,
			Accept: 'application/json',
			'Content-Type': 'application/json',
		},
		body: body ? JSON.stringify(body) : undefined,
	});
	if (!res.ok) throw new Error(`Neon API ${method} ${path.split('/').slice(0, 4).join('/')}…: HTTP ${res.status}`);
	return (await res.json()) as T;
}
async function settle(operations: { id: string }[] = []) {
	for (const op of operations) {
		for (let i = 0; i < 180; i++) {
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
		headers: { Authorization: `Bearer ${process.env.VERCEL_TOKEN}`, 'Content-Type': 'application/json' },
		body: body ? JSON.stringify(body) : undefined,
	});
	if (!res.ok) throw new Error(`Vercel API ${method} ${path.split('?')[0]}: HTTP ${res.status}`);
	return (await res.json()) as T;
}
const listEnvs = async () =>
	(await vercel<{ envs: VercelEnv[] }>('GET', `/v10/projects/${VERCEL_PROJECT}/env`)).envs.map(
		({ id, key, target, type }) => ({ id, key, target: [...target].sort(), type }),
	);

// ── PostgreSQL through psql (passwords only in the child's environment) ──
interface Conn {
	host: string;
	user: string;
	password: string;
}
function psql(conn: Conn, args: string[], input?: string, env: Record<string, string> = {}) {
	const result = spawnSync('psql', ['-X', '-q', '-At', '-v', 'ON_ERROR_STOP=1', ...args], {
		encoding: 'utf8',
		input,
		cwd: DIR,
		env: {
			...process.env,
			...env,
			PGHOST: conn.host,
			PGUSER: conn.user,
			PGPASSWORD: conn.password,
			PGDATABASE: DATABASE,
			PGSSLMODE: 'require',
		},
	});
	const out = `${result.stdout}${result.stderr}`.trim();
	return { status: result.status ?? 1, out, errors: out.split('\n').filter((l) => /\b(ERROR|FATAL)\b/.test(l)) };
}
const sql = (conn: Conn, statement: string) => psql(conn, ['-c', statement]);
const file = (conn: Conn, name: string, vars: Record<string, string> = {}, env: Record<string, string> = {}) =>
	psql(
		conn,
		[...Object.entries(vars).flatMap(([k, v]) => ['-v', `${k}=${v}`]), '-f', resolve(DIR, name)],
		undefined,
		env,
	);
const pooled = (host: string) => (host.includes('-pooler') ? host : host.replace(/^([^.]+)/, '$1-pooler'));
const direct = (host: string) => host.replace('-pooler', '');
const urlOf = (user: string, password: string, host: string, params: string) =>
	`postgresql://${encodeURIComponent(user)}:${encodeURIComponent(password)}@${host}/${DATABASE}${params}`;
const secret = (bytes = 32) => randomBytes(bytes).toString('hex');

try {
	// ── 0. pin and identity (read-only) ──
	const blob = (path: string, ref?: string) =>
		spawnSync(
			'git',
			['-c', `safe.directory=${ROOT}`, ...(ref ? ['rev-parse', `${ref}:${path}`] : ['hash-object', path])],
			{
				cwd: ROOT,
				encoding: 'utf8',
			},
		).stdout.trim();
	for (const f of [
		'runtime-role.manifest.sql',
		'runtime-role.create.sql',
		'runtime-role.grant.sql',
		'runtime-role.verify.sql',
		'migrations.manifest',
		'sequence.sh',
	]) {
		const path = `scripts/db/changes/poe-stage-8/${f}`;
		must('pin', `${f} is the approved candidate's file`, blob(path) === blob(path, PIN), true);
	}
	const owner = new URL(process.env.NEON_DATABASE_URL_PROD as string);
	must('identity', 'owner URL user', decodeURIComponent(owner.username), OWNER_ROLE);
	must('identity', 'owner URL database', owner.pathname.slice(1), DATABASE);
	const ownerParams = owner.search || '?sslmode=require';
	const prodOwner: Conn = {
		host: direct(owner.hostname),
		user: OWNER_ROLE,
		password: decodeURIComponent(owner.password),
	};
	const { branches } = await neon<{
		branches: { id: string; name: string; default: boolean; parent_id?: string; init_source?: string }[];
	}>('GET', `/projects/${PROJECT}/branches`);
	must(
		'identity',
		'production branch is the project default',
		branches.find((b) => b.id === PRODUCTION)?.default,
		true,
	);
	// A preview branch left by an earlier run that stopped right after creating it is adopted only
	// if it is exactly that: schema-only, a child of production, not the default (its emptiness is
	// proven again below). Anything else stops the run.
	const leftover = branches.filter((b) => b.name === PREVIEW_BRANCH_NAME);
	must('identity', `at most one branch named ${PREVIEW_BRANCH_NAME}`, leftover.length <= 1, true);
	note(
		'identity',
		leftover.length
			? `existing ${PREVIEW_BRANCH_NAME} ${leftover[0].id} will be adopted if schema-only`
			: `no ${PREVIEW_BRANCH_NAME} yet`,
	);
	const { endpoints: prodEndpoints } = await neon<{ endpoints: { id: string; host: string }[] }>(
		'GET',
		`/projects/${PROJECT}/branches/${PRODUCTION}/endpoints`,
	);
	must(
		'identity',
		"owner URL's host is the production endpoint",
		prodEndpoints.some((e) => e.host === prodOwner.host),
		true,
	);
	must('identity', 'owner access, direct', sql(prodOwner, 'SELECT current_user').out, OWNER_ROLE);
	must('identity', 'owner access, pooled', sql({ ...prodOwner, host: pooled(prodOwner.host) }, 'SELECT 1').out, '1');
	must(
		'identity',
		`production has no ${RUNTIME_ROLE} yet`,
		sql(prodOwner, `SELECT count(*) FROM pg_roles WHERE rolname = '${RUNTIME_ROLE}'`).out,
		'0',
	);
	const absent = psql(
		prodOwner,
		['-f', '-'],
		`\\ir runtime-role.manifest.sql\nSELECT string_agg(relation, ',' ORDER BY relation) FROM runtime_manifest WHERE to_regclass(relation) IS NULL;\n`,
	);
	must(
		'identity',
		'manifest relations absent before the migrations',
		absent.out.split('\n').at(-1),
		EXPECTED_ABSENT.join(','),
	);
	// NEON_DATABASE_URL_PROD first: if the API refuses the change, it refuses before anything moved.
	const shared = (await listEnvs())
		.filter((e) => e.target.includes('preview') && e.target.includes('production'))
		.sort((a, b) => Number(b.key === 'NEON_DATABASE_URL_PROD') - Number(a.key === 'NEON_DATABASE_URL_PROD'));
	note('vercel', `records shared by preview and production: ${shared.length} (${shared.map((e) => e.key).join(', ')})`);
	if (!APPLY) {
		console.log(
			failures === 0 ? '== plan checked (read-only); run again with --apply' : `== plan: ${failures} failure(s)`,
		);
		process.exit(failures === 0 ? 0 : 1);
	}

	// ── 1. preview database: schema-only, synthetic, its own credentials ──
	type PreviewBranch = { id: string; parent_id: string; default: boolean; init_source?: string };
	let previewBranch: PreviewBranch;
	let previewEndpoint: { id: string; host: string; branch_id: string };
	if (leftover.length) {
		previewBranch = (await neon<{ branch: PreviewBranch }>('GET', `/projects/${PROJECT}/branches/${leftover[0].id}`))
			.branch;
		const { endpoints } = await neon<{ endpoints: { id: string; host: string; branch_id: string }[] }>(
			'GET',
			`/projects/${PROJECT}/branches/${previewBranch.id}/endpoints`,
		);
		must('preview', 'adopted branch has exactly one endpoint', endpoints.length, 1);
		previewEndpoint = endpoints[0];
	} else {
		const created = await neon<{
			branch: PreviewBranch;
			endpoints: { id: string; host: string; branch_id: string }[];
			operations: { id: string }[];
		}>('POST', `/projects/${PROJECT}/branches`, {
			branch: { parent_id: PRODUCTION, name: PREVIEW_BRANCH_NAME, init_source: 'schema-only' },
			endpoints: [{ type: 'read_write' }],
		});
		await settle(created.operations);
		previewBranch = created.branch;
		previewEndpoint = created.endpoints[0];
	}
	const previewId = previewBranch.id;
	note('preview', `branch ${previewId}, endpoint ${previewEndpoint.id}`);
	// Neon accepts `schema-only` and reports it as `parent-schema` (a full copy reads `parent-data`).
	must('preview', 'branch is schema-only', previewBranch.init_source, 'parent-schema');
	// A schema-only branch is a root branch: Neon records no parent for it (observed). Its origin is
	// proven by its schema instead, after the owner reset below: the same tables as production.
	must('preview', 'branch has no data parent (schema-only root)', previewBranch.parent_id ?? null, null);
	must(
		'preview',
		'branch is not production and not the default',
		previewId !== PRODUCTION && !previewBranch.default,
		true,
	);
	must('preview', 'endpoint belongs to the preview branch', previewEndpoint.branch_id, previewId);
	must(
		'preview',
		'endpoint is not a production endpoint',
		prodEndpoints.some((e) => e.id === previewEndpoint.id),
		false,
	);
	const reset = await neon<{ role: { password: string }; operations: { id: string }[] }>(
		'POST',
		`/projects/${PROJECT}/branches/${previewId}/roles/${OWNER_ROLE}/reset_password`,
	);
	await settle(reset.operations);
	const previewOwner: Conn = { host: previewEndpoint.host, user: OWNER_ROLE, password: reset.role.password };
	must('preview', 'production owner password still works after the preview reset', sql(prodOwner, 'SELECT 1').out, '1');
	// The reset password reaches the endpoint after the operation settles, not always at once:
	// wait (bounded) until the preview owner can log in, and report a failure as its error line.
	let previewLogin = sql(previewOwner, 'SELECT 1');
	for (let attempt = 0; attempt < 12 && previewLogin.out !== '1'; attempt++) {
		await new Promise((r) => setTimeout(r, 5000));
		previewLogin = sql(previewOwner, 'SELECT 1');
	}
	must(
		'preview',
		'preview owner logs in with its new password',
		previewLogin.out === '1' ? '1' : (previewLogin.errors[0] ?? 'no output'),
		'1',
	);
	// One row per table, compared as sets: a mismatch names the tables (names only, no data).
	const tables = (conn: Conn) => {
		const r = sql(
			conn,
			"SELECT schemaname || '.' || tablename FROM pg_tables WHERE schemaname NOT IN ('pg_catalog', 'information_schema') ORDER BY schemaname, tablename",
		);
		if (r.status !== 0) throw new Error(`table list failed: ${r.errors[0] ?? 'no output'}`);
		return r.out.split('\n').filter(Boolean);
	};
	const previewTables = tables(previewOwner);
	const prodTables = tables(prodOwner);
	const onlyPreview = previewTables.filter((t) => !prodTables.includes(t));
	const onlyProd = prodTables.filter((t) => !previewTables.includes(t));
	note('preview', `tables: preview ${previewTables.length}, production ${prodTables.length}`);
	must(
		'preview',
		'same tables as production (schema copied from production)',
		`only preview: ${onlyPreview.join(' ') || '-'}; only production: ${onlyProd.join(' ') || '-'}`,
		'only preview: -; only production: -',
	);
	must(
		'preview',
		'no production rows (every application table empty)',
		psql(
			previewOwner,
			['-f', '-'],
			`SELECT coalesce(sum((xpath('/row/n/text()', query_to_xml(format('SELECT count(*) AS n FROM %I.%I', schemaname, tablename), false, true, '')))[1]::text::bigint), 0) FROM pg_tables WHERE schemaname NOT IN ('pg_catalog', 'information_schema', 'drizzle');\n`,
		).out,
		'0',
	);
	const seeded = file(previewOwner, 'rehearsal-seed.sql');
	must('preview', 'synthetic seed loaded', seeded.status, 0);
	const sequence = spawnSync('bash', [resolve(DIR, 'sequence.sh'), '--defer', 'M6'], { encoding: 'utf8' })
		.stdout.split('\n')
		.filter(Boolean);
	for (const migration of sequence) {
		const base = migration
			.replace(/\.sql$/, '')
			.split('/')
			.pop() as string;
		const run = psql(previewOwner, ['-f', migration]);
		if (!check('preview', `${base} applied`, run.status, 0)) {
			console.log(
				run.errors
					.slice(0, 3)
					.map((l) => `       ${l}`)
					.join('\n'),
			);
			throw new Error('preview migration failed, stopping');
		}
	}
	const previewPassword = secret(24);
	const previewRuntime = file(previewOwner, 'runtime-role.create.sql', {}, { V10R_RUNTIME_PASSWORD: previewPassword });
	must('preview', 'runtime role created', previewRuntime.status, 0);
	must('preview', 'manifest granted', file(previewOwner, 'runtime-role.grant.sql').status, 0);
	const previewVerify = file(previewOwner, 'runtime-role.verify.sql', { expect: 'granted' });
	must('preview', 'verified with no absent relation', previewVerify.out.split('\n').includes('granted|0'), true);
	const previewUrl = urlOf(RUNTIME_ROLE, previewPassword, pooled(previewOwner.host), '?sslmode=require');

	// ── 2. production runtime role ──
	const runtimePassword = secret(24);
	const create = file(prodOwner, 'runtime-role.create.sql', {}, { V10R_RUNTIME_PASSWORD: runtimePassword });
	if (!check('production', 'runtime role created', create.status, 0)) {
		console.log(
			create.errors
				.slice(0, 3)
				.map((l) => `       ${l}`)
				.join('\n'),
		);
		throw new Error('production role creation failed, stopping');
	}
	const grant = file(prodOwner, 'runtime-role.grant.sql');
	must('production', 'manifest applied to the existing relations', grant.status, 0);
	note(
		'production',
		grant.out
			.split('\n')
			.filter((l) => /^\d+\|\d+$/.test(l))
			.map((l) => `granted|absent ${l}`)
			.join(' '),
	);
	const verify = file(prodOwner, 'runtime-role.verify.sql', { expect: 'granted', allow_absent: '1' });
	if (
		!check(
			'production',
			'effective privileges equal the manifest (allow_absent)',
			verify.out.split('\n').includes('granted|0'),
			true,
		)
	)
		console.log(
			verify.out
				.split('\n')
				.filter((l) => l.includes('|') && !l.startsWith('granted'))
				.slice(0, 20)
				.join('\n'),
		);
	const facts = sql(
		prodOwner,
		`SELECT concat_ws(',', rolcanlogin, rolsuper, rolcreatedb, rolcreaterole, rolreplication, rolbypassrls, rolinherit,
			(SELECT count(*) FROM pg_auth_members WHERE member = r.oid),
			(SELECT count(*) FROM pg_class WHERE relowner = r.oid),
			array_to_string(rolconfig, ';'))
		 FROM pg_roles r WHERE rolname = '${RUNTIME_ROLE}'`,
	).out;
	check(
		'production',
		'login,super,createdb,createrole,replication,bypassrls,inherit,memberships,owned relations,settings',
		facts,
		't,f,f,f,f,f,f,0,0,hnsw.iterative_scan=relaxed_order',
	);
	check(
		'production',
		'audit and job-history exceptions',
		sql(
			prodOwner,
			`SELECT string_agg(t || ':' || array_to_string(ARRAY(SELECT p FROM unnest(ARRAY['SELECT','INSERT','UPDATE','DELETE','TRUNCATE','TRIGGER']) p WHERE has_table_privilege('${RUNTIME_ROLE}', t, p)), ','), ' ' ORDER BY t) FROM unnest(ARRAY['admin.audit_log','jobs.job_execution']) t`,
		).out,
		'admin.audit_log:SELECT,INSERT,DELETE jobs.job_execution:SELECT,INSERT,DELETE',
	);
	const runtimeConn: Conn = { host: pooled(prodOwner.host), user: RUNTIME_ROLE, password: runtimePassword };
	check(
		'production',
		'runtime role connects (pooled, read-only check)',
		sql(runtimeConn, 'SELECT current_user').out,
		RUNTIME_ROLE,
	);
	check(
		'production',
		'runtime role: hnsw.iterative_scan',
		sql(runtimeConn, 'SHOW hnsw.iterative_scan').out,
		'relaxed_order',
	);
	check(
		'production',
		'runtime role cannot create (DDL refused)',
		sql(runtimeConn, 'CREATE TABLE public.__step1_probe ()').status !== 0,
		true,
	);
	check('production', 'owner access after, direct', sql(prodOwner, 'SELECT 1').out, '1');
	check(
		'production',
		'owner access after, pooled',
		sql({ ...prodOwner, host: pooled(prodOwner.host) }, 'SELECT 1').out,
		'1',
	);
	if (failures > 0) throw new Error('production verification failed: Vercel left unchanged');
	const runtimeUrl = urlOf(RUNTIME_ROLE, runtimePassword, owner.hostname, ownerParams);

	// ── 3. Vercel: production-only shared records, a separate preview ──
	for (const env of shared) {
		await vercel('PATCH', `/v9/projects/${VERCEL_PROJECT}/env/${env.id}`, {
			target: ['production'],
			...(env.key === 'NEON_DATABASE_URL_PROD' ? { value: runtimeUrl } : {}),
		});
	}
	const PLACEHOLDER = 'preview-disabled';
	const previewValues: Record<string, string> = {
		NEON_DATABASE_URL_PROD: previewUrl,
		BETTER_AUTH_SECRET: secret(32),
		BETTER_AUTH_URL: 'https://preview.v10r.invalid',
		ENCRYPTION_KEY: secret(32),
		ALTCHA_HMAC_KEY: secret(32),
		CRON_SECRET: secret(32),
		MCP_ADMIN_TOKEN: secret(32),
		MCP_PRIVATE_TOKEN: secret(32),
		MCP_SELF_TRAFFIC_TOKEN: secret(32),
		MCP_TELEMETRY_SALT: secret(32),
		GITHUB_CLIENT_ID: PLACEHOLDER,
		GITHUB_CLIENT_SECRET: PLACEHOLDER,
		GOOGLE_CLIENT_ID: PLACEHOLDER,
		GOOGLE_CLIENT_SECRET: PLACEHOLDER,
	};
	for (const [key, value] of Object.entries(previewValues)) {
		await vercel('POST', `/v10/projects/${VERCEL_PROJECT}/env`, { key, value, type: 'sensitive', target: ['preview'] });
	}
	const after = await listEnvs();
	const previewKeys = after
		.filter((e) => e.target.includes('preview'))
		.map((e) => e.key)
		.sort();
	check('vercel', 'preview variables (names)', previewKeys, Object.keys(previewValues).sort());
	check(
		'vercel',
		'no record shared by preview and production',
		after.filter((e) => e.target.includes('preview') && e.target.includes('production')).length,
		0,
	);
	const productionKeys = after
		.filter((e) => e.target.includes('production'))
		.map((e) => e.key)
		.sort();
	check(
		'vercel',
		'production keeps every variable it had',
		shared.every((e) => productionKeys.includes(e.key)),
		true,
	);
	note('vercel', 'existing deployments keep the environment they were built with; nothing was deployed');
} catch (e) {
	failures++;
	console.log(`  FAIL [run] stopped: ${(e as Error).message}`);
}
console.log(failures === 0 ? (APPLY ? '== step 1 applied and verified' : '') : `== step 1: ${failures} failure(s)`);
process.exit(failures === 0 ? 0 : 1);
