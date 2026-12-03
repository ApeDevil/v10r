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
| **P** write-attempting probe | issues a write that is refused or rolled back; nothing persists (the app-path refusals of `scripts/db/operator/neon-fence-rehearsal.ts`) | covered by the approval of the step it verifies |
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
| Runtime role and isolated config | **C** | Step 1 of phase 4's sequence: `v10r_app_poe_20261201` created **in SQL** by the owner (`runtime-role.create.sql`, the generated password read with `\getenv`; Neon accepts only plaintext and keeps it in its control plane; never the Neon API, which adds `neon_superuser`), granted exactly the manifest (`runtime-role.grant.sql`, `runtime-role.manifest.sql`) and verified (`runtime-role.verify.sql -v expect=granted`). Its URL goes into the **production** environment only; preview gets its own database ([Preview isolation](#preview-isolation)). The owner credential leaves the runtime environment |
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

Read by ApeDevil outside the script (R, no agent): the row 42 probe and graph inventory when the
script has no graph credentials (`neo4j-release-check.ts`, operator machine); the Vercel project's function maximum duration (the settle rule below);
the Vercel Deployment Protection level for generated deployment URLs; the Neon plan's storage cap.

## Phase 3 — Reviewed dispositions (no production contact)

Every item the preflight raised is decided **in writing** before phase 4: each `violation_*` above
0 (row by row; nothing is converted or accepted silently), each owner anomaly, each legacy graph
category, each in-flight count, each `unknown`. Row 42 must read **pass**: the instance recognises the per-request
`maxExecutionTime` and ends a bounded statement within the settle margin
(`neo4j-release-check.ts`, D-80). `fail` or `unknown` blocks the release; no Aura setting is
changed by this runbook. Variant A or B is confirmed.

## Phase 4 — Credential switch, privilege fence and restore point

The previous application connects as `neondb_owner`, the login that also owns the schema and runs
the migrations, and the previous deployments keep that URL in their frozen environment. A fence
that the previous application could override, or a login it could still use, is not a fence. So
the window first takes the owner credential away from every deployment, then fences the new
runtime role by **privilege**, never by a database default (D-81, D-82). Every step is **C** or
**W** with its own authorization unless marked R. Ordering (ApeDevil, 2026-12-01 §5):

1. **Prepare the runtime role and isolated config** (C): phase 1's runtime-role row; the
   production environment gets the runtime role's URL, the preview environment its own database
   and secrets ([Preview isolation](#preview-isolation)). `runtime-role.verify.sql -v expect=granted` reads 0 differences.
2. **Freeze deploys and stop scheduled writers** (C): no push to `main`; pause the Vercel crons and
   any persistent scheduler; no docs ingest, graph sweep or manual job trigger.
3. **Prevent new work through old deployments** (C): maintenance mode or Deployment Protection on
   the production and generated URLs, so no new request reaches old code while its credential is
   being retired. Defence in depth: step 5 is the boundary.
4. **Revoke or rotate the old admin control-plane credentials** (C): the Neon API key the
   deployments carry (`NEON_API_KEY`, used by `dbops`) is **revoked in the Neon console**; removing
   it from the environment does not reach existing deployments, revoking it does (they then answer
   401 and `dbops` fails closed). It is not replaced by an equally powerful key in any runtime
   environment (D-83).
5. **Rotate the owner's database password** (C): Neon console or the operator's own API session;
   the new password lives in the operator environment only, never in Vercel.
6. **Terminate the owner's old sessions** (C): `owner-sessions.terminate.sql -v rotated_at=…`, as
   the owner with the new password. Rotation alone ends nothing: sessions opened before it,
   PgBouncer server connections included, keep working until terminated (rehearsed on Neon and
   locally).
   **Pooled clients survive both** (observed on Neon 2026-12-01): a client already authenticated
   to the pooler, TCP or the serverless driver's WebSocket on the `-pooler` host, keeps running
   statements as the owner after the rotation **and** after its backends are terminated; the
   pooler opens new server connections for it. Only direct sessions end. So the boundary is 6a,
   not step 3 (blocking old deployments is defence in depth, never the boundary):
   6a. **Restart the compute endpoint** (C): the production branch's read-write endpoint (Neon
   console or the operator's API session, identity checked first), then re-run step 6. Rehearsed
   on a disposable branch 2026-12-01 (`neon-fence-rehearsal.ts`, step 6a): after the restart the
   **same** previously authenticated handles (pooled TCP, direct TCP, serverless WebSocket on the
   pooler) were refused, their automatic reconnects with the retired password were refused, new
   direct, pooled, HTTP and WebSocket connections with it were refused, and no owner write landed;
   the new owner password, the data, the grants, the fence state and the runtime role were intact.
   A successful restart response is not the proof: step 7 is.
7. **Verify the old owner password is refused** (R), after 6a: new connections direct, pooled,
   HTTP and WebSocket, and no write through a connection opened before the rotation. From the
   operator machine; rehearsed on a disposable branch 2026-12-01 (all refused).
8. **Retire the old graph credentials and verify** (C): rotate the Aura password the previous
   deployments carry; a request with the old password is refused (R).
9. **Fence the runtime role** (C): `privilege-fence.open.sql` verifies the granted state (refuses
   on drift), revokes INSERT, UPDATE, DELETE, TRUNCATE on every table and USAGE, UPDATE on every
   sequence of the application schemas, records the open time, terminates the role's sessions and
   proves none from before the fence survives, then verifies `expect=fenced` (SELECT only).
   Reads keep working; every write path answers SQLSTATE 42501.
10. **Drain external operations** (R): `privilege-fence.drain.sql` until
    `external_operations_in_flight`, `proposals_executing`, `job_claims_held` and
    `graph_writes_in_flight` read 0. An external operation already dispatched cannot be cancelled
    from this database; record its id and let the status door settle it after the window. The
    legacy graph writer holds no lease: its drain is D-84 (Aura `SHOW TRANSACTIONS` read-only plus
    the retired graph credential), **not** a five-minute wait.
11. **Establish and verify the recovery point** (W on the Neon project): a Neon branch or a recorded
    point in time, taken **after** the fence is open and the drain reads 0, opened and checked (R):
    it comes back fenced, with the rotated (not the old) owner password (PITR restores data,
    settings and grants, never a retired password).

What the fence is: a privilege revocation on the one role the application uses. It holds against
`SET default_transaction_read_only = off` and `BEGIN READ WRITE` (rehearsed), against pooled and
pre-fence sessions (terminated and proven), and it cancels nothing already outside the database
(step 10). `default_transaction_read_only` is **not** used as an authorization boundary anywhere.

## Phase 5 — Approved migrations (step 12)

`bash scripts/db/changes/poe-stage-8/sequence.sh` (variant A) or `--defer M6` (variant B) prints
the files in order; each runs with the runner's opt-out
as the **owner** (rotated credential, operator environment only), followed by its `.verify.sql`.
The runtime role stays fenced throughout; the owner needs no opt-out because the fence is a
privilege revocation on the runtime role, not a database default.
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

## Phase 6 — Promotion, privilege restoration and compatibility verification

13. **Deploy the candidate** (W on git, deploy): the `ship` skill squashes the candidate into
    `main`; ApeDevil deploys it from maki with `vr dp`, with the runtime role's URL. It starts fenced: reads serve, writes are
    refused. Verify (R): `release-candidate.sh` on the squash commit prints the pinned tree.
14. **Restore precisely the runtime privileges** (C): `privilege-fence.close.sql` re-applies the
    manifest (the audit exceptions included: `admin.audit_log` without UPDATE,
    `jobs.job_execution` without UPDATE) and verifies `expect=granted` with 0 differences. Default
    privileges are revoked for the role, so no later `CREATE TABLE` widens it silently.
15. **Controlled reconciliation and acceptance**: compatibility (R) — `schema-version.preflight.sql`
    shows the chosen variant; every `.verify.sql` reads 0; the deployment answers the pinned registry
    digest — then phases 7 to 9.

A failed promotion: retry the same candidate, or follow [Recovery](#recovery). Never a Vercel
rollback or promotion of a deployment that holds the retired owner credential.

## Phase 7 — Approved graph reconciliation and corpus regeneration

### Ordering and concurrency model (R-1)

- **Before the sweep:** promotion done, the owner credential rotated (step 5) and the legacy graph
  drain established (step 10, D-84): no unleased writer (previous application) can still land a graph write.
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
constraints are read on Aura by `neo4j-release-check.ts` (section `constraints`); a local Community server cannot run them.

## Phase 8 — Writer resumption at a safe point

The safe point: phases 6 and 7 complete, no apply running, the runtime privileges restored and verified. Re-enable the crons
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
| 1 | Row 42: every graph write carries a finite server bound that Aura enforces within the settle margin | `neo4j-release-check.ts` reads `pass` on the production instance (D-80) |
| 2 | Row 34: no owner anomaly undecided | phase 3 written decisions |
| 3 | Every `violation_*` above 0 decided | phase 3 |
| 4 | Fence prerequisites: owner can see and end sessions, no superuser session in the database | phase 2 facts; fixed by ApeDevil (C) if not |
| 5 | Runtime role exists with exactly the manifest; owner credential rotated and refused direct and pooled; old Neon API key revoked | phase 4 steps 1, 4, 5, 7 (C) |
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

Recovery is **a redeploy with the restricted credentials**, never the promotion of an earlier
deployment: every deployment built before step 1 holds the retired owner credential (and the
revoked Neon API key), so it fails closed or, worse, would be re-armed if the credential were
ever restored. In order:

1. If the schema must go back, restore the phase-4 recovery point first (it returns fenced and with
   the rotated owner password: PITR does not restore passwords).
2. Redeploy the older **source** with the runtime role's URL (a new build, not a promotion), only
   after the schema it needs is in place.
3. Before reopening: `runtime-role.verify.sql -v expect=fenced` on the restored branch, then
   `privilege-fence.close.sql` (0 differences), the role's `hnsw.iterative_scan` setting present,
   no owner session from before the rotation.

## Preview isolation

Planned, not applied (production environment changes need their own authorization). Git preview
deployments are already disabled (`vercel.json` `git.deploymentEnabled` builds `main` only), but
every preview-scoped variable is the production value today, and any preview built by CLI, plus
every earlier preview deployment, holds them. Target:

| Concern | Preview gets | Unavailable in preview |
|---|---|---|
| Postgres | a **schema-only** Neon branch with synthetic seed data (never a production clone), its own role and URL | production data |
| Auth | its own `BETTER_AUTH_SECRET`, `BETTER_AUTH_URL`; test OAuth apps or placeholder `GITHUB_*` / `GOOGLE_*` (the app requires the names at boot) | real social sign-in when placeholders are used |
| Encryption | its own `ENCRYPTION_KEY` (the production key is **not** rotated without a reviewed re-encryption plan; `encryption-reseal` exists for that) | stored AI keys from production (they are rows of the production database anyway) |
| Graph | no `NEO4J_*` (graph features answer "not configured"), or a free local/test instance | graph retrieval and enrichment |
| Storage, cache | no `R2_*`, no `UPSTASH_REDIS_*` (both degrade to `null` clients) or separate free resources | uploads, R2 media, shared cache and rate-limit store |
| Email, bots, push | no `RESEND_*` (auth email throws, so magic link/OTP fail), no `TELEGRAM_*`, `DISCORD_*`, `VAPID_*` | email sign-in, bot and push notifications |
| Cron, MCP | its own `CRON_SECRET`, `MCP_*_TOKEN`, `MCP_TELEMETRY_SALT`, `ALTCHA_HMAC_KEY` | none |
| Neon control plane | no `NEON_API_KEY` | the admin database mirror (`dbops`) |
| AI providers | none: provider keys are per-connection rows sealed under `ENCRYPTION_KEY` in the database, so a seeded preview has no provider until an admin adds a test key explicitly | AI chat until a key is added |

No paid infrastructure is added. Previous deployments keep the variables they were built with:
retiring the shared credentials (owner password, Neon API key, Aura password) at phase 4 steps 4,
5 and 8 is what cuts them off; the remaining shared secrets (`BETTER_AUTH_SECRET`, `CRON_SECRET`,
`MCP_*`, OAuth, R2, Resend, Upstash, bots) are rotated once for production after preview has its
own values, each with its own authorization.
