# Slice 5 — Evidence model and derived maturity (full migration checkpoint)

ApeDevil accepted the prototype on 2026-11-29 and authorized the full migration from `71c7074` on
`claude/cloud/pattern-ontology-engineering`. This document is the **full Slice 5 review checkpoint**. Slice 6,
a merge into `main` and a deploy each wait for his word. No production deployment, live infrastructure
change or database write was made.

**Governing objective.** Authority comes from transparent, applicable evidence, not from labels. An accurate
picture of incomplete verification is preferred to an unjustified claim of completeness.

Measured results (from the runner) and authored judgements (coverage scope, findings, priorities) are kept
apart throughout. Each table says which one it is. The per-record machine-readable inventory is
[`slice-5-inventory.json`](./slice-5-inventory.json): `measured` and `authored` are separate keys there too.

## 1. Outcome

| | Before (hand-set, format 5) | After (derived, format 6) |
|---|---|---|
| proven | 148 | **0** |
| demonstrated | — (no such grade) | **88** |
| implemented | 24 | **82** |
| planned | 0 | **2** |

*Measured (the projection).* 148 records were stamped proven. None of them meets the definition: every
declared invariant verified by applicable, current evidence. Of the 310 keyed invariants, 19 are verified,
194 partially verified, 97 not verified and 0 failing. The 5,055 tests of the suite all pass. The drop is
the migration being honest, not a regression ("a large drop in the number of proven records is
acceptable").

Transitions: proven → demonstrated 75, proven → implemented 71, proven → planned 2 (`design-philosophy`, a
principle with no conformance evidence, and `docs-nav-hubs`, which has no code refs), implemented →
demonstrated 13 (the agentic and MCP records that format 5 undersold), and implemented → implemented 11.

The closest to proven, measured as the share of own invariants verified, are `asset-production-engine` (3
of 7), `optimistic-mutation` and `critical-path-deferred-tail` (2 of 5 each), `agent-skills` (1 of 3), and
`mcp-authorization` (2 of 7).

## 2. Schema (registry format 6)

Authored, in `pattern-library/registry.json`. This is the only writable authority; there is no overlay file
any more.

- `invariants: [{ key, text, combined? }]`. The key is a kebab-case id scoped to the record
  (`mcp-authorization#insufficient-scope`). The text is the meaning. `combined: { evidence: [ids], why }` is a
  reviewed group of complementary checks that together verify the invariant. No group is declared yet: the
  one candidate (GLB inspection) was rejected as overreaching.
- `evidence: [{ id, kind, path, tests?, routes?, covers, claims?, environments, dependsOn?, packages?,
  verifiedBy?, appRoute?, sharedScope?, note? }]`. This replaces `tests` and `showcases`:
  - `kind` is one of `PATTERN_EVIDENCE_KINDS`: `unit-test`, `db-test`, `browser-test`, `workflow-run`
    (these four can verify an invariant), `measurement`, `showcase`, `live-check` and `conformance-check`.
  - `covers` lists invariant keys, own or an inherited `origin#key`, each full or `partial` with the gap
    named.
  - `claims` are scoped statements that are not invariants.
  - An entry with no scope must say `unscoped: <why>` in its note.
- Removed: `tests`, `showcases`, `maturity`, `verifiedAt`, `verifiedSha`. These are rejected as retired
  fields. Their values are archived in `evidence/hand-set-maturity.json`, which is history and is read by
  no reader.
- `Registry.verification` is generated. It is attached by the loaders and refused if it is authored.

`checkEvidenceDeclarations` (`evidence/evidence-declaration.ts`) runs inside `parseRegistry`, so every reader
refuses a malformed declaration. It checks:

- keys are unique and kebab-case;
- each path suits its kind;
- test identities are well formed;
- `covers` names only a real own or inherited key;
- a `partial` gap and every claim are stated;
- a showcase has no `covers`, and its `verifiedBy` names a browser test of the same record whose `routes`
  include it;
- a combined group has at least two members that each cover the key;
- `sharedScope` explains a file that is also the origin record's evidence for an inherited invariant.

## 3. Runner and ledger architecture

```text
bun run validate
  └ bun run test ─ vitest (unit + db projects)
       └ evidence reporter  → node_modules/.cache/v10r/evidence-report.json   (identities captured before the run)
  └ bun run patterns:evidence --check   ledger + projection must equal what that report and today's files give
  └ patterns:check / skills:check / mcp:*:check   surfaces rendered from the projection must be current
bun run patterns:evidence        record the last report → verification-ledger.json, then verification-projection.json
bun run patterns:live            read-only deployment probes → the ledger's live lane
bun run patterns:evidence --derive   projection from the committed ledger only; never creates or freshens a result
```

- **No second test run.** A custom Vitest reporter, `scripts/patterns/evidence-reporter.ts`, is added
  to the run that `validate` already makes. It records:
  - the module, its project (lane environment), the full suite path of each test, its `mode` and `state`,
    and the runner's `fails` flag (runner metadata, not a source scan);
  - module, suite and hook errors, unhandled errors, and why the run ended.
- **Unambiguous identities.** A declared test is `file > describe > … > title`. A declared identity matches
  only that exact test or a whole suite prefix. A declared identity that matches nothing makes the result
  `incomplete`. The first recorded run caught one: the TLS test of `mcp-client` sits in its own `skipIf`
  suite.
- **Aggregation** (`evidence/aggregate.ts`) keeps six outcomes apart: passes, failures, expected failures
  that failed as expected, `.fails` tests that passed, skips, and missing tests. Precedence:
  1. **failed**: an ordinary failure, or an unexpected pass.
  2. **incomplete**: a module or hook error, an unhandled error, an interrupted run, or a missing test.
  3. **not-run**.
  4. **skipped**.
  5. **expected-failure**: never a pass. A mix of passes and expected failures lands here.
  6. **passed**.

  Vitest reports a `.fails` test that failed as `passed`, and one that passed as `failed` ("Expect test to
  fail"). The reporter reads the flag, so neither can hide.
- **Ledger** (`verification-ledger.json`, format 2) holds one current observation per evidence and lane. Each
  observation carries:
  - the result and its counts, the missing tests and the failure messages;
  - the covered scope and the declared environments;
  - the **observed** environments, the runner, the runtime and the platform;
  - `executedAt`, the content identity, package versions, invariant digests, provenance and any
    limitation.

  It is history-free on purpose: superseded observations live in git. An observation whose outcome is
  unchanged is kept byte for byte, so rerunning the same code changes nothing. Recording a run replaces
  only the vitest-lane observations of files that ran. The live lane is written only by `patterns:live`,
  and no lane overwrites another.
- **Ledger validation** (`validateLedger`) refuses:
  - a ledger of another format;
  - an observation of undeclared evidence;
  - a wrong record, kind or lane;
  - an unknown result;
  - a `passed` its counts contradict;
  - a missing invariant digest or a malformed identity;
  - a missing observed environment or provenance;
  - a bad timestamp;
  - two observations for the same evidence and lane. Neither is used.

  An invalid observation shows as `invalid-observation` health and is never used.
- **Order without a cycle.** Order: tests, then ledger check, then surface checks. Generated surfaces are
  excluded from content identity (§4), so rendering the projection never makes a result stale.

## 4. Content identity

`contentIdentity` (`evidence/content-identity.ts`) is a sha256 over:

- the record's `code` refs (directories expand to every file; tests and build output are excluded);
- the evidence file and its `dependsOn` paths;
- the installed versions of its `packages`, plus `@electric-sql/pglite` and `drizzle-orm` for every
  `db-test`;
- the evidence declaration itself.

The identity is captured **before** the run (`identitiesBefore`) and compared after. A file that changed
during the run leaves the observation bound to the files the run started with, with a limitation saying so.

| Rule | Why |
|---|---|
| Packages are listed per evidence (`manifold-3d`, `gltf-validator`, `three`, `better-auth`, `@modelcontextprotocol/sdk`, …), not the lockfile | A dependency bump stales only the results that depend on it |
| Runtime and runner versions are recorded, not hashed | A Node or Vitest upgrade does not stale the whole registry; it is visible per observation |
| A missing required path is listed in `missing` and makes the evidence not applicable (`missing-file`) | Two runs that both lacked the file would otherwise compare equal |
| Generated surfaces (`skills/`, `docs/pattern-library/`, the MCP bundle and excerpt snapshot, `*.view.html`, the ledger and projection) are never hashed | Several are rendered from the projection; hashing them would stale a result because it was recorded. Each has its own `--check` gate |
| Invariant meaning is a separate per-invariant digest | A reworded invariant stales exactly the results about it |

Not detected (stated, not hidden):

- a dependency named neither in code refs nor in `dependsOn` or `packages`;
- transitive package changes below a fingerprinted package;
- environment variables and run-time configuration;
- a directory ref is coarse: any change inside it stales every result about it.

## 5. Freshness and applicability

An observation is **applicable** when all of the following hold:

- it is valid;
- it passed;
- its identity equals today's;
- every covered invariant's digest equals today's;
- no required file is missing.

The health states are, in `HEALTH_STATES` order:

- **failed**, **incomplete**, **expected-failure**: these **block** proof, and the invariants they cover are
  `failing`;
- **skipped**;
- **stale**;
- **not-run**: no observation. A missing result is never a pass;
- **unavailable**;
- **missing-file**;
- **invalid-observation**;
- **unverified-showcase**: no passing executed check binds the route;
- **unscoped**: the check covers nothing it states.

Each invariant has one status:

- **verified**: an applicable machine check of *this* record covers it fully, in every environment it
  declares that the runner observed; or a reviewed combined group is complete;
- **partial**;
- **unverified**;
- **failing**.

Several partial checks never add up to full coverage on their own (fixture). A declared environment the
runner did not observe leaves coverage partial: the observed list comes from the runner and is never copied
from the declaration.

The maturity of a **pattern or workflow** is one of:

- **proven**: code refs, at least one invariant, every invariant (own and inherited) verified, and no fresh
  blocking observation;
- **demonstrated**: code refs and some applicable evidence with a stated scope;
- **implemented**: code refs only;
- **planned**: no code refs.

A **principle** is either:

- **demonstrated**, with applicable conformance evidence, or
- **planned**.

**"Proven" means verified against the declared invariants with applicable evidence. It is not mathematical
proof and not a claim of universal correctness.** Every surface states this (`PROVEN_MEANING`).

Inheritance: a specialization inherits its generalization's invariants but never its verification. Only its
own evidence counts, and a combined group never applies to an inherited invariant.

## 6. Migration inventory

*Authored, assessed by five reviewers reading every test, then checked mechanically:*

- 172 records;
- 310 keyed invariants on the 65 deep records;
- 508 evidence entries:
  - 279 unit-test, 30 db-test, 12 browser-test, 4 workflow-run, 1 measurement, 3 live-check;
  - 179 showcases, of which 23 are app routes.

Declared coverage of the 310 invariants:

- full 19;
- partial 197;
- none 94.

The mechanical checks were:

- the invariant texts match the registry byte for byte;
- every former test ref has an evidence entry;
- every declared title exists as a test in the run;
- every former showcase survives.

Every former `tests` and `showcases` ref survives as evidence with its note. Where the reviewers wrote a new
note, the format-5 note is kept after it ("Format-5 note: …"). Where no scope could be established, the
entry is kept as `unscoped:` (14), never dropped and never given coverage it does not have.
`preservation.gate.test.ts` now checks evidence entries, archived stamps and recorded corrections. It fails on
a lost ref, a lost note, a lost invariant or a lost proven stamp. One correction is recorded in the
reconciliation manifest: the app route `blog` lacked its leading slash and is now `/blog`.

Kinds outside the Vitest lane are declared as what they are:

- `cargo test` and the external-service scripts are `workflow-run`;
- the free-tier bench is a `measurement`;
- `mcp/server.test.ts` runs under `bun test`, which the reporter does not see. It stays `not-run`, and the
  gap is stated.

## 7. Maturity before and after; health

*Measured.* By tier:

| Tier | proven | demonstrated | implemented | planned |
|---|---|---|---|---|
| deep (65) | 0 | 62 | 2 | 1 |
| light (107) | 0 | 26 | 80 | 1 |

By kind, after:

- patterns: 85 demonstrated, 79 implemented, 1 planned;
- workflows: 1 demonstrated, 3 implemented;
- principles: 2 demonstrated, 1 planned.

Light records declare no invariants, so they can never be proven. They are demonstrated only through scoped
claims.

| Health finding | Findings | Records |
|---|---|---|
| unverified-showcase | 179 | 128 |
| not-run | 20 | 14 |
| unscoped | 14 | 14 |
| stale (live deployment results, §11) | 3 | 3 |
| failed, incomplete, expected-failure, skipped, missing-file, invalid-observation | 0 | 0 |

41 records have no health finding. 11 records declare no evidence at all, and 81 have no machine check.

## 8. Own and inherited coverage

*Measured.*

| | verified | partial | unverified | failing |
|---|---|---|---|---|
| own invariants (310) | 19 | 194 | 97 | 0 |
| inherited, per specialization (17) | 1 | 7 | 9 | 0 |

The one verified inherited invariant is `asset-production-engine#framework-free-core` on
`agentic-parametric-modeling`. It is verified by the specialization's own core-boundary scan, which reads
`modeling/` too and is declared with a `sharedScope`. It is not verified by the engine's evidence.

## 9. Results by type and environment

*Measured* (310 observations):

| Lane : kind | passed | other |
|---|---|---|
| vitest : unit-test | 276 | 1 not-run (`locale-formatting/plural-completeness`: the file generated zero tests, §10) |
| vitest : db-test | 30 | — |
| live : live-check | 3 | — (deployment results) |
| playwright : browser-test | — | 12 declared, none observed (no Playwright lane in this slice) |
| live : workflow-run / measurement | — | 5 declared, none observed |

Observed environments:

- `node` 307;
- `pglite` 30;
- `production` 3.

Declared environments:

- `node` 307, `pglite` 30, `production` 3;
- `browser` 191, `bun` 5, `container` 3, `rust` 1.

Every declared but unobserved environment keeps its coverage partial or not-run.

**Unexecuted evidence** (19 entries):

- the 12 browser specs: the interop lab, which serves 8 records, and the compose, produce and
  failure-reporting specs;
- the 5 external-service workflow runs and the measurement;
- the 2 `bun test` entries of `mcp-protocol-evolution`;
- the 179 showcases, which count only through a bound browser check. 12 are bound, but none of those checks
  ran.

## 10. The most consequential gaps

*Authored findings.* 251 in all, per record in the inventory. Remediation priority classes (a heuristic for
ordering work, not a measurement):

- security and privacy 17;
- data integrity 26;
- correctness-critical foundations 8;
- frequently reused 8;
- cross-platform contracts 3;
- operational reliability 27.

Recorded here, not remediated: **migration is not remediation**.

**Security and privacy**

- `encryption-key-ring#keys-never-persisted` has no assertion.
- `name-check`: the limiter failing closed and "the name is never logged" have no tests.
- `mcp-authorization`: per-user quotas and "no secret logged" have no tests, and wrong-audience status is not
  asserted.
- `untrusted-content-boundary`: the backstop "no tool module reaches the network while every tool is internal"
  returns early and asserts nothing, because `delegate_architecture_review` already declares external reach.
- `external-service-runtime`: these have no assertion:
  - the browser never calling the service;
  - constant-time credential comparison;
  - the 32-character printable start rule;
  - `SERVICE_TOKEN_PREVIOUS` never equal to the current token.
- `mcp-client`: a newly added peer tool being withheld is untested, and the non-read risk is never asserted
  to be exactly `write`.

**Data integrity**

- `versioned-document-session`: the compare-and-swap is mocked.
- No test asserts `job_execution` rows.
- The outbox and lease tests run on single-connection PGlite, so `SKIP LOCKED` races are serialised.
- `query-budget` asserts only a ceiling.

**Correctness-critical foundations**

- `multi-client-core`: none of its 4 invariants is tested by its listed files. The domain-import rule lives in
  `architecture.gate.test.ts`, which the record does not list.
- `retrieval-endpoints`: none of its 3 invariants is tested.

**Invariants that contradict their tests** (findings for review; the invariants are not changed):

- `scenario-harness`'s latency invariant;
- `optimistic-mutation`'s confirmed-value invariant;
- `url-search-state`: `replaceState` versus `goto({ shallow, replace })`.

**Tests and gates that cannot fail**

- `docs-mapping.gate.test.ts` compares arrays with `===`.
- The perf snapshot gate reads the committed file, not a build.
- `provider-routing`'s "auto-clears expired cooldowns" accepts null or a string.
- `plurals.test.ts` generates zero tests today: no message has an ICU plural.
- `source-of-truth-gate` violates its own exemption and non-empty-scan rules.

**Assertions outside the listed files**

- `ai-tool-harness`, `ai-surfaces`, `generative-ui` and `deskbot` have their real assertions in files they
  do not list.
- A2A's served-skill non-delegation is untested.
- The TLS tests are `skipIf`.

## 11. Invariant corrections and reassessments

*Authored.* Recorded in `evidence/invariant-corrections.json`. Meaning is preserved, or the contract is
corrected to what the implementation and its standard require. Nothing is weakened.

| Record | Before | After | Why |
|---|---|---|---|
| `asset-production-engine` | `framework-free-core`: imports no framework … so the same engine runs in a function, a worker, a terminal and a browser | `framework-free-core` (the import boundary: **verified** by the static scan) + `runs-everywhere` (execution in four environments: **unverified**) | Two independent claims; the second needs its own execution evidence |
| `mcp-authorization` | `bearer-challenge`: 401 unless a token for the audience **and scope** | `bearer-challenge` (401 without a valid, live audience token: **partial**, wrong-audience status not asserted) + `insufficient-scope` (403 `insufficient_scope`: **verified**) | The text contradicted the implementation and RFC 6750 §3.1; both refusals stay required |

Prototype coverage reassessed (scope only, text unchanged):

- `agentic-parametric-modeling#nothing-stored`: **partial**, previously full. The tests show stateless
  modification, not the absence of every store.
- `#requires-account`: **partial**. Only the endpoint's refusal is asserted.
- `#refused-before-kernel`: **partial**. There is no field path and no real triangle count.
- `asset-production-engine#framework-free-core`: stays full, from the import scan.

The produce browser spec moved from the engine to the pipeline record, which owns that route.

## 12. Live checks

The procedure is [live-checks.md](./live-checks.md). Three read-only probes ran against `https://www.v10r.dev`
on 2026-11-29, against production with `origin/main 5720c963`:

- the MCP 3D account challenge;
- RFC 9728 → RFC 8414 discovery for MCP authorization;
- the A2A agent card.

All three passed. They are recorded in the `live` lane with the endpoint and the `x-vercel-id`, and are
reported as deployment results that do not verify the branch. Nothing behind sign-in was probed.

## 13. Consumers on one projection

Every reader gets derived maturity from `verification-projection.json` through `Registry.verification`. Two
loaders attach it: `load.ts` reads it off disk, and the app inlines it as a static import. No consumer reads
the ledger, the filesystem or Vitest at run time. The consumers are:

| Surface | Change |
|---|---|
| Pattern MCP query layer, hosted and stdio | Card header: `Maturity (derived): <grade> (health: …) · n/m invariants verified`.<br>`## Evidence` replaces Tests/Proof; compact in a whole card, with full claims on `sections: ["evidence"]`.<br>Each invariant carries its status, and inherited ones are marked "verification here is this record's own".<br>The `search_patterns` maturity filter takes the four derived grades.<br>`trace_capability` shows compact evidence.<br>The plan mirrors the evidence test files |
| Explorer (MCP App and text) | The node carries `maturity` and `health`; the view shows a health badge |
| Vely (`search_pattern_library`) | Maturity with health; showcases from evidence |
| Pattern pages, README index, agent skills, catalog | Derived maturity; pages list evidence with results and invariant statuses |
| Excerpt allowlist | Evidence files instead of `tests` and `showcases` |
| `patterns:validate` | Evidence paths, showcase routes, browser routes and `dependsOn` exist; the old `verifiedAt` age warning is gone |
| README and CLAUDE copy | No longer calls every record proven; states what proven means |
| Architecture Engineering, Studio | Read no maturity; unchanged |

Legacy readers of `tests`, `showcases`, `maturity` and `verified*` are gone (typecheck plus the retired-field
refusal).

MCP consistency: `parity.test.ts` (hosted ↔ stdio, same answers) passes, and so do `sdk-interop.test.ts`
(SDK v2 clients against `server.ts`, `stdio-server.ts` and the bundle) and the conformance lane (§15).

## 14. Token and performance impact

*Measured* by `mcp:bench`, comparing `71c7074` (worktree) with this branch.

Retrieval is unchanged:

- dev Acc@1 100 → 100;
- holdout Acc@1 88 → 88, MRR@10 0.912 → 0.912.

| Response (≈tokens) | before | after |
|---|---|---|
| `tools/list` | 2,693 | 2,777 (+3%) |
| `search_patterns` mean | 707 | 744 (+5%) |
| `get_pattern` deep mean | 1,020 | 1,187 (+16%) |
| `trace_capability` mean | 1,100 | 1,271 (+16%) |
| `recommend_emulation_plan` mean | 748 | 748 (0%) |

The increase is the evidence and status that the cards now carry. A first version cost +40% on deep cards
and +57% on traces, which is why whole cards and traces list evidence compactly.

The composition bench is unchanged on all 20 scenarios (precision, recall, need and level accuracy 100). Its
latency median is 4.1 → 4.6 ms.

Sizes:

- `verification-projection.json` is 266 KB and inlined into the server bundle, next to the 826 KB registry
  (527 KB before);
- the ledger is 363 KB and is not bundled.

Build and perf ratchet: §15.

## 15. Gates

Run in this cloud session on the final tree (2026-11-29):

| Gate | Result |
|---|---|
| `bun run validate` (typecheck, biome, 5,055 tests, `test:mcp`, `patterns:evidence --check`, bundle, apps, registry, surfaces, skills, excerpts, i18n, content, opacity) | **passed** |
| `bun run validate:build` (production build + perf ratchet) | **passed**: route JS 526.4/530 KB, baseline 97.4/98, median 241/245, total client 2,557/2,600, doc HTML 3.8/5 |
| MCP conformance (`mcp:conformance` against the dev server) | **passed**: every revision matches its baseline |
| Hosted ↔ offline parity (`parity.test.ts`), SDK v2 interop (`sdk-interop.test.ts`) | **passed** (in `validate`) |
| Claude Code compat kit with `--call` (Claude Code 2.1.332) | **passed**: stdio and HTTP × 5 variants, connected, 9 tools, called, modern era |
| Composition bench / retrieval bench | **unchanged** (§14) |
| Evidence regression tests (`aggregate`, `ledger`, `derive-maturity`) | **passed** |
| Generated-artifact checks (pages, skills, bundle, App views, excerpts, ledger and projection) | **passed** |
| Not available here | Playwright browser specs, `cargo test`, the external-service scripts, `content:check:db`, `db:ingest-docs` (no database), local `verify.sh` |

## 16. Limitations

- **Coverage is authored judgement.** The reviewers read the tests. A second reader may grade an invariant
  differently. The judgements are explicit per evidence and per invariant, so they can be reviewed.
- **No Playwright lane.** The 12 browser specs and the 179 showcases stay unverified. A Playwright reporter
  writing the `playwright` lane is the next step, run locally or in CI.
- **`bun test` (`mcp/server.test.ts`) is outside the reporter**, so its two entries stay not-run.
- **Workflow runs** (`cargo test`, the external-service scripts) have no recorder yet.
- **Live checks** reach only unauthenticated surfaces.
- **Content identity limits** are listed in §4.
- **The ledger was recorded in a cloud session** (provenance `cloud`). A local run records `local`.
- **Remediation priority** is a heuristic class from category and text.

## 17. Slice 4.1 evaluation

Unchanged: no paid agent evaluation was run, and the Slice 4.1 result files are untouched.
