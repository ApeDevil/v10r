# Release runbook: Pattern Ontology Engineering (Stage 8E)

**Status: prepared, not executed.** Nothing in this runbook has run against production. Every
production step below needs ApeDevil's explicit approval at the time it runs; the approval of this
document approves none of them. It supersedes the "Stage 8 release procedure" in
[release-checklist.md](./release-checklist.md) (which keeps the per-row inventory) and the step
list in [stage-8a.md](./stage-8a.md) §13.

Sources it depends on: the migration sequence and rehearsals in
[migration-manifest.md](./migration-manifest.md), the graph procedure in
[neo4j-reconciliation.md](./neo4j-reconciliation.md), the rows of
[release-checklist.md](./release-checklist.md), the consolidated register in
[disposition-register.md](./disposition-register.md).

## Operation classes and authorization

| Class | Meaning | Who authorizes |
|---|---|---|
| **R** read-only | reads catalog facts, aggregates, approved identifiers; cannot change state | ApeDevil, per run (production reads are still production contact) |
| **P** write-attempting probe | issues a write that is refused or rolled back; nothing persists (`write-fence.verify.sql`) | covered by the approval of the step it verifies |
| **W** state-writing | adds or changes rows or schema; reversible by the restore point or a forward fix | ApeDevil, per step |
| **D** destructive | removes data or schema that only the restore point brings back | ApeDevil, per step, naming the exact plan or digest |
| **C** config-changing | changes a database, role, platform or Aura setting | ApeDevil, per change |

"Unknown" is never a pass anywhere in this runbook.

## Phase 1 — Release candidate (no production contact)

| Operation | Class | Detail |
|---|---|---|
| Pin the candidate | — | `bash scripts/db/changes/poe-stage-8/release-candidate.sh <branch-head>`: commit, **tree**, every migration and release file by blob id, registry digest, the digest the evidence projection was built from (must be equal), the generated surfaces. A squash changes the commit, never the tree: the squash commit must print the same output except the `commit` line |
| Validate the pinned tree | — | `bun run validate` and `bun run validate:build` on that tree (evidence recorded by that run, `patterns:evidence --check`, every `*:check`); rehearsals of both migration variants and the fence ([stage-8e.md](./stage-8e.md) §4 lists the runs) |
| Decide the variant | — | **A**: M1–M10 with M6 (only if row 36's four conditions hold and M6 is separately authorized). **B**: M1–M10 with M6 deferred, the declared drift kept ([migration-manifest.md](./migration-manifest.md), "Variant B is not schema equality") |
| Candidate database login | **C** | A new Neon login role for the release (member of the role that owns the schema), so the previous deployment can be retired by login at promotion (phase 6). Its URL goes into the production environment variable before the production build; the previous deployments keep the previous URL |
| Build | — | `git.deploymentEnabled` deploys only `main`: the production build starts when the squash is pushed (phase 6). A Vercel preview of the exact commit may be built beforehand to measure the build; it is not what serves |

## Phase 2 — Authorized read-only inventory (one run)

`bash scripts/db/changes/poe-stage-8/production-preflight.sh <url>` — **R**, one run, with the
graph and A2A inputs supplied by the operator. It answers, in this order: schema and migration
state; anomaly and violation counts of every migration not yet applied (M6's obsolete enum values
included); storage headroom; in-flight work; fence and role-switch prerequisites (database
setting, role overrides, whether the database owner can see and end other roles' sessions,
superuser sessions, connected login roles, table owners); stale embedded pattern pages;
historical pattern-identity calls; the graph transaction timeout (row 42); the graph inventory
and unresolved categories (row 28); the A2A peer audience (row 43). Rehearsed on the previous and
the migrated schema ([stage-8e.md](./stage-8e.md) §4).

Read by ApeDevil outside the script (R, no agent): the Aura `db.transaction.timeout` when the
script answers `unknown`; the Vercel project's function maximum duration (the settle rule below);
the Vercel Deployment Protection level for generated deployment URLs; the Neon plan's storage cap.

## Phase 3 — Reviewed dispositions (no production contact)

Every item the preflight raised is decided **in writing** before phase 4: each `violation_*` above
0 (row by row; nothing is converted or accepted silently), each owner anomaly, each legacy graph
category, each in-flight count, each `unknown`. Row 42 must read **pass**, or (a) ApeDevil sets the
Aura timeout to ≤ 5 minutes (C, his action) or (b) `GRAPH_WRITE_SETTLE_MS` is raised above it in a
reviewed code change and the candidate is re-pinned. Variant A or B is confirmed.

## Phase 4 — Maintenance window and restore point

In this order:

1. **Stop scheduled writers** (C): pause the Vercel crons and any persistent scheduler. No docs
   ingest, graph sweep or manual job trigger runs.
2. **Drain** (R): `write-fence.drain.sql`, repeated until `external_operations_in_flight`,
   `proposals_executing`, `job_claims_held` and `graph_writes_in_flight` read 0. An external
   operation already dispatched cannot be cancelled by anything this database does; if one will
   not settle, record its id and let the status door settle it from its own row after the window
   (never a re-run). Before M1 the graph writer has no lease (`unknown`): apply the settle rule.
3. **Settle rule** (wait): after the drain reads 0, wait the longest function duration of the
   previous deployment (Vercel project setting; the code's own ceiling is 90 s) **plus** the
   Neo4j transaction timeout (≤ 5 min by row 42). A request that wrote Postgres before the drain
   cannot still be writing the graph after that.
4. **Open the fence** (C): `write-fence.open.sql` as the database owner. It records the previous
   database setting (keep the printed value), refuses role-level overrides, an owner that cannot
   see or end other roles' sessions, and superuser sessions it may not end; sets
   `default_transaction_read_only = on`; ends every other session (pooled server connections
   included); proves no session from before the fence survives. Then `write-fence.verify.sql
   -v opened_at=…` in a new session (P): `fence_open = t`, `session_read_only = on`,
   `sessions_predating_fence = 0`, `write_refused = true`. Then the drain again (R): every count 0.
5. **Restore point** (W on the Neon project, not on the data): a Neon branch or recorded
   point-in-time, taken **after** the fence is open and the drain reads 0, and verified to open (R).
   Rehearsed: a restore point taken with the fence open comes back fenced, so restoring it never
   hands writes back to the previous application by accident.

What the fence is, and is not: a connection **default**, not a security boundary. Any session may
override it; it holds because no code of either release does (`write-fence.gate.test.ts`), only
the migration runner opts out, and role overrides are refused at the open. It stops new writes; it
cancels nothing already outside the database (phase 4 steps 2–3 cover that). It does not stop the
previous deployment after the fence closes (phase 6 retires its login).

## Phase 5 — Approved migrations

`bash scripts/db/changes/poe-stage-8/sequence.sh` (variant A) or `--defer M6` (variant B) prints
the files in order; each runs with the runner's opt-out
(`PGOPTIONS='-c default_transaction_read_only=off'`), followed by its `.verify.sql` without it.
M3's CONCURRENTLY builds may run ahead of the window.

| Migration | Class | Why |
|---|---|---|
| M1 graph mirror columns | W | additive |
| M2 actor attribution | W | backfills legacy NULLs to `unknown`; new CHECKs |
| M3 ownership keys | W | additive unique keys |
| M4 composite ownership | W | backfills `agent_proposal.user_id`; validates FKs |
| M5 vocabulary | **D** | drops `image.metadata.deleted_at` (never written), renames `registry_version` → `registry_digest` (history kept) |
| M6 enum removal | **D** | removes enum labels by type swap; variant A only, separately authorized |
| M7 append-only | W | triggers |
| M8 retrieval identity | W | backfills deterministic keys |
| M9 lifecycle coherence | W | CHECKs, rename `granted_scopes` → `consent_scopes`, `jobs.job_claim` |
| M10 uncertain graph write | W | widens one CHECK |

A failed migration rolls back its own transaction: stop, keep the window open, decide fix-forward
or restore. A constraint whose VALIDATE is refused after COMMIT stays NOT VALID (enforced for new
rows); its counts go to ApeDevil before phase 6.

## Phase 6 — Promotion and compatibility verification

1. **Promote** (W on git, deploy): the `ship` skill squashes the candidate into `main` and pushes;
   Vercel builds and serves it. Verify (R): `release-candidate.sh` on the squash commit prints the
   pinned tree; the production deployment reports that commit.
2. **Retire the previous login** (C): `write-fence.retire-role.sql -v old_role=… -v new_role=…`.
   The previous deployment's instances and its generated URLs can no longer connect, directly or
   pooled (rehearsed). Vercel Deployment Protection, if enabled for generated URLs, is defence in
   depth, not the fence.
3. **Compatibility** (R): `schema-version.preflight.sql` shows the migrated state of the chosen
   variant; every `.verify.sql` reads 0; the deployment answers the registry digest pinned in phase 1.
4. **Close the fence** (C): `write-fence.close.sql -v previous=<the value the open printed>`
   restores exactly that value (rehearsed with `absent` and an explicit `off`), then
   `write-fence.verify.sql` (P): `fence_open = f`, `write_refused = false`.

A failed promotion: retry the same candidate, or restore the phase-4 restore point **and** keep
the previous deployment **and** turn the previous login back on (`ALTER ROLE … LOGIN`); never a
Vercel rollback alone (the previous application cannot run on M2, M4, M5, M7, M8 or M9).

## Phase 7 — Approved graph reconciliation and corpus regeneration

### Ordering and concurrency model (R-1)

- **Before the sweep:** promotion done, previous login retired, and the settle rule waited again
  from the retirement: no unleased writer (previous application) can still land a graph write.
- **Concurrent with the sweep, allowed:** the new release's request writers. Every one of them
  claims a lease before it writes; the sweep removes only retired or ineligible footprints, keeps
  in-flight ones, and every destructive statement re-checks its own condition when it runs
  ([neo4j-reconciliation.md](./neo4j-reconciliation.md), Safety model). Crons stay paused until
  phase 8 so the verification counts are stable, not for safety.
- **Not concurrent:** a second apply (one operator; an apply of another digest refuses), a legacy
  purge outside its own reviewed digest, the previous application.
- **Fresh inventory, fresh digest:** the dry run is taken **after** promotion and the settle wait.
  The phase-2 inventory is never reused: before M1 it reports the graph `unknown` and its digest
  binds the pre-migration schema, so `--apply` refuses it anyway. ApeDevil reviews the fresh
  categories and authorizes that exact digest.

| Operation | Class | Authorization |
|---|---|---|
| Graph dry run after promotion | R | with phase 7 |
| Aura snapshot before any apply | W (Aura) | with the apply |
| Sweep `--apply --expect=<digest>` | **D** | the reviewed digest |
| Legacy purge `--purge-legacy` | **D** | its own reviewed digest (D-36) |
| Retired Neo4j names (row 41) | **D** | after a read-only count, its own approval |
| Re-inventory after apply | R | — |
| Docs corpus regeneration `db:ingest-docs` | W + **D** | the count and cost of re-embedding reported first; retires every embedded pattern page (delete-not-seen) |

**Zero orphans is not complete privacy reconciliation.** The apply exits 3 while any category is
unresolved: owner mismatches, malformed provenance, unowned nodes, stalled writes and legacy
facts are reported and never removed by the sweep; rebuild candidates are counted, never
re-extracted (that needs a model and its own authorization). The three Enterprise-only Neo4j
constraints stay unverified (Community and the shim cannot run them).

## Phase 8 — Writer resumption at a safe point

The safe point: phases 6 and 7 complete, no apply running, the fence closed. Re-enable the crons
and the scheduler (C). Verify (R) that one scheduled job ran and wrote a `job_execution` row
(row 44); a missing row for an overlapping start is expected.

## Phase 9 — Production acceptance

Read-only checks run first; state-creating checks run only with this phase's approval and leave
the rows named.

| Area | Check | Class | Leaves behind |
|---|---|---|---|
| Registry and projection | a pattern page and `get_pattern` show derived maturity and an Evidence section; the digest equals the pin | R (page `curl`) / state-creating (MCP call) | an `mcp.call_log` row per MCP call |
| Obsolete routes and CDN | `curl -I` of retired `/docs/pattern-library/<old-id>` answers 404, no stale cache hit (rows 10, 21) | R | nothing |
| Discovery | `recommend_emulation_plan` for one golden and one holdout scenario on the hosted endpoint | state-creating | call log rows |
| Docs retrieval excludes pattern pages | `stale_embedded_pattern_pages = 0` (SQL); `search_project_docs` for a pattern name cites project docs only | R / state-creating | the second: call log and AI usage |
| Corpus map freshness | the corpus map's `derivation_key` equals the key of its contributing set (SQL) | R | nothing |
| MCP Apps host rendering | the host acceptance procedure ([mcp-apps-host-acceptance.md](./mcp-apps-host-acceptance.md)) | state-creating, by ApeDevil | host conversations, call log rows |
| Proposal authority | one Desk delete proposal shows its card; approval executes once (row 32) | state-creating | a conversation, a proposal, receipts |
| A2A audience | the configured peers' audience as reviewed in phase 3 (row 43); a non-admin delegation is refused only if peers exist | R / state-creating | the second: a refused proposal |
| Scheduled jobs | one `job_execution` row after phase 8 (row 44) | R | nothing |
| Graph retirement | re-inventory: zero removals in scope, every unresolved category listed (row 28); row 41 count | R | nothing |
| Schema constraints | `pg_constraint.convalidated` for every 8B/8C constraint (or the NOT VALID ones ApeDevil accepted); every `.verify.sql` reads 0; variant B: the declared drift and nothing else | R | nothing |
| Provider-error diagnostics | a provider error shows only permitted fields (row 26) | R, **read by ApeDevil** (logs) | nothing from an agent |

## Phase 10 — Closure

Every release-blocking item below is closed with evidence from phase 9, or accepted in writing by
ApeDevil, and [disposition-register.md](./disposition-register.md) is updated from "verification
pending production" to "resolved and verified" item by item. Only then is the **release** complete.
Implementation completion (Stage 8E) is not release completion.

## Release-blocking checklist

| # | Blocks | Closes on |
|---|---|---|
| 1 | Row 42: graph transaction timeout finite and ≤ 5 min | phase 2 `pass`, or (a)/(b) in phase 3 |
| 2 | Row 34: no owner anomaly undecided | phase 3 written decisions |
| 3 | Every `violation_*` above 0 decided | phase 3 |
| 4 | Fence prerequisites: owner can see and end sessions, no role override, no superuser session in the database | phase 2 facts; fixed by ApeDevil (C) if not |
| 5 | Candidate login exists; previous login retired at promotion | phase 1 (C), phase 6 (C) |
| 6 | Row 26 (P0): provider-error fields | phase 9, ApeDevil |
| 7 | Row 28 (R-1, P0): graph orphans swept, unresolved categories listed | phase 7 apply and phase 9 re-inventory |
| 8 | Row 30 (R-3): no embedded pattern page live or cited | phase 7 ingest and phase 9 |
| 9 | Row 20: untrusted-content backstop on `main` | phase 6 |
| 10 | Rows 32, 27, 23, 21, 10: verified after the deploy | phase 9 |

## M6 (row 36): conditional design approval only

M6 runs only on its own authorization and only when all four hold: the preflight shows **zero
rows** in every removed member; **storage headroom** covers the rewrite of
`notification_deliveries`, `mcp.call_log` and `agent_proposal` with both copies alive; the
**rewrite and lock** implications (ACCESS EXCLUSIVE for the rewrite) are reviewed against the
measured sizes; a **recovery** restore point is taken and verified. Until then variant B applies
and its drift is reported, never pushed. Applied later, M6 needs no fence (one transaction; the
application never writes the removed members) but runs with a `lock_timeout` in a quiet period;
afterwards the schema equals the target exactly (variant A).

## Recovery

Recovery is the restore point **plus** the previous deployment **plus** the previous login turned
back on, or a forward fix. A rollback alone is insufficient. Restoring a restore point taken with
the fence open returns a fenced database: decide, then close it with the recorded previous value.
Unverified on Neon (rehearsed on PostgreSQL 16 with a physical copy only): that a Neon branch
restore carries `pg_db_role_setting` and role login state the same way; check both on the restored
branch before any application connects.
