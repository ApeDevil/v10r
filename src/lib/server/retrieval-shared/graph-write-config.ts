/**
 * graph-write — how long after its lease a graph write may still land, shared by the database
 * predicates (`db/retrieval/mutations.ts`), the retrieval domain and the standalone
 * reconciliation script. Dependency-free, like `embed-config.ts`.
 *
 * A lease's end is not proof the remote statement stopped (8A review, R-1): the client's timeout
 * (`graph/config.ts`, `TIMEOUT_MS`) abandons the HTTP request, not the Neo4j transaction, which
 * runs until the server's own transaction timeout. Every "no writer can still write" decision
 * therefore also waits out this margin. Release precondition: the Neo4j server's
 * `db.transaction.timeout` is at most this (`release-checklist.md`). A write that still lands
 * later, with no writer left to record it, is caught by the fail-closed graph inventory as an
 * unresolved fact, never trusted.
 */
export const GRAPH_WRITE_SETTLE_MS = 5 * 60_000;
