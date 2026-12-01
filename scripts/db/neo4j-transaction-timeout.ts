/**
 * neo4j-transaction-timeout — READ-ONLY check of release condition row 42 (D-63): is the graph
 * server's transaction timeout finite and at most the settle margin? Prints the verdict only.
 *
 *   NEO4J_URI=… NEO4J_USERNAME=… NEO4J_PASSWORD=… [NEO4J_DATABASE=neo4j] \
 *     bun run scripts/db/neo4j-transaction-timeout.ts
 *
 * Runs `SHOW SETTINGS` (`TRANSACTION_TIMEOUT_STATEMENT`) with `accessMode: Read`; it changes no
 * setting. Against production it runs only within the approved read-only preflight (runbook
 * phase 2). A user without the SHOW SETTING privilege sees no row: the verdict is then `unknown`,
 * which is NOT a pass — the operator reads the value in the Aura console instead and records it.
 * Exit 0 pass, 1 fail, 3 unknown, 2 error. Credentials are never printed; an error prints only
 * the HTTP status or the Neo4j error code.
 */
import {
	judgeTransactionTimeout,
	TRANSACTION_TIMEOUT_STATEMENT,
} from '../../src/lib/server/retrieval-shared/graph-transaction-timeout';

const uri = process.env.NEO4J_URI;
if (!uri) {
	console.error('[neo4j-transaction-timeout] NEO4J_URI is not set');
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

const response = await fetch(`${host}/db/${database}/query/v2`, {
	method: 'POST',
	headers: { 'Content-Type': 'application/json', Accept: 'application/json', ...(auth ? { Authorization: auth } : {}) },
	body: JSON.stringify({ statement: TRANSACTION_TIMEOUT_STATEMENT, accessMode: 'Read' }),
	signal: AbortSignal.timeout(30_000),
}).catch(() => null);
if (!response) {
	console.error('[neo4j-transaction-timeout] the graph server could not be reached');
	process.exit(2);
}
const body = (await response.json().catch(() => null)) as {
	data?: { fields: string[]; values: unknown[][] };
	errors?: { code: string }[];
} | null;
if (!response.ok || !body || body.errors?.length) {
	const code = body?.errors?.[0]?.code ?? `HTTP ${response.status}`;
	// A privilege refusal is "cannot see it": unknown, not an error and not a pass.
	if (/Security|Forbidden|Unauthorized/i.test(code)) {
		console.log(JSON.stringify({ verdict: 'unknown', reason: 'not_visible', code }));
		process.exit(3);
	}
	console.error(`[neo4j-transaction-timeout] ${code}`);
	process.exit(2);
}
const { fields = [], values = [] } = body.data ?? {};
const rows = values.map((v) => ({ name: String(v[fields.indexOf('name')]), value: v[fields.indexOf('value')] }));
const verdict = judgeTransactionTimeout(rows);
console.log(JSON.stringify(verdict));
process.exit(verdict.verdict === 'pass' ? 0 : verdict.verdict === 'fail' ? 1 : 3);
