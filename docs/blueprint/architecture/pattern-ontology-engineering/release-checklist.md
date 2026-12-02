# Release-blocking checklist: persisted and derived pattern identities

Slices 2 and 3 renamed, merged, split and retired 143 records and replaced `depends_on` with typed
relationships. The registry and everything generated from it in the tree are consistent and gated
(`preservation.gate.test.ts`, `pattern-graph.gate.test.ts`, `mcp:excerpts:check`, skills and pages
checks). What lives **outside the tree** — database rows, the RAG index, the graph database, caches,
connected clients — still carries the old identities. None of it may be changed during Slices 3 and 4
("No live database writes or production deployment are authorized at this checkpoint"), so this checklist records each surface, the procedure, and what blocks the release.

**Stage 8E:** the release is run by [release-runbook.md](./release-runbook.md) (ten phases, class and
authorization per operation); every row's final disposition is in
[disposition-register.md](./disposition-register.md). This file keeps the per-row inventory.

**Release rule:** the ontology branch ships to `main` only after every row below is either *done* with
its evidence or *accepted as is* by ApeDevil in writing. The ship itself is the `ship` skill; this
checklist is what ApeDevil reviews before saying "ship it". Nothing here runs without that word.

## Inventory

| # | Surface | What carries an old identity | Effect if left | Blocks release? |
|---|---|---|---|---|
| 1 | `mcp.call_log.subject` (Postgres) | `get_pattern` / search rows store the **resolved pattern id** at call time; 143 previous ids may appear in historic rows (`src/lib/server/db/schema/mcp/call-log.ts`, "no FK: the registry is a build-time artifact") | Without lineage, usage analytics group old and new ids separately | **Decided (Slice 4): rows stay unchanged.** Attribution is read-time, analytics only: `getPatternUsage(since, releasedAt)` (`src/lib/server/mcp/telemetry/queries.ts`) reads the rows through `pattern-library/reconciliation/lineage.ts`, derived from `manifest.json` alone. Rename → the new id; merge → the one record; split → ambiguous, never divided; retire → the old identity is kept and is not adoption of the record holding its knowledge. No tool, planner or reader imports it (`lineage.test.ts`). Remaining: set `releasedAt` to the ship time, and run the read-only count — unknown until then |
| 2 | `retrieval.document` / `retrieval.chunk`, source `docs` | Until Stage 8A, pattern pages were ingested from `docs/pattern-library/<id>.md`, so production holds **embedded pattern pages** (old, renamed and retired ids alike), their chunks and embeddings | `search_project_docs` and Vely can cite a retired page; old "Depends on" text competes with the live registry | **Yes.** Corrected in Stage 8C: pattern pages are **not re-ingested** (R-3, D-37) — the ingest leaves the generated section out, so its delete-not-seen pass **retires every pattern-page document** with its chunks, and the read path refuses any that remain. Pattern knowledge is served live by the pattern tools. Runs once against production after the deploy (procedure step 7) |
| 3 | `retrieval.corpus_map` (`map_project_docs`) | The ingest-built corpus map lists the pages it was built from | The prompt anchor names pages that are no longer in the corpus | **Yes**, by the same ingest run: the map carries a `derivation_key` over its contributing documents (R-12, M8) and is rebuilt when that set changes — here, because the pattern pages leave it. A map built before keys has none and is rebuilt on the first run |
| 4 | Retrieval doc ids in stored answers | Citations persisted in conversation history / turn traces point at old document ids or paths | Old citations open nothing | No (history). Accept as is: a citation records what was cited then |
| 5 | Neo4j catalog projection (`db:catalog-sync`, `Resource` nodes) | Showcases and sections only; pattern ids were never projected. **Retired in Stage 8C (R-6):** the projection was written and never read, so its code is gone | Remnant `:Resource` nodes in production | No. Covered by row 41 (separately authorized removal) |
| 6 | Neo4j GraphRAG entities (tier 3) | Entity extraction for the docs corpus is deferred (`scripts/db/ingest-docs.ts` header); user corpora are unrelated | None today | No. Becomes a row if docs entity extraction is enabled |
| 7 | Generated surfaces in the tree | `docs/pattern-library/*.md`, `skills/`, `mcp/server.bundle.js`, MCP App bundle, `mcp/public-excerpts.snapshot.json` | — | Done in Slice 3: rebuilt and gated (see [slice-3.md](./slice-3.md#regenerated-surfaces)) |
| 8 | Hosted MCP clients (ChatGPT, Claude, Codex) holding ids | Agents and saved prompts that call `get_pattern {"id":"architecture-hosted-mcp"}` | `not_found` with recovery actions (the tool answers a registry gap, never an alias — D-10) | No. Accepted by D-10 (no aliases); note it in the release notes |
| 9 | MCP App explorer state (`ui://` view) | The view keeps no storage (`pattern-explorer.test.ts` forbids `localStorage`); state is per call | None | No |
| 10 | Vercel / CDN cache of `/docs/pattern-library/<old-id>` | Prerendered or cached pages of retired ids | A cached old page outlives the deploy | **Yes — verify.** The new deploy no longer builds those routes; confirm the old URLs answer 404 after the deploy (read-only `curl -I`) |
| 11 | Redis / KV caches holding tool answers | No tool answer is cached across deploys today (answers are computed per call from the bundled registry) | None | No. Re-check if a response cache is added |
| 12 | Dev evidence and infrastructure configuration | `pattern-library/bench/*` baselines, `reconciliation/*`, `.env.placeholder`, `vercel.json`, compose files | Losing them loses the before/after proof | Preserve: Slices 3–4 edit no infra config. Slice 4 corrected two golden answers (S4, and the scenario note on H5) with their previous values kept in place (`before`, `exposed`); the gate's HISTORY list keeps the baseline files exempt from the alias scan |
| 13 | New identity `asset-production-engine` (Slice 4) | A new record and page; no old id changes. `asset-production-pipeline` narrows but keeps its id and composes the engine | The pipeline page's old embedded text overstated its scope | **Yes**, closed by the deploy (the page) and the step-7 ingest, which **retires** the old embedded pipeline page; the new record is served by the pattern tools, never embedded (R-3). Not treated as a split in the lineage: the pipeline still adopts the engine, so a historic pipeline call is still a pipeline call |
| 14 | Split `passkeys` → `passkeys` + new `step-up-verification` (Slice 4.1) | A new record and page; `passkeys` keeps its id and narrows to WebAuthn sign-in; step-up TOTP and its fail-closed key-value store move to the new record (`reconciliation/manifest.json`, recordState `slice-4`) | The RAG index lacks the new page and holds passkeys text that still claims step-up until re-ingest; historic `passkeys` calls may have meant step-up | **Yes**, by the deploy and the step-7 ingest, which retires the embedded passkeys page (R-3: pattern pages are not re-ingested). Lineage treats it as a split: a historic `passkeys` call stays ambiguous, never divided |
| 15 | Derived maturity (Slice 5) | Format 6 removes `maturity`, `verifiedAt`, `verifiedSha`, `tests`, `showcases`; every surface states a **derived** grade (148 proven → 0 proven, 88 demonstrated). RAG documents, CDN pages and connected agents still hold the old "proven" text and the old card shape | Vely and `search_project_docs` cite pages that call a record proven; a client filtering `maturity: "proven"` now gets none | **Yes**, by the deploy and the step-7 ingest, which retires every embedded pattern page (R-3). Note the derived grades and the new `demonstrated` filter value in the release notes |
| 16 | Projection freshness | `verification-projection.json` and the surfaces rendered from it (pages, skills, MCP bundle answers, README index) must match the ledger and today's files at the shipped commit | A deploy would show grades for code that changed after the ledger was recorded | **Yes.** `bun run validate` on the squashed tree must pass `patterns:evidence --check` (the ledger equals that run's report; the projection equals the ledger and today's files) and the surface checks. A failing check means re-record (`bun run patterns:evidence`), rebuild, re-gate. Never hand-edit either file |
| 17 | Live-lane results | `live`-lane observations are deployment results recorded against a named deployment | After the ship, the recorded deployment is the previous production; the results stay deployment results until re-run | No. Optionally re-run `bun run patterns:live` after the deploy (read-only), then `patterns:evidence --derive` and rebuild, in a follow-up commit |
| 18 | Browser and workflow lanes | Slice 6 added the `playwright` lane: all 13 declared browser checks ran (15 of 15 tests passed). Showcases (179), workflow runs (5) still have no executed check | Records whose only evidence is a showcase cannot reach proven and stay `unverified-showcase` | No. Accepted as is; the browser lane is recorded when run (`bun run test:browser`, then `patterns:evidence`) and never required by `--check` |
| 19 | Projection binding (Slice 6) | The projection names the registry digest it was derived from; a deploy whose bundled registry differs attaches nothing and every surface reads `unassessed` | A partial rebuild would silently ungrade every record | **Yes.** `patterns:validate` fails on `verificationRefused`; the ship's validate must pass. The offline bundle attaches from its own bundled pair |
| 20 | Untrusted-content backstop (Slice 6, P0) | The egress backstop gate was vacuous on `main`; it is rewritten on the branch | Until shipped, production's gate still asserts nothing | **Yes — release blocker until the fix is on `main`** (remediation register) |
| 21 | Pattern Explorer and new pages (Slice 6) | `/docs/pattern-library/explorer` is new; pattern pages and skill references link to `https://www.v10r.dev/docs/pattern-library/explorer?id=…` | Skill references point at a route production does not have until the deploy | **Yes**, fixed by the deploy; verify one explorer URL answers 200 (read-only `curl -I`) |
| 22 | Critical security defects | None confirmed in Slice 6 ([remediation-register.md](./remediation-register.md)); W1–W5 are prepared, not started | — | **Yes, if one is confirmed** before the ship: a confirmed critical defect blocks the release |
| 23 | Projection format 3 (Slice 7) | `verification-projection.json` now carries the derivation's evidence decisions; `attach.ts` refuses a body that does not correspond to the registry (invariant ids incl. inherited, evidence ids and kinds, states, summary counts) | A deploy built from a partial rebuild attaches nothing and every surface reads `unassessed` (fail-closed, as row 19) | **Yes — verify** on the deployment: one record's explorer evidence perspective shows decisions, not `unassessed` |
| 24 | Showcase demonstrations (Slice 7) | A showcase now counts only through a check that itself counts (scoped); 8 showcases that counted through the unscoped `browser-interop-lab` checks no longer do. Embedded pattern pages and CDN pages still show the Slice 6 wording | Old pages overstate eight showcases until the embedded pages are retired and the site redeployed | **Yes**, by the deploy (row 10) and the step-7 ingest retiring the embedded pattern pages (row 2) |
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
| 36 | Enum member removal (Stage 8B, P-15; **M6**) | `delivery_status` skipped/retrying, `mcp_call_outcome` tool_error, `agent_proposal_risk_tier` low removed by type swap; `chunk_level.sentence`, `message_role` system/tool and the showcase notification types kept with reasons | None if skipped: the code never writes them | **No, and separately authorized.** "Do not run it now." It runs only on its own approval and only when all four hold: the preflight shows **zero rows** in every removed member; **storage headroom** covers the rewrite of `notification_deliveries`, `mcp.call_log` and `agent_proposal` with both copies alive (`storage.preflight.sql`); the **rewrite and lock** implications (ACCESS EXCLUSIVE for the rewrite, reads and writes wait) are reviewed against the measured table sizes; and a **recovery strategy is verified** (a Neon branch or point-in-time restore taken and restorable before it runs — one transaction, so a failure leaves every type unchanged). Until then the database keeps the labels and the schema drift is reported, not pushed |
| 37 | Append-only provenance (Stage 8B, P-23; **M7**) | `admin.enforce_append_only()` triggers on audit, job, receipt and revision tables (`src/lib/server/db/supplements.sql`) | The old erasure's reassignment of revision authors is refused | **Yes — order.** M7 after M2, in the window with the deploy |
| 38 | Retrieval identity (Stage 8C, R-5, R-2, R-8, R-12; **M8**) | `resource_key` and `locale` on docs documents (deterministic from `source_uri`), `derivation_outcome`, `corpus_map.derivation_key`; historic outcomes and map keys stay null (unknown) | An old-application docs ingest is refused (no key) | **Yes — order.** M8 in the window, no ingest running; a `violation_docs_without_derivable_key` above 0 stops the release for a row-by-row decision |
| 39 | Lifecycle coherence and consent scopes (Stage 8C, P-17, A-2, S-7; **M9**) | Seven coherence CHECKs, `granted_scopes` → `consent_scopes`, `jobs.job_claim` | The old application cannot create proposals after the rename | **Yes — order.** Drain the approval doors (preflight `in_flight_* = 0`), M9 in the window, deploy immediately. A `violation_*` above 0 leaves that CHECK NOT VALID and goes to ApeDevil; no timestamp is invented |
| 40 | Stored disclosures (Stage 8C, A-3) | `agent_external_operation.disclosure` rows keep `grant: 'once'` (now `approvalSpan`) | None: nothing reads the key | No. **Accepted as history**: a disclosure records the card the user saw; not rewritten |
| 41 | Retired Neo4j names (Stage 8C, R-4, R-6) | Production may hold `:Resource` nodes, `HAS_CHILD` / `NEXT_CHUNK` / `PART_OF` relationships and the `entity_search`, `entity_type`, `resource_id` schema objects (`RETIRED_GRAPH_NAMES`) | None for reads: no query names them. They occupy storage | No for the deploy. Their removal is a **separately authorized graph operation** after a read-only count; no deploy and no setup run deletes them |
| 42 | Neo4j execution bound (Stage 8C, settle margin; **mandatory release condition**, 8D; corrected 2026-12-01, D-80) | Cleanup waits `GRAPH_WRITE_SETTLE_MS` (5 min) past a writer's lease. The Query API runs each statement in an implicit server transaction that a client abort does not stop (proven on Neo4j 2026.10). Every graph write now sends a positive whole-second `maxExecutionTime` derived from its own client timeout (`serverExecutionBoundSeconds`, `#lib/server/graph`); a non-positive or non-finite bound is refused before dispatch, never sent as unbounded | If the instance ignores the field, a late write could follow a verified cleanup | **Yes — release condition, read-only.** `bun run scripts/db/neo4j-release-check.ts` on the production instance (operator machine): recognition (`RETURN 1` with the field: an `Request.Invalid` refusal fails) and termination (`apoc.util.sleep(10 s)` bounded at 2 s must end with `TransactionTimedOut*` within 8 s and the settle margin). Three-valued; **unknown is not a pass**. No Aura configuration change is part of this row |
| 43 | A2A delegation audience (Stage 8C, A-4; ruled 8D) | **Approved: admin-only by default.** A peer without `"audience"` admits `admin` only; `"audience": "user"` is a deliberate operator choice per peer in `A2A_DELEGATION_PEERS`. MCP and A2A share one audience rule (`audienceAdmits`, `#lib/types/actor-role.ts`). Audience decides who may *ask*; tool policy, consent, approval and execution authorization still apply to every call. No compatibility path for the old open default | Non-admin users lose delegation if production lists peers and relied on the old open default | Review the production peer configuration only during the separately authorized preflight (step 2); whether production lists A2A peers at all is unknown here |
| 44 | Job claim (Stage 8C, S-7; corrected 8D) | A run first claims its job slug (`jobs.job_claim`). An overlapping start runs nothing and answers `skipped`: the cron routes return it in their result, the admin "run now" refuses with 409, the persistent scheduler logs it to the console. **No `job_execution` row is written for a skipped start.** Exclusivity is bounded by the 15-minute lease and the holder's execution ceiling: serverless runs end at their route's `maxDuration` (60 s), a persistent-platform run renews its lease every 5 minutes while alive | None: the table starts empty | No. Verify after the deploy that one scheduled job ran (a `job_execution` row with `success` or `failure`); a missing row for an overlapping start is expected, not a fault |
| 45 | One request id (Stage 8C, S-11) | The pipeline mints one `requestId` per request; error reports and AI turns carry it | None | No |
| 46 | Privilege-fence prerequisites (Stage 8E, D-74; corrected D-81) | The fence revokes the runtime role's write privileges and terminates its sessions; the owner must see and end them (`pg_read_all_stats`, `pg_signal_backend`) and no superuser session may be in the database | The window cannot be fenced as rehearsed | **Yes — read in phase 2** (`owner_can_see_sessions`, `owner_can_end_sessions`, `superuser_sessions_in_database = 0`); a failing fact is fixed by ApeDevil (config-changing) before phase 4 |
| 47 | Previous deployments retired by credential (Stage 8E, D-75; corrected D-82) | Previous deployments run as `neondb_owner` with the Neon API key and the Aura password in their frozen environment | Old-code writes, DDL or control-plane calls after the release | **Yes — config-changing, its own authorization.** Runbook phase 4 steps 4–8: revoke the Neon API key, rotate the owner password, terminate its sessions, verify refusal direct and pooled, rotate the Aura password. Rehearsed on disposable Neon branches (connector) and locally (PgBouncer); the operator matrix is `scripts/db/operator/neon-fence-rehearsal.ts` |
| 48 | Variant B drift (Stage 8E, D-76) | With M6 deferred the database keeps `skipped`, `retrying`, `tool_error`, `low` and one CHECK admitting `tool_error` (`06-enum-removal.deferred-drift.txt`) | None for the application (it writes none of them); `db:push` must not run against it | No. Phase 9 checks the drift is exactly the declared one; M6 closes it on its own authorization (row 36) |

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

*Slice 4 procedure, kept as the record. For the release it is superseded by the Stage 8 release
procedure below; in particular pattern pages are no longer re-ingested (R-3, row 2).*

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

## Stage 8 release procedure (8A–8D; superseded by [release-runbook.md](./release-runbook.md), kept as the record)

> Historical record. The `write-fence.*` files it names were replaced on 2026-12-01 by the
> privilege fence (`privilege-fence.*`, `runtime-role.*`); the current order is the runbook's.

Supersedes the 8E step list in [stage-8a.md](./stage-8a.md) §13 and the reconciliation procedure
above. **A blocker does not prohibit deploying its verified fix**: rows 20, 26, 28, 30 and 32 are
fixed *by* the deploy, so they are reasons to deploy, not to wait. What they block is the
**closure** (step 9). Migration execution, promotion and closure are separate steps with separate
approvals. Steps 1, 2 and 8 are read-only; every other step writes and needs ApeDevil's explicit
approval at that time. No step uses `db:push` against production. No agent reads production logs
or secrets.

**Recovery principle.** A Vercel rollback alone is **not** a recovery strategy after an
incompatible schema change: the previous deployment cannot run on M2, M4, M5, M7, M8 or M9. Recovery
is the database restore point taken in step 3 **together with** the previous deployment, or a
forward fix. The release candidate exists before the window opens, so the window never waits for a
build.

1. **Prepare the release candidate** (no production contact): the squashed tree passes `validate`
   and `validate:build`; a Vercel **preview** deployment of that exact commit is built and ready to
   promote; the migration files, their preflights and verifies are the committed ones.
2. **Read-only production preflight** (approval for that run; `production-preflight.sh`):
   read-only transactions with a statement timeout; catalog facts, identifiers-free aggregates and
   violation counts only. It is schema-aware — it reads which migrations the database carries
   (`schema-version.preflight.sql`, M1–M10 markers) and runs only the preflights of migrations not
   yet applied; before M1 the graph state is reported **unknown** (`neo4j-reconcile.ts` dry run,
   row 28). Plus the row 30 docs-corpus query, the row 42 Neo4j timeout and the storage headroom.
   Any `violation_*` above 0, a legacy graph fact or an owner anomaly is **decided on, in writing,
   before step 3**. Nothing is accepted silently.
3. **Open the controlled maintenance window:**
   - **restore point:** a Neon branch (or a recorded point-in-time) of the production database,
     verified to open, taken immediately before step 4;
   - **writers stopped:** pause the Vercel cron jobs and the scheduler; no docs ingest, graph sweep
     or manual job trigger runs; background writers (`after-response` work, notification delivery)
     are allowed to finish — the job claim and the outbox leases make a resumed run safe;
   - **in-flight requests drained:** the approval doors show no `executing` proposal and no
     `claimed`/`dispatched` external operation (M9 preflight `in_flight_* = 0`);
   - **the write fence (Stage 8D), enforced by the database, not by an announcement:**
     `write-fence.open.sql` (as the owner) sets `default_transaction_read_only = on` for the
     database and terminates every other session, so every application connection, pooled
     connections, old serverless instances and previous deployment URLs included, reconnects
     read-only. An application write then fails with SQLSTATE 25006, a failed request and never a
     partial write. The graph is fenced by the same switch: every Neo4j write first claims its
     document's lease in Postgres (R-1), and a refused claim dispatches nothing. Then
     `write-fence.verify.sql` in a fresh session must print `fence_open = t` and
     `write_refused = true`. The maintenance announcement still tells people why their save fails;
     it is not the fence. Rehearsed on PostgreSQL 16 (a pre-existing session is terminated, a new
     one cannot INSERT, the migration opt-out can ALTER and INSERT, the close restores writes);
   - **old instances and URLs:** they keep serving reads until promotion and run the old
     application; behind the fence they cannot write either. Keep the window short.
4. **Approved migrations**, in manifest order, each followed by its `.verify.sql`, each run with
   the fence's per-connection opt-out (`PGOPTIONS='-c default_transaction_read_only=off'`); the
   `.verify.sql` and preflight files run without it:
   M1 (if not yet applied) → M2 → M3 → M4 → M5 → M7 → M8 → M9 → M10. M3's CONCURRENTLY builds may run ahead
   of the window. **M6 only with its own approval** under row 36's four conditions.
   - **A failed migration** rolls back its own transaction (the schema is as before that file);
     stop, keep the window open, decide: fix forward or restore.
   - **A partially validated constraint** (VALIDATE refused after COMMIT) stays NOT VALID and
     enforced for new rows; the database is consistent with the new application. Record the
     violating counts; do not proceed to promotion without ApeDevil's decision on them.
5. **Promote** the prepared release candidate to production (the `ship` skill's squash into `main`
   and the Vercel promotion).
   - **A failed promotion** leaves the old deployment serving a schema it cannot fully use: either
     retry the promotion of the same candidate, or **restore the step-3 restore point and keep the
     previous deployment** — both together, never the Vercel rollback alone.
6. **Close the fence, then resume writers:** `write-fence.close.sql` with the opt-out (it resets
   the database default and ends the read-only sessions), `write-fence.verify.sql` prints
   `fence_open = f` and `write_refused = false`; then re-enable cron and the scheduler and confirm
   one job run completed (row 44).
7. **Approved derived-data reconciliation**, each separately authorized:
   - the R-1 graph sweep, only of the reviewed dry-run digest from step 2's inventory, re-inventoried
     after apply (row 28); legacy graph facts without provenance stay invisible (D-36) until their
     reviewed purge or rebuild;
   - **docs corpus regeneration** (`bun run db:ingest-docs` against production; rows 2, 3, 13, 14,
     15, 24, 30): the ingest leaves the generated pattern section out, so delete-not-seen **retires
     every embedded pattern page** with its chunks; a document is embedded again only when its
     derivation key no longer matches (a document keyed before keys existed matches nothing and is
     derived once) — a document whose key holds is skipped, so no embedding is paid twice. The
     count of documents that will be re-embedded, and its cost, is reported **before** the run and
     approved with it. The corpus map is rebuilt only because its contributing set changed;
   - the retired Neo4j names (row 41), only after a read-only count and their own approval.
8. **Production verification.** Classified (Stage 8D): **read-only** checks read and never cause
   a write; **writing acceptance** checks exercise the product and leave rows behind, so they run
   only after step 6 and only with the step's approval.

   | Check | Class | What it leaves behind |
   |---|---|---|
   | rows 10, 21 (`curl -I` of pages) | read-only | nothing (anonymous GET; analytics beacons are client-side) |
   | row 28 graph re-inventory, row 42 timeout, rows 33–39 `.verify.sql`, `pg_constraint` | read-only | nothing (read-only transactions) |
   | row 30 database query (no `/docs/pattern-library/` source) | read-only | nothing |
   | row 44 (one job run) | read-only for the check | reads the `job_execution` row the resumed scheduler wrote |
   | row 30 `search_project_docs` and `tools/list` on the hosted MCP endpoint | writing acceptance | an `mcp.call_log` row per call, and the AI usage of a retrieval |
   | row 32 (one proposal card), rows 23, 25, 27 (host acceptance) | writing acceptance | a conversation, a proposal and its receipts; host acceptance its call log rows |
   | row 26 (provider error log fields) | read by ApeDevil | nothing from an agent |

   The list:
   - rows 10, 21, 23, 25, 27 (host acceptance), 32 (one proposal card), 44 (one job run);
   - row 28: graph re-inventory, zero orphans in scope; row 42: timeout ≤ margin;
   - **R-3 final verification (row 30):** no live `system-docs` document has a
     `/docs/pattern-library/` source and no retrieved docs passage cites one (`search_project_docs`
     for a pattern name answers from project docs only); the pattern tools are still discoverable
     (`tools/list` on the hosted MCP endpoint lists every pattern tool); pattern pages are
     referenced correctly (a workflow page links its records at `/docs/pattern-library/<id>`, and
     that page answers 200);
   - rows 33–39: each `.verify.sql` re-run reads 0; `pg_constraint` shows every 8B and 8C constraint
     validated (or the NOT VALID ones ApeDevil accepted in step 4);
   - row 26: a provider error in production logs shows only permitted fields — read by ApeDevil.
9. **Final closure**: every row is *done* with evidence or *accepted as is* by ApeDevil in writing;
   rows 26 (P0), 28 (R-1, P0) and 30 (R-3) close only on evidence from step 8, never on the deploy
   status. Only then is the release complete.
