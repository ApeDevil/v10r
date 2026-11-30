import { cypher } from '#lib/server/graph/index.ts';
import { GRAPH_SCHEMA_STATEMENTS } from '#lib/server/graph/schema.ts';

/** Create the demo graph's constraints and indexes (idempotent), as `graph/schema.ts` declares them. */
export async function ensureConstraints(): Promise<void> {
	for (const stmt of GRAPH_SCHEMA_STATEMENTS.demo) {
		await cypher(stmt);
	}
}
