import { cypher, GRAPH_SCHEMA_STATEMENTS } from '#lib/server/graph/index.ts';

/** Create the demo graph's constraints and indexes (idempotent), as `graph/schema.ts` declares them. */
export async function ensureConstraints(): Promise<void> {
	for (const stmt of GRAPH_SCHEMA_STATEMENTS.demo) {
		await cypher(stmt);
	}
}
