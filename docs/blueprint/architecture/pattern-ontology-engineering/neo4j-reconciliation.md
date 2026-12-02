# Retrieval graph reconciliation (R-1)

Stage 8A, strengthened by the Stage 8A integrity corrections. How retrieval graph data that no live
document supports is found, reviewed and removed, and what the procedure can and cannot establish.

The procedure is **written and rehearsed on disposable local stores only**: a populated Postgres 16 and
a local Neo4j 5. Running it against production, read-only or not, needs ApeDevil's separate, explicit
operational authorization (rulings of 2026-11-30). Until then, the production counts in every category
below are **unknown**.

## Why it exists

Before Stage 8A, deleting a retrieval document in Postgres did not reliably remove its chunks, entities
and relationships from Neo4j (finding R-1). The application now retires through one door and records
the cleanup it owes. It also authorizes every graph read by Postgres, so leaked data is invisible
(see [the application-side lifecycle](#the-application-side-lifecycle)). Invisible is not gone. This
procedure removes what can be attributed, and it reports what cannot be attributed.

## Authority and scope

- **Postgres is the authority.** A footprint `(ownerId, documentId)` is valid only when its document is
  live (`deleted_at IS NULL`), published (`status = 'ready'`), of a graph corpus (`GRAPH_CORPORA`:
  upload, web, text, api) and owned by the **same** owner.
- **Only retrieval nodes.** `:Chunk` and `:Entity` carrying `ownerId`, and the `RELATED_TO` and
  `MENTIONS` edges between them. The catalog and demo graphs (`:Resource`, `:Technology`, `:Showcase`,
  `:Layer`, `:Concept`) are never read or written; the rehearsal checks that a catalog node survives.
- **Same statements as the app.** A document's removal runs `DOCUMENT_REMOVAL_STATEMENTS`
  (`src/lib/server/graph/retrieval/statements.ts`). These are the statements `deleteDocumentGraph` runs:
  one removal rule, two callers.

## Safety model

The model is **ordered reads and terminal retirement**. It is not a distributed snapshot.

1. **Neo4j is inventoried first, Postgres second.** A document's row commits before any of its graph
   data is written. So every footprint the graph inventory sees has its row visible to the later
   Postgres read, unless that row was retired or deleted.
2. **Retirement is terminal and ids are never reused.** A footprint whose document is not live in that
   later read can never become live again. Removing it is safe while the application keeps running.
3. **Every destructive statement re-checks its own condition** when it executes: "this document id",
   "no provenance". A fact that gained provenance after the inventory is therefore not purged as
   legacy.
4. **The digest binds the reviewed plan, not the stores.** It covers every category and the scope:
   - the database;
   - the Neo4j host (hashed);
   - the Postgres target;
   - the graph corpora;
   - the legacy-purge flag.

   An apply refuses any other digest. The digest does **not** make the two stores one atomic snapshot,
   and the report never claims it does.
5. **Verification re-reads both stores, in the same order.** Postgres is read again; the first read is
   not reused. Concurrent retirements can therefore show up as new removals in the verification, and the
   verification reports them rather than hiding them.

A bounded maintenance window is optional. It does not affect safety. It only makes the verification
counts stable: removals are safe under the model above. The window is useful when a reviewer wants the
verification to equal the plan exactly.

## Categories

Every footprint and every anomaly lands in exactly one category, and the report lists them separately.

| Category | Meaning | What the procedure does |
|---|---|---|
| `retired_or_absent` | the document is retired, or has no Postgres row | removed (`--apply`) |
| `ineligible` | live, same owner, but not a graph corpus (Desk, docs) | removed (`--apply`): no reader may see it |
| valid | live, published, eligible, same owner | kept, counted |
| `in_flight` | live, eligible, ingest not finished | kept, reported |
| `owner_mismatches` | the document exists in Postgres under another owner | reported, **never** removed: a tenancy anomaly to investigate |
| `legacy_unattributable` | facts without recorded provenance | reported; removed only with `--purge-legacy` in a reviewed plan |
| `malformed_provenance` | contribution lists of unequal length, cross-owner relationships, chunks without a document | reported, never removed |
| `unowned_nodes` | retrieval nodes without `ownerId` | reported, never removed |
| `stalled_writes` | live documents left in `writing` with no live lease | reported |
| `rebuild_candidates` | live graph documents with no attributable graph facts: documents and total tokens | reported with the re-extraction input size; **never run** |

**Zero removals is not zero private information.** The apply step exits 0 only when nothing is left in
any category. It exits 3 when the sweep succeeded but some category is still unresolved, and it names
those categories. It exits 2 when something failed or the sweep did not finish.

## Legacy facts: fail closed, then rebuild by decision

Facts written before provenance existed cannot be attributed, and the procedure never infers
attribution.

- **Reads.** Every graph read admits a fact only through a recorded contribution of a live document
  of the fact's own owner. A legacy fact is therefore invisible today, even when a live chunk mentions it.
- **Physical removal.** `--purge-legacy` deletes every relationship and entity without provenance of
  each affected owner. It is part of the digest, so it needs its own reviewed plan.
- **Rebuild.** A document whose graph facts were all legacy shows nothing in the graph after the
  purge. It is counted in `rebuild_candidates` with its token total.
  - Rebuilding means re-extracting entities with a model, which costs money and needs ApeDevil's
    authorization before it runs against production.
  - No rebuild tool is built. The first production inventory shows whether one is needed.
  - The count is an upper bound: it also includes documents whose extraction legitimately found
    nothing.

## Procedure

`scripts/db/neo4j-reconcile.ts`; the plan itself is the pure `planGraphReconciliation`
(`src/lib/server/retrieval/graph-reconciliation.ts`), unit-tested.

1. **Inventory (read-only, default).**
   - **Neo4j:** the read-only `INVENTORY_STATEMENTS` (sent with `accessMode: Read`). They return
     identifiers and counts only.
   - **Postgres:** one `SELECT` of document metadata (`POSTGRES_INVENTORY_STATEMENT`: id, owner,
     source, liveness, status, mirror state, lease flag, token total) inside a `READ ONLY` transaction.
   - **Validation:** every answer is checked for shape. A missing or malformed answer stops the run
     (`InventoryShapeError`) and is never read as "nothing found".
2. **Dry run.** JSON with every category, the expected removal totals and the digest. It holds
   identifiers and counts only: no title, name, description or content.
3. **Review.** A human reads the dry run and authorizes that exact digest, with or without
   `--purge-legacy`.
4. **Apply.** `--apply --expect=<digest>`:
   - re-inventories and **refuses** if the digest differs;
   - removes each listed footprint with the removal statements, one document at a time;
   - runs the legacy purge only if the reviewed plan included it.
5. **Verification.** Both stores are inventoried again, and every category is reported. The exit codes
   are those described under [Categories](#categories).

## Idempotency, retry and interruption

- **Idempotent.** Every statement is idempotent: on already clean data it changes nothing.
- **Interruption.** An interrupted apply leaves the plan partly done. A new dry run shows the reduced
  counts under a new digest; review it and apply it. Rehearsed below.
- **Errors.** A Neo4j error stops the run at once and prints only the HTTP status and error code,
  because a driver message can echo parameters. Postgres is never written, so a retry starts from the
  same authority.

## Recovery

The removal deletes derived data. Postgres keeps the authoritative content of every live document, so
anything removed by mistake is rebuilt by re-ingesting that document. The categories and the digest
exist so that nothing valid is ever listed for removal. Before a production apply, also take an Aura
snapshot.

## Production read-only inventory (separate operational task)

This is the recommended **next production action**, and it is not a sweep. It needs ApeDevil's separate,
explicit approval.

- **What runs:** the dry run only:
  `bun run scripts/db/neo4j-reconcile.ts > inventory.json`.
  `--apply` is never passed in this task.
- **What it reads:**
  - Neo4j: per-document and per-owner counts of retrieval nodes;
  - Postgres: document metadata.
- **What it never reads:**
  - document contents, chunk text, entity names or descriptions;
  - embeddings;
  - logs or secrets.
- **Environment:** values are supplied by the operator and are never printed or committed.

  | Variable | Value |
  |---|---|
  | `NEO4J_URI` | the Aura Query API host |
  | `NEO4J_USERNAME`, `NEO4J_PASSWORD` | a read-only Aura user, if one exists |
  | `NEO4J_DATABASE` | default `neo4j` |
  | `NEON_DATABASE_URL_PROD` | ideally a role with `SELECT` on `retrieval.document` only |

- **Unrehearsed on Aura:** the transport, `accessMode: Read` and authentication. Since 2026-12-01 the
  local lane runs a real Neo4j 2026.10 Query API (no shim), and the script sends a server bound
  (`maxExecutionTime: 60`) like every application write (D-80).
- **What it delivers:** the counts per category and the digest. These decide whether a sweep, a legacy
  purge or a rebuild is worth authorizing.

## The application-side lifecycle

| Stage | Where |
|---|---|
| Logical retirement: tombstone, chunks deleted, obligation opened, in one Postgres transaction. Terminal | `retireDocumentRows` (`db/retrieval/mutations.ts`) |
| Authorization of every graph read | `liveGraphDocuments` → `$live`: a fact is visible only through a contribution of a live, published, eligible document of its own owner (`graph/retrieval/queries.ts`) |
| Durable cleanup obligation | `retrieval.document.graph_mirror = 'pending_removal'`, partial index `document_graph_pending_idx` |
| Write fence | a graph write phase needs `claimGraphWrite` (live document in `writing`): it takes the **write lease** and bumps the **graph generation**; the outcome (`recordGraphMirror`) bumps it again, and on a retired document it reopens the obligation |
| Physical deletion | `deleteDocumentGraph` with `DOCUMENT_REMOVAL_STATEMENTS` |
| Verified completion | `documentGraphRemains` must return exactly one row of three zero counts (anything else throws), then `closeGraphCleanup(id, observedGeneration)`. It closes only when the generation is unchanged and no lease is live |
| Retry | daily job `retrieval-graph-cleanup`; retention keeps rows whose obligation is open |
| Account erasure | withdrawal fence (all documents retired) → whole-owner graph sweep → objects → relational erasure, which re-checks under the account lock (`privacy/mutations.ts`) |

## Rehearsal record (Stage 8A corrections, 2026-11-30)

**Stores.**
- Postgres 16.15 with pgvector, migrated from `origin/main`'s schema by
  `scripts/db/changes/poe-stage-8/01-retrieval-graph-mirror.sql`. It holds the 20,000-document
  rehearsal seed.
- Neo4j 5.26 embedded behind a local Query API shim. The engine is real; the transport is not Aura's.

**Script.** `scripts/db/changes/poe-stage-8/reconcile-rehearsal.sh` creates one fixture per category
plus a catalog node. Results:

| Step | Observed |
|---|---|
| Dry run | 3 removals (`doc_r_absent` and `doc_r_retired`: retired_or_absent; `doc_r_desk`: ineligible). Unresolved, each listed: 1 owner mismatch, 1 in flight, legacy (2 entities, 1 unmentioned, 1 relationship), 1 malformed entity, 1 unowned node, 1 stalled write, rebuild candidates (6,859 documents, 2,058,100 tokens: the seed's legacy documents). Nothing written |
| Apply with a stale digest | refused, exit 2 |
| Interruption (first removal half done by hand) | the old digest was refused; a new dry run produced a new digest |
| Apply with the reviewed digest | 3 footprints removed; the verification re-read both stores and found 0 removals. Exit **3**: "NOT a complete privacy reconciliation", with the unresolved categories named |
| Kept | the catalog node, the owner mismatch's graph, the in-flight graph, the valid document's facts |
| Re-run | 0 removals |
| Legacy purge (separate reviewed digest) | 1 entity and 1 relationship purged (the unmentioned legacy entity had already gone with rule 4). Legacy category resolved; the others are still reported. Exit 3 |

## Rehearsal record (Stage 8A, 2026-11-30, superseded)

This is the first rehearsal, run on the deny-list model: the plan had only orphans, owner mismatches
and legacy facts, and there was no legacy purge.
- The stale digest was refused.
- The orphan was removed and verified.
- The interrupted run resumed under a new digest.
- `Atlas` kept the live document's description; `Secret` and its edge were removed; the catalog nodes
  were kept.
