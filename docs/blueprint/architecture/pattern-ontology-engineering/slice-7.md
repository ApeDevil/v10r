# Slice 7 — Semantic integrity and the authoring path

Authorized by ApeDevil on 2026-11-30 together with the Slice 6 acceptance (`7256e8a`). Built on
`claude/cloud/pattern-ontology-engineering`; stops at the Slice 7 checkpoint. No merge, deploy, live
infrastructure change, database write or paid agent evaluation happened. Slice 8 has not started.

The direction is kept: one registry, one relationship model, one graph and planner, one evidence derivation,
shared projections, no shims. Nothing below adds a second source: every new surface reads the registry, the
graph or the derivation, and every new declaration (workflow page references) is written once and derived both
ways. Semantic search stays deferred (ApeDevil, Slice 7).

Maturity after recording: **0 proven, 88 demonstrated, 82 implemented, 2 planned** (unchanged from Slice 6);
own invariants 19 verified, 195 partial, 97 unverified, 0 failing. No coverage or claim was added to hold a
grade.

## 1. Relationships: authored, inherited, effective

| Requirement | What changed | Where | Fixtures |
|---|---|---|---|
| Tell an authored edge from an inherited one | `PatternGraph.effectiveEdgesTo(id, type?)` beside `effectiveEdges`; every relationship entry in a perspective carries its origin (`authored`, `inherited from <generalization>`, `overridden`) | `pattern-graph.ts`, `explorer-perspectives.ts` (`RelationshipEntry`, `entryOf`) | 6 tests in `explorer-perspectives.test.ts`: inherited foundations and constituents, an override that strengthens, shared nested parts, an inherited-only dependency, reverse edges through a specialization |
| Composition and dependencies show the effective graph | composition lists inherited constituents labelled "inherited from …"; dependencies say "Built on, directly" with provenance; the MCP View and the explorer page render the same entries | explorer `+page.svelte`, MCP view `pattern-explorer.ts` | consistency gate: every effective edge of every record appears in its perspective |

The committed registry has **0 inherited effective edges** today (no specialization's generalization has
relationships the specialization does not restate), so the labels appear in fixtures and not yet on a real
record. That is the honest state, not a gap to fill.

## 2. Evidence decisions: derived once, serialized, never reconstructed

`deriveMaturity` now returns `evidence: EvidenceDecision[]`, one decision per declared evidence: `verifies`,
`partially-verifies`, `supports-claims`, `demonstrates`, `unscoped`, or the health state that kept it from counting
(`stale`, `not-run`, `failing`, `not-applicable`, …). Each carries what it verifies, what it only partly
verifies, the environments observed and not observed, and, for a showcase, the check it counts `via`. The
projection serializes the decisions as they are (**format 3**); the Slice 6 projection's reconstruction of
`applicable` from coverage and health is deleted. Every surface reads the decision and one wording
(`EVIDENCE_DECISION_TEXT`, `INVARIANT_STATUS_TEXT` in `evidence-text.ts`); `EVIDENCE_STATES` is removed.

**A showcase never verifies, and now counts only through a check that counts.** Slice 6 let a showcase count
through any applicable passing check. Eight showcases counted through the `browser-interop-lab` checks, which
declare no scope (no `covers`, no `claims`), so they showed nothing about the showcased route. They now read
"its check X passed but declares no scope, so it shows nothing about the route". No claims were added to win
them back (that would be the inflation Slice 5 ruled out); the eight records keep their maturity through other
evidence, which is why the totals did not move.

Labels reviewed: `partially verifies`, `supports claims only (… covers no invariant)`, `demonstrates (not
invariant verification)`, and the health states read as states, not as verdicts. Screens:
`explorer-evidence-demonstrates.png`, `explorer-evidence-unscoped-showcase.png`.

Fixtures: `derive-maturity.test.ts` "evidence decisions" (10) and "a showcase counts only through a check that
counts"; `pattern-explorer.test.ts` (the decision equals the projection; a showcase is never `verifies`);
consistency gate "evidence decisions" (the wording of every decision on every surface; no showcase verifies).

## 3. Projection integrity (`attach.ts`)

Under the right registry digest, a malformed body is refused instead of attached. Per record: invariant ids
correspond (own, then inherited through `graphOf(registry).generalizations`) with the right inherited flag;
statuses are recognized; `by` lists only declared evidence; evidence ids in order with their kinds; decisions
and results recognized; `counts` is a boolean; `verifies`/`partial` name only the record's invariants;
environments are lists; `via` matches the declared `verifiedBy`; health states recognized; summary counts are
recomputed. At most ten problems are listed, then "… and N more". Refused means `verificationRefused` and every
maturity reads `unassessed`, fail-closed as in Slice 6.

The check found a real defect at once: the attach fixture passed `() => []` as generalizations, so it never
exercised inherited invariants. Fixed to use the graph. Negative fixtures: 7 in `attach.test.ts` (a fixture
sentinel, six rules, the summary), 13 tests in all.

## 4. Workflow pages and the records they apply (approved, D-25)

A workflow **page** is not a registry record, and none was created. Each page declares the records it applies
once, in `src/lib/server/workflows/pattern-references.ts`, with the existing meanings (`builds_on`, `composes`
at a level with `when`, `references`) and a `why`. Both directions are derived from that one declaration: the
workflow page lists "Patterns this workflow applies"; the pattern page lists "Applied by workflows"; the explorer
dependencies perspective and the MCP `explore_patterns` result carry `appliedBy` (absolute links on the hosted
server). It is server-side because the catalog ships in every page's navigation bundle (baseline JS is at
97.5 / 98 KB).

Today: `ai-project-folder` and `excel-with-ai` reference `pim-sheet-transform`; `powerpoint-with-ai` declares
none (it applies no record, and says so). `workflowReferenceProblems` refuses unknown ids, principles as
targets, duplicates, a missing `why`, level/`when` errors, and a page without a declaration (or the reverse);
negative controls in `pattern-references.test.ts`; consistency gate "workflow associations" (4 tests). Not in
the offline MCP bundle (no page catalog there). Screens: `workflow-applies.png`, `pattern-applied-by.png`,
`explorer-dependencies-applied.png`.

## 5. Vocabulary and retired terms (D-28)

- `docs/naming.md` § "Retired terms the gate enforces" (27 rows) is now the authority; `naming.gate.test.ts`
  parses it (`parseRetiredTerms`) and throws on a missing section, header, count or malformed row. The old
  in-test list is gone; the doc used to claim the gate enforced its "Retired" column while the gate kept its
  own list.
- Exemptions cannot grow silently: each must name a file that still contains the term (stale ones fail), carry a
  reason, and the total is stated in the authority ("Exemptions outside this file: 4"). Two stale exemptions
  were removed (a notification term in `multi-client-core.md`, a prompt-tape term in `profiles.md`; both files
  had stopped using the retired word).
- One collision found and split: "workflow" meant both a page under `/workflows` and a registry record kind. Now
  **workflow page** and **workflow record**, plus "pattern references" and "applied by".
- The evidence decision vocabulary is added to the maturity row.

## 6. Enforcement inventory (D-12)

[enforcement-inventory.md](./enforcement-inventory.md) classifies every architectural claim the repository makes
(CLAUDE.md, AGENTS.md, the self-expressive facets, the pattern library, the POE rulings) into: 1 automated gate,
2 executable test, 3 partial evidence, 4 advisory, 5 judgment, 6 unenforced or contradicted. It maps each gate
to the invariants it actually verifies, measured from the registry.

Notable class-6 and class-3 findings, reported, not silently fixed: component-first has no gate (178 raw
`<button>` in `.svelte`, exceptions unaudited); "never hardcode a color" holds only for the viz layer (19 hex
literals outside `app.css`); "never name a prop `state`", README hubs and branch names hold today but nothing
checks them. The architecture gate enforces `multi-client-core#domains-framework-free` in fact but the record
cites it as a claim, so it verifies no invariant in the projection; declaring that coverage is an authoring
decision for the record's owner, deliberately not made here.

Implemented in this slice: the retired-term source (§5), the graph-walker sentinel, the `tools/list` budget gate
(§10), the projection checks (§3), workflow references (§4). Recommended, not implemented: a component-first
gate, a hex-color gate outside the viz layer, bench-freshness failure on a stale digest.

## 7. Gates with negative controls

| Gate | Negative control added | Vacuous pass now impossible because |
|---|---|---|
| `naming.gate.test.ts` | parser refuses a missing section/header/count/malformed row; a planted retired term is caught; a stale exemption fails | population sentinel: the parsed table must hold its stated rows |
| `pattern-graph.gate.test.ts` | a listed display reader that no longer reads relationships fails | scan sentinel: more than 500 live source files scanned |
| `surface-consistency.gate.test.ts` | workflow associations and evidence decisions | ids sentinel: more than 100 records compared |
| `attach.test.ts` | seven malformed bodies under the right digest | a fixture sentinel requires a fixture for every rule |
| `pattern-references.test.ts` | each refusal rule | the committed declarations must hold and cover every page; the fixtures must exist |
| `tools-list-budget.gate.test.ts` | — | counts the real `tools/list` of the hosted server (2,653 ≤ 2,695) |
| `authoring.test.ts` | each operation done wrong | the template and targets must exist |

The graph gate caught two walkers added in this slice (`attach.ts`, the overlap report) reading `specializes`
themselves; both now go through `graphOf().generalizations`.

## 8. Advisory overlap report (D-27)

`bun run patterns:overlap` (`pattern-library/overlap-report.ts`) lists candidates for a reviewer, never
failures: lexical, deterministic, each candidate naming its rule and the facts behind it. Nine rules; thresholds
in `OVERLAP_THRESHOLDS`. Snapshot: [overlap.md](/mnt/project-files/poe-slice-7/overlap.md).

| Rule | Candidates |
|---|---|
| capability collisions | 16 |
| near-duplicates (summary similarity ≥ 0.5) | 0 (closest pair `component-system` · `design-philosophy`, 0.23) |
| shared code paths | 68 |
| combined responsibilities | 22 |
| unexplained isolation | 18 |
| every other rule | 0 |

Nothing was merged, renamed or retired from it. There is no one-capability-one-owner rule; isolation and shared
code are allowed and often right.

## 9. Authoring lifecycle and diagnostics (D-30)

One home: `pattern-library/README.md` → **Authoring** (canonical sources, the refresh order, a 12-row
operation table: add a record, a prerequisite, a composition, a specialization, a reference, revise an
invariant, change evidence, rename, split, merge, retire, link a workflow page). CLAUDE.md has a routing row,
AGENTS.md a paragraph, and `.claude/skills/pattern-authoring/SKILL.md` is a thin pointer. `authoring.test.ts`
(8) runs each operation on a clone of the committed registry, right and wrong; nothing is repaired.

Diagnostics: a shape error names the record by position and id (`patterns[2] (id)`); an unknown target says
"did you mean 'x'?" (Levenshtein, at most two) or "fix the id, or add the record first"; `patterns:validate`
prints each failure on its own line, then the next steps and the authoring pointer.

## 10. Remediation by consequence (D-29)

The 251 findings and their classes are unchanged. Priority is now consequence first, then whether the claim may
be false now; the Slice 6 priority stays beside it in the register.

| Consequence | Findings (may be false now) |
|---|---|
| encryption key persistence | 4 |
| secret logging | 3 |
| authentication and authorization | 7 |
| per-user quotas | 8 (2) |
| tenant isolation | 2 |
| external tool approval | 19 (3) |
| security decisions on stale state | 0 |
| concurrent durable execution | 20 (2) |
| none of these | 188 |

P0 1 · P1 6 · P2 57 · P3 33 · P4 154. Two gaps the findings did not cover are now listed: **W2** the chat
orchestrator logs raw provider errors (a credential a provider echoes reaches the server log; release checklist
row 26 needs ApeDevil's ruling on severity) and **W3** the MCP authorization quota on `/api/mcp/3d`. Fixed is not
released: the P0 egress fix stays a release blocker until it is on `main`. No workstream was started.

## 11. Measurements

| Measure | Value |
|---|---|
| `tools/list` (≈ tokens) | **2,653** ≤ 2,695, now a gate |
| Performance ceilings | unchanged; baseline JS 97.6 / 98 KB is the closest (+0.1 from the workflow reference rendering) |
| Maturity | 2 planned · 82 implemented · 88 demonstrated · 0 proven |
| Invariants (own) | 19 verified · 195 partial · 97 unverified · 0 failing |

## 12. Validation (cloud session, final tree)

| Check | Result |
|---|---|
| `bun run validate` | **pass**: 430 test files, 5,869 tests; includes `patterns:evidence --check` (326 observations current), `patterns:remediation --check`, the consistency, naming, graph and budget gates, pages/skills/bundle/App/excerpt checks |
| `bun run validate:build` | **pass**, ceilings unchanged: route JS 526.6 / 530 KB, baseline 97.6 / 98, median route 241.9 / 245, total client JS 2,568.3 / 2,600, doc HTML 3.8 / 5 |
| `bun run test:mcp` (bun lane) | pass, recorded |
| Browser (`test:browser`) | 15 of 15 pass, recorded |
| `bun run mcp:conformance` | pass: every revision matches its baseline |
| Claude Code compat kit (`--call`) | pass: stdio and http, all five variants connected, 9 tools, called (a connectivity check, as in Slice 6; no paid evaluation was run) |
| `patterns:bench` | design and holdout precision, recall and need recall 100; 0 unnecessary or missing steps |
| `mcp:bench` | dev 100 / holdout 88 / holdout2 82.4 accuracy@1 (unchanged) |
| Ledger | maturity 2 planned, 82 implemented, 88 demonstrated, 0 proven; invariants 19 verified, 195 partial, 97 unverified, 0 failing |

The first validate run failed twice in the naming gate: this report named the two retired terms it removed.
The gate was right; the report now describes them without the words.

Not run: RAG re-ingest (no database), live MCP, CDN, an MCP Apps host rendering the View.

## 13. Limits

- MCP Apps host acceptance is a procedure ([mcp-apps-host-acceptance.md](./mcp-apps-host-acceptance.md)), not
  a result: a real host needs a deployment, which is not authorized. Build success is not host verification.
- The offline MCP has no `appliedBy` (no page catalog in its bundle).
- Inherited relationship labels show on fixtures only; the registry has no inherited effective edge yet.
- The overlap report is lexical; semantic similarity stays deferred.
- Not run: RAG re-ingest (no database), live MCP, CDN, production telemetry.
