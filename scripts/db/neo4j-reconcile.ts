/**
 * neo4j-reconcile — inventory the retrieval graph against Postgres and (only on explicit,
 * reviewed authorization) remove graph data that no live, eligible document of the same owner
 * supports. Procedure, safety model, categories and recovery:
 * `docs/blueprint/architecture/pattern-ontology-engineering/neo4j-reconciliation.md`.
 *
 *   bun run scripts/db/neo4j-reconcile.ts                                  # read-only inventory + dry run
 *   bun run scripts/db/neo4j-reconcile.ts --apply --expect=<digest>        # remove what that plan lists
 *   bun run scripts/db/neo4j-reconcile.ts --purge-legacy [--apply …]       # also facts without provenance
 *
 * Inputs (environment; nothing secret is ever printed):
 *   NEO4J_URI, NEO4J_USERNAME, NEO4J_PASSWORD, NEO4J_DATABASE   the graph (HTTP Query API)
 *   --postgres=prod (default)       NEON_DATABASE_URL_PROD, read in a READ ONLY transaction
 *   --postgres=rehearsal            V10R_REHEARSAL_DATABASE_URL, loopback only (disposable Postgres)
 *
 * Read-only unless `--apply`: inventory statements run with `accessMode: Read`, the Postgres read
 * in a READ ONLY transaction, and the output holds identifiers and counts only. `--apply`
 * re-inventories (Neo4j first, then Postgres), refuses unless the digest equals `--expect`, runs
 * the app's own removal statements per listed document (and the legacy purge if it was part of
 * the reviewed plan), then inventories both stores AGAIN and reports every category. It exits 0
 * only when nothing it was asked to remove remains; it never reports privacy reconciliation as
 * complete while any category is unresolved. Each statement is idempotent: an interrupted run is
 * resumed by a new dry run and an apply of its digest. Catalog and demo labels are never touched.
 *
 * Schema-aware: the Postgres read first probes which schema it inspects (`INVENTORY_SCHEMA_PROBE`).
 * Before migration M1 there is no mirror state or write lease: the inventory still runs, reports
 * every document's graph state as UNKNOWN (`mirror_state_unknown`, `write_state_unknown`), never
 * as clean, and `--apply` refuses a pre-M1 plan. A partially applied M1 stops the run.
 */
import { DOCUMENT_REMOVAL_STATEMENTS } from '../../src/lib/server/graph/retrieval/statements';
import { GRAPH_CORPORA } from '../../src/lib/server/retrieval/config';
import {
	documentCounts,
	INVENTORY_SCHEMA_PROBE,
	INVENTORY_STATEMENTS,
	type InventorySchema,
	inventorySchema,
	LEGACY_PURGE_STATEMENTS,
	mergeFootprints,
	ownerCounts,
	POSTGRES_INVENTORY_STATEMENTS,
	planGraphReconciliation,
	postgresDocuments,
	type ReconciliationPlan,
	type ReconciliationScope,
	sha256,
	singleCount,
} from '../../src/lib/server/retrieval/graph-reconciliation';

const args = new Map(
	process.argv.slice(2).map((a) => {
		const [k, v] = a.replace(/^--/, '').split('=');
		return [k ?? '', v ?? 'true'] as const;
	}),
);

function fail(message: string, code = 2): never {
	console.error(`[neo4j-reconcile] ${message}`);
	process.exit(code);
}

const LOOPBACK = /^(https?|postgres(ql)?):\/\/([^@/]*@)?(127\.0\.0\.1|localhost)(:\d+)?(\/|$)/;

const NEO4J_URI = process.env.NEO4J_URI;
if (!NEO4J_URI) fail('NEO4J_URI is not set');
const host = NEO4J_URI.replace(/^neo4j(\+s)?:\/\//, 'https://');
const auth = `Basic ${btoa(`${process.env.NEO4J_USERNAME ?? ''}:${process.env.NEO4J_PASSWORD ?? ''}`)}`;
const database = process.env.NEO4J_DATABASE || 'neo4j';
const postgresTarget = args.get('postgres') ?? 'prod';
if (postgresTarget !== 'prod' && postgresTarget !== 'rehearsal') fail('--postgres must be prod or rehearsal');

async function cypher(
	statement: string,
	parameters: Record<string, unknown>,
	mode: 'Read' | 'Write',
): Promise<unknown[]> {
	let res: Response;
	try {
		res = await fetch(`${host}/db/${database}/query/v2`, {
			method: 'POST',
			headers: { 'Content-Type': 'application/json', Accept: 'application/json', Authorization: auth },
			// The server ends the statement at 60 s (row 42); the client abort alone would not.
			body: JSON.stringify({ statement, parameters, accessMode: mode, maxExecutionTime: 60 }),
			signal: AbortSignal.timeout(60_000),
		});
	} catch {
		fail('Neo4j could not be reached');
	}
	const body = (await res.json().catch(() => null)) as {
		data?: { fields?: unknown; values?: unknown };
		errors?: Array<{ code?: unknown }>;
	} | null;
	// Only the status and error code are printed: a driver message can echo parameters.
	if (!res.ok || !body || body.errors?.length)
		fail(`Neo4j refused a statement (status ${res.status}, ${String(body?.errors?.[0]?.code ?? 'no code')})`);
	if (mode === 'Write') return [];
	const fields = body.data?.fields;
	const values = body.data?.values;
	if (!Array.isArray(fields) || !Array.isArray(values)) fail('Neo4j answered a read without data');
	return values.map((row) => Object.fromEntries((fields as string[]).map((f, i) => [f, (row as unknown[])[i]])));
}

/**
 * Read Postgres in ONE read-only transaction: the schema probe, then that schema's inventory.
 * The probe and the read see the same snapshot, so a migration landing between them cannot mix
 * two schemas. Returns metadata only (ids, owner, source, state, size).
 */
async function postgresRead(expected?: InventorySchema): Promise<{ schema: InventorySchema; rows: unknown }> {
	const read = async (run: (statement: string) => Promise<unknown[]>) => {
		const probe = (await run(INVENTORY_SCHEMA_PROBE)) as Array<{ count: number }>;
		const schema = inventorySchema(Number(probe[0]?.count));
		if (expected && schema !== expected) fail(`the Postgres schema changed during the run (${expected} → ${schema})`);
		return { schema, rows: await run(POSTGRES_INVENTORY_STATEMENTS[schema]) };
	};
	if (postgresTarget === 'rehearsal') {
		const url = process.env.V10R_REHEARSAL_DATABASE_URL ?? '';
		if (!LOOPBACK.test(url)) fail('--postgres=rehearsal needs a loopback V10R_REHEARSAL_DATABASE_URL');
		const { SQL } = await import('bun');
		const sql = new SQL(url);
		try {
			return await sql.begin('ISOLATION LEVEL REPEATABLE READ READ ONLY', async (tx) =>
				read(async (statement) => [...(await tx.unsafe(statement))]),
			);
		} finally {
			await sql.close();
		}
	}
	const url = process.env.NEON_DATABASE_URL_PROD;
	if (!url) fail('NEON_DATABASE_URL_PROD is not set');
	const { neon } = await import('@neondatabase/serverless');
	const sql = neon(url);
	// The serverless driver runs a transaction as one batch: probe both statements' schemas up
	// front, then run probe + the matching inventory together, read-only and repeatable-read.
	const [probe] = await sql.transaction([sql.query(INVENTORY_SCHEMA_PROBE)], { readOnly: true });
	const schema = inventorySchema(Number((probe as Array<{ count: number }>)[0]?.count));
	if (expected && schema !== expected) fail(`the Postgres schema changed during the run (${expected} → ${schema})`);
	const [again, rows] = await sql.transaction(
		[sql.query(INVENTORY_SCHEMA_PROBE), sql.query(POSTGRES_INVENTORY_STATEMENTS[schema])],
		{ readOnly: true, isolationLevel: 'RepeatableRead' },
	);
	if (inventorySchema(Number((again as Array<{ count: number }>)[0]?.count)) !== schema)
		fail('the Postgres schema changed during the run');
	return { schema, rows };
}

const initial = await postgresRead().catch((err) =>
	fail(err instanceof Error && err.name === 'InventoryShapeError' ? err.message : 'Postgres schema probe failed'),
);

const scope: ReconciliationScope = {
	neo4jDatabase: database,
	neo4jHostDigest: await sha256(host),
	postgres: postgresTarget,
	graphCorpora: GRAPH_CORPORA,
	purgeLegacy: args.get('purge-legacy') === 'true',
	schema: initial.schema,
};

/** Neo4j first, then Postgres (the safety model in graph-reconciliation.ts). */
async function inventory(): Promise<ReconciliationPlan> {
	const read = (s: string) => cypher(s, {}, 'Read');
	const [chunks, entities, relationships, legacy, malformed, unowned] = await Promise.all([
		read(INVENTORY_STATEMENTS.chunks),
		read(INVENTORY_STATEMENTS.entities),
		read(INVENTORY_STATEMENTS.relationships),
		read(INVENTORY_STATEMENTS.legacy),
		read(INVENTORY_STATEMENTS.malformed),
		read(INVENTORY_STATEMENTS.unowned),
	]);
	const postgres = postgresDocuments((await postgresRead(scope.schema)).rows);
	return planGraphReconciliation({
		postgres,
		footprints: mergeFootprints(
			documentCounts('chunks', chunks),
			documentCounts('entities', entities),
			documentCounts('relationships', relationships),
		),
		legacy: ownerCounts('legacy', legacy, ['entities', 'unmentionedEntities', 'relationships']),
		malformed: ownerCounts('malformed', malformed, [
			'entities',
			'relationships',
			'crossOwnerRelationships',
			'chunksWithoutDocument',
		]),
		unowned: singleCount('unowned', unowned),
		scope,
	});
}

/** Identifiers and counts only: no title, name, description or content is ever printed. */
function report(label: string, plan: ReconciliationPlan) {
	const { scope: s, ...rest } = plan;
	console.log(
		JSON.stringify(
			{ report: label, scope: { ...s, neo4jHostDigest: `${s.neo4jHostDigest.slice(0, 12)}…` }, ...rest },
			null,
			2,
		),
	);
}

let before: ReconciliationPlan;
try {
	before = await inventory();
} catch (err) {
	fail(err instanceof Error && err.name === 'InventoryShapeError' ? err.message : 'inventory failed');
}

if (args.get('apply') !== 'true') {
	report('dry-run', before);
	console.error(
		`[neo4j-reconcile] dry run: ${before.removals.length} document footprint(s) to remove` +
			(scope.purgeLegacy ? `, legacy facts of ${before.legacy.length} owner(s) to purge` : '') +
			`; unresolved by this plan: ${before.unresolved.join(', ') || 'none'}. Nothing was changed.` +
			` To apply this plan: --apply --expect=${before.digest}${scope.purgeLegacy ? ' --purge-legacy' : ''}`,
	);
	process.exit(0);
}

if (scope.schema === 'pre-m1') {
	fail(
		'the Postgres schema predates M1: graph state is unknown, so this plan is an inventory only and cannot be applied',
	);
}

if (args.get('expect') !== before.digest) {
	fail(`the plan changed since the reviewed dry run (digest now ${before.digest}); review a new dry run`);
}

let removed = 0;
for (const r of before.removals) {
	for (const statement of DOCUMENT_REMOVAL_STATEMENTS) {
		await cypher(statement, { documentId: r.documentId, ownerId: r.ownerId }, 'Write');
	}
	removed++;
	if (removed % 50 === 0) console.error(`[neo4j-reconcile] removed ${removed}/${before.removals.length}`);
}
if (scope.purgeLegacy) {
	for (const l of before.legacy) {
		for (const statement of LEGACY_PURGE_STATEMENTS) await cypher(statement, { ownerId: l.ownerId }, 'Write');
	}
}

// Verification: both stores read again, in the same order; Postgres is NOT reused from before.
const after = await inventory();
report('verification', after);
const remaining = after.removals.length + (scope.purgeLegacy ? after.legacy.length : 0);
if (remaining > 0) {
	fail(
		`verification: ${after.removals.length} footprint(s)` +
			(scope.purgeLegacy ? ` and legacy facts of ${after.legacy.length} owner(s)` : '') +
			' still to remove (concurrent retirements, or an incomplete run): run a new dry run',
	);
}
console.error(
	`[neo4j-reconcile] applied: ${removed} footprint(s) removed and verified.` +
		(after.unresolved.length > 0
			? ` NOT a complete privacy reconciliation: unresolved ${after.unresolved.join(', ')}.`
			: ' No category is unresolved.'),
);
process.exit(after.unresolved.length > 0 ? 3 : 0);
