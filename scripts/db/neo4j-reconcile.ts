/**
 * neo4j-reconcile — find and (only on explicit, reviewed authorization) remove retrieval graph
 * data whose document is no longer live in Postgres. Procedure, safety rules and recovery:
 * `docs/blueprint/architecture/pattern-ontology-engineering/neo4j-reconciliation.md`.
 *
 *   bun run scripts/db/neo4j-reconcile.ts                      # inventory + dry run (read-only)
 *   bun run scripts/db/neo4j-reconcile.ts --apply --expect=<digest>
 *
 * Inputs:
 *   NEO4J_URI, NEO4J_USERNAME, NEO4J_PASSWORD   the graph (HTTP Query API)
 *   NEON_DATABASE_URL_PROD                      Postgres, read with one SELECT
 *   --live-documents=<file.json>                instead of Postgres: [{ id, ownerId }] (rehearsal)
 *
 * Read-only unless `--apply`. `--apply` re-runs the inventory and refuses unless its digest equals
 * `--expect` (the plan a human reviewed), removes each orphan document with the app's own
 * statements (`DOCUMENT_REMOVAL_STATEMENTS`), and verifies by inventorying again. Each removal is
 * idempotent, so an interrupted run is resumed by running the dry run again and applying its new
 * digest. Catalog and demo labels are never read or written.
 */
import { readFileSync } from 'node:fs';
import { DOCUMENT_REMOVAL_STATEMENTS } from '../../src/lib/server/graph/retrieval/statements';
import {
	INVENTORY_STATEMENTS,
	type LegacyFootprint,
	type LiveDocument,
	mergeFootprints,
	planGraphReconciliation,
	type ReconciliationPlan,
} from '../../src/lib/server/retrieval/graph-reconciliation';

const args = new Map(
	process.argv.slice(2).map((a) => {
		const [k, v] = a.replace(/^--/, '').split('=');
		return [k ?? '', v ?? 'true'] as const;
	}),
);

const NEO4J_URI = process.env.NEO4J_URI;
if (!NEO4J_URI) fail('NEO4J_URI is not set');
const host = NEO4J_URI.replace(/^neo4j(\+s)?:\/\//, 'https://');
const auth = `Basic ${btoa(`${process.env.NEO4J_USERNAME ?? ''}:${process.env.NEO4J_PASSWORD ?? ''}`)}`;
const database = process.env.NEO4J_DATABASE || 'neo4j';

function fail(message: string): never {
	console.error(`[neo4j-reconcile] ${message}`);
	process.exit(2);
}

async function cypher<T>(statement: string, parameters: Record<string, unknown> = {}): Promise<T[]> {
	const res = await fetch(`${host}/db/${database}/query/v2`, {
		method: 'POST',
		headers: { 'Content-Type': 'application/json', Accept: 'application/json', Authorization: auth },
		body: JSON.stringify({ statement, parameters }),
		signal: AbortSignal.timeout(60_000),
	});
	const body = (await res.json()) as { data?: { fields: string[]; values: unknown[][] }; errors?: { code: string }[] };
	// Only the error code is printed: a driver message can echo parameters.
	if (!res.ok || body.errors?.length)
		fail(`Neo4j refused a statement (status ${res.status}, ${body.errors?.[0]?.code ?? 'no code'})`);
	const fields = body.data?.fields ?? [];
	return (body.data?.values ?? []).map((row) => Object.fromEntries(fields.map((f, i) => [f, row[i]])) as T);
}

async function liveDocuments(): Promise<LiveDocument[]> {
	const file = args.get('live-documents');
	if (file) return JSON.parse(readFileSync(file, 'utf8')) as LiveDocument[];
	const url = process.env.NEON_DATABASE_URL_PROD;
	if (!url) fail('NEON_DATABASE_URL_PROD is not set (or pass --live-documents=<file.json>)');
	const { neonConfig, Pool } = await import('@neondatabase/serverless');
	neonConfig.poolQueryViaFetch = true;
	const pool = new Pool({ connectionString: url });
	try {
		const { rows } = await pool.query<{ id: string; ownerId: string }>(
			'SELECT id, user_id AS "ownerId" FROM retrieval.document WHERE deleted_at IS NULL',
		);
		return rows;
	} finally {
		await pool.end();
	}
}

type Row = { ownerId: string; documentId: string; count: number };

async function inventory(live: LiveDocument[]): Promise<{ plan: ReconciliationPlan; unowned: number }> {
	const [chunks, entities, relationships, legacy, unowned] = await Promise.all([
		cypher<Row>(INVENTORY_STATEMENTS.chunks),
		cypher<Row>(INVENTORY_STATEMENTS.entities),
		cypher<Row>(INVENTORY_STATEMENTS.relationships),
		cypher<LegacyFootprint>(INVENTORY_STATEMENTS.legacy),
		cypher<{ count: number }>(INVENTORY_STATEMENTS.unowned),
	]);
	const plan = await planGraphReconciliation(live, mergeFootprints(chunks, entities, relationships), legacy);
	return { plan, unowned: Number(unowned[0]?.count ?? 0) };
}

/** Counts only: document and owner ids are opaque identifiers, no content is printed. */
function report(plan: ReconciliationPlan, unowned: number) {
	console.log(
		JSON.stringify(
			{
				digest: plan.digest,
				expected: plan.expected,
				orphans: plan.orphans,
				ownerMismatches: plan.ownerMismatches,
				legacy: plan.legacy,
				unownedRetrievalNodes: unowned,
			},
			null,
			2,
		),
	);
}

const live = await liveDocuments();
const before = await inventory(live);

if (args.get('apply') !== 'true') {
	report(before.plan, before.unowned);
	console.error(
		`[neo4j-reconcile] dry run: ${before.plan.expected.documents} orphan document(s). Nothing was changed. To apply this plan: --apply --expect=${before.plan.digest}`,
	);
	process.exit(0);
}

if (args.get('expect') !== before.plan.digest) {
	fail(
		`the graph or Postgres changed since the reviewed dry run (digest now ${before.plan.digest}); review a new dry run`,
	);
}

let removed = 0;
for (const orphan of before.plan.orphans) {
	for (const statement of DOCUMENT_REMOVAL_STATEMENTS) {
		await cypher(statement, { documentId: orphan.documentId, ownerId: orphan.ownerId });
	}
	removed++;
	if (removed % 50 === 0) console.error(`[neo4j-reconcile] removed ${removed}/${before.plan.orphans.length}`);
}

const after = await inventory(live);
report(after.plan, after.unowned);
if (after.plan.orphans.length > 0) {
	fail(`verification failed: ${after.plan.orphans.length} orphan document(s) remain; re-run the dry run`);
}
console.error(`[neo4j-reconcile] applied: ${removed} orphan document(s) removed and verified (0 remain).`);
