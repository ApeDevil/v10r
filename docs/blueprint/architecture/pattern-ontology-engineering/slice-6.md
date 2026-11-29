# Slice 6 — Evidence integrity, remediation register, one Pattern Explorer

Authorized by ApeDevil on 2026-11-29 together with the Slice 5 acceptance (`25f7711`). Built on
`claude/cloud/pattern-ontology-engineering`; stops at the Slice 6 checkpoint. No merge, deploy, live
infrastructure change or paid agent evaluation happened. Slice 7 has not started.

The Slice 5 baseline stays as history: the hand-set archive (`evidence/hand-set-maturity.json`) and the
inventory (`slice-5-inventory.json`) are unchanged. No invariant was weakened and no coverage was inflated
to win a grade back: maturity is unchanged (0 proven, 88 demonstrated, 82 implemented, 2 planned).

## 1. Evidence integrity corrections

| Requirement | What changed | Where | Negative fixtures |
|---|---|---|---|
| Bind invariant meaning to the execution snapshot | Before any test runs, the reporter captures per evidence: declaration digest, scope digest (kind, path, test identities, covers, environments, runner), content identity (code, evidence file, `dependsOn`, packages) and each covered invariant's text digest, under one run id. At recording each is compared with today's; a changed one is **not recorded** (the previous observation stays and goes stale) and is listed as unbound. | `evidence/run-report.ts`, `scripts/patterns/evidence-inputs.ts` | `run-report.test.ts`: invariant text, scope, files changed or evidence declared after the run → unbound, earlier observation untouched |
| Combined groups | Members must be distinct, machine kinds only (unit, integration, db, browser, workflow), applicable, passing, covering the invariant and observed in their environments; the authored justification is required. A measurement, showcase or live check is refused at authoring. | `evidence/evidence-declaration.ts`, `derive-maturity.ts` | 7 combined negatives in `derive-maturity.test.ts`, 6 in `evidence-declaration.test.ts` |
| Projection integrity | Format 2 binds the projection to `registryDigest(authored registry)`, which excludes `verification` itself (no circular digest). `attach.ts` checks format, record coverage and record/invariant correspondence before attaching; otherwise the registry carries `verificationRefused` and every maturity reads `unassessed` (and `patterns:validate` fails). Build-time freshness checks are kept; the offline MCP still attaches from its bundle with no filesystem access and no verification tool. | `evidence/attach.ts`, `evidence/projection.ts`, `registry-digest.ts` | `attach.test.ts` (another registry version, an older format, missing or extra records under the right digest, a record without a derived maturity, the digest excludes itself) |
| Report integrity | A report names its run and says `running` (written at start, replacing any older one) or `finished`. A missing, running, interrupted or malformed report is refused and **nothing** is written. | `scripts/patterns/evidence-reporter.ts`, `run-reports.ts`, `verify-evidence.ts` | `run-report.test.ts`: running, interrupted, another run, missing, another lane or format or no run id, no snapshot |
| Four contracts | **record** (default): needs ≥ 1 report; **`--run`**: deletes old reports, runs the evidence files under fresh run ids and accepts only those; **`--check`** (in `validate`): needs a finished, bindable report of every machine lane and writes nothing; **`--derive`**: projection only from the committed ledger, reads no report. | `scripts/patterns/verify-evidence.ts` | exercised by hand: `--check` with a running report, without a report, after an edit (all fail); record with one lane only (records that lane) |
| Bun capture | `test:mcp` is now `bun test --reporter=junit` behind `scripts/patterns/bun-evidence.ts`, from the same run (no second run). Lane `bun`; `RegEvidence.runner: "bun"`. | `evidence/junit.ts`, `bun-evidence.ts` | `junit.test.ts` |
| Bun limit (documented) | bun's JUnit cannot tell a `test.failing` that failed as expected from a pass: a file that uses `.failing` gets a module error instead of a result. A file missing from the report is recorded as not loaded, never as passed. | `junit.ts` | `junit.test.ts` |
| Playwright lane (new) | `playwright.config.ts` adds `scripts/patterns/playwright-evidence-reporter.ts`; same running/finished contract, `test.fail()` mapped to Vitest's `.fails` convention, environments `browser` + project. Recorded when a report exists; `--check` never requires one (the browser lane needs a running app). `PLAYWRIGHT_CHROMIUM_EXECUTABLE` points it at a preinstalled browser. | `scripts/patterns/playwright-evidence-reporter.ts` | — (run: 15 of 15 browser tests passed, §7) |

## 2. Remediation register

[remediation-register.md](./remediation-register.md) is generated from the 251 Slice 5 findings and the
reviewed judgments in [remediation-classification.json](./remediation-classification.json);
`bun run patterns:remediation --check` (in `validate`) keeps it current. Missing verification is not a defect:
only a reviewed, confirmed finding is an implementation defect, and the proven count never enters the ranking.

| Class | Findings |
|---|---|
| confirmed implementation defect | 0 |
| vacuous or ineffective test | 16 |
| contradictory invariant | 8 |
| incorrect evidence attribution | 19 |
| partial verification | 70 |
| missing verification | 125 |
| unavailable execution environment | 13 |

P0 1 · P1 9 · P2 153 · P3 88.

**Immediate fixes (done):**
- `untrusted-content-boundary` egress backstop (the P0, a mandatory security gate that asserted nothing): it
  returned early for every module once one tool declared external reach. Rewritten per module, with a positive
  control and a non-empty scan; the egress doors now include A2A, external operations, the MCP client and
  external tools. It revealed no ungated module: only `delegate-review.ts` reaches out, and it is external.
- Source-of-truth gate: the retention exemption list now fails when an entry no longer applies (shrink-only);
  an unreadable job or license file fails instead of being skipped; non-empty controls on the schema filter,
  retention scan and MCP parity inputs.
- Docs navigation: the NO-DEAD-WEIGHT check compared arrays with `===` and could never fail; now by value
  (no offender exists).

**Security findings and release blockers.** No confirmed critical security defect was found. The one
ineffective mandatory security gate is fixed on the branch and stays listed as a release blocker until the fix
is on `main`.

**Prepared workstreams (not started, by design):** W1 encryption key persistence, W2 secret logging, W3 per-user
quotas, W4 external MCP trust boundaries, W5 DB leases and the outbox, W6 multi-client core, W7 retrieval
endpoints, W8 contradictory invariants — each with its findings, the files involved and the first check to
write, in the register.

## 3. Human-surface audit and information architecture

| Surface | Before | After |
|---|---|---|
| `/docs/pattern-library` (catalog) | titles and summaries; maturity computed but not shown | maturity and health shown separately per row; a line explaining that maturity is derived, not a quality score; a link to the explorer |
| Pattern pages (generated) | kind, category, maturity with health, needs, docs, code, evidence, invariants (own and inherited), relationships with inverses | + capabilities; + a link to the record in the explorer (the skill references link to the production explorer) |
| Existing dependency explorer | `pattern-library/dependency-explorer.ts`, MCP App only | renamed `pattern-explorer.ts`; the one projection behind both explorers |
| MCP App explorer View | picker, summary card, overview | + the five perspective tabs; each tab asks the same tool for `{ id, view }` |
| `/showcases/mcp` | re-inlined `adoptedIds` (a second definition of the adoption relation) | reads the schema's `adoptionTargets`; links to the explorer. The DAG keeps its short labels: they are a renderer fit (80 px nodes), pinned by a test against the deep records, not an ontology |
| Showcases and Studio | linked to docs only | "Patterns shown here", derived from the registry's showcase evidence paths (`shown-at.ts`), no hand map; 125 pages are cited |
| Workflows | no link | **gap reported, not filled**: no registry record cites a workflow page or its content, so nothing can be derived. A hand map would be a second source of truth. |
| Vely (`search_pattern_library`) | reads the registry, maturity with health | unchanged; now in the consistency gate |

Information architecture: **Docs › Pattern Library** is the catalog (every record, one line each); **Explorer**
is the investigation surface (one record at a time, five perspectives); a **pattern page** is the canonical
reading of one record; showcases and Studio are demonstrations that point back to the records they show.

## 4. The Pattern Explorer and the shared projection

```text
registry.json ──► pattern-graph.ts (graphOf) ──► explorer-perspectives.ts ──► pattern-explorer.ts (explorePatterns)
       │                    ▲                          ▲   (taxonomy, composition,          │
       │                    │                          │    dependencies, evidence,          ├─► explore_patterns (MCP, text + JSON)
       └─► verification ────┘        planner.ts ───────┘    adoption = assemble())           ├─► MCP App View (tabs → { id, view })
           projection                (recommend_emulation_plan)                              └─► /docs/pattern-library/explorer (explorer-view.ts)
```

- One computation: the human route and the MCP App View render `explorePatterns`; adoption is `assemble`, the
  function behind `recommend_emulation_plan`; search is `scorePatterns`, the `search_patterns` ranking. No
  separate ontology, traversal or planner (`pattern-graph.gate.test.ts` lists the perspectives module as a
  display reader of one record's own relationships).
- Perspectives are computed only when asked: a plain `explore_patterns` answer carries none (median focus JSON
  1,992 chars; with all five it would be 4,839), so an agent's context does not pay for views it did not open.
- **Taxonomy** (navigation only), **composition** (recursive, one node per record with every whole it is part of,
  no duplicates), **dependencies** (prerequisites apart from references, which are context only), **evidence**
  (maturity and health apart; verified, partial, unverified, failing, stale, not executed, unavailable; an evidence
  gap counted apart from a failure; every check inspectable with its path, tests, environments, result and
  coverage; "proven" explained), **adoption** (the planner's plan with settleable conditions).
- Interaction: the URL is the state (`id`, `view`, `q`, `kind`, `maturity`, `group`, `cond`); a perspective change
  keeps the selection, search and filters; results are paged (24, then all); the whole graph is never drawn;
  existing components only; tokens only.
- Ledger stays server-side: the page receives one perspective of one record and a page of results.

Screenshots: `/mnt/project-files/poe-slice-6/screens/` (overview, search, composition, dependencies, evidence,
adoption, mobile, catalog).

## 5. Cross-surface consistency gate

`src/lib/server/patterns/surface-consistency.gate.test.ts` (in `bun run test`, so in `validate`): for every
record, the catalog, the explorer focus and its perspectives, Vely's row, `get_pattern`'s card, the generated page
and any agent-skill reference print the same derived maturity and health; kind, category and needs agree;
`partOf`, specializations, references and foundations equal the graph's edges; a reference is never an adoption
step; composition lists distinct records; pages and skill references link to the explorer. Identities and counts:
catalog, explorer catalog and finder list the registry once each, in order; the overview's connected and
unconnected counts come from the graph. Showcase links list exactly the records whose evidence cites the page.
**693 checks pass.** It also became declared evidence (`pattern-index#surfaces-agree`, partial: rendered HTML is
not compared).

## 6. Semantic discovery decision

- Human search does not need semantic retrieval now. The explorer search is `scorePatterns`, the same ranking as
  `search_patterns`; the retrieval bench is unchanged (dev 100, holdout 88, holdout2 82.4 accuracy@1).
- Existing setup: the RAG index embeds the generated pattern pages with Gemini (`retrieval/embed.ts`, the
  administrator's Google connection), and Slice 4.1's optional semantic lane (`semantic-index.ts`) is bound to a
  registry digest and a model. No key or database is configured in the cloud session, so **no provider-backed
  result was produced**, and none is reported.
- Proposal (not built): if human search later needs meaning-based recall, reuse the Slice 4.1 semantic index
  server-side, labelled "related by meaning", ranked after lexical hits, refused when its registry digest is
  stale, and never shown as authorizing adoption. No new provider or production dependency.

## 7. Measurements

| Measure | Value |
|---|---|
| `tools/list` (≈ tokens) | 2,777 → **2,653** (+8.3% over Slice 3's 2,450; budget +10% = 2,695). Cut wording only: every enum, bound, default and decision term kept; `explore_patterns` gained `view` |
| MCP App View | 325 KB (88 KB gzip), was 328 KB |
| Explorer data per request | one perspective of one record and ≤ 24 results; the largest focus with all perspectives is 28 KB, never sent |
| Composition bench | design and holdout precision, recall and need recall 100; 0 unnecessary or missing steps |
| Retrieval bench | dev 100 / holdout 88 / holdout2 82.4 accuracy@1 (unchanged) |
| Browser | 15 of 15 Playwright tests pass (compose, external service, interop lab, produce, and 7 new explorer tests) |

## 8. Validation (cloud session, final tree)

| Check | Result |
|---|---|
| `bun run validate` | **pass**: 425 test files, 5,805 tests; includes `patterns:evidence --check`, `patterns:remediation --check`, the consistency gate, pages/skills/bundle/App/excerpt checks |
| `bun run validate:build` | **pass**: route JS 526.6 / 530 KB, baseline 97.5 / 98, median route 241.9 / 245, total client JS 2,566.3 / 2,600, doc HTML 3.8 / 5 |
| `bun run test:mcp` (bun lane) | pass, recorded |
| `bun run mcp:conformance` | pass: every revision matches its baseline |
| Claude Code compat kit (`--call`) | pass: stdio and http, all five variants connected, 9 tools, called |
| MCP parity | pass (in `validate`, with its new non-empty controls) |
| `mcp:bench`, `patterns:bench` | pass (§7) |
| Browser (`test:browser`) | 15 of 15 pass. One re-run of two specs had one failure that did not reproduce on the next run (first route compile under load); that run was recorded and then replaced by the passing one. All 13 declared browser checks are now passed observations in the ledger |
| Ledger | 307 vitest passed, 1 vitest not-run, 2 bun passed, 13 playwright passed, 3 live (deployment results). Invariants: 19 verified, 195 partial, 97 unverified, 0 failing |

Not run: RAG re-ingest (no database), live MCP, CDN, an MCP Apps host rendering the View.

## 9. Limits

- The MCP App View's rendering is verified by build and type check only; no MCP Apps host ran it this slice.
- Workflows have no derived link back (no canonical reference exists); see §3.
- The Playwright lane needs a running app and is not part of `validate`; its observations go stale on their own.
- bun's `test.failing` limit (§1).
- Not run: RAG re-ingest and corpus map, CDN, live MCP, production telemetry (release checklist rows), a
  provider-backed semantic run.
