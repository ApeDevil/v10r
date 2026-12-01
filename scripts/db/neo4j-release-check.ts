/**
 * neo4j-release-check — READ-ONLY operator check of the graph server before the Stage 8 release
 * (release checklist row 42, the legacy graph drain, the catalog constraints). Prints metadata and
 * counts only: never query text, parameters, node properties or credentials.
 *
 *   NEO4J_URI=… NEO4J_USERNAME=… NEO4J_PASSWORD=… [NEO4J_DATABASE=neo4j] \
 *     bun run scripts/db/neo4j-release-check.ts
 *
 * Sections (each request is `accessMode: Read`; nothing is created, changed or terminated):
 *   1. server        `dbms.components()`: kernel version and edition.
 *   2. row 42        the execution-bound probe (`graph-execution-bound.ts`): `RETURN 1` with
 *                    `maxExecutionTime` set, then `apoc.util.sleep(10 s)` bounded at 2 s, which
 *                    the server must END. No CPU load; the sleep holds one thread for ≤ 10 s
 *                    even when the bound is ignored.
 *   3. transactions  `SHOW TRANSACTIONS`: counts by status, by self/other user, the oldest elapsed
 *                    time and how many run past the settle margin (the legacy drain's evidence).
 *                    A privilege refusal reads `not_visible`, never "none running".
 *   4. constraints   `SHOW CONSTRAINTS` names and types, the three property-existence constraints
 *                    (Enterprise-only) and the node counts of the labels they apply to.
 * Exit: 0 when row 42 passes, 1 when it fails, 3 when it is unknown, 2 on an error.
 */
import {
	EXECUTION_BOUND_PROBE,
	judgeExecutionBound,
	type ProbeObservation,
} from '../../src/lib/server/retrieval-shared/graph-execution-bound';
import { GRAPH_WRITE_SETTLE_MS } from '../../src/lib/server/retrieval-shared/graph-write-config';

const uri = process.env.NEO4J_URI;
if (!uri) {
	console.error('[neo4j-release-check] NEO4J_URI is not set');
	process.exit(2);
}
const host = uri
	.replace(/^neo4j\+s:\/\//, 'https://')
	.replace(/^neo4j:\/\//, 'http://')
	.replace(/:7687$/, ':7474');
const database = process.env.NEO4J_DATABASE ?? 'neo4j';
const auth = process.env.NEO4J_USERNAME
	? `Basic ${Buffer.from(`${process.env.NEO4J_USERNAME}:${process.env.NEO4J_PASSWORD ?? ''}`).toString('base64')}`
	: undefined;

interface Answer {
	observation: ProbeObservation;
	rows: Record<string, unknown>[];
}

/** One read request. Only the status, the first error code and the timing are ever printed. */
async function read(statement: string, extra: Record<string, unknown> = {}, clientMs = 20_000): Promise<Answer> {
	const started = performance.now();
	const response = await fetch(`${host}/db/${database}/query/v2`, {
		method: 'POST',
		headers: {
			'Content-Type': 'application/json',
			Accept: 'application/json',
			...(auth ? { Authorization: auth } : {}),
		},
		body: JSON.stringify({ statement, accessMode: 'Read', ...extra }),
		signal: AbortSignal.timeout(clientMs),
	}).catch(() => null);
	const elapsedMs = Math.round(performance.now() - started);
	if (!response) return { observation: { status: 0, elapsedMs }, rows: [] };
	const body = (await response.json().catch(() => null)) as {
		data?: { fields: string[]; values: unknown[][] };
		errors?: { code: string }[];
	} | null;
	const code = body?.errors?.[0]?.code;
	const { fields = [], values = [] } = body?.data ?? {};
	const rows = values.map((v) => Object.fromEntries(fields.map((f, i) => [f, v[i]])));
	return { observation: { status: response.status, ...(code ? { code } : {}), elapsedMs }, rows };
}

const print = (section: string, value: unknown) => console.log(JSON.stringify({ section, ...(value as object) }));

// 1. server
const components = await read('CALL dbms.components() YIELD name, versions, edition RETURN name, versions, edition');
if (components.observation.status === 0) {
	console.error('[neo4j-release-check] the graph server could not be reached');
	process.exit(2);
}
if (/Security|Unauthorized|Forbidden/.test(components.observation.code ?? '')) {
	console.error(`[neo4j-release-check] ${components.observation.code}`);
	process.exit(2);
}
print('server', { observation: components.observation, components: components.rows });

// 2. row 42
const bound = { maxExecutionTime: EXECUTION_BOUND_PROBE.boundSeconds };
const recognition = await read(EXECUTION_BOUND_PROBE.recognition, bound);
const termination =
	recognition.observation.status >= 200 && recognition.observation.status < 300 && !recognition.observation.code
		? await read(
				EXECUTION_BOUND_PROBE.termination,
				{ ...bound, parameters: { sleepMs: EXECUTION_BOUND_PROBE.sleepMs } },
				EXECUTION_BOUND_PROBE.sleepMs + 10_000,
			)
		: null;
const verdict = judgeExecutionBound(recognition.observation, termination?.observation ?? null);
print('row42', { verdict, recognition: recognition.observation, termination: termination?.observation ?? null });

// 3. transactions (aggregates only; this request itself is one of them)
const settleSeconds = GRAPH_WRITE_SETTLE_MS / 1000;
const transactions = await read(
	`SHOW TRANSACTIONS YIELD username, status, elapsedTime
	 RETURN count(*) AS total,
	        sum(CASE WHEN username = $self THEN 1 ELSE 0 END) AS own,
	        sum(CASE WHEN username = $self THEN 0 ELSE 1 END) AS others,
	        collect(DISTINCT status) AS statuses,
	        max(elapsedTime.seconds) AS oldestSeconds,
	        sum(CASE WHEN elapsedTime.seconds > ${settleSeconds} THEN 1 ELSE 0 END) AS pastSettleMargin`,
	{ parameters: { self: process.env.NEO4J_USERNAME ?? '' } },
);
print('transactions', {
	visible: !transactions.observation.code && transactions.rows.length === 1,
	observation: transactions.observation,
	counts: transactions.rows[0] ?? null,
	note: 'own includes this request; a refusal is not_visible, never "none running"',
});

// 4. constraints
const constraints = await read('SHOW CONSTRAINTS YIELD name, type, labelsOrTypes RETURN name, type, labelsOrTypes');
const EXISTENCE = ['technology_category_exists', 'layer_order_exists', 'showcase_path_exists'];
const present = new Set(constraints.rows.map((r) => String(r.name)));
const labels = await read(
	`CALL () { MATCH (n:Technology) RETURN count(n) AS technology }
	 CALL () { MATCH (n:Layer) RETURN count(n) AS layer }
	 CALL () { MATCH (n:Showcase) RETURN count(n) AS showcase }
	 RETURN technology, layer, showcase`,
);
print('constraints', {
	observation: constraints.observation,
	all: constraints.rows.map((r) => ({ name: r.name, type: r.type, on: r.labelsOrTypes })),
	existenceConstraints: Object.fromEntries(EXISTENCE.map((n) => [n, present.has(n)])),
	catalogLabelCounts: labels.rows[0] ?? { observation: labels.observation },
});

process.exit(verdict.verdict === 'pass' ? 0 : verdict.verdict === 'fail' ? 1 : 3);
