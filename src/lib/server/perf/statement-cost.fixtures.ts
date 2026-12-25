import type { PGlite } from '@electric-sql/pglite';

export interface SentStatement {
	query: string;
	params: unknown[];
}

interface PlanNode {
	'Node Type': string;
	'Actual Rows': number;
	'Actual Loops': number;
	'Rows Removed by Filter'?: number;
	'Rows Removed by Index Recheck'?: number;
	Plans?: PlanNode[];
}

export interface StatementCost {
	query: string;
	rowsRead: number;
	bytes: number;
}

const TABLE_READS = new Set(['Seq Scan', 'Index Scan', 'Index Only Scan', 'Bitmap Heap Scan']);

function rowsRead(node: PlanNode): number {
	const visited =
		node['Actual Rows'] + (node['Rows Removed by Filter'] ?? 0) + (node['Rows Removed by Index Recheck'] ?? 0);
	const own = TABLE_READS.has(node['Node Type']) ? visited * node['Actual Loops'] : 0;
	return (node.Plans ?? []).reduce((sum, child) => sum + rowsRead(child), own);
}

export async function costOfStatement(client: PGlite, { query, params }: SentStatement): Promise<StatementCost> {
	const explained = await client.query<{ 'QUERY PLAN': [{ Plan: PlanNode }] }>(
		`EXPLAIN (ANALYZE, TIMING OFF, FORMAT JSON) ${query}`,
		params as never[],
	);
	const returned = await client.query(query, params as never[]);
	return {
		query,
		rowsRead: rowsRead(explained.rows[0]['QUERY PLAN'][0].Plan),
		bytes: JSON.stringify(returned.rows).length,
	};
}

/** What each statement that `screen` sends reads and returns; `sent` is the list the client's logger fills. */
export async function costsOfScreen(client: PGlite, sent: SentStatement[], screen: () => Promise<unknown>) {
	const from = sent.length;
	await screen();
	const statements = sent.slice(from);
	const costs: StatementCost[] = [];
	for (const statement of statements) costs.push(await costOfStatement(client, statement));
	return costs;
}

const isExactTotal = (cost: StatementCost) => /^select count\(\*\)/i.test(cost.query);
const isThreadTotal = (cost: StatementCost) => /count\(\*\)::int/i.test(cost.query);
export const isTotal = (cost: StatementCost) => isExactTotal(cost) || isThreadTotal(cost);
export const totalBytes = (costs: StatementCost[]) => costs.reduce((sum, cost) => sum + cost.bytes, 0);
