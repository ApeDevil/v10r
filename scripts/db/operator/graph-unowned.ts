/**
 * graph-unowned — read-only classification of the graph nodes the reconciliation reports as
 * `unowned` (a `:Chunk` or `:Entity` without `ownerId`). Runbook phase 7 / §9 of the release
 * authorization: classify before any decision. Nothing is written (every statement runs with
 * accessMode Read).
 *
 *   bash scripts/db/operator/final-verification.sh --graph-unowned
 *
 * Prints metadata only: label sets, property NAMES (never values), relationship counts by type
 * and by whether the other end is owned, and the document ids the nodes name (ids, not content).
 * Names, descriptions, text and embeddings are never read into the output.
 *
 * Credentials: NEO4J_URI and NEO4J_USERNAME from the environment; the graph password is the one
 * production now uses, read from the Vercel production record (VERCEL_TOKEN) and kept in memory.
 */

const VERCEL_PROJECT = 'prj_1ILTSUSPcSVo9rmLA9IhIod6zzcN';
const VERCEL_TEAM = 'team_IVXwC6zuqs8ydqkq9advPv4w';

const env = (name: string) => {
	const v = process.env[name];
	if (!v) {
		console.log(`  FAIL [setup] ${name} is not set`);
		process.exit(1);
	}
	return v;
};

async function vercel<T>(path: string): Promise<T> {
	const sep = path.includes('?') ? '&' : '?';
	const res = await fetch(`https://api.vercel.com${path}${sep}teamId=${VERCEL_TEAM}`, {
		headers: { Authorization: `Bearer ${env('VERCEL_TOKEN')}` },
	});
	if (!res.ok) throw new Error(`Vercel API GET ${path.split('?')[0]}: HTTP ${res.status}`);
	return (await res.json()) as T;
}

const neoHost = () =>
	env('NEO4J_URI')
		.replace(/^neo4j\+s:\/\//, 'https://')
		.replace(/^neo4j:\/\//, 'http://')
		.replace(/:7687$/, ':7474');

async function read(password: string, statement: string) {
	const res = await fetch(`${neoHost()}/db/${process.env.NEO4J_DATABASE ?? 'neo4j'}/query/v2`, {
		method: 'POST',
		headers: {
			'Content-Type': 'application/json',
			Accept: 'application/json',
			Authorization: `Basic ${Buffer.from(`${env('NEO4J_USERNAME')}:${password}`).toString('base64')}`,
		},
		body: JSON.stringify({ statement, accessMode: 'Read' }),
		signal: AbortSignal.timeout(60_000),
	});
	const body = (await res.json().catch(() => null)) as {
		data?: { fields: string[]; values: unknown[][] };
		errors?: { code: string }[];
	} | null;
	if (res.status < 200 || res.status >= 300 || body?.errors?.length)
		throw new Error(`graph read: HTTP ${res.status} ${body?.errors?.[0]?.code ?? ''}`);
	const { fields = [], values = [] } = body?.data ?? {};
	return values.map((v) => Object.fromEntries(fields.map((f, i) => [f, v[i]])));
}

const UNOWNED = '(n:Chunk OR n:Entity) AND n.ownerId IS NULL';

try {
	const { envs } = await vercel<{ envs: { id: string; key: string; target: string[] }[] }>(
		`/v10/projects/${VERCEL_PROJECT}/env`,
	);
	const record = envs.find((e) => e.key === 'NEO4J_PASSWORD' && e.target.includes('production'));
	if (!record) throw new Error('no production NEO4J_PASSWORD record');
	const { value: password } = await vercel<{ value: string }>(`/v1/projects/${VERCEL_PROJECT}/env/${record.id}`);

	const report = {
		// One row per label set and property-name set (names only, `embedding` reported as a flag).
		shapes: await read(
			password,
			`MATCH (n) WHERE ${UNOWNED}
			 WITH labels(n) AS labels, [k IN keys(n) WHERE k <> 'embedding'] AS keys, n.embedding IS NOT NULL AS embedded
			 RETURN labels, keys, embedded, count(*) AS nodes ORDER BY nodes DESC`,
		),
		// Relationships by type, direction and whether the other end is owned / unowned.
		relationships: await read(
			password,
			`MATCH (n)-[r]-(m) WHERE ${UNOWNED}
			 RETURN labels(n) AS node, type(r) AS type, startNode(r) = n AS outgoing, labels(m) AS other,
			        CASE WHEN m.ownerId IS NULL THEN 'unowned' ELSE 'owned' END AS otherOwner, count(r) AS count
			 ORDER BY count DESC`,
		),
		isolated: await read(password, `MATCH (n) WHERE ${UNOWNED} AND NOT (n)--() RETURN count(n) AS count`),
		// Document ids named by the nodes (ids only), with how many nodes name each.
		documentIds: await read(
			password,
			`MATCH (n) WHERE ${UNOWNED}
			 WITH n, CASE WHEN n.documentId IS NOT NULL THEN [n.documentId] ELSE coalesce(n.sourceDocumentIds, []) END AS ids
			 UNWIND (CASE WHEN size(ids) = 0 THEN [null] ELSE ids END) AS documentId
			 RETURN documentId, labels(n) AS labels, count(DISTINCT n) AS nodes ORDER BY nodes DESC`,
		),
		// Owners of the owned neighbours (ids only): who the unowned nodes are attached to.
		neighbourOwners: await read(
			password,
			`MATCH (n)--(m) WHERE ${UNOWNED} AND m.ownerId IS NOT NULL
			 RETURN m.ownerId AS ownerId, count(DISTINCT n) AS unownedNodes ORDER BY unownedNodes DESC`,
		),
		// Timestamps where the node carries one (property names vary across eras).
		timestamps: await read(
			password,
			`MATCH (n) WHERE ${UNOWNED}
			 WITH coalesce(n.createdAt, n.created_at, n.updatedAt, n.updated_at) AS t
			 RETURN t IS NOT NULL AS hasTimestamp, min(toString(t)) AS earliest, max(toString(t)) AS latest, count(*) AS nodes`,
		),
	};
	console.log(JSON.stringify(report, null, 2));
	console.log('== graph-unowned: read-only classification complete; nothing was changed');
} catch (e) {
	console.log(`  FAIL [graph-unowned] ${(e as Error).message}`);
	process.exit(1);
}
