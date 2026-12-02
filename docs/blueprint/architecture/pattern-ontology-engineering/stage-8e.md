# Stage 8E — Integration, verification and release preparation (final POE stage)

**Authorized** by ApeDevil on 2026-12-01 (Stage 8D accepted at `3d4de2c` subject to corrections).
Built on `claude/cloud/pattern-ontology-engineering`. This stage completes Pattern Ontology
Engineering's **implementation**. The **release** is not complete: it runs by the
[release runbook](./release-runbook.md), and every production step needs its own approval.

Not done, as instructed: no merge to `main`, no deployment, no production preflight, no live
migration, no M6, no Aura configuration change, no graph sweep, no production corpus regeneration.
No production system was contacted. No paid evaluation ran.

## 1. Outcome

| § | Asked | Result |
|---|---|---|
| 1 | `baseline_js_kb` 98 → 99, recorded | D-72; `budgets.json` dated entry (98 / 97.7 / 98.1 / 99, cause, rejected alternatives); no other ceiling or method changed |
| 2 | `--color-on-warning` | D-73; token in both themes, warning surfaces moved to it, `tokens.md`; `on-warning-contrast.test.ts` (text 4.86 light / 10.03 dark on the fill; inverted pair; icon at 80 %) |
| 3 | Finalize 8D | gates, positive and negative controls and the frontend architecture kept; icon experiment kept as evidence ([stage-8d.md](./stage-8d.md) §4, §7); browser lane and the build re-run (§4) |
| 4 | Desk | D-14 accepted deferral; identities kept; nothing claimed resolved ([disposition-register.md](./disposition-register.md)) |
| 5 | Write-fence integrity | D-74, D-75, D-79: fence redesigned and rehearsed (39 checks, §3); three defects found by the rehearsal and fixed (E-2, E-3, E-5) |
| 6 | Migration manifest | D-76: declared sequence, gate, both variants rehearsed, declared drift (§2) |
| 7 | Neo4j and R-1 | D-77 three-valued row 42 verdict, checked on Neo4j 5.26; D-78 sweep ordering and concurrency; fresh digest rule ([runbook](./release-runbook.md) phase 7) |
| 8 | Cross-platform verification | [correspondence-matrix.md](./correspondence-matrix.md): no contradiction; six accepted differences |
| 9 | Release candidate | `release-candidate.sh` pins by tree; correspondence of migrations, projection and digest (§5) |
| 10 | Full validation | §4 |
| 11 | One read-only production preflight | `production-preflight.sh` consolidated (ten questions), rehearsed on disposable databases only |
| 12 | Runbook | [release-runbook.md](./release-runbook.md): ten phases, class and authorization per operation, recovery |
| 13 | M6 | conditional design approval only; variant B is the default |
| 14 | Acceptance prep | runbook phase 9: read-only vs state-creating, what each leaves behind |
| 15 | Final register | [disposition-register.md](./disposition-register.md): 248 items, one disposition each; the 251 remediation findings kept separate and unresolved |
| 16 | Documentation | this report, the matrix, the register, the manifest, the preflight, the runbook, the checklist rows 46–48, the presentation |

## 2. Migration sequence (§6)

The 8D reproduce command used `0*.sql`, which misses `10-uncertain-graph-write.sql` (E-1). The
sequence is now declared in `migrations.manifest` and printed by `sequence.sh`; a gate holds the
manifest equal to the directory, classifies every other file, refuses to defer a mandatory
migration and forbids a glob in the release docs. Rehearsed from `origin/main` on PostgreSQL 16
with the populated seed ([migration-manifest.md](./migration-manifest.md), Stage 8E):

| Run | Result |
|---|---|
| Variant A, M1–M10 with M6 | migrated database equals the target |
| Variant B, M6 deferred, drift declared | differs exactly by the declared 8 lines (3 enums, 1 CHECK) |
| Variant B without M10 (the old glob) | fails: M10's CHECK missing |
| Anomaly fixtures | stop at M4, at M8, and M6 alone stops on its member in use |

## 3. Write fence (§5)

`default_transaction_read_only` is a default, not a boundary (D-74). What the rehearsal
(`scripts/db/rehearse-write-fence.sh`, PostgreSQL 16 + PgBouncer in transaction mode) proves:

- the previous database setting is recorded and restored exactly (`absent`, and an explicit `off`);
- a role-level setting (in the database, or in all databases) makes the open refuse, setting nothing;
- an existing direct session and a pooled server connection are ended; their later writes fail;
  through the pooler a new write is refused (25006);
- the runner's opt-out writes; any session **can** opt out (shown, not hidden); no code of the
  candidate or the previous release does (`write-fence.gate.test.ts`, with a positive control);
- **found and fixed:** a database owner without `pg_read_all_stats` sees other roles' sessions
  without type or start time, so the old open terminated nothing and passed (E-2); a superuser
  session makes `pg_terminate_backend` raise and the old count counted attempts (E-3); a role
  without CREATE on `public` made the probe print nothing (E-5);
- the drain reports `unknown` for graph writes on the previous schema (no lease) and counts on the
  migrated one;
- the previous login retired at promotion cannot connect, directly or pooled; the candidate login
  writes; recovery turns the previous login back on (D-75);
- a physical restore point taken with the fence open comes back fenced; one taken closed comes back
  writable (D-79).

The probe is classified as a write-attempting probe (DDL in a rolled-back transaction).

## 4. Verification report

| Check | Result |
|---|---|
| bun run validate | passed: 456 test files, 6,268 tests; typecheck 0 errors; failed only at `patterns:evidence --check` before recording (expected); evidence recorded from that run |
| Post-recording checks | evidence, remediation (251), bundle, app views (rebuilt: the token change), registry, pages, skills, excerpts, i18n, content, opacity, biome, naming and link gates, `scripts/db/` gates: all pass |
| bun run validate:build | passed: route 529.1 / 530, baseline 98.1 / 99, median 243.3 / 245, total 2,574.5 / 2,600, doc HTML 3.9 / 5 |
| Browser lane | 21 of 21; on-warning surfaces screenshotted light and dark |
| test:neo4j (Neo4j 5.26 embedded) | 21 of 21; row 42 verdict: PT5M pass, default and PT10M fail |
| Migration rehearsal (PostgreSQL 16) | variant A equals target; variant B equals target plus declared drift; old glob fails; anomaly fixtures stop at M4, M8, M6 |
| Write-fence rehearsal (PG 16 + PgBouncer) | 39 of 39 checks |
| Consolidated preflight | rehearsed on the previous schema and the migrated variant-B database; unknowns listed |
| MCP conformance | both revisions match their baselines |
| Claude Code compat kit, call mode | 10 of 10 cases connected, tools=9, called=yes, era 2026-07-28 |
| Interop | Python MCP client 19/19, A2A 24/24 |
| Benches | composition dev + holdout 20 scenarios at 100/100/100; fresh 92.3 precision, 54.5 recall; token bench ran (exit 0); tools/list 2,653 / 2,695 |
| Not run | production preflight, Aura row 42 check, migrations, M6, ingest, graph sweep, deploy; B1 local run; paid evaluation |

## 5. Release candidate pin

The candidate is the branch's final HEAD; its commit and tree are given in the handoff and
reprinted by `bash scripts/db/changes/poe-stage-8/release-candidate.sh <sha>`. This report's own
commit cannot name itself, so the content below was printed at `e34dac5`; the only later commit
changes this file, so every blob below is unchanged at the final HEAD. Validate, validate:build,
the rehearsals and the lanes in §4 ran on this content (generated surfaces rebuilt from the
recorded run).

```
migration_manifest = 28e8b23ff92d7509f70c6cf91c1f36f58954c7ad
migration M1 01-retrieval-graph-mirror.sql = f114d338f6733dec3c38752aa4196c3000cf3f73
migration M2 02-actor-attribution.sql = 39b7dd2edbc26d348c4eb0f96ae0104f4fe0bff8
migration M3 03-ownership-keys.sql = 54f95f3b09ca952a1a2803540ef5e51e4607b810
migration M4 04-composite-ownership.sql = 26435a223bb39bc7eaea5dcd5246738e1684d478
migration M5 05-vocabulary.sql = c0d74ff3d1c2f4ab082bac9939f931c2947608d9
migration M6 06-enum-removal.sql = 0c59ce31e21facbe0dc0137ea9e4b1fb1316e99b
migration M7 07-append-only.sql = 2cd6b3d67709350807ca3e1756b7ea93729dea21
migration M8 08-retrieval-identity.sql = 6327d90d97fe59b1deb53ac347effae8f9adf3cd
migration M9 09-lifecycle-coherence.sql = bd67d4a9aa7c2552f5e746f1ebf044b0bdcbfee5
migration M10 10-uncertain-graph-write.sql = 900983cf27809f4648302055ebe18f52eb17c4a6
registry_digest = 92539222b57eeedf
projection_registry_digest = 92539222b57eeedf
verification_ledger = a77cf76b0e66d0b2ebd4084cc2d34726a7e717e1
verification_projection = 8a14d0af2ba19fe55124c5c48691de79b1a79c5a
generated mcp/server.bundle.js = 48807676dab1abeb3f66df2258c66a9ab5806580
generated mcp/public-excerpts.snapshot.json = 18035659ee93fb1a6ced27f80f0addef9b934e22
generated docs/pattern-library = 02daf1b4e9f641093dd8d1fcdd2bd734576cbd95
generated skills = d08a7d1a2fa5c44d1f501a79fc8a959c5a320ec4
correspondence: projection built from this registry
```

## 6. Initial vs final architecture (measured)

| Measure | Initial (Slice 0 / first baseline) | Final (8E candidate) |
|---|---|---|
| Pattern relationships | one untyped `depends_on` conflating five relations (F01) | four typed relations, acyclic, one graph module |
| Composition benchmark | 18 scenarios: precision 50, recall 75.7, need recall 51.6, 26 unnecessary steps (`342f22d`) | 20 scenarios (dev + holdout): precision 100, recall 100, need recall 100, 0 unnecessary |
| Fresh (unseen) scenarios | stored run: precision 61.5, recall 36.4 | precision 92.3, recall 54.5 — still the weakest lane |
| Maturity | hand-set; "proven" for every record (F07) | derived from a recorded ledger; 0 hand-set |
| Registry identity | hand-bumped version string | content digest, bound to projection, benches and responses |
| Native controls outside primitives | 164 debt | 0 outside the Desk (gate) |
| Persistence | owner and lifecycle rules in application code | 19 composite FKs, coherence CHECKs, append-only triggers (in migrations, not yet in production) |
| Graph lifecycle | orphans after deletion (R-1) | leased, provenance-tracked writes; reconciliation with digest review (production sweep pending) |
| Release mechanics | an announcement and a glob | declared sequence, rehearsed fence, preflight, ten-phase runbook |

## 7. Limitations

- Nothing ran against production; every production number (anomalies, sizes, graph categories,
  the Aura timeout, peer configuration) is **unknown**, not zero.
- Neon specifics are not rehearsed: whether a branch restore carries `pg_db_role_setting` and role
  login state, whether the Neon owner role holds `pg_read_all_stats` and `pg_signal_backend`,
  whether Neon's own superuser sessions connect to the application database, and the pooler's
  behaviour beyond PgBouncer's.
- Aura: `SHOW SETTINGS` may be refused to an application user (the check then answers `unknown`);
  Neo4j's own default is no timeout.
- The three Enterprise-only Neo4j constraints stay unverified.
- The Claude Code compat kit ran in the cloud; B1 stays pending ApeDevil's local run.
- The fresh composition set remains weak on recall; no new evaluation was run (no paid evaluation).
- The 251 evidence-remediation findings are unresolved by design of this stage.
