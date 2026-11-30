# Release-blocking checklist: persisted and derived pattern identities

Slices 2 and 3 renamed, merged, split and retired 143 records and replaced `depends_on` with typed
relationships. The registry and everything generated from it in the tree are consistent and gated
(`preservation.gate.test.ts`, `pattern-graph.gate.test.ts`, `mcp:excerpts:check`, skills and pages
checks). What lives **outside the tree** — database rows, the RAG index, the graph database, caches,
connected clients — still carries the old identities. None of it may be changed during Slices 3 and 4
("No live database writes or production deployment are authorized at this checkpoint"), so this checklist records each surface, the procedure, and what blocks the release.

**Release rule:** the ontology branch ships to `main` only after every row below is either *done* with
its evidence or *accepted as is* by ApeDevil in writing. The ship itself is the `ship` skill; this
checklist is what ApeDevil reviews before saying "ship it". Nothing here runs without that word.

## Inventory

| # | Surface | What carries an old identity | Effect if left | Blocks release? |
|---|---|---|---|---|
| 1 | `mcp.call_log.subject` (Postgres) | `get_pattern` / search rows store the **resolved pattern id** at call time; 143 previous ids may appear in historic rows (`src/lib/server/db/schema/mcp/call-log.ts`, "no FK: the registry is a build-time artifact") | Without lineage, usage analytics group old and new ids separately | **Decided (Slice 4): rows stay unchanged.** Attribution is read-time, analytics only: `getPatternUsage(since, releasedAt)` (`src/lib/server/mcp/telemetry/queries.ts`) reads the rows through `pattern-library/reconciliation/lineage.ts`, derived from `manifest.json` alone. Rename → the new id; merge → the one record; split → ambiguous, never divided; retire → the old identity is kept and is not adoption of the record holding its knowledge. No tool, planner or reader imports it (`lineage.test.ts`). Remaining: set `releasedAt` to the ship time, and run the read-only count — unknown until then |
| 2 | `retrieval.document` / `retrieval.chunk`, source `docs` | Pattern pages are ingested from `docs/pattern-library/<id>.md`; retired and renamed ids leave **stale documents** whose canonical path no longer exists, plus their chunks and embeddings | `search_project_docs` and Vely can cite a retired page; "Depends on" text from the old pages competes with the new relationships | **Yes.** `db:ingest-docs` tombstones docs whose file is gone (delete-not-seen reconcile) and re-derives changed ones by derivation key. Must run once against production after the ship |
| 3 | `retrieval.corpus_map` (`map_project_docs`) | The ingest-built corpus map lists pattern pages by path | The prompt anchor names pages that no longer exist | **Yes**, fixed by the same ingest run (rebuilt every run) |
| 4 | Retrieval doc ids in stored answers | Citations persisted in conversation history / turn traces point at old document ids or paths | Old citations open nothing | No (history). Accept as is: a citation records what was cited then |
| 5 | Neo4j catalog projection (`db:catalog-sync`, `Resource` nodes) | Showcases and sections only; pattern ids are **not** projected today (`src/lib/server/graph/catalog.ts`) | None | No. Verify once with a read-only `MATCH (r:Resource) WHERE r.id IN $old` before ship |
| 6 | Neo4j GraphRAG entities (tier 3) | Entity extraction for the docs corpus is deferred (`scripts/db/ingest-docs.ts` header); user corpora are unrelated | None today | No. Becomes a row if docs entity extraction is enabled |
| 7 | Generated surfaces in the tree | `docs/pattern-library/*.md`, `skills/`, `mcp/server.bundle.js`, MCP App bundle, `mcp/public-excerpts.snapshot.json` | — | Done in Slice 3: rebuilt and gated (see [slice-3.md](./slice-3.md#regenerated-surfaces)) |
| 8 | Hosted MCP clients (ChatGPT, Claude, Codex) holding ids | Agents and saved prompts that call `get_pattern {"id":"architecture-hosted-mcp"}` | `not_found` with recovery actions (the tool answers a registry gap, never an alias — D-10) | No. Accepted by D-10 (no aliases); note it in the release notes |
| 9 | MCP App explorer state (`ui://` view) | The view keeps no storage (`pattern-explorer.test.ts` forbids `localStorage`); state is per call | None | No |
| 10 | Vercel / CDN cache of `/docs/pattern-library/<old-id>` | Prerendered or cached pages of retired ids | A cached old page outlives the deploy | **Yes — verify.** The new deploy no longer builds those routes; confirm the old URLs answer 404 after the deploy (read-only `curl -I`) |
| 11 | Redis / KV caches holding tool answers | No tool answer is cached across deploys today (answers are computed per call from the bundled registry) | None | No. Re-check if a response cache is added |
| 12 | Dev evidence and infrastructure configuration | `pattern-library/bench/*` baselines, `reconciliation/*`, `.env.placeholder`, `vercel.json`, compose files | Losing them loses the before/after proof | Preserve: Slices 3–4 edit no infra config. Slice 4 corrected two golden answers (S4, and the scenario note on H5) with their previous values kept in place (`before`, `exposed`); the gate's HISTORY list keeps the baseline files exempt from the alias scan |
| 13 | New identity `asset-production-engine` (Slice 4) | A new record and page; no old id changes. `asset-production-pipeline` narrows but keeps its id and composes the engine | The RAG index lacks the new page until re-ingest; the pipeline page's old text overstated its scope | **Yes**, fixed by the step-3 ingest (a changed page is re-derived, a new page ingested). Not treated as a split in the lineage: the pipeline still adopts the engine, so a historic pipeline call is still a pipeline call |
| 14 | Split `passkeys` → `passkeys` + new `step-up-verification` (Slice 4.1) | A new record and page; `passkeys` keeps its id and narrows to WebAuthn sign-in; step-up TOTP and its fail-closed key-value store move to the new record (`reconciliation/manifest.json`, recordState `slice-4`) | The RAG index lacks the new page and holds passkeys text that still claims step-up until re-ingest; historic `passkeys` calls may have meant step-up | **Yes**, fixed by the step-3 ingest. Lineage treats it as a split: a historic `passkeys` call stays ambiguous, never divided |
| 15 | Derived maturity (Slice 5) | Format 6 removes `maturity`, `verifiedAt`, `verifiedSha`, `tests`, `showcases`; every surface states a **derived** grade (148 proven → 0 proven, 88 demonstrated). RAG documents, CDN pages and connected agents still hold the old "proven" text and the old card shape | Vely and `search_project_docs` cite pages that call a record proven; a client filtering `maturity: "proven"` now gets none | **Yes**, fixed by the step-3 ingest (every pattern page changed) and the deploy. Note the derived grades and the new `demonstrated` filter value in the release notes |
| 16 | Projection freshness | `verification-projection.json` and the surfaces rendered from it (pages, skills, MCP bundle answers, README index) must match the ledger and today's files at the shipped commit | A deploy would show grades for code that changed after the ledger was recorded | **Yes.** `bun run validate` on the squashed tree must pass `patterns:evidence --check` (the ledger equals that run's report; the projection equals the ledger and today's files) and the surface checks. A failing check means re-record (`bun run patterns:evidence`), rebuild, re-gate. Never hand-edit either file |
| 17 | Live-lane results | `live`-lane observations are deployment results recorded against a named deployment | After the ship, the recorded deployment is the previous production; the results stay deployment results until re-run | No. Optionally re-run `bun run patterns:live` after the deploy (read-only), then `patterns:evidence --derive` and rebuild, in a follow-up commit |
| 18 | Browser and workflow lanes | Slice 6 added the `playwright` lane: all 13 declared browser checks ran (15 of 15 tests passed). Showcases (179), workflow runs (5) still have no executed check | Records whose only evidence is a showcase cannot reach proven and stay `unverified-showcase` | No. Accepted as is; the browser lane is recorded when run (`bun run test:browser`, then `patterns:evidence`) and never required by `--check` |
| 19 | Projection binding (Slice 6) | The projection names the registry digest it was derived from; a deploy whose bundled registry differs attaches nothing and every surface reads `unassessed` | A partial rebuild would silently ungrade every record | **Yes.** `patterns:validate` fails on `verificationRefused`; the ship's validate must pass. The offline bundle attaches from its own bundled pair |
| 20 | Untrusted-content backstop (Slice 6, P0) | The egress backstop gate was vacuous on `main`; it is rewritten on the branch | Until shipped, production's gate still asserts nothing | **Yes — release blocker until the fix is on `main`** (remediation register) |
| 21 | Pattern Explorer and new pages (Slice 6) | `/docs/pattern-library/explorer` is new; pattern pages and skill references link to `https://www.v10r.dev/docs/pattern-library/explorer?id=…` | Skill references point at a route production does not have until the deploy | **Yes**, fixed by the deploy; verify one explorer URL answers 200 (read-only `curl -I`) |
| 22 | Critical security defects | None confirmed in Slice 6 ([remediation-register.md](./remediation-register.md)); W1–W5 are prepared, not started | — | **Yes, if one is confirmed** before the ship: a confirmed critical defect blocks the release |
| 23 | Projection format 3 (Slice 7) | `verification-projection.json` now carries the derivation's evidence decisions; `attach.ts` refuses a body that does not correspond to the registry (invariant ids incl. inherited, evidence ids and kinds, states, summary counts) | A deploy built from a partial rebuild attaches nothing and every surface reads `unassessed` (fail-closed, as row 19) | **Yes — verify** on the deployment: one record's explorer evidence perspective shows decisions, not `unassessed` |
| 24 | Showcase demonstrations (Slice 7) | A showcase now counts only through a check that itself counts (scoped); 8 showcases that counted through the unscoped `browser-interop-lab` checks no longer do. RAG documents and CDN pages still show the Slice 6 wording | Old pages overstate eight showcases until re-ingest and redeploy | **Yes**, by the re-ingest (row 2) and the deploy (row 10) |
| 25 | Workflow page references (Slice 7) | Workflow pages list the records they apply and pattern pages list "Applied by workflows", derived from `pattern-references.ts` | None until deployed | No. Verify after the deploy: `/workflows/excel-with-ai` lists `pim-sheet-transform` as context, and `/docs/pattern-library/pim-sheet-transform` lists both workflow pages |
| 26 | Provider-error logging (Slice 7 → 8, **P0**) | Corrected on the branch: diagnostics are built from permitted fields only (D-31); sentinel tests cover messages, headers, bodies and nested causes across logs, traces, persisted records and responses ([slice-8.md](./slice-8.md) §1). **Stage 8A:** every permitted field's value is checked too — recognized codes, listed SDK types, owned context values, trusted frames, `toJSON` without a message — and `unsafe-logging.gate.test.ts` holds the server tree with an empty allowance ([stage-8a.md](./stage-8a.md) §6) | Until shipped, production still logs raw provider errors | **Yes — release blocker until this tree is on `main` and verified**: after the deploy, one provider failure's log line reads `type=… status=…` with no provider text (read the line, never export logs) |
| 27 | MCP Apps host acceptance (Slice 6 → 7) | The explorer View is built and its bundle is gated; no real host rendered it (no host environment without a production deploy) | A host may refuse or mis-render the View | **Yes — verify** after the deploy with the procedure in [mcp-apps-host-acceptance.md](./mcp-apps-host-acceptance.md); build success is not host verification |
| 28 | Retrieval graph orphans (Slice 8 → Stage 8A, R-1, **P0**) | Deleted, unpinned, replaced or erased documents left `:Chunk`/`:Entity` text in Neo4j; only the REST route deleted the graph side. **Fixed on the branch** ([stage-8a.md](./stage-8a.md) §2): one retirement door with a durable obligation (`graph_mirror`), provenance-exact removal, retired content excluded from every graph read, fail-closed erasure | Residual private text in production until swept | **Yes — release blocker.** Production orphan count: **unknown** until an authorized read-only inventory ([neo4j-reconciliation.md](./neo4j-reconciliation.md)); the destructive sweep needs a separate explicit authorization of the reviewed digest |
| 29 | Slice 8 inventory (Slice 8) | Docs only; no schema, Neo4j or UI change | None | No |
| 30 | Pattern pages in the docs corpus (Stage 8A, R-3) | Production's docs corpus holds embedded `docs/pattern-library/*` pages that cannot follow the registry digest | Obsolete pattern text competes with the live registry tool | **Yes — release blocker.** Fixed on the branch: the ingest leaves them out and the read path refuses them ([stage-8a.md](./stage-8a.md) §5). After the deploy, the step-3 ingest retires the old rows (delete-not-seen); verify read-only that no live `system-docs` document has a `/docs/pattern-library/` source |
| 31 | `retrieval.document.graph_mirror` (Stage 8A, schema change) | Enum `document_graph_mirror`, nullable `graph_mirror`, `graph_write_lease_until`, `graph_generation`, partial index, two CHECKs; additive, no backfill. Applied by **M1** ([migration-manifest.md](./migration-manifest.md)), rehearsed on populated Postgres 16 | The code writes the columns: deploying before M1 fails ingestion and retirement | **Yes — order.** M1 **before** the deploy (procedure step 2), then the ingest |
| 32 | Approval requests by issue (Stage 8A, A-1) | Proposals are minted only from server-issued requests ([stage-8a.md](./stage-8a.md) §7) | Until shipped, production recognises approval requests by shape (latent: no wired tool relays foreign JSON) | **Yes**, fixed by the deploy; verify after it that a desk delete proposal still shows its card (one manual turn) |
| 33 | Actor attribution (Stage 8B, P-1, P-18; **M2**) | Historical actors become nullable RESTRICT references with `known` · `system` · `erased` · `unknown`; legacy NULLs become `unknown`; grant-request expiry becomes `expired` / `system` ([stage-8b.md](./stage-8b.md) §3) | The old application reassigns and soft-denies, which the new CHECKs refuse | **Yes — order.** M2 in the window, deploy immediately after. A preflight `violation_*` above 0 stops the release for a decision |
| 34 | Composite ownership (Stage 8B, P-4–P-7, P-19; **M3**, **M4**) | 9 keys, 19 composite FKs, `agent_proposal.user_id` backfilled from its conversation | Owner anomalies in production would fail VALIDATE | **Yes — release blocker if the M4 preflight reports any anomaly.** An anomaly is investigated and decided row by row; it is never converted or accepted silently |
| 35 | Vocabulary and identity (Stage 8B, P-11, P-21, R-10; **M5**) | Outcome CHECKs on turns and model calls; `image.metadata.deleted_at` dropped; `mcp.call_log.registry_version` renamed `registry_digest` (history kept) | The old application's MCP call logging fails after the rename | **Yes — order.** M5 in the window with the deploy |
| 36 | Enum member removal (Stage 8B, P-15; **M6**) | `delivery_status` skipped/retrying, `mcp_call_outcome` tool_error, `agent_proposal_risk_tier` low removed by type swap; three members kept with reasons | None if skipped: the code never writes them | **No, and separately authorized.** "No production enum migration is authorized yet." It runs only on its own approval, after a zero-row preflight; until then the database keeps the labels and the schema drift is reported, not pushed |
| 37 | Append-only provenance (Stage 8B, P-23; **M7**) | `admin.enforce_append_only()` triggers on audit, job, receipt and revision tables (`src/lib/server/db/supplements.sql`) | The old erasure's reassignment of revision authors is refused | **Yes — order.** M7 after M2, in the window with the deploy |

## What each surface is (Slice 4)

The release keeps five categories apart; each has its own rule.

| Category | Members | Rule |
|---|---|---|
| Historical evidence | `mcp.call_log` rows, stored citations and turn traces, bench result files of earlier slices, golden `before` values, `reconciliation/manifest.json` | Never rewritten. Read through the analytics lineage when needed |
| Current knowledge | `pattern-library/registry.json` (current ids only), the code it cites | The single source of truth; changed only by reviewed slices |
| Regenerable projections | pattern pages, `skills/`, MCP bundle and App bundle, excerpt snapshot, RAG documents and chunks, corpus map, CDN pages | Rebuilt from current knowledge, never hand-edited; a deployment is **not complete** while a projection serves an obsolete id (rows 2, 3, 10) |
| Disposable test records | pglite fixtures, conformance fixtures, the fresh-evaluation scenarios' scores | Recreated by the tests; carry no production meaning |
| Infrastructure configuration | `.env.placeholder`, `vercel.json`, compose, the Vercel project, Neon branches | Not changed by this initiative; any change needs its own authorization |

## Reconciliation procedure (after "ship it", in order)

1. **Read-only inventory** against production, recorded in the ship report:
   - `SELECT subject, count(*) FROM mcp.call_log WHERE subject = ANY($old_ids) GROUP BY 1;`
   - `SELECT source_uri FROM retrieval.document WHERE source = 'docs' AND deleted_at IS NULL AND source_uri LIKE '/docs/pattern-library/%';` (`source_uri` carries the canonical `/docs` path) compared with the pages the tree builds.
   - The Neo4j read in row 5.
2. **Ship** the squashed branch (`ship` skill). The deploy builds only the new pattern pages.
3. **Re-ingest the docs corpus** (`bun run db:ingest-docs`, locally against production per
   `docs/stack/ops/cloud-database-changes.md`). Expect: retired pages tombstoned with their chunks,
   changed pages re-derived, the corpus map rebuilt. The embed quota bounds one run; a cut-short run
   resumes on the next.
4. **Verify**: the query from step 1 returns no active document for an old id; `search_project_docs`
   for a renamed concept cites the new page; old pattern URLs answer 404.
5. **Telemetry (row 1)**: no data migration. Pass the ship time as `releasedAt` to `getPatternUsage`
   (the only change), so rows recorded after the release read `name-check` as the narrowed record.

**The deployment is complete only when step 4 passes**: while RAG, the corpus map or a cached page
serves an obsolete id, the release is still in progress, whatever the deploy status says.

Every step that writes (3, and 5 if a data migration is chosen instead) needs ApeDevil's explicit
authorization at that time; steps 1 and 4 are read-only.

## Slice 5 additions to the procedure

- Before step 2: `bun run validate` on the squashed tree, including `patterns:evidence --check` (row 16). The
  ledger in the tree is the one recorded from that tree's run; nothing is re-graded by hand.
- Step 4 adds: one pattern page and one `get_pattern` answer from production show `Maturity (derived)` and an
  Evidence section (read-only `curl`), so no surface serves a hand-set grade.
- No step writes the ledger against production data. Live checks stay read-only probes (`live-checks.md`).

## Not run in Slices 3 and 4

All of the above. The cloud session has no database, no Neo4j and no production access, so the
inventory counts are **unknown**, not zero.

## Stage 8 release procedure (8A + 8B, after "ship it" and each step's own approval)

Supersedes the 8E step list in [stage-8a.md](./stage-8a.md) §13 and extends the reconciliation
procedure above. **A blocker does not prohibit deploying its verified fix**: rows 20, 26, 28, 30 and
32 are fixed *by* the deploy, so they are reasons to deploy, not to wait. What they block is the
**closure** (step 7). Every step that writes needs ApeDevil's explicit approval at that time; steps
1 and 6 are read-only.

1. **Read-only preflight** against production (no write, `default_transaction_read_only=on`):
   - every `scripts/db/changes/poe-stage-8/*.preflight.sql` (M1, M2, M4, M5, M6): totals and every
     `violation_*` count, recorded in the release report;
   - the R-1 Neo4j inventory ([neo4j-reconciliation.md](./neo4j-reconciliation.md), row 28);
   - the row 2 / R-3 docs-corpus query (row 30).
   Any `violation_*` above 0, a legacy graph fact or an owner anomaly is **decided on before step 2**
   (keep, correct or delete, row by row, in writing). Nothing is accepted silently.
2. **Approved migrations**, in manifest order ([migration-manifest.md](./migration-manifest.md)):
   M1 → M2 → M3 → M4 → M5 → M7 in one short window, each followed by its `.verify.sql`. M3's
   CONCURRENTLY builds may run ahead of the window. M6 only with its own approval (row 36).
   **Schema ordering:** M1 before any 8A code runs; M2–M7 immediately before the deploy (the old
   application is incompatible with M2, M4, M5, M7).
3. **Deploy the corrected application** (the `ship` skill: squash into `main`, Vercel production).
   This closes rows 20, 26 (P0 provider-error logging), 30 (R-3 read path), 32 and the application
   side of 28 (R-1 lifecycle).
4. **Approved derived-data reconciliation**: the R-1 graph sweep, only of the reviewed dry-run
   digest from step 1's inventory, re-inventoried after apply (row 28). Legacy graph facts without
   provenance stay invisible to reads (D-36) until their reviewed purge or rebuild.
5. **Docs corpus regeneration**: `bun run db:ingest-docs` against production (rows 2, 3, 13, 24, 30):
   retires obsolete pattern pages, re-derives changed pages, rebuilds the corpus map.
6. **Production verification** (read-only): rows 10, 21, 23, 25, 27 (host acceptance), 28 (graph
   re-inventory: zero orphans in scope), 30 (no live `/docs/pattern-library/` document), 32 (one
   proposal card), 33–37 (each `.verify.sql` re-run: zero; `pg_constraint` shows every 8B constraint
   validated), and row 26 (a provider error in production logs shows only permitted fields — read by
   ApeDevil; no agent reads production logs).
7. **Final closure**: every row is *done* with evidence or *accepted as is* by ApeDevil in writing;
   rows 26 (P0), 28 (R-1, P0) and 30 (R-3) are closed only by evidence from step 6, never by the deploy
   status. Only then is the release complete.
