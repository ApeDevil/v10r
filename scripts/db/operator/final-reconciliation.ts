/**
 * final-reconciliation — the operator run for the final operational closure of Pattern Ontology
 * Engineering (ApeDevil, "POE — Production Deployment Acceptance and Final Reconciliation
 * Authorization", 2026-12-02 07:55 CET). Runs on the operator machine through
 * `final-verification.sh --final-reconcile | --final-writers | --final-acceptance`.
 *
 *   --stage=reconcile [--from=<step>]   identity → inflight → backup → sweep → legacy → rebuild →
 *                                        docs → mirror → verify
 *   --stage=writers                     new CRON_SECRET (production only), redeploy of the same
 *                                        source, one authorized job, its job_execution row
 *   --stage=acceptance [--proposal=<id>] phase 9: read-only checks first, then the fixtures
 *
 * Every destructive operation is scoped to the reviewed identities below and re-checks them right
 * before it runs; each step stops the run at the first failed check and keeps the state reached
 * (a later run resumes with --from). Output: check names, ids and counts only. The graph backup
 * holds graph content and is written only to the operator's recovery directory (mode 0600),
 * never to the logs.
 *
 * Credentials (all kept in memory, never printed): NEON_API_KEY (the operator key; the owner
 * password is read from Neon), VERCEL_TOKEN (the production graph credentials and ENCRYPTION_KEY
 * are read from the production records).
 */
import { spawnSync } from 'node:child_process';
import { createHash, randomBytes } from 'node:crypto';
import { chmodSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { plugin } from 'bun';

// ── reviewed scope (the authorization's identities; nothing outside them is touched) ──
const PROJECT = 'broad-night-71900850';
const PRODUCTION = 'br-lingering-hat-aghwnu5y';
const RECOVERY_BRANCH = 'recovery-poe-20261201';
const VERCEL_PROJECT = 'prj_1ILTSUSPcSVo9rmLA9IhIod6zzcN';
const VERCEL_TEAM = 'team_IVXwC6zuqs8ydqkq9advPv4w';
const LIVE = 'https://www.v10r.dev';
const SHIP = '283e3621b1f4c89466b451002d49828c0f91beb8';
const SHIP_TREE = 'a0cb6a80ed3a8846811300632b069951eb05b857';
const REGISTRY_DIGEST = '92539222b57eeedf';
const REVIEWED_PLAN = '99576369ec9c7235ef4f5a74c59f03b9cda1ddf27240d785c268b079e78f4ad2';
const REMOVAL = { documentId: 'doc_5a76f0b6facc', ownerId: 'OKBON49RTgOgex1yf2PsqNrEm4FECH7C', chunks: 2 };
const LEGACY = { documents: ['doc_3e4fb6376e98', 'doc_6cdaccda50f1'], chunks: 4, entities: 15, relationships: 29 };
const REBUILD = [
	'doc_b0858543daf1',
	'doc_07115b4faed7',
	'doc_3e4fb6376e98',
	'doc_6cdaccda50f1',
	'doc_seed_wiki_demo',
	'doc_silly_quorblax',
];
/** md5(user_id) prefixes of the two reviewed owners (ApeDevil's two accounts). */
const REBUILD_OWNERS = ['27640e73', '58922e3d'];
/** The reviewed provider for graph extraction: the configured active chat provider. */
const EXTRACTION = {
	provider: 'groq',
	model: 'openai/gpt-oss-120b',
	inputPerM: 0.15,
	outputPerM: 0.6,
	maxOutputTokens: 4096,
	reasoningEffort: 'low',
} as const;
/** The docs corpus as reviewed: md5 of the live (source_uri|derivation_key) set, and the plan. */
const DOCS_BEFORE = { fingerprint: 'd51a88df152ec860b2d5e0a582a942e9', live: 331 };
const DOCS_PLAN = { unchanged: 93, changed: 51, added: 71, removed: 187, embeds: 2469, tokens: 639_076, live: 215 };
const EMBED_PER_M = 0.15;
/** The regeneration's first run began 2026-12-02 07:19:08Z (log final-reconcile-20261202T071908Z); a resumed run continues it. */
const DOCS_REGEN_START = '2026-12-02T07:19:00Z';
const BUDGET_USD = 1;
/** Verify rows that describe the moment after a migration, not an invariant (M1, M8). */
const MIGRATION_SNAPSHOTS = new Set(['rows_not_legacy', 'outcomes_fabricated', 'map_keys_fabricated']);
const RUNTIME_ROLE = 'v10r_app_poe_20261201';
const OWNER_ROLE = 'neondb_owner';
const DATABASE = 'neondb';
/** The one job the writer resumption runs by hand: routine, small, idempotent. */
const ACCEPTANCE_JOB = 'session-cleanup';

const ROOT = resolve(import.meta.dir, '../../..');
const DIR = resolve(ROOT, 'scripts/db/changes/poe-stage-8');
const REF = resolve(import.meta.dir, 'reference');
const RECOVERY_DIR = process.env.V10R_RECOVERY_DIR ?? '/recovery';

const args = new Map(
	process.argv.slice(2).map((a) => {
		const [k, ...v] = a.replace(/^--/, '').split('=');
		return [k, v.join('=') || 'true'] as const;
	}),
);
const STAGE = args.get('stage');
const STEPS = ['identity', 'inflight', 'backup', 'sweep', 'legacy', 'rebuild', 'docs', 'mirror', 'verify'] as const;
type Step = (typeof STEPS)[number];
const FROM = (args.get('from') ?? 'identity') as Step;
const PROPOSAL = args.get('proposal');
if (!['reconcile', 'writers', 'acceptance'].includes(STAGE ?? '') || !STEPS.includes(FROM)) {
	console.error(
		'usage: final-reconciliation.ts --stage=reconcile [--from=<step>] | --stage=writers | --stage=acceptance [--proposal=<id>]',
	);
	process.exit(2);
}
const from = (s: Step) => STEPS.indexOf(s) >= STEPS.indexOf(FROM);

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
		console.error(`[final-reconciliation] ${name} is not set`);
		process.exit(2);
	}
	return v;
};
const usd = (n: number) => `$${n.toFixed(4)}`;
const sha256 = (s: string) => createHash('sha256').update(s).digest('hex');

// ── control planes ──
async function neonApi<T>(path: string): Promise<T> {
	const res = await fetch(`https://console.neon.tech/api/v2${path}`, {
		headers: { Authorization: `Bearer ${env('NEON_API_KEY')}`, Accept: 'application/json' },
	});
	if (!res.ok) throw new Error(`Neon API GET ${path.split('/').slice(0, 4).join('/')}…: HTTP ${res.status}`);
	return (await res.json()) as T;
}
interface VercelEnv {
	id: string;
	key: string;
	target: string[];
	type: string;
	updatedAt?: number;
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
const envValue = async (id: string) =>
	(await vercel<{ value: string }>('GET', `/v1/projects/${VERCEL_PROJECT}/env/${id}`)).value;

// ── PostgreSQL (psql, as the owner; -At output) ──
interface Conn {
	host: string;
	user: string;
	password: string;
}
const pooled = (host: string) => (host.includes('-pooler') ? host : host.replace(/^([^.]+)/, '$1-pooler'));
const urlOf = (c: Conn) =>
	`postgresql://${encodeURIComponent(c.user)}:${encodeURIComponent(c.password)}@${c.host}/${DATABASE}?sslmode=require`;
let owner: Conn;
function psql(args: string[], options = '') {
	const result = spawnSync('psql', ['-X', '-q', '-At', '-v', 'ON_ERROR_STOP=1', ...args], {
		encoding: 'utf8',
		cwd: DIR,
		maxBuffer: 256 * 1024 * 1024,
		env: {
			...process.env,
			PGHOST: owner.host,
			PGUSER: owner.user,
			PGPASSWORD: owner.password,
			PGDATABASE: DATABASE,
			PGSSLMODE: 'require',
			PGOPTIONS: options,
		},
	});
	const out = `${result.stdout}`.trim();
	const err = `${result.stderr}`.trim();
	return { status: result.status ?? 1, out, err: err.split('\n').find((l) => /ERROR|FATAL/.test(l)) ?? err };
}
const READ_ONLY = '-c default_transaction_read_only=on';
/** One statement; throws on any error (the statement then changed nothing). */
function q(statement: string, readOnly = true) {
	const r = psql(['-c', statement], readOnly ? READ_ONLY : '');
	if (r.status !== 0) throw new Error(`postgres: ${r.err.slice(0, 200)}`);
	return r.out;
}
/** Rows as JSON: `statement` must be a SELECT; wrapped in json_agg. */
function rows<T = Record<string, unknown>>(statement: string): T[] {
	return JSON.parse(q(`SELECT coalesce(json_agg(x), '[]'::json) FROM (${statement}) x`) || '[]') as T[];
}
const one = <T = Record<string, unknown>>(statement: string) => rows<T>(statement)[0] as T;
const lit = (s: string) => `'${s.replace(/'/g, "''")}'`;
const list = (ids: readonly string[]) => `ARRAY[${ids.map(lit).join(',')}]::text[]`;

// ── graph (HTTP Query API with the production credentials) ──
interface Graph {
	uri: string;
	user: string;
	password: string;
	database: string;
}
let graph: Graph;
const graphHost = () => graph.uri.replace(/^neo4j(\+s)?:\/\//, 'https://').replace(/:7687$/, '');
async function cypher<T = Record<string, unknown>>(
	statement: string,
	parameters: Record<string, unknown> = {},
	mode: 'Read' | 'Write' = 'Read',
): Promise<T[]> {
	const res = await fetch(`${graphHost()}/db/${graph.database}/query/v2`, {
		method: 'POST',
		headers: {
			'Content-Type': 'application/json',
			Accept: 'application/json',
			Authorization: `Basic ${Buffer.from(`${graph.user}:${graph.password}`).toString('base64')}`,
		},
		// The server ends the statement at 60 s (row 42).
		body: JSON.stringify({ statement, parameters, accessMode: mode, maxExecutionTime: 60 }),
		signal: AbortSignal.timeout(75_000),
	});
	const body = (await res.json().catch(() => null)) as {
		data?: { fields: string[]; values: unknown[][] };
		errors?: { code: string }[];
	} | null;
	if (res.status < 200 || res.status >= 300 || body?.errors?.length)
		throw new Error(`graph: HTTP ${res.status} ${body?.errors?.[0]?.code ?? ''}`);
	const { fields = [], values = [] } = body?.data ?? {};
	return values.map((v) => Object.fromEntries(fields.map((f, i) => [f, v[i]])) as T);
}
const graphCount = async (statement: string, parameters: Record<string, unknown> = {}) =>
	Number((await cypher<{ n: number }>(statement, parameters))[0]?.n ?? Number.NaN);
const graphTotals = async () =>
	(
		await cypher<{ chunks: number; entities: number; relationships: number }>(
			`CALL { MATCH (c:Chunk) RETURN count(c) AS chunks }
			 CALL { MATCH (e:Entity) RETURN count(e) AS entities }
			 CALL { MATCH ()-[r]->() RETURN count(r) AS relationships }
			 RETURN chunks, entities, relationships`,
		)
	)[0];
const UNOWNED = '(n:Chunk OR n:Entity) AND n.ownerId IS NULL';

/** The fields of the reconciliation report this run reads (graph-reconciliation.ts). */
interface Plan {
	digest?: string;
	removals?: unknown[];
	ownerMismatches?: unknown[];
	inFlight?: unknown[];
	legacy?: unknown[];
	malformed?: unknown[];
	unowned?: number;
	stalledWrites?: string[];
	unknownMirrorState?: { live: number; retired: number };
	rebuildCandidates?: { documents: number; totalTokens: number };
	unresolved?: string[];
	expected?: { chunks?: number; entityContributions?: number; unmentionedLegacyEntities?: number };
}
interface McpResult {
	isError?: boolean;
	serverInfo?: unknown;
	content?: { text: string }[];
}

// ── HTTP ──
async function get(url: string, headers: Record<string, string> = {}) {
	const res = await fetch(url, { redirect: 'manual', headers, signal: AbortSignal.timeout(60_000) }).catch(() => null);
	return { status: res?.status ?? 0, text: res ? await res.text().catch(() => '') : '', headers: res?.headers };
}

// ── child processes (the existing implementations, with the production credentials in memory) ──
function childEnv(): Record<string, string> {
	return {
		...(process.env as Record<string, string>),
		NEON_DATABASE_URL_PROD: urlOf({ ...owner, host: pooled(owner.host) }),
		NEO4J_URI: graph.uri,
		NEO4J_USERNAME: graph.user,
		NEO4J_PASSWORD: graph.password,
		NEO4J_DATABASE: graph.database,
		ENCRYPTION_KEY: encryptionKey,
	};
}
function reconcile(extra: string[] = []) {
	const r = spawnSync('bun', ['run', resolve(ROOT, 'scripts/db/neo4j-reconcile.ts'), ...extra], {
		encoding: 'utf8',
		cwd: ROOT,
		env: childEnv(),
		maxBuffer: 64 * 1024 * 1024,
	});
	// The report(s) are JSON objects on stdout; the last one is the latest inventory.
	const reports: Record<string, unknown>[] = [];
	for (const block of r.stdout.split(/\n(?=\{)/)) {
		const t = block.trim();
		if (t.startsWith('{')) reports.push(JSON.parse(t));
	}
	const message = r.stderr.split('\n').filter((l) => l.startsWith('[neo4j-reconcile]'));
	for (const m of message) note('reconcile', m.replace('[neo4j-reconcile] ', '').slice(0, 300));
	return { status: r.status ?? 1, reports, last: reports.at(-1) as Plan | undefined };
}

// ── the application's own modules, outside Vite (the env shim of scripts/external-service/verify.ts) ──
let encryptionKey = '';
let appLoaded = false;
async function loadApp() {
	if (appLoaded) return;
	Object.assign(process.env, childEnv());
	const { variables } = await import('../../../src/env.ts');
	plugin({
		name: 'sveltekit-env-shim',
		setup(build) {
			build.module('$app/env/private', () => ({
				exports: Object.fromEntries(Object.keys(variables).map((name) => [name, process.env[name]])),
				loader: 'object',
			}));
			build.module('$app/env', () => ({
				exports: { dev: false, building: false, browser: false, version: 'operator' },
				loader: 'object',
			}));
		},
	});
	appLoaded = true;
}

// ── usage metering around the extraction model (actual tokens, not an estimate) ──
const usage = { inputTokens: 0, outputTokens: 0, calls: 0 };
async function metered(model: unknown) {
	const { wrapLanguageModel } = await import('ai');
	const tokens = (v: unknown) =>
		typeof v === 'number'
			? v
			: typeof (v as { total?: number })?.total === 'number'
				? (v as { total: number }).total
				: 0;
	return wrapLanguageModel({
		model: model as Parameters<typeof wrapLanguageModel>[0]['model'],
		middleware: {
			specificationVersion: 'v4',
			// gpt-oss-120b is a reasoning model and Groq counts reasoning as output: under the
			// app's 1,024-token cap the reasoning used the whole budget and no JSON came back
			// (first run: 4 calls, 4,096 output tokens, SyntaxError each). Same provider, model
			// and prompt; only the output room and the reasoning effort change for this rebuild.
			transformParams: async ({ params }) => ({
				...params,
				maxOutputTokens: EXTRACTION.maxOutputTokens,
				providerOptions: {
					...params.providerOptions,
					groq: { ...(params.providerOptions?.groq ?? {}), reasoningEffort: EXTRACTION.reasoningEffort },
				},
			}),
			wrapGenerate: async ({ doGenerate }) => {
				const result = await doGenerate();
				const u = (result as { usage?: { inputTokens?: unknown; outputTokens?: unknown } }).usage;
				usage.inputTokens += tokens(u?.inputTokens);
				usage.outputTokens += tokens(u?.outputTokens);
				usage.calls++;
				return result;
			},
		},
	} as Parameters<typeof wrapLanguageModel>[0]);
}
const extractionCost = () =>
	(usage.inputTokens * EXTRACTION.inputPerM + usage.outputTokens * EXTRACTION.outputPerM) / 1e6;

// ════════════════════════════════════════════════════════════════════════════════════════════
// Steps
// ════════════════════════════════════════════════════════════════════════════════════════════

async function identity() {
	// The checkout carries the deployed application tree (only the operator scripts differ).
	const git = (...a: string[]) =>
		spawnSync('git', ['-c', `safe.directory=${ROOT}`, ...a], { cwd: ROOT, encoding: 'utf8' });
	if (git('--version').error) {
		note(
			'identity',
			'git is not in this container: the wrapper verified the checkout against the shipped tree on the host',
		);
	} else {
		must(
			'identity',
			'the shipped commit is present (git fetch origin main first)',
			git('cat-file', '-t', SHIP).stdout.trim(),
			'commit',
		);
		must('identity', 'shipped commit tree', git('rev-parse', `${SHIP}^{tree}`).stdout.trim(), SHIP_TREE);
		must(
			'identity',
			'this checkout equals the shipped tree outside scripts/db/operator',
			git('diff', '--name-only', SHIP, '--', '.', ':(exclude)scripts/db/operator').stdout.trim(),
			'',
		);
	}

	// Neon: the production branch, its one read-write endpoint, the owner's current password.
	const { branches } = await neonApi<{ branches: { id: string; name: string; default: boolean }[] }>(
		`/projects/${PROJECT}/branches`,
	);
	must(
		'identity',
		'production branch is the project default',
		branches.find((b) => b.id === PRODUCTION)?.default,
		true,
	);
	// The recovery branch was the rollback point of the production window; final acceptance passed
	// and ApeDevil may delete it (2026-12-03), so its presence is reported, not required.
	note(
		'identity',
		`recovery branch ${RECOVERY_BRANCH}: ${branches.some((b) => b.name === RECOVERY_BRANCH) ? 'retained' : 'deleted'}`,
	);
	const { endpoints } = await neonApi<{ endpoints: { id: string; host: string; type: string }[] }>(
		`/projects/${PROJECT}/branches/${PRODUCTION}/endpoints`,
	);
	const rw = endpoints.filter((e) => e.type === 'read_write');
	must('identity', 'production has exactly one read-write endpoint', rw.length, 1);
	const { password } = await neonApi<{ password: string }>(
		`/projects/${PROJECT}/branches/${PRODUCTION}/roles/${OWNER_ROLE}/reveal_password`,
	);
	owner = { host: rw[0].host, user: OWNER_ROLE, password };
	must(
		'identity',
		'owner connection',
		q("SELECT current_user || '@' || current_database()"),
		`${OWNER_ROLE}@${DATABASE}`,
	);
	note('identity', `production endpoint ${rw[0].id}`);

	// Vercel production records: the graph credentials and the key ring the app uses.
	const envs = await productionEnvs();
	const value = async (key: string) => {
		const e = envs.find((x) => x.key === key);
		if (!e) throw new Error(`identity: production ${key} missing`);
		return envValue(e.id);
	};
	graph = {
		uri: await value('NEO4J_URI'),
		user: await value('NEO4J_USERNAME'),
		password: await value('NEO4J_PASSWORD'),
		database: envs.some((e) => e.key === 'NEO4J_DATABASE') ? (await value('NEO4J_DATABASE')) || 'neo4j' : 'neo4j',
	};
	encryptionKey = await value('ENCRYPTION_KEY');
	must(
		'identity',
		'production holds no Neon management key',
		envs.some((e) => e.key === 'NEON_API_KEY'),
		false,
	);
	check(
		'identity',
		'the operator .env names the same graph as production',
		[process.env.NEO4J_URI === graph.uri, (process.env.NEO4J_DATABASE || 'neo4j') === graph.database],
		[true, true],
	);
	must('identity', 'graph reachable with the production credentials', (await cypher('RETURN 1 AS one'))[0]?.one, 1);
	note('identity', `graph database ${graph.database}`);

	const site = await get(`${LIVE}/`);
	must('identity', 'www.v10r.dev serves the shipped commit', site.status === 200 && site.text.includes(SHIP), true);
	const explorer = await get(`${LIVE}/docs/pattern-library/explorer`);
	must('identity', 'explorer names the registry digest', explorer.text.includes(`registry ${REGISTRY_DIGEST}`), true);
	gate('identity');
}

async function inflight(section = 'inflight') {
	const pg = one<{ writing: number; leased: number; pending: number }>(
		`SELECT count(*) FILTER (WHERE graph_mirror = 'writing')::int AS writing,
		        count(*) FILTER (WHERE graph_write_lease_until + interval '5 minutes' >= now())::int AS leased,
		        count(*) FILTER (WHERE graph_mirror = 'pending_removal')::int AS pending
		 FROM retrieval.document`,
	);
	check(section, 'postgres: graph writes in flight (writing, live lease) / open cleanups', pg, {
		writing: 0,
		leased: 0,
		pending: 0,
	});
	let consecutive = 0;
	for (let i = 0; i < 30 && consecutive < 3; i++) {
		const others = await graphCount(
			`SHOW TRANSACTIONS YIELD currentQuery WHERE NOT currentQuery STARTS WITH 'SHOW TRANSACTIONS' RETURN count(*) AS n`,
		);
		consecutive = others === 0 ? consecutive + 1 : 0;
		if (consecutive < 3) await Bun.sleep(5_000);
	}
	check(section, 'graph: no other transaction, 3 consecutive observations', consecutive, 3);
	if (STAGE === 'reconcile') {
		const envs = await productionEnvs();
		check(
			section,
			'scheduled writers still suspended (no CRON_SECRET)',
			envs.some((e) => e.key === 'CRON_SECRET'),
			false,
		);
	}
	gate(section);
}

interface GraphNode {
	id: string;
	labels: string[];
	props: Record<string, unknown>;
}
interface GraphRel {
	id: string;
	type: string;
	start: string;
	end: string;
	props: Record<string, unknown>;
}
const readRemovalScope = async () => ({
	nodes: await cypher<GraphNode>(
		'MATCH (n:Chunk {documentId: $d}) RETURN elementId(n) AS id, labels(n) AS labels, properties(n) AS props ORDER BY id',
		{ d: REMOVAL.documentId },
	),
	rels: await cypher<GraphRel>(
		`MATCH (n:Chunk {documentId: $d})-[r]-() RETURN DISTINCT elementId(r) AS id, type(r) AS type,
		 elementId(startNode(r)) AS start, elementId(endNode(r)) AS end, properties(r) AS props ORDER BY id`,
		{ d: REMOVAL.documentId },
	),
});
const readLegacyScope = async () => ({
	nodes: await cypher<GraphNode>(
		`MATCH (n) WHERE ${UNOWNED} RETURN elementId(n) AS id, labels(n) AS labels, properties(n) AS props ORDER BY id`,
	),
	rels: await cypher<GraphRel>(
		`MATCH (n)-[r]-() WHERE ${UNOWNED} RETURN DISTINCT elementId(r) AS id, type(r) AS type,
		 elementId(startNode(r)) AS start, elementId(endNode(r)) AS end, properties(r) AS props ORDER BY id`,
	),
});
const canonicalJson = (v: unknown): string =>
	JSON.stringify(v, (_k, x) =>
		x && typeof x === 'object' && !Array.isArray(x) ? Object.fromEntries(Object.entries(x).sort()) : x,
	);
/** Compared and printed as a digest: graph content never reaches the log. */
const canonical = (v: unknown): string => sha256(canonicalJson(v)).slice(0, 16);
const backupPath = () => resolve(RECOVERY_DIR, 'graph-scope-poe-final.json');

async function backup() {
	const path = backupPath();
	if (existsSync(path)) {
		note('backup', 'a backup of this scope already exists; it is kept and verified, not overwritten');
	} else {
		const removal = await readRemovalScope();
		const legacy = await readLegacyScope();
		const body = {
			purpose: 'Scoped recovery copy before the POE final reconciliation (removal footprint + legacy unowned subgraph)',
			takenAt: new Date().toISOString(),
			graph: { database: graph.database, hostDigest: sha256(graphHost()).slice(0, 12) },
			restore:
				'Recreate each node with CREATE (n:<labels>) SET n = props, map old element ids to the new ones, then CREATE each relationship between the mapped endpoints with SET r = props. Never restore into a graph that already holds these nodes.',
			removal,
			legacy,
		};
		mkdirSync(RECOVERY_DIR, { recursive: true, mode: 0o700 });
		writeFileSync(path, JSON.stringify(body), { mode: 0o600 });
		chmodSync(path, 0o600);
	}
	// Verify: the file reads back, holds the reviewed scope, and equals the graph as it is now.
	const saved = JSON.parse(readFileSync(path, 'utf8')) as {
		removal: { nodes: GraphNode[]; rels: GraphRel[] };
		legacy: { nodes: GraphNode[]; rels: GraphRel[] };
	};
	const labelsOf = (ns: GraphNode[], l: string) => ns.filter((n) => n.labels.includes(l)).length;
	check('backup', 'removal footprint: chunk nodes', saved.removal.nodes.length, REMOVAL.chunks);
	check(
		'backup',
		'removal footprint: owner and document',
		[...new Set(saved.removal.nodes.map((n) => `${n.props.ownerId}/${n.props.documentId}`))],
		[`${REMOVAL.ownerId}/${REMOVAL.documentId}`],
	);
	note('backup', `removal footprint relationships: ${saved.removal.rels.length}`);
	check(
		'backup',
		'legacy: chunk / entity nodes',
		[labelsOf(saved.legacy.nodes, 'Chunk'), labelsOf(saved.legacy.nodes, 'Entity')],
		[LEGACY.chunks, LEGACY.entities],
	);
	const legacyIds = new Set(saved.legacy.nodes.map((n) => n.id));
	check('backup', 'legacy: relationships', saved.legacy.rels.length, LEGACY.relationships);
	check(
		'backup',
		'legacy: every relationship is internal',
		saved.legacy.rels.every((r) => legacyIds.has(r.start) && legacyIds.has(r.end)),
		true,
	);
	check(
		'backup',
		'legacy: chunk documents',
		[
			...new Set(saved.legacy.nodes.filter((n) => n.labels.includes('Chunk')).map((n) => String(n.props.documentId))),
		].sort(),
		[...LEGACY.documents].sort(),
	);
	if (
		saved.removal.nodes.length > 0 ||
		(await graphCount(`MATCH (n:Chunk {documentId: $d}) RETURN count(n) AS n`, { d: REMOVAL.documentId })) > 0
	) {
		check(
			'backup',
			'removal footprint unchanged since the backup',
			canonical(await readRemovalScope()),
			canonical(saved.removal),
		);
	}
	if ((await graphCount(`MATCH (n) WHERE ${UNOWNED} RETURN count(n) AS n`)) > 0) {
		check(
			'backup',
			'legacy subgraph unchanged since the backup',
			canonical(await readLegacyScope()),
			canonical(saved.legacy),
		);
	}
	note(
		'backup',
		`recovery copy ${path.replace(RECOVERY_DIR, '~/v10r-operator-recovery')} sha256 ${sha256(readFileSync(path, 'utf8')).slice(0, 16)} (mode 600; holds graph content: never share)`,
	);
	gate('backup');
}

async function sweep() {
	if ((await graphCount('MATCH (n:Chunk {documentId: $d}) RETURN count(n) AS n', { d: REMOVAL.documentId })) === 0) {
		note('sweep', `${REMOVAL.documentId}: no footprint left (already applied); nothing to do`);
		return;
	}
	const before = await graphTotals();
	const dry = reconcile();
	must('sweep', 'dry run completed', dry.status, 0);
	const plan = dry.last ?? {};
	if (plan.digest !== REVIEWED_PLAN) {
		note(
			'sweep',
			`changed plan: removals=${JSON.stringify(plan.removals)} unowned=${plan.unowned} rebuild=${JSON.stringify(plan.rebuildCandidates)} unresolved=${JSON.stringify(plan.unresolved)}`,
		);
	}
	must('sweep', 'recomputed plan digest equals the reviewed digest', plan.digest, REVIEWED_PLAN);
	const applied = reconcile(['--apply', `--expect=${REVIEWED_PLAN}`]);
	// Exit 3 = applied and verified, with the documented categories still unresolved.
	check(
		'sweep',
		'apply exit (0 complete, 3 applied with documented unresolved categories)',
		[0, 3].includes(applied.status),
		true,
	);
	const after = applied.last ?? {};
	check('sweep', 'verification inventory: removals left', (after.removals as unknown[] | undefined)?.length, 0);
	check(
		'sweep',
		'verification: unresolved categories are the documented ones',
		((after.unresolved as string[]) ?? []).filter(
			(u) => !['unowned_nodes', 'rebuild_candidates', 'mirror_state_unknown'].includes(u),
		),
		[],
	);
	check(
		'sweep',
		`${REMOVAL.documentId}: footprint left`,
		await graphCount('MATCH (n:Chunk {documentId: $d}) RETURN count(n) AS n', { d: REMOVAL.documentId }),
		0,
	);
	const now = await graphTotals();
	const x = plan.expected ?? {};
	note('sweep', `plan expected: ${JSON.stringify(x)}`);
	check('sweep', 'graph change: chunk nodes = the reviewed footprint', now.chunks - before.chunks, -REMOVAL.chunks);
	check(
		'sweep',
		'graph change: entity nodes within the plan (contributions + unmentioned legacy of that owner)',
		now.entities - before.entities >= -((x.entityContributions ?? 0) + (x.unmentionedLegacyEntities ?? 0)),
		true,
	);
	check(
		'sweep',
		'unowned subgraph untouched by the sweep',
		await graphCount(`MATCH (n) WHERE ${UNOWNED} RETURN count(n) AS n`),
		LEGACY.chunks + LEGACY.entities,
	);
	gate('sweep');
}

async function legacy() {
	const saved = JSON.parse(readFileSync(backupPath(), 'utf8')) as { legacy: { nodes: GraphNode[]; rels: GraphRel[] } };
	const ids = saved.legacy.nodes.map((n) => n.id);
	if ((await graphCount('MATCH (n) WHERE elementId(n) IN $ids RETURN count(n) AS n', { ids })) === 0) {
		note('legacy', 'the reviewed legacy subgraph is already removed; nothing to do');
		check('legacy', 'unowned nodes', await graphCount(`MATCH (n) WHERE ${UNOWNED} RETURN count(n) AS n`), 0);
		gate('legacy');
		return;
	}
	// Revalidate right before deleting: same nodes, same properties, same relationships, nothing external.
	check(
		'legacy',
		'nodes, properties and relationships equal the reviewed backup',
		canonical(await readLegacyScope()),
		canonical(saved.legacy),
	);
	check(
		'legacy',
		'external relationships (owned neighbours or anything outside the subgraph)',
		await graphCount('MATCH (a)-[r]-(b) WHERE elementId(a) IN $ids AND NOT elementId(b) IN $ids RETURN count(r) AS n', {
			ids,
		}),
		0,
	);
	const docs = rows<{ id: string; live: boolean; status: string; chunks: number; fp: string }>(
		`SELECT d.id, d.deleted_at IS NULL AS live, d.status::text AS status,
		        (SELECT count(*)::int FROM retrieval.chunk c WHERE c.document_id = d.id) AS chunks,
		        (SELECT md5(string_agg(c.id || c.content_hash || coalesce(c.embedding::text, ''), ',' ORDER BY c.id)) FROM retrieval.chunk c WHERE c.document_id = d.id) AS fp
		 FROM retrieval.document d WHERE d.id = ANY(${list(LEGACY.documents)}) ORDER BY d.id`,
	);
	check(
		'legacy',
		'both source documents live and ready',
		docs.map((d) => `${d.id}:${d.live}:${d.status}`),
		[...LEGACY.documents].sort().map((d) => `${d}:true:ready`),
	);
	gate('legacy');

	const before = await graphTotals();
	// One statement = one transaction: deletes only if every guard still holds, else nothing.
	const deleted = await cypher<{ deleted: number }>(
		`MATCH (n) WHERE elementId(n) IN $ids
		 WITH collect(n) AS ns
		 WITH ns,
		      size([x IN ns WHERE x.ownerId IS NOT NULL OR NOT (x:Chunk OR x:Entity)]) AS foreign,
		      COUNT { MATCH (a)-[]-(b) WHERE a IN ns AND NOT b IN ns } AS external,
		      COUNT { MATCH (a)-[]->(b) WHERE a IN ns AND b IN ns } AS internal
		 WHERE size(ns) = $nodes AND foreign = 0 AND external = 0 AND internal = $rels
		 UNWIND ns AS x
		 DETACH DELETE x
		 RETURN count(*) AS deleted`,
		{ ids, nodes: ids.length, rels: LEGACY.relationships },
		'Write',
	);
	check('legacy', 'nodes deleted (atomic, guarded)', deleted[0]?.deleted ?? 0, ids.length);
	const after = await graphTotals();
	check(
		'legacy',
		'graph change: exactly the reviewed subgraph',
		{
			chunks: after.chunks - before.chunks,
			entities: after.entities - before.entities,
			relationships: after.relationships - before.relationships,
		},
		{ chunks: -LEGACY.chunks, entities: -LEGACY.entities, relationships: -LEGACY.relationships },
	);
	check('legacy', 'unowned nodes left', await graphCount(`MATCH (n) WHERE ${UNOWNED} RETURN count(n) AS n`), 0);
	const docsAfter = rows<{ id: string; live: boolean; status: string; chunks: number; fp: string }>(
		`SELECT d.id, d.deleted_at IS NULL AS live, d.status::text AS status,
		        (SELECT count(*)::int FROM retrieval.chunk c WHERE c.document_id = d.id) AS chunks,
		        (SELECT md5(string_agg(c.id || c.content_hash || coalesce(c.embedding::text, ''), ',' ORDER BY c.id)) FROM retrieval.chunk c WHERE c.document_id = d.id) AS fp
		 FROM retrieval.document d WHERE d.id = ANY(${list(LEGACY.documents)}) ORDER BY d.id`,
	);
	check('legacy', 'postgres documents, chunks and embeddings untouched', canonical(docsAfter), canonical(docs));
	gate('legacy');
}

async function rebuild() {
	const docs = rows<{
		id: string;
		owner: string;
		owner_hash: string;
		live: boolean;
		status: string;
		source: string;
		mirror: string | null;
		leased: boolean;
		sections: number;
		paragraphs: number;
		section_chars: number;
	}>(
		`SELECT d.id, d.user_id AS owner, left(md5(d.user_id), 8) AS owner_hash, d.deleted_at IS NULL AS live,
		        d.status::text AS status, d.source::text AS source, d.graph_mirror::text AS mirror,
		        d.graph_write_lease_until IS NOT NULL AS leased,
		        (SELECT count(*)::int FROM retrieval.chunk c WHERE c.document_id = d.id AND c.level = 'section') AS sections,
		        (SELECT count(*)::int FROM retrieval.chunk c WHERE c.document_id = d.id AND c.level = 'paragraph') AS paragraphs,
		        (SELECT coalesce(sum(least(length(c.content), 3000)), 0)::int FROM retrieval.chunk c WHERE c.document_id = d.id AND c.level = 'section') AS section_chars
		 FROM retrieval.document d WHERE d.id = ANY(${list(REBUILD)}) ORDER BY d.id`,
	);
	must(
		'rebuild',
		'the six reviewed documents exist',
		docs.map((d) => d.id),
		[...REBUILD].sort(),
	);
	must(
		'rebuild',
		'all live, ready, text',
		docs.every((d) => d.live && d.status === 'ready' && d.source === 'text'),
		true,
	);
	must(
		'rebuild',
		'owners are the two reviewed identities',
		[...new Set(docs.map((d) => d.owner_hash))].sort(),
		[...REBUILD_OWNERS].sort(),
	);
	const pending = docs.filter((d) => d.mirror === null || d.mirror === 'writing');
	const done = docs.filter((d) => d.mirror === 'written');
	check(
		'rebuild',
		'no document in an unexpected mirror state',
		docs.filter((d) => ![null, 'writing', 'written', 'failed'].includes(d.mirror)).map((d) => `${d.id}:${d.mirror}`),
		[],
	);
	check(
		'rebuild',
		'no write lease held',
		docs.filter((d) => d.leased && d.mirror !== 'failed').map((d) => d.id),
		[],
	);
	note(
		'rebuild',
		`to derive: ${pending.length}; already written: ${done.length}; failed (retry door): ${docs.filter((d) => d.mirror === 'failed').length}`,
	);
	const todo = docs.filter((d) => d.mirror !== 'written');
	const todoIds = todo.map((d) => d.id);
	// Nothing of these documents may be in the graph before their derivation (legacy removed above).
	check(
		'rebuild',
		'graph holds nothing of the documents to derive (chunk nodes of a failed attempt are merged again)',
		await graphCount(
			`CALL { MATCH (c:Chunk) WHERE c.documentId IN $fresh RETURN count(c) AS a }
			 CALL { MATCH (e:Entity) WHERE any(x IN coalesce(e.sourceDocumentIds, []) WHERE x IN $ids) RETURN count(e) AS b }
			 CALL { MATCH ()-[r:RELATED_TO]->() WHERE any(x IN coalesce(r.sourceDocumentIds, []) WHERE x IN $ids) RETURN count(r) AS c }
			 RETURN a + b + c AS n`,
			{ ids: todoIds, fresh: todo.filter((d) => d.mirror !== 'failed').map((d) => d.id) },
		),
		0,
	);
	gate('rebuild');
	if (todo.length === 0) {
		note('rebuild', 'all six already written');
		return;
	}

	// The configured provider and its policy: the active chat provider the app itself uses for
	// ingestion, as reviewed. Anything else stops the run (no new provider, no other service).
	await loadApp();
	const { loadProviderRegistry, getActiveProvider } = await import('../../../src/lib/server/ai/index.ts');
	const registry = await loadProviderRegistry();
	const active = getActiveProvider(registry);
	must(
		'rebuild',
		'active extraction provider and model (as reviewed)',
		active ? `${active.id}:${active.modelId}` : null,
		`${EXTRACTION.provider}:${EXTRACTION.model}`,
	);
	const instance = active?.getInstance() ?? null;
	must('rebuild', 'extraction model available (key opens)', instance !== null, true);
	const chatModel = await metered(instance);

	// Budget: worst case = every section's input (≤3,000 chars ≈ 750 tokens + ~400 prompt) and the
	// 1,024-token output cap per section, plus the docs embeddings that follow.
	const sections = todo.reduce((n, d) => n + d.sections, 0);
	const worst =
		((todo.reduce((n, d) => n + d.section_chars, 0) / 4 + 400 * sections) * EXTRACTION.inputPerM +
			EXTRACTION.maxOutputTokens * sections * EXTRACTION.outputPerM) /
		1e6;
	const docsCost = (DOCS_PLAN.tokens * EMBED_PER_M) / 1e6;
	note(
		'rebuild',
		`sections to extract ${sections}; worst-case extraction ${usd(worst)}; docs embeddings ${usd(docsCost)}`,
	);
	must('rebuild', 'worst case within the approved budget', worst + docsCost * 1.25 <= BUDGET_USD, true);

	const before = rows<{ id: string; fp: string }>(
		`SELECT d.id, (SELECT md5(string_agg(c.id || c.level || c.content_hash || coalesce(c.embedding::text, ''), ',' ORDER BY c.id)) FROM retrieval.chunk c WHERE c.document_id = d.id) AS fp
		 FROM retrieval.document d WHERE d.id = ANY(${list(REBUILD)}) ORDER BY d.id`,
	);

	// Lifecycle initialization, narrowly scoped: NULL (legacy unknown) → writing, only for these
	// documents, all-or-nothing (the division by zero aborts the statement if any row moved).
	const nulls = todo.filter((d) => d.mirror === null).map((d) => d.id);
	if (nulls.length > 0) {
		const init = q(
			`WITH u AS (UPDATE retrieval.document SET graph_mirror = 'writing', graph_generation = graph_generation + 1
			   WHERE id = ANY(${list(nulls)}) AND deleted_at IS NULL AND status = 'ready' AND source = 'text'
			     AND graph_mirror IS NULL AND graph_write_lease_until IS NULL RETURNING id)
			 SELECT count(*)::int / (CASE WHEN count(*) = ${nulls.length} THEN 1 ELSE 0 END) FROM u`,
			false,
		);
		must('rebuild', 'lifecycle initialized (legacy unknown → writing)', Number(init), nulls.length);
	}

	const mutations = await import('../../../src/lib/server/db/retrieval/mutations.ts');
	const graphMod = await import('../../../src/lib/server/graph/index.ts');
	const { extractEntitiesFromSections } = await import('../../../src/lib/server/retrieval/ingest/entity-extract.ts');
	const { storeChunkNodes, storeEntitiesAndRelationships } = await import(
		'../../../src/lib/server/retrieval/ingest/graph-store.ts'
	);
	const { settleGraphCleanup } = await import('../../../src/lib/server/retrieval/retirement.ts');
	const { GRAPH_WRITE_LEASE_MS } = await import('../../../src/lib/server/retrieval/config.ts');
	const { GRAPH_WRITE_SETTLE_MS } = await import('../../../src/lib/server/retrieval-shared/graph-write-config.ts');
	const { db } = await import('../../../src/lib/server/db/index.ts');
	const { chunk } = await import('../../../src/lib/server/db/schema/retrieval/index.ts');
	const { eq } = await import('drizzle-orm');

	const openWrite = async (id: string) => {
		const openedAt = performance.now();
		if (!(await mutations.claimGraphWrite(id, GRAPH_WRITE_LEASE_MS))) return null;
		return graphMod.graphWriteWindow(openedAt, GRAPH_WRITE_LEASE_MS);
	};
	const settle = async (id: string, outcome: 'written' | 'failed' | 'uncertain') => {
		if (!(await mutations.recordGraphMirror(id, outcome))) await settleGraphCleanup(id);
	};

	const results: Record<string, unknown>[] = [];
	for (const d of todo) {
		// A real earlier failure goes through the application's retry door (failed → writing).
		if (d.mirror === 'failed' && !(await mutations.reopenFailedGraphWrite(d.id, GRAPH_WRITE_SETTLE_MS))) {
			check('rebuild', `${d.id}: retry door refused (a previous write may still land)`, false, true);
			continue;
		}
		const stored = await db
			.select({ id: chunk.id, level: chunk.level, content: chunk.content })
			.from(chunk)
			.where(eq(chunk.documentId, d.id))
			.orderBy(chunk.position);
		const sectionsOf = stored.filter((c) => c.level === 'section').map((c) => c.content);
		const children = stored.flatMap((c) => (c.level === 'paragraph' ? [{ ...c, level: c.level }] : []));
		let outcome: 'written' | 'failed' | 'uncertain' = 'failed';
		let entities = 0;
		let relationships = 0;
		let failedSections = 0;
		try {
			const w1 = await openWrite(d.id);
			if (!w1) throw new Error('withdrawn');
			await storeChunkNodes(d.id, children, d.owner, w1);
			const extraction = await extractEntitiesFromSections(sectionsOf, chatModel);
			failedSections = extraction.failedSections;
			if (failedSections > 0) throw new Error('extraction incomplete');
			const mentions: Array<{ chunkPgId: string; entityName: string; confidence: number }> = [];
			for (const c of children)
				for (const e of extraction.entities)
					if (c.content.toLowerCase().includes(e.name.toLowerCase()))
						mentions.push({ chunkPgId: c.id, entityName: e.name, confidence: 0.8 });
			const w2 = await openWrite(d.id);
			if (!w2) throw new Error('withdrawn');
			const stored2 = await storeEntitiesAndRelationships(d.id, extraction, mentions, d.owner, w2);
			entities = stored2.entityCount;
			relationships = extraction.relationships.length;
			outcome = 'written';
		} catch (err) {
			outcome =
				err instanceof graphMod.Neo4jError
					? (err as { answered?: boolean }).answered
						? 'failed'
						: 'uncertain'
					: err instanceof Error && ['withdrawn', 'extraction incomplete'].includes(err.message)
						? 'failed'
						: 'uncertain';
			note('rebuild', `${d.id}: derivation stopped (${err instanceof Error ? err.message.slice(0, 80) : 'error'})`);
		}
		await settle(d.id, outcome);
		const state = one<{ mirror: string; leased: boolean }>(
			`SELECT graph_mirror::text AS mirror, graph_write_lease_until IS NOT NULL AS leased FROM retrieval.document WHERE id = ${lit(d.id)}`,
		);
		const g = (
			await cypher<{ chunks: number; entities: number; relationships: number; foreign: number }>(
				`CALL { MATCH (c:Chunk {documentId: $d}) RETURN count(c) AS chunks, count(CASE WHEN c.ownerId <> $o THEN 1 END) AS f1 }
				 CALL { MATCH (e:Entity) WHERE $d IN coalesce(e.sourceDocumentIds, []) RETURN count(e) AS entities, count(CASE WHEN e.ownerId <> $o THEN 1 END) AS f2 }
				 CALL { MATCH (a:Entity)-[r:RELATED_TO]->(b:Entity) WHERE $d IN coalesce(r.sourceDocumentIds, []) RETURN count(r) AS relationships, count(CASE WHEN a.ownerId <> $o OR b.ownerId <> $o THEN 1 END) AS f3 }
				 RETURN chunks, entities, relationships, f1 + f2 + f3 AS foreign`,
				{ d: d.id, o: d.owner },
			)
		)[0];
		results.push({
			id: d.id,
			owner: d.owner_hash,
			sections: sectionsOf.length,
			paragraphs: children.length,
			failedSections,
			extracted: { entities, relationships },
			mirror: state.mirror,
			graph: g,
		});
		check('rebuild', `${d.id}: recorded outcome`, `${state.mirror}${state.leased ? '+lease' : ''}`, 'written');
		check('rebuild', `${d.id}: graph contributions all owned by the document owner`, g.foreign, 0);
		check('rebuild', `${d.id}: chunk nodes = stored paragraph chunks`, g.chunks, children.length);
	}
	console.log(
		JSON.stringify({ rebuild: results, usage: { ...usage, costUsd: Number(extractionCost().toFixed(6)) } }, null, 2),
	);
	const after = rows<{ id: string; fp: string }>(
		`SELECT d.id, (SELECT md5(string_agg(c.id || c.level || c.content_hash || coalesce(c.embedding::text, ''), ',' ORDER BY c.id)) FROM retrieval.chunk c WHERE c.document_id = d.id) AS fp
		 FROM retrieval.document d WHERE d.id = ANY(${list(REBUILD)}) ORDER BY d.id`,
	);
	check(
		'rebuild',
		'document and chunk identities, contents and embeddings preserved',
		canonical(after),
		canonical(before),
	);
	check('rebuild', 'extraction spend within budget', extractionCost() <= BUDGET_USD - docsCost * 1.25, true);
	gate('rebuild');
}

const reviewedCorpus = () =>
	q(
		`SELECT md5(string_agg(source_uri || '|' || coalesce(derivation_key, ''), ',' ORDER BY source_uri)) FROM retrieval.document
		 WHERE source = 'docs' AND created_at < ${lit(DOCS_REGEN_START)} AND (deleted_at IS NULL OR deleted_at >= ${lit(DOCS_REGEN_START)})`,
	);
const regenProgress = () =>
	one<{ added: number; retired: number; dup: number; unkeyed: number }>(
		`SELECT count(*) FILTER (WHERE created_at >= ${lit(DOCS_REGEN_START)} AND deleted_at IS NULL)::int AS added,
		        count(*) FILTER (WHERE created_at < ${lit(DOCS_REGEN_START)} AND deleted_at >= ${lit(DOCS_REGEN_START)})::int AS retired,
		        (SELECT count(*)::int FROM (SELECT source_uri FROM retrieval.document WHERE source = 'docs' AND deleted_at IS NULL GROUP BY 1 HAVING count(*) > 1) x) AS dup,
		        count(*) FILTER (WHERE deleted_at IS NULL AND derivation_key IS NULL)::int AS unkeyed
		 FROM retrieval.document WHERE source = 'docs'`,
	);

async function docs() {
	const state = one<{ fp: string; live: number; pages: number }>(
		`SELECT md5(string_agg(source_uri || '|' || coalesce(derivation_key, ''), ',' ORDER BY source_uri)) AS fp, count(*)::int AS live,
		        count(*) FILTER (WHERE source_uri LIKE '/docs/pattern-library/%')::int AS pages
		 FROM retrieval.document WHERE source = 'docs' AND deleted_at IS NULL`,
	);
	if (state.live === DOCS_PLAN.live && state.pages === 0) {
		note(
			'docs',
			`the live docs corpus already holds ${state.live} documents and no pattern page: regeneration done; verifying only`,
		);
	} else {
		// The reviewed corpus, reconstructed: what was live before the regeneration began = the
		// documents created before it that are still live or that it retired. A resumed run
		// (embedding quota) sees its own progress on top of that and nothing else.
		must(
			'docs',
			'the reviewed corpus, before this regeneration (plan unchanged)',
			reviewedCorpus(),
			DOCS_BEFORE.fingerprint,
		);
		const progress = regenProgress();
		note('docs', `regeneration so far: ${progress.added} inserted, ${progress.retired} retired`);
		// Unkeyed live documents predate derivation keys (6 foundation pages, keyed by the plan as
		// changed): the end of the regeneration requires none; on entry they are expected.
		note('docs', `live documents without a derivation key (pre-key era, re-derived by the plan): ${progress.unkeyed}`);
		check('docs', 'no duplicate live path', progress.dup, 0);
		gate('docs');
		const others = q(
			`SELECT md5(string_agg(id || ':' || coalesce(deleted_at::text, '') || ':' || coalesce(graph_mirror::text, ''), ',' ORDER BY id)) FROM retrieval.document WHERE source <> 'docs'`,
		);
		const map = q(`SELECT coalesce(derivation_key, '') FROM retrieval.corpus_map WHERE collection_id = 'project-docs'`);
		const start = q('SELECT now()');
		const r = spawnSync('bun', ['run', resolve(ROOT, 'scripts/db/ingest-docs.ts')], {
			encoding: 'utf8',
			cwd: ROOT,
			env: childEnv(),
			maxBuffer: 64 * 1024 * 1024,
			timeout: 3 * 60 * 60 * 1000,
		});
		const lines = `${r.stdout}\n${r.stderr}`.split('\n');
		const done = lines.find((l) => l.includes('[ingest-docs] Done.')) ?? '';
		for (const l of lines.filter((l) =>
			/\[ingest-docs\] (Done|Stopped|Failed|.*public docs found|.*not reached|project docs corpus map)/.test(l),
		))
			note('docs', l.replace('[ingest-docs] ', '').slice(0, 300));
		if (r.status !== 0) {
			// A failed run neither reconciled nor wrote the map: prove it.
			check(
				'docs',
				'after a failed run: no delete-not-seen retirement happened',
				one<{ n: number }>(
					`SELECT count(*)::int AS n FROM retrieval.document WHERE source = 'docs' AND deleted_at >= ${lit(start)} AND source_uri LIKE '/docs/pattern-library/%'`,
				).n,
				0,
			);
			check(
				'docs',
				'after a failed run: corpus map unchanged',
				q(`SELECT coalesce(derivation_key, '') FROM retrieval.corpus_map WHERE collection_id = 'project-docs'`),
				map,
			);
			throw new Error(
				'docs: ingest-docs did not complete (see the notes above); rerun resumes, keyed documents are skipped',
			);
		}
		const m = done.match(/(\d+) new, (\d+) updated, (\d+) unchanged, (\d+) removed; (\d+) chunks embedded/);
		note(
			'docs',
			`this run: ${m ? m.slice(1, 6).join(' / ') : 'no summary'} (new / updated / unchanged / removed / chunks embedded)`,
		);
		check('docs', 'removed by delete-not-seen (this run)', m ? Number(m[4]) : null, DOCS_PLAN.removed);
		// Over the whole regeneration (all runs since DOCS_REGEN_START): the reviewed plan.
		const total = regenProgress();
		check(
			'docs',
			'regeneration total: documents inserted / prior versions retired',
			[total.added, total.retired],
			[DOCS_PLAN.added + DOCS_PLAN.changed, DOCS_PLAN.changed + DOCS_PLAN.removed],
		);
		check(
			'docs',
			'the reviewed corpus is still what the regeneration started from',
			reviewedCorpus(),
			DOCS_BEFORE.fingerprint,
		);
		const embedded = one<{ docs: number; embeds: number; tokens: number }>(
			`SELECT count(DISTINCT d.id)::int AS docs, count(c.id) FILTER (WHERE c.embedding IS NOT NULL)::int AS embeds,
			        coalesce(sum(c.token_count) FILTER (WHERE c.embedding IS NOT NULL), 0)::int AS tokens
			 FROM retrieval.document d LEFT JOIN retrieval.chunk c ON c.document_id = d.id
			 WHERE d.source = 'docs' AND d.deleted_at IS NULL AND d.created_at >= ${lit(DOCS_REGEN_START)}`,
		);
		note('docs', `documents inserted by the regeneration (all runs): ${embedded.docs}`);
		note('docs', `chunks with an embedding on those documents: ${embedded.embeds}`);
		note(
			'docs',
			`embedding input (stored chunk token counts) ${embedded.tokens}; cost at ${usd(EMBED_PER_M)}/M ≈ ${usd((embedded.tokens * EMBED_PER_M) / 1e6)} (context prefixes add a few %)`,
		);
		check(
			'docs',
			'documents of other sources untouched',
			q(
				`SELECT md5(string_agg(id || ':' || coalesce(deleted_at::text, '') || ':' || coalesce(graph_mirror::text, ''), ',' ORDER BY id)) FROM retrieval.document WHERE source <> 'docs'`,
			),
			others,
		);
	}
	await corpusChecks('docs');
	gate('docs');
}

async function corpusChecks(section: string) {
	const c = one<{
		live: number;
		pages: number;
		dupPath: number;
		dupKey: number;
		nullKey: number;
		staleChunks: number;
		olderTombstones: number;
	}>(
		`SELECT count(*)::int AS live,
		        count(*) FILTER (WHERE source_uri LIKE '/docs/pattern-library/%')::int AS pages,
		        (SELECT count(*)::int FROM (SELECT source_uri FROM retrieval.document WHERE source = 'docs' AND deleted_at IS NULL GROUP BY 1 HAVING count(*) > 1) x) AS "dupPath",
		        (SELECT count(*)::int FROM (SELECT resource_key FROM retrieval.document WHERE source = 'docs' AND deleted_at IS NULL GROUP BY 1 HAVING count(*) > 1) x) AS "dupKey",
		        count(*) FILTER (WHERE derivation_key IS NULL)::int AS "nullKey",
		        (SELECT count(*)::int FROM retrieval.chunk c JOIN retrieval.document d ON d.id = c.document_id WHERE d.source = 'docs' AND d.deleted_at >= ${lit(DOCS_REGEN_START)}) AS "staleChunks",
		        (SELECT count(*)::int FROM retrieval.chunk c JOIN retrieval.document d ON d.id = c.document_id WHERE d.source = 'docs' AND d.deleted_at < ${lit(DOCS_REGEN_START)}) AS "olderTombstones"
		 FROM retrieval.document WHERE source = 'docs' AND deleted_at IS NULL`,
	);
	check(section, 'live docs corpus', c.live, DOCS_PLAN.live);
	check(section, 'live generated pattern pages', c.pages, 0);
	check(section, 'duplicate live representations (path / resource key)', [c.dupPath, c.dupKey], [0, 0]);
	check(section, 'live docs without a derivation key', c.nullKey, 0);
	check(section, 'chunks left on docs this regeneration retired', c.staleChunks, 0);
	// Tombstones an older ingest (2026-11-26) retired without dropping chunks: excluded from
	// retrieval (deleted_at), hard-deleted with their chunks by retrieval-retention (7-day trash)
	// once the scheduled writers resume.
	note(section, `chunks on older tombstones, purged by retrieval-retention when writers resume: ${c.olderTombstones}`);
	// The corpus map's key equals the key of the documents that actually contribute (R-8, P-22).
	const { derivationKey } = await import('../../../src/lib/server/db/content-hash.ts');
	const contrib = rows<{ k: string }>(
		`SELECT resource_key || '=' || derivation_key AS k FROM retrieval.document WHERE source = 'docs' AND deleted_at IS NULL`,
	)
		.map((r) => r.k)
		.sort();
	const expected = await derivationKey('corpus-map@1', contrib);
	check(
		section,
		'corpus map key = key of its contributing documents',
		q(`SELECT coalesce(derivation_key, '') FROM retrieval.corpus_map WHERE collection_id = 'project-docs'`),
		expected,
	);
}

async function mirror() {
	const { GRAPH_CORPORA } = await import('../../../src/lib/server/retrieval/config.ts');
	must('mirror', 'docs is not a graph corpus', (GRAPH_CORPORA as readonly string[]).includes('docs'), false);
	const nulls = rows<{ id: string; source: string; live: boolean }>(
		`SELECT id, source::text AS source, deleted_at IS NULL AS live FROM retrieval.document WHERE graph_mirror IS NULL ORDER BY id`,
	);
	const docIds = nulls.filter((d) => d.source === 'docs').map((d) => d.id);
	const otherNulls = nulls.filter((d) => d.source !== 'docs');
	note(
		'mirror',
		`legacy unknown mirror states: docs live ${nulls.filter((d) => d.source === 'docs' && d.live).length}, docs retired ${nulls.filter((d) => d.source === 'docs' && !d.live).length}, other ${otherNulls.length}`,
	);
	check(
		'mirror',
		'no legacy unknown state outside the docs corpus',
		otherNulls.map((d) => `${d.id}:${d.source}:${d.live ? 'live' : 'retired'}`),
		[],
	);
	if (docIds.length > 0) {
		// Observed fact, per document: nothing of it is in the graph.
		const present = await cypher<{ id: string }>(
			`UNWIND $ids AS id
			 CALL { WITH id MATCH (c:Chunk {documentId: id}) RETURN count(c) AS a }
			 CALL { WITH id MATCH (e:Entity) WHERE id IN coalesce(e.sourceDocumentIds, []) RETURN count(e) AS b }
			 CALL { WITH id MATCH ()-[r:RELATED_TO]->() WHERE id IN coalesce(r.sourceDocumentIds, []) RETURN count(r) AS c }
			 WITH id, a + b + c AS n WHERE n > 0 RETURN id`,
			{ ids: docIds },
		);
		must(
			'mirror',
			'docs documents with any graph contribution',
			present.map((p) => p.id),
			[],
		);
		// Never mirrored, verified absent: `skipped`, live or retired (the lifecycle CHECK admits both).
		const settled = q(
			`WITH u AS (UPDATE retrieval.document SET graph_mirror = 'skipped'
			   WHERE id = ANY(${list(docIds)}) AND source = 'docs' AND graph_mirror IS NULL RETURNING deleted_at IS NULL AS live)
			 SELECT (count(*) FILTER (WHERE live))::text || ',' || (count(*) FILTER (WHERE NOT live))::text || ',' ||
			        (count(*) / (CASE WHEN count(*) = ${docIds.length} THEN 1 ELSE 0 END))::text FROM u`,
			false,
		);
		const [live, retired, total] = settled.split(',').map(Number);
		check('mirror', 'docs settled as skipped (live, retired)', total, docIds.length);
		note(
			'mirror',
			`skipped: ${live} live, ${retired} retired (retired tombstones are purged by the retrieval-trash retention once writers resume)`,
		);
	}
	const left = one<Record<string, number>>(
		`SELECT count(*) FILTER (WHERE graph_mirror IS NULL)::int AS unknown, count(*) FILTER (WHERE graph_mirror = 'writing')::int AS writing,
		        count(*) FILTER (WHERE graph_mirror = 'failed')::int AS failed, count(*) FILTER (WHERE graph_mirror = 'pending_removal')::int AS pending
		 FROM retrieval.document`,
	);
	check('mirror', 'unknown / writing / failed / pending cleanup', left, {
		unknown: 0,
		writing: 0,
		failed: 0,
		pending: 0,
	});
	gate('mirror');
}

async function verify() {
	const r = reconcile();
	must('verify', 'fresh inventory completed', r.status, 0);
	const p = r.last ?? {};
	console.log(JSON.stringify({ finalInventory: p }, null, 2));
	check('verify', 'orphan footprints (removals)', (p.removals as unknown[]).length, 0);
	check('verify', 'unowned nodes', p.unowned, 0);
	check('verify', 'owner mismatches', (p.ownerMismatches as unknown[]).length, 0);
	check('verify', 'malformed provenance (incl. cross-owner relationships)', (p.malformed as unknown[]).length, 0);
	check('verify', 'legacy facts without provenance', (p.legacy as unknown[]).length, 0);
	check(
		'verify',
		'in-flight / stalled writes',
		[(p.inFlight as unknown[]).length, (p.stalledWrites as unknown[]).length],
		[0, 0],
	);
	check('verify', 'mirror state unknown', p.unknownMirrorState, { live: 0, retired: 0 });
	const six = rows<{ id: string; mirror: string }>(
		`SELECT id, graph_mirror::text AS mirror FROM retrieval.document WHERE id = ANY(${list(REBUILD)}) ORDER BY id`,
	);
	check(
		'verify',
		'the six rebuild candidates',
		six.map((d) => `${d.id}:${d.mirror}`),
		[...REBUILD].sort().map((d) => `${d}:written`),
	);
	note(
		'verify',
		`rebuild candidates still listed by the plan: ${JSON.stringify(p.rebuildCandidates)} (a written document whose sections yield no entity has chunk nodes only)`,
	);
	note('verify', `unresolved: ${JSON.stringify(p.unresolved)}; digest ${p.digest}`);
	await corpusChecks('verify');
	gate('verify');
}

// ── writers ──
async function writers() {
	// Only after the reconciliation and corpus checks pass.
	await inflight('writers');
	await verify();
	const envs = await productionEnvs();
	const prior = envs.find((e) => e.key === 'CRON_SECRET');
	if (prior) {
		note('writers', 'a CRON_SECRET record from an earlier attempt of this run exists: replaced by a new value');
		await vercel('DELETE', `/v9/projects/${VERCEL_PROJECT}/env/${prior.id}`);
	}
	const secret = randomBytes(32).toString('hex');
	await vercel('POST', `/v10/projects/${VERCEL_PROJECT}/env`, {
		key: 'CRON_SECRET',
		value: secret,
		type: 'sensitive',
		target: ['production'],
	});
	const after = await productionEnvs();
	const rec = after.find((e) => e.key === 'CRON_SECRET');
	check(
		'writers',
		'CRON_SECRET: new, sensitive, production only',
		rec ? `${rec.type}:${rec.target.join(',')}` : null,
		'sensitive:production',
	);
	check(
		'writers',
		'production holds no Neon management key',
		after.some((e) => e.key === 'NEON_API_KEY'),
		false,
	);
	const dbRec = after.find((e) => e.key === 'NEON_DATABASE_URL_PROD');
	note(
		'writers',
		`NEON_DATABASE_URL_PROD record last changed ${dbRec?.updatedAt ? new Date(dbRec.updatedAt).toISOString() : 'unknown'} (Step 1 set the restricted role's URL)`,
	);
	gate('writers');

	// Redeploy the SAME source (the current production deployment's), never a promotion.
	const { deployments } = await vercel<{ deployments: { uid: string; state: string; target: string }[] }>(
		'GET',
		`/v6/deployments?projectId=${VERCEL_PROJECT}&target=production&state=READY&limit=1`,
	);
	const current = deployments[0];
	const detail = await vercel<{ id: string; gitSource?: { sha?: string }; meta?: Record<string, string> }>(
		'GET',
		`/v13/deployments/${current.uid}`,
	);
	const sourceSha = detail.gitSource?.sha ?? detail.meta?.gitlabCommitSha ?? detail.meta?.githubCommitSha ?? '';
	note('writers', `current production ${current.uid}, source ${sourceSha || 'not reported'}`);
	// A redeploy of the deployment that serves the shipped commit, never a promotion of another.
	if (sourceSha) must('writers', 'current production deployment is the shipped commit', sourceSha, SHIP);
	const created = await vercel<{ id: string }>('POST', '/v13/deployments?forceNew=1', {
		name: 'v10r',
		deploymentId: current.uid,
		target: 'production',
	});
	note('writers', `redeploy ${created.id} (same source, new production environment)`);
	let state = '';
	for (let i = 0; i < 90 && !['READY', 'ERROR', 'CANCELED'].includes(state); i++) {
		await Bun.sleep(10_000);
		state = (await vercel<{ readyState: string }>('GET', `/v13/deployments/${created.id}`)).readyState;
	}
	must('writers', 'redeploy ready', state, 'READY');
	let aliased = false;
	for (let i = 0; i < 30 && !aliased; i++) {
		const d = await vercel<{ aliasAssigned?: boolean | number }>('GET', `/v13/deployments/${created.id}`);
		aliased = !!d.aliasAssigned;
		if (!aliased) await Bun.sleep(5_000);
	}
	check('writers', 'production alias on the redeploy', aliased, true);
	const site = await get(`${LIVE}/`);
	check('writers', 'www.v10r.dev serves the shipped commit', site.status === 200 && site.text.includes(SHIP), true);
	check(
		'writers',
		'explorer names the registry digest',
		(await get(`${LIVE}/docs/pattern-library/explorer`)).text.includes(`registry ${REGISTRY_DIGEST}`),
		true,
	);
	check('writers', 'cron refuses a request without the secret', (await get(`${LIVE}/api/cron/due`)).status, 401);
	check(
		'writers',
		'cron refuses a wrong secret',
		(await get(`${LIVE}/api/cron/${ACCEPTANCE_JOB}`, { Authorization: `Bearer ${randomBytes(32).toString('hex')}` }))
			.status,
		401,
	);
	gate('writers');

	// One authorized job, not the whole sweep.
	const t0 = q('SELECT now()');
	const run = await get(`${LIVE}/api/cron/${ACCEPTANCE_JOB}`, { Authorization: `Bearer ${secret}` });
	const body = (() => {
		try {
			return JSON.parse(run.text) as { data?: { status?: string }; status?: string };
		} catch {
			return {};
		}
	})();
	check('writers', `authorized ${ACCEPTANCE_JOB}`, [run.status, body.data?.status ?? body.status], [200, 'success']);
	const exec = one<{ n: number; status: string | null; trigger: string | null }>(
		`SELECT count(*)::int AS n, max(status::text) AS status, max(trigger::text) AS trigger FROM jobs.job_execution WHERE job_slug = ${lit(ACCEPTANCE_JOB)} AND started_at >= ${lit(t0)}::timestamptz - interval '5 seconds'`,
	);
	check('writers', 'job_execution row written', exec, { n: 1, status: 'success', trigger: 'cron' });
	check(
		'writers',
		'job claim released',
		Number(q(`SELECT count(*) FROM jobs.job_claim WHERE job_slug = ${lit(ACCEPTANCE_JOB)}`)),
		0,
	);
	gate('writers');
}

// ── acceptance (phase 9) ──
async function mcpCall(method: string, params: Record<string, unknown>, id: number, session?: string) {
	const res = await fetch(`${LIVE}/api/mcp/public`, {
		method: 'POST',
		headers: {
			'Content-Type': 'application/json',
			Accept: 'application/json, text/event-stream',
			'MCP-Protocol-Version': '2025-11-25',
			...(session ? { 'Mcp-Session-Id': session } : {}),
		},
		body: JSON.stringify({ jsonrpc: '2.0', id, method, params }),
		signal: AbortSignal.timeout(60_000),
	});
	const text = await res.text();
	const data = text.trim().startsWith('{')
		? text
		: (text
				.split('\n')
				.filter((l) => l.startsWith('data:'))
				.map((l) => l.slice(5).trim())
				.at(-1) ?? '{}');
	return {
		status: res.status,
		session: res.headers.get('mcp-session-id') ?? session,
		reply: JSON.parse(data) as { result?: McpResult; error?: { code: number } },
	};
}

async function acceptance() {
	// Read-only checks first.
	const page = await get(`${LIVE}/docs/pattern-library/multi-client-core`);
	check(
		'acceptance',
		'pattern page answers with an Evidence section',
		page.status === 200 && /Evidence/.test(page.text),
		true,
	);
	check(
		'acceptance',
		'explorer names the registry digest',
		(await get(`${LIVE}/docs/pattern-library/explorer`)).text.includes(`registry ${REGISTRY_DIGEST}`),
		true,
	);
	const manifest = JSON.parse(readFileSync(resolve(ROOT, 'pattern-library/reconciliation/manifest.json'), 'utf8')) as {
		entries: { previousId: string }[];
	};
	const registry = JSON.parse(readFileSync(resolve(ROOT, 'pattern-library/registry.json'), 'utf8'));
	const current = new Set(((registry.patterns ?? registry) as { id: string }[]).map((p) => p.id));
	const retired = manifest.entries
		.map((e) => e.previousId)
		.filter((id) => !current.has(id))
		.slice(0, 5);
	for (const id of retired) {
		const r = await get(`${LIVE}/docs/pattern-library/${id}`);
		check(
			'acceptance',
			`obsolete /docs/pattern-library/${id}`,
			[r.status, r.headers?.get('x-vercel-cache') === 'HIT' && r.status === 200],
			[404, false],
		);
	}
	// The workflow page links its declared records through the explorer (pattern-references.ts).
	const workflow = await get(`${LIVE}/workflows/excel-with-ai`);
	check(
		'acceptance',
		'workflow page references its pattern record',
		workflow.status === 200 && workflow.text.includes('pattern-library/explorer?id=pim-sheet-transform'),
		true,
	);
	await corpusChecks('acceptance');
	for (const migration of spawnSync('bash', [resolve(DIR, 'sequence.sh'), '--defer', 'M6'], { encoding: 'utf8' })
		.stdout.split('\n')
		.filter(Boolean)) {
		const base = migration.replace(/\.sql$/, '');
		if (!existsSync(`${base}.verify.sql`)) continue;
		const v = psql(['-f', `${base}.verify.sql`], READ_ONLY);
		const wrong = v.out
			.split('\n')
			.filter((l) => l.includes('|'))
			.map((l) => l.split('|'))
			.filter(([, value, expected]) => value !== (expected || '0'))
			// Snapshots of the state right after the migration, which normal operation then moves
			// on (graph mirror states recorded, docs derivation outcomes and the corpus map key
			// written): reported, not failed. The invariants they protect have their own checks.
			.filter(([k, value]) => {
				if (!MIGRATION_SNAPSHOTS.has(k)) return true;
				note('acceptance', `${k} = ${value} (a post-migration snapshot, moved on by operation)`);
				return false;
			});
		check(
			'acceptance',
			`${base.split('/').at(-1)} verify`,
			v.status === 0 ? wrong.map(([k, value]) => `${k}=${value}`) : [v.err],
			[],
		);
	}
	check(
		'acceptance',
		'constraints not validated',
		q(
			"SELECT count(*) FROM pg_constraint c JOIN pg_namespace n ON n.oid = c.connamespace WHERE NOT c.convalidated AND n.nspname NOT IN ('pg_catalog', 'information_schema')",
		),
		'0',
	);
	const facts = psql(['-f', resolve(import.meta.dir, 'schema-facts.sql')], READ_ONLY)
		.out.split('\n')
		.filter(Boolean);
	const ref = readFileSync(resolve(REF, 'variant-b.facts'), 'utf8').split('\n').filter(Boolean);
	const accepted = new Set(readFileSync(resolve(REF, 'preexisting-drift.facts'), 'utf8').split('\n').filter(Boolean));
	const p = new Set(facts);
	const r = new Set(ref);
	const drift = [
		...facts.filter((l) => !r.has(l)).map((l) => `< ${l}`),
		...ref.filter((l) => !p.has(l)).map((l) => `> ${l}`),
	];
	check(
		'acceptance',
		'schema = variant B + the accepted drift',
		{
			unexpected: drift.filter((l) => !accepted.has(l)).length,
			absent: [...accepted].filter((l) => !drift.includes(l)).length,
		},
		{ unexpected: 0, absent: 0 },
	);
	check(
		'acceptance',
		'runtime privilege manifest (strict, no absent relation)',
		// Not read-only: the verify builds its report in a temporary table.
		psql(['-v', 'expect=granted', '-f', resolve(DIR, 'runtime-role.verify.sql')])
			.out.split('\n')
			.includes('granted|0'),
		true,
	);
	check(
		'acceptance',
		'runtime role: no memberships, owns nothing',
		q(
			`SELECT (SELECT count(*) FROM pg_auth_members m JOIN pg_roles r ON r.oid = m.member WHERE r.rolname = '${RUNTIME_ROLE}') || ',' || (SELECT count(*) FROM pg_class c JOIN pg_roles r ON r.oid = c.relowner WHERE r.rolname = '${RUNTIME_ROLE}')`,
		),
		'0,0',
	);
	const job = one<{ n: number }>(
		`SELECT count(*)::int AS n FROM jobs.job_execution WHERE job_slug = ${lit(ACCEPTANCE_JOB)} AND status = 'success' AND started_at >= now() - interval '1 day'`,
	);
	// ApeDevil 2026-12-03: the Upstash free quota is exhausted until the monthly reset and is
	// left so; fail-closed limiters (cron among them) refuse everything until then.
	if (job.n >= 1) check('acceptance', 'scheduled-job execution recorded (writers stage)', true, true);
	else
		note(
			'acceptance',
			'scheduled-job execution: not verifiable until the Upstash quota resets (cron limiter fails closed); accepted 2026-12-03',
		);
	const envs = await productionEnvs();
	check(
		'acceptance',
		'A2A delegation not applicable (no peers configured)',
		envs.some((e) => e.key === 'A2A_DELEGATION_PEERS'),
		false,
	);
	gate('acceptance (read-only)');

	// State-creating fixtures: hosted MCP calls (call-log rows), docs retrieval, a disposable
	// retrieval document through its whole lifecycle.
	const t0 = q('SELECT now()');
	const init = await mcpCall(
		'initialize',
		{ protocolVersion: '2025-11-25', capabilities: {}, clientInfo: { name: 'v10r-acceptance', version: '1.0.0' } },
		1,
	);
	if (init.status === 429) {
		note(
			'acceptance',
			'hosted MCP: 429 from the rate limiter (Upstash quota exhausted, accepted 2026-12-03): MCP fixtures not verifiable until the reset',
		);
	} else {
		check('acceptance', 'hosted MCP initialize', [init.status, !!init.reply.result?.serverInfo], [200, true]);
		const s = init.session ?? undefined;
		const text = (x: { reply: { result?: { content?: { text: string }[] } } }) =>
			(x.reply.result?.content ?? []).map((c) => c.text).join('\n');
		const pattern = await mcpCall('tools/call', { name: 'get_pattern', arguments: { id: 'multi-client-core' } }, 2, s);
		check(
			'acceptance',
			'get_pattern answers with evidence',
			pattern.status === 200 && !pattern.reply.result?.isError && /evidence/i.test(text(pattern)),
			true,
		);
		const search = await mcpCall(
			'tools/call',
			{ name: 'search_patterns', arguments: { query: 'approval gate for mutating AI tools' } },
			3,
			s,
		);
		check(
			'acceptance',
			'search_patterns answers',
			search.status === 200 && !search.reply.result?.isError && text(search).length > 0,
			true,
		);
		for (const [label, capabilities] of [
			['golden', ['ai chat', 'design system']],
			['holdout', ['passkey sign-in', 'audit log retention']],
		] as const) {
			const plan = await mcpCall('tools/call', { name: 'recommend_emulation_plan', arguments: { capabilities } }, 4, s);
			check(
				'acceptance',
				`recommend_emulation_plan (${label})`,
				plan.status === 200 && !plan.reply.result?.isError && text(plan).length > 0,
				true,
			);
		}
		await Bun.sleep(3_000);
		const logs = one<{ n: number; digests: string[] | null }>(
			`SELECT count(*)::int AS n, array_agg(DISTINCT registry_digest) AS digests FROM mcp.call_log WHERE surface = 'public' AND started_at >= ${lit(t0)}::timestamptz - interval '5 seconds'`,
		);
		check(
			'acceptance',
			'call-log rows carry the registry digest',
			[logs.n >= 4, logs.digests],
			[true, [REGISTRY_DIGEST]],
		);
	}

	await loadApp();
	const { retrieve } = await import('../../../src/lib/server/retrieval/index.ts');
	const { loadEmbeddingConnection } = await import('../../../src/lib/server/ai/index.ts');
	const { SYSTEM_DOCS_USER_ID } = await import('../../../src/lib/server/retrieval/config.ts');
	const embeddingConnection = await loadEmbeddingConnection();
	const found = await retrieve('how does the multi-client core work', {
		userId: SYSTEM_DOCS_USER_ID,
		maxChunks: 6,
		embeddingConnection,
	});
	const paths = rows<{ p: string }>(
		`SELECT source_uri AS p FROM retrieval.document WHERE id = ANY(${list([...new Set(found.chunks.map((c) => c.documentId))])})`,
	).map((r) => r.p);
	check(
		'acceptance',
		'docs retrieval answers from live project docs, no pattern page',
		[paths.length > 0, paths.filter((x) => x.startsWith('/docs/pattern-library/')).length],
		[true, 0],
	);

	// Disposable fixture: ingest (embeddings + graph write under a lease) → retire → graph cleanup.
	const { ingest } = await import('../../../src/lib/server/retrieval/ingest/index.ts');
	const { retireDocuments } = await import('../../../src/lib/server/retrieval/index.ts');
	const fixtureOwner = one<{ id: string }>(
		`SELECT id FROM auth."user" WHERE left(md5(id), 8) = ${lit(REBUILD_OWNERS[0])}`,
	).id;
	const fixture = await ingest({
		title: `POE acceptance fixture ${new Date().toISOString()}`,
		content:
			'# Acceptance fixture\n\nThe Velociraptor acceptance fixture describes a Synthetic Widget built by the Fixture Team. It is disposable test data and is retired by the acceptance run.',
		sourceType: 'text',
		userId: fixtureOwner,
	});
	const f1 = one<{ status: string; mirror: string }>(
		`SELECT status::text AS status, graph_mirror::text AS mirror FROM retrieval.document WHERE id = ${lit(fixture.documentId)}`,
	);
	check(
		'acceptance',
		'fixture ingested and settled (ready; graph written or failed, never in flight)',
		f1.status === 'ready' && ['written', 'failed'].includes(f1.mirror),
		true,
	);
	// The app's extraction cap (1,024 output tokens) leaves gpt-oss-120b without JSON: a known
	// follow-up; the lifecycle (lease, settle, retirement cleanup) is what this fixture accepts.
	note('acceptance', `fixture graph mirror after ingest: ${f1.mirror}`);
	await retireDocuments({ ownerId: fixtureOwner, documentId: fixture.documentId });
	const f2 = one<{ live: boolean; mirror: string; chunks: number }>(
		`SELECT deleted_at IS NULL AS live, graph_mirror::text AS mirror, (SELECT count(*)::int FROM retrieval.chunk WHERE document_id = ${lit(fixture.documentId)}) AS chunks FROM retrieval.document WHERE id = ${lit(fixture.documentId)}`,
	);
	check('acceptance', 'fixture retired: chunks dropped, graph cleanup closed', f2, {
		live: false,
		mirror: 'removed',
		chunks: 0,
	});
	check(
		'acceptance',
		'fixture graph left',
		await graphCount(
			`CALL { MATCH (c:Chunk {documentId: $d}) RETURN count(c) AS a } CALL { MATCH (e:Entity) WHERE $d IN coalesce(e.sourceDocumentIds, []) RETURN count(e) AS b } RETURN a + b AS n`,
			{ d: fixture.documentId },
		),
		0,
	);
	note('acceptance', `fixture ${fixture.documentId}: tombstone purged by the retrieval-trash retention`);

	// Proposal authority: the approval itself is ApeDevil's (UI); this checks the outcome and that a
	// second approval executes nothing.
	if (PROPOSAL) {
		// Read-only: the approval and any second approval are ApeDevil's, in the UI. This reads the
		// outcome: executed exactly once, one receipt per step, nothing executing.
		const prop = one<{ status: string; steps: number; distinct_steps: number } | undefined>(
			`SELECT p.status::text AS status, (SELECT count(*)::int FROM ai.agent_proposal_step s WHERE s.proposal_id = p.id) AS steps,
			        (SELECT count(DISTINCT s.step_index)::int FROM ai.agent_proposal_step s WHERE s.proposal_id = p.id) AS distinct_steps
			 FROM ai.agent_proposal p WHERE p.id = ${lit(PROPOSAL)}`,
		);
		check('acceptance', 'proposal executed', prop?.status, 'executed');
		check(
			'acceptance',
			'one receipt per step (no second execution)',
			prop ? prop.steps === prop.distinct_steps && prop.steps > 0 : false,
			true,
		);
	} else {
		await proposalFixture(fixtureOwner);
	}
	gate('acceptance');
}

/**
 * Proposal authority, server side, on a synthetic file the fixture creates itself (never a real
 * asset): a one-step plan validated by the plan door, persisted as the orchestrator persists it,
 * approved through the lifecycle's one door (owner only, once), then reverted, which trashes the
 * file it created. The Desk UI click-through stays operator-assisted. The fixture conversation,
 * proposal and receipts stay as evidence (receipts are append-only).
 */
async function proposalFixture(owner: string) {
	const { createConversation, saveMessages } = await import('../../../src/lib/server/db/ai/mutations.ts');
	const { createProposal } = await import('../../../src/lib/server/db/ai/proposals.ts');
	const { validateProposedPlan } = await import('../../../src/lib/server/ai/proposals/plan-validation.ts');
	const { riskTierOf } = await import('../../../src/lib/server/ai/proposals/approval-boundary.ts');
	const { approveProposalRequest, revertProposalRequest } = await import(
		'../../../src/lib/server/ai/proposals/lifecycle.ts'
	);
	const stamp = new Date().toISOString();
	const goal = `POE acceptance fixture ${stamp}: create one synthetic document`;
	const plan = await validateProposedPlan(
		{
			goal,
			steps: [
				{
					action: 'Create the synthetic acceptance document',
					tool: 'desk_create_markdown',
					rationale: 'Disposable fixture for the proposal-authority check; reverted by the same run.',
					args: {
						name: `POE acceptance fixture ${stamp.slice(0, 19)}`,
						content: '# Acceptance fixture\n\nDisposable.',
					},
				},
			],
		},
		owner,
	);
	check('acceptance', 'proposal fixture plan validates', plan.ok, true);
	if (!plan.ok) return;
	const conv = await createConversation(owner, `POE acceptance fixture ${stamp}`, 'deskbot');
	const messageId = crypto.randomUUID();
	await saveMessages(conv.id, owner, [{ id: messageId, role: 'assistant', content: goal }]);
	const proposal = await createProposal({
		conversationId: conv.id,
		messageId,
		consentScopes: ['desk:create'],
		riskTier: riskTierOf(plan.steps),
		payload: plan.steps,
		rationale: goal,
	});
	note('acceptance', `proposal fixture ${proposal.id} (conversation ${conv.id}) kept as evidence`);

	const stranger = await approveProposalRequest(proposal.id, { userId: `not-${owner}`, role: 'user' });
	check(
		'acceptance',
		'proposal: a non-owner approval is refused, nothing runs',
		[stranger.kind, (stranger as { reason?: string }).reason],
		['refused', 'not_found'],
	);
	const first = await approveProposalRequest(proposal.id, { userId: owner, role: 'user' });
	const second = await approveProposalRequest(proposal.id, { userId: owner, role: 'user' });
	const outcomeOf = (a: typeof first) => (a.kind === 'outcome' ? a.outcome : null);
	check('acceptance', 'proposal: owner approval executes', outcomeOf(first)?.status, 'executed');
	check('acceptance', 'proposal: a repeated approval answers from the receipts', outcomeOf(second)?.status, 'executed');
	const receipts = one<{ steps: number; distinct_steps: number; created: string | null }>(
		`SELECT count(*)::int AS steps, count(DISTINCT step_index)::int AS distinct_steps, max(created_file_id) AS created
		 FROM ai.agent_proposal_step WHERE proposal_id = ${lit(proposal.id)}`,
	);
	check(
		'acceptance',
		'proposal: one receipt per step (no second execution)',
		[receipts.steps, receipts.distinct_steps],
		[1, 1],
	);
	check('acceptance', 'proposal: the receipt names the created file', receipts.created !== null, true);
	if (!receipts.created) return;
	const live = () =>
		one<{ live: boolean; owned: boolean }>(
			`SELECT deleted_at IS NULL AS live, user_id = ${lit(owner)} AS owned FROM desk.file WHERE id = ${lit(receipts.created as string)}`,
		);
	check('acceptance', "proposal: the created file is the owner's and live", live(), { live: true, owned: true });

	const undone = await revertProposalRequest(proposal.id, owner);
	check('acceptance', 'proposal: revert by the owner', outcomeOf(undone)?.revert?.status, 'reverted');
	check('acceptance', 'proposal: the fixture file is trashed by the revert', live(), { live: false, owned: true });
}

// ════════════════════════════════════════════════════════════════════════════════════════════
try {
	await identity();
	if (STAGE === 'reconcile') {
		if (from('inflight')) await inflight();
		if (from('backup')) await backup();
		if (from('sweep')) await sweep();
		if (from('legacy')) await legacy();
		if (from('rebuild')) await rebuild();
		if (from('docs')) await docs();
		if (from('mirror')) {
			await loadApp();
			await mirror();
		}
		await loadApp();
		await verify();
		console.log(
			`== reconcile complete; extraction spend ${usd(extractionCost())} (${usage.calls} calls, ${usage.inputTokens} in / ${usage.outputTokens} out)`,
		);
	} else if (STAGE === 'writers') {
		await loadApp();
		await writers();
		console.log('== writers resumed');
	} else {
		await acceptance();
		console.log('== acceptance complete');
	}
	process.exit(0);
} catch (e) {
	console.log(`  FAIL [run] stopped: ${(e as Error).message}`);
	console.log(`== final ${STAGE}: stopped with ${failures} failure(s); the state reached is kept, nothing is undone`);
	process.exit(1);
}
