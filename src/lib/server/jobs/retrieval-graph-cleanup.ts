/**
 * retrieval-graph-cleanup — retry every open graph cleanup obligation of retired retrieval
 * documents (`graph_mirror = 'pending_removal'`) and close the ones whose read-back is empty.
 * Runs before `retrieval-retention`, which keeps a row until its obligation closes.
 *
 * It touches only documents retired through the retirement door. Graph data left by
 * retirements from before that door existed is the reconciliation procedure's job
 * (`docs/blueprint/architecture/pattern-ontology-engineering/neo4j-reconciliation.md`), which
 * needs ApeDevil's authorization against production. Returns the obligations closed this run.
 */
import { settleGraphCleanups } from '#lib/server/retrieval/index.ts';

export async function retrievalGraphCleanup(): Promise<number> {
	return settleGraphCleanups();
}
