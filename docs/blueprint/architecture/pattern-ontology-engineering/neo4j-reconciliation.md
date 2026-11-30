# Retrieval graph reconciliation (R-1)

Stage 8A. How retrieval graph data that outlived its Postgres document is found, reviewed and removed.
The procedure is **written and rehearsed on a disposable local Neo4j only**. Running it against the
production graph, read-only or not, needs ApeDevil's separate explicit authorization (ruling of
2026-11-30). Until then, the production orphan count is **unknown**.

## Why it exists

Before Stage 8A, deleting a retrieval document in Postgres did not reliably remove its chunks, entities
and relationships from Neo4j (finding R-1). Stage 8A fixes the lifecycle for every document retired from
now on (one retirement door, a durable cleanup obligation, retrieval that ignores retired contributions).
It cannot fix what already leaked. This procedure handles the leak.

## Authority and scope

- **Postgres is the authority.** A document may keep graph data only if it is live
  (`retrieval.document.deleted_at IS NULL`) under the **same owner**.
- **Only retrieval nodes.** `:Chunk` and `:Entity` that carry `ownerId`, and the `RELATED_TO` and
  `MENTIONS` edges between them. The catalog and demo graphs (`:Resource`, `:Technology`, `:Showcase`,
  `:Layer`, `:Concept`) are never read or written; the rehearsal checks that they survive.
- **Same statements as the app.** The removal uses `DOCUMENT_REMOVAL_STATEMENTS`
  (`src/lib/server/graph/retrieval/statements.ts`), the statements `deleteDocumentGraph` runs. One
  removal rule, two callers.

## What is shared and what is not

Entities and edges are shared between documents of the same owner. Removing a document must not remove
what other documents also say. Since Stage 8A, each entity carries aligned lists `sourceDocumentIds`,
`sourceTypes` and `sourceDescriptions`, and each `RELATED_TO` carries `sourceDocumentIds`. Removal strips
one document's contribution, rebuilds the entity's type and description from the latest surviving
contribution, and deletes only what has no supporter left.

Facts written before provenance existed (**legacy**) cannot be attributed to a document. The procedure
reports them per owner and never guesses. The one rule applied to them is rule 4 of the removal: a legacy
entity that no chunk mentions any more is deleted, because retrieval can no longer reach it. Legacy
entities that are still mentioned stay. Clearing them properly means a deterministic rebuild of that
owner's graph from Postgres (re-ingest of their live documents), which is a separate decision.

## Procedure

`scripts/db/neo4j-reconcile.ts`; the plan itself is the pure `planGraphReconciliation`
(`src/lib/server/retrieval/graph-reconciliation.ts`), unit-tested.

1. **Inventory (read-only, default).** Reads live documents from Postgres with one `SELECT id, user_id`
   (or a JSON file for rehearsal), and reads Neo4j with the four read-only `INVENTORY_STATEMENTS`. Writes
   nothing anywhere.
2. **Owner-scoped comparison.** A footprint `(ownerId, documentId)` is
   - **kept** when the document is live under that owner;
   - an **orphan** when it is not live at all;
   - an **owner mismatch** when it is live under another owner. A mismatch is a tenancy anomaly: it is
     reported for investigation and is never deleted.
3. **Dry-run output.** JSON with:
   - the orphans and their counts of chunks, entity contributions and relationship contributions;
   - the expected totals, including the legacy entities rule 4 will clear;
   - the owner mismatches;
   - the legacy facts per owner;
   - the number of retrieval nodes with no owner.
   - the plan **digest** (SHA-256 of the sorted plan).

   It prints identifiers and counts only, never content.
4. **Review.** A human reads the dry run and authorizes that exact digest.
5. **Apply.** `--apply --expect=<digest>` runs the inventory again and **refuses** if the digest differs,
   because the graph or Postgres changed since the review. Then it removes each orphan with the removal
   statements, one document at a time.
6. **Post-cleanup verification.** It runs the inventory again and fails (exit 2) unless zero orphans
   remain.

## Idempotency, retry and interruption

- Every removal statement is idempotent: running it on an already clean document changes nothing.
- An interrupted apply leaves some orphans partly removed. Run the dry run again: the remaining orphans
  show reduced counts and a new digest. Review it and apply that digest. Rehearsed: an orphan whose
  chunks were removed is still found through its entity and relationship contributions, and is then
  cleared.
- A Neo4j error stops the run at once and prints only the error code and HTTP status (a driver message
  can echo parameters). Nothing in Postgres is written, so a retry starts from the same state.
- The running app keeps working during reconciliation. A document retired while the script runs is
  handled by its own cleanup obligation (`retrieval-graph-cleanup` job). A document created while it
  runs is live, so it is never an orphan.

## Recovery

The removal is a deletion of derived data. Postgres keeps the authoritative content of every live
document, so anything removed by mistake is rebuilt by re-ingesting that document. Nothing the procedure
removes belongs to a live document under the same owner; the comparison and the digest check exist to
keep it that way. Before a production apply, take an Aura snapshot as well.

## The application-side lifecycle (for reference)

| Stage | Where |
|---|---|
| Logical retirement: tombstone, chunks deleted, obligation opened, all in one Postgres transaction | `retireDocumentRows` (`db/retrieval/mutations.ts`) |
| Durable cleanup obligation | `retrieval.document.graph_mirror = 'pending_removal'`, partial index `document_graph_pending_idx` |
| Physical deletion | `deleteDocumentGraph` with `DOCUMENT_REMOVAL_STATEMENTS` |
| Verified completion | `documentGraphRemains` returns zero, then `closeGraphCleanup` sets `removed` |
| Retry | daily job `retrieval-graph-cleanup`; retention keeps rows whose obligation is open |
| Reads before cleanup | every graph read excludes the owner's `pending_removal` documents (`graph-views.ts`) |

## Rehearsal record (2026-11-30, disposable local Neo4j 5.26)

Embedded Neo4j 5.26 behind a local HTTP shim that implements the Query API v2 request and response
shape. The Cypher ran on a real Neo4j engine. The shim's transport is not Aura's Query API endpoint; that
part remains unrehearsed.

Synthetic data:
- owner `u1` with a live document and an orphan that shares the entity `Atlas` with it;
- a fact (`Secret`) that only the orphan supports;
- a document live in Postgres under `u2` while its graph data says `u1`;
- one unmentioned legacy entity;
- two catalog nodes.

| Step | Observed |
|---|---|
| Dry run | 1 orphan (2 chunks, 2 entity contributions, 1 relationship contribution), 1 owner mismatch, 1 legacy entity reported, nothing written |
| Apply with a stale digest | refused, exit 2 |
| Apply with the reviewed digest | orphan removed; verification found 0 orphans |
| End state | `Atlas` kept with the live document's description ("public"); `Secret` and its edge gone; the mismatch's chunk kept; catalog nodes kept; the unmentioned legacy entity gone (rule 4) |
| Re-run | 0 orphans |
| Interrupted run (chunks removed, facts left) | the orphan was still found through its contributions; a new digest was applied and verified |
