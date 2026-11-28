# Slice 4 — Graph correctness, a three-stage planner, and a fresh evaluation

Slice 4 corrects the graph semantics Slice 3 left open, splits plan generation into discovery,
selection and assembly, adds exact-id planning and target fitness, aligns hosted MCP, offline MCP
and Vely on one query layer, and attributes historical telemetry at read time. Authorized by
ApeDevil on 2026-11-28; branch `claude/cloud/pattern-ontology-engineering`, from `19d25b9`.
Per-scenario plans before and after: [slice-4-plans.md](./slice-4-plans.md).

**Outcome in one paragraph.** Every graph and planner contract in the authorization is implemented
and tested. On the 20 benchmark scenarios every metric reaches its target (precision and recall
100). **The fresh independent evaluation, written after the implementation froze, does not**:
exact-id plans are correct (2 of 2), expected ambiguities adopt nothing (2 of 2), but
natural-language selection chose the right record for 2 of 12 paraphrased requests, and two
requests adopted a wrong record. The dev and holdout numbers measure the design the planner was
built against; the fresh numbers measure how it generalizes, and they are the ones to trust. §9
gives the causes and the resolution; nothing was tuned after scoring.

## 1. Graph semantics (`pattern-library/pattern-graph.ts`)

| Rule | Before (Slice 3) | Now |
|---|---|---|
| Condition identity | keyed by the constituent id: two relationships to one target shared a decision | keyed by the declaration that states it: `<whole>/composes/<part>` (`compositionCondition`) or `<declarer>/needs/<need>` (`needCondition`); an inherited edge keeps its parent's id |
| Kept apart | state and selection were one flag | identity (condition id), origin (`origin`), state (`satisfied`/`unsatisfied`/open), selection (`selected`), obligation (the edge level) |
| Satisfied condition on an **optional** part | — | does not select it; the plan says "applies but not selected" |
| Satisfied condition on a **conditional** part | — | makes it required (`binding: condition`) |
| Independent conditions on one target | collapsed | each stays its own decision (`Proposal[]` per open constituent) |
| Conditions along a path / across paths | flattened | conjunction along a path, alternatives across paths (`ResolvedNeed.conditionIds: string[][]`) |
| Need-declaration conditions | not addressable | resolvable by the caller with their own id |
| Conditional pin | could print as a pin | stays conditional (`pinned to X only when …`); never promoted |
| Unknown conditions | dropped | listed under "Unresolved conditions" |
| `references` | a referenced id suppressed an inherited edge to it | references never suppress inheritance; only a record's own adoption edges override |
| Existing / excluded records | expanded | reached, not expanded; excluded-but-required is a reported conflict |

**Specialization correctness** (`schema.ts` `overrideConflicts`): a specialization's own edge to a
target its generalization adopts must bind at least as strongly (builds_on = required >
conditional > optional), and at the conditional level keep the same `when`. Validation fails
otherwise. All four specializations were reviewed on code (`specialization.test.ts`):

| Specialization | Generalization | Finding |
|---|---|---|
| `agentic-parametric-modeling` | was `asset-production-pipeline` | **Contradiction**: the child does not derive keys or write provenance (`modeling/run.ts` calls `proceduralEngine.produce`; `deriveAsset` and PROV-DM live only in `run-job.ts`). Resolved by extracting **`asset-production-engine`** (6 engine invariants, the engine code); the pipeline composes it required, the child specializes it. The pipeline is now an alternative to the child, not its generalization |
| `url-search-state` | `state-management` | sound: URL params are shared page state behind one typed spec |
| `resource-anchor-integrity` | `source-of-truth-gate` | sound: one owner per fragment and path, a gate checks every copy |
| `asset-rights-manifest` | `source-of-truth-gate` | sound: one owned rights record per file, derived and gated |

Regression cases: `specialization.test.ts` (exactly these four; the engine extraction keeps every
invariant the pipeline had; the gates keep their non-empty controls).

**stale-while-revalidate**, reconsidered on code, not on the benchmark: both foundations are
confirmed (`hierarchical-cache`, `critical-path-deferred-tail`), and a missing constituent was
found — `swr.ts` imports `claimRefresh` and `coalesce`, so it now composes `singleflight`
**conditionally** ("when concurrent readers or several instances can revalidate the same stale
key"). The S4 golden answer was corrected with its previous value kept (`before`); H5's
expectations were inspected during Slice 4, so H5 is now an **exposed** holdout, reported apart.

## 2. Planner architecture (`pattern-library/planner.ts`)

```
request ──► discover ──► select ──► assemble ──► render (query.ts)
            evidence     one record   shared graph   compact / full
            per class    or explicit   adopt(), no    within budget
                         ambiguity     traversal of
                                       its own
```

- **Discovery** `discover(registry, request)` returns candidates with an evidence class: `name`,
  `capability`, `keyword`, `text`, each `complete` (the whole phrase is in the request) or partial.
  A declared capability is told apart from a keyword.
- **Selection** `select(registry, request)` returns `selected`, `ambiguous` or `unmatched`. An exact
  id or title wins outright; otherwise the strongest evidence class wins, and rivals of the same
  class within 0.75 of the leader's score make the request **ambiguous** (candidates, reasons and a
  recovery call; nothing is adopted). A runner-up is never adopted. When the leader adopts another
  candidate of the same class, the part is chosen ("circuit breaker" → `resilience-policy`, not
  the routing record that composes it). Light records are eligible: every record is selectable by
  its title (`planner.test.ts`).
- **Assembly** `assemble(registry, request)` is deterministic: roots, conditions, selections,
  exclusions and the target go to the shared graph's `adopt()` — no second traversal, and it never
  reads the natural-language request.

### Query contract (`recommend_emulation_plan`)

| Argument | Meaning |
|---|---|
| `ids` | canonical ids, validated, deduplicated, sorted; unknown ids reported, never aliased; all unknown → `not_found` |
| `capabilities` | short requests, each selected separately; with `ids`, both sets of roots plan together and a capability that selects a named id merges into it ("requested (by id, "hosted mcp")") |
| `conditions` | `[{id, state}]` keyed by condition id; a key that is not a condition of the plan is reported and ignored |
| `select` / `exclude` | adopt an optional part / refuse one (a required one becomes a conflict, never silently dropped) |
| `target_infra`, `target_lacks`, `target_has` | what the target provides, lacks, or already implements |
| `detail` | `compact` (default) or `full` |

Output sections, always in this order: Requested · Steps (each with **Why:**) · Already satisfied
by the target · Conflicts · Blocked · Open decisions / Optional / Omitted / Excluded · Principles
(constrain the work; never steps) · Assumes (platform conventions) · Infrastructure (Required ·
Conditional · Optional · Implementation-specific) · Unresolved conditions · Reported.

**Provenance** per step: `requested`, `builds_on`, `part_of` with `binding` `required` /
`condition` / `selected`, and `proposed` (context only). An explicitly requested optional part is
adopted and keeps "also an optional part of …".

**Target fitness**: a need is `provided`, `lacking`, `unknown` or `pin-mismatch`. A lacking
mandatory need blocks its step and names every dependent; no target description means *unknown*,
never absent. An equivalent existing record (`target_has`) is satisfied, not built again.

**Kinds**: patterns are implemented, workflows performed ("Perform (a workflow …)"), principles
listed under Principles and never steps.

**Budget**: 32k characters (`PLAN_BUDGET_CHARS`). Past it the plan is rendered compact with a note
giving the full size; nothing decision-critical is withheld and no step is cut.

## 3. Exact-id selection — examples

```text
ids: ["mcp-authorization", "hosted-mcp"]        (same output for either order)
### 2. Implement: Rate limiting (`rate-limiting`) — light record
Why: `hosted-mcp` builds on it; `mcp-authorization` builds on it.      ← shared part once, both reasons

ids: ["hosted-mcp"], capabilities: ["background jobs"]
- `hosted-mcp` by id (pattern)
- "background jobs" → `job-scheduling` (pattern, deep): its declared capability "background jobs" matches …

ids: ["hosted-mcp", "no-such-record"]
- `no-such-record` — **unknown id**: no record has it (retired and renamed ids are not resolved; …)

ids: [<a retired id>]  →  not_found, with the valid ids and a search_patterns recovery — no alias
```

## 4. MCP and Vely alignment

- **One query layer.** `explore_patterns` moved into `pattern-library/query.ts` (`QUERY_TOOLS`,
  `REGISTRY_QUERIES`); offline (`mcp/server.bundle.js`) and hosted MCP serve the same nine tools.
  The MCP App wrapper (`src/lib/server/mcp/apps/pattern-explorer.ts`) now reuses the shared tool
  list and only attaches its View. `query-contract.ts` holds the shared contract types (breaks an
  import cycle).
- **`get_pattern`** shows typed relationships with inverses ("Part of" with its level, "Referenced
  by"); several cards beyond 36k characters are shown header-only with a "Withheld for size" note.
- **`trace_capability`** separates **Owns it** from **Relevant, does not own it**.
- **Vely** (`search-pattern-library.ts`) uses `discover`: rows carry `kind`, `specializes`,
  `references` and the match evidence, so the chatbot and MCP agree on what matched and why.
- **Agent Skills** teach Discover → Select → Assemble (`agent-skills.ts`, `QUERY_WORKFLOW`).
- **Parity**: `sdk-interop.test.ts` (official SDK client over stdio and Streamable HTTP),
  `surfaces.test.ts`, `pattern-explorer.test.ts` and `tools.test.ts` assert the same nine tools
  and outputs on both transports. No new tool was added beyond moving `explore_patterns`.

## 5. Telemetry lineage (analytics only)

`mcp.call_log` rows are unchanged. `pattern-library/reconciliation/lineage.ts` reads a subject at
query time from `manifest.json`: rename → the new id; merge → one record; **split → ambiguous,
never divided**; **retire → the old identity kept, the absorbing record named as context, not
adoption**. `getPatternUsage(since, releasedAt)` uses it. No tool, planner or registry reader
imports it, and the registry holds current ids only (`lineage.test.ts`). The pipeline's narrowing
to compose the new engine is not a split: the pipeline still adopts the engine. Row counts are
**unknown** until the read-only inventory runs ([release-checklist.md](./release-checklist.md)).

## 6. Results: dev and exposed holdout (revised expectations, 20 scenarios)

| Metric | Target | Slice 3 | **Slice 4 dev** (10) | **holdout** (9) | **exposed** (H5) |
|---|---|---|---|---|---|
| precision | ≥ 90 | 63 | **100** | **100** | 100 |
| recall | 100 | 77.3 | **100** | **100** | 100 |
| unnecessary / missing steps | — | 20 / 10 | 0 / 0 | 0 / 0 | 0 / 0 |
| required infrastructure recall | 100 | — | 100 | 100 | n/a |
| spurious required needs | 0 | 4 | 0 | 0 | 0 |
| need level accuracy | — | 71.4 | 100 | 100 | 100 |
| optional coverage | 100 | 100 | 100 | n/a | n/a |
| pin preservation | 100 | 0 | 100 | n/a | n/a |
| capability selection (requirement level) | — | — | 100 | 100 | 100 |
| largest plan, ≈ tokens | budget 8k | — | 998 | 879 | 1059 |

Original (pre-correction) expectations, 18 scenarios: precision 61.4 → 97.1, recall 73 → 91.9;
the three remaining misses are exactly the recorded golden corrections (S3 relational-db level,
S4's two engine-owned records, S8's split).

**Why these numbers are not evidence of generalization.** The holdout capabilities were printed
during selection design (a discovery probe over H1–H10, including H2's ranking), and H5's
expectations were read during the stale-while-revalidate review. The holdouts are therefore no
longer independent of the selection rules. This is why §9 exists.

## 7. Tokens and latency

| Measure | Slice 3 | Slice 4 |
|---|---|---|
| `recommend_emulation_plan` mean ≈ tokens (`mcp:bench`) | 2212 | **756** (−66%) |
| w7 "plan two capabilities" workflow ≈ tokens | 1723 | 729 |
| plan wall time (composition bench, in process) | — | median 1.1 ms, max 27 ms (cold first call) |
| `recommend_emulation_plan` p95 (`mcp:bench`) | 0.7 ms | 2.5 ms |
| `tools/list` ≈ tokens | 2450 | 3156 (+29%: `explore_patterns` joins the shared list; the richer plan schema) |
| retrieval Acc@1 / Recall@3 / MRR, dev and holdout | 100/100/1 · 88/88/0.906 | unchanged |

## 8. D-07: capability vocabulary — recommendation

**Keep capabilities free text; do not introduce a controlled vocabulary.** Evidence:
- On the 20 benchmark scenarios, selection is 100% without one, so no inconsistency *between
  records* is limiting.
- On the fresh set (§9), every natural-language miss is a gap between the **user's words** and the
  records' words ("Face ID" vs passkeys, "home screen" vs web app manifest, "wipe data older than
  N days" vs data retention, "each step of the signup flow" vs funnels). A controlled vocabulary
  standardizes the records' words; it does not reach the user's, so it would not have fixed one of
  these misses.
- The one vocabulary defect found is a collision: `analytics-rollups` declares "data retention",
  the capability `data-retention` owns. That is a lint (one declared capability, one owner), not a
  vocabulary.

Recommended instead (Slice 5 candidate, needs authorization): measure discovery recall on
paraphrase with a new blind set; candidates are user-phrased keywords grounded in each record's
docs, and the existing embedding retrieval as a discovery lane where a database is available.

## 9. Fresh independent evaluation

**Procedure.** After the implementation froze at `4b6964e`, a separate agent wrote 12 scenarios
(`pattern-library/bench/composition-fresh.json`) from `registry.json`, the generated pages and the
cited code only; it was forbidden to read the planner, query layer, search, graph, benchmark,
scenarios, results or tests, and ran nothing. The file was committed (`16d360d`) **before** it was
scored, then scored once (`bun run patterns:bench --scenarios …`, results in
`composition-fresh-results.json`). Neither the file nor the implementation was changed after
scoring.

| Metric | Target | **Fresh** (12) |
|---|---|---|
| precision | ≥ 90 | **61.5** ❌ |
| recall | 100 | **36.4** ❌ |
| required infrastructure recall | 100 | 36.4 ❌ |
| spurious required needs | 0 | 1 ❌ (`container-host`, from a wrong selection in F7) |
| optional coverage | 100 | 100 |
| capability selection (10 non-ambiguous requests) | — | **16.7** |
| expected ambiguity: nothing adopted (F9, F10) | — | 2 / 2 — see below |
| exact-id scenarios (F11, F12) | — | **3/3, 3/3** |
| fact need recall (registry facts for the golden steps) | — | 100 |

Per scenario: F3 ✅ (rate limiting) · F8 1/2 (pageview collector found, funnels not) · F11, F12 ✅
(ids) · F1, F2, F5, F6 0 (unmatched) · F4 0 + wrong record (`provenance-record`) · F7 0 + wrong
record (`external-service-runtime`) · F9, F10 nothing adopted.

**Causes, from the plans (not guessed):**
1. **Vocabulary gap in discovery** (F1, F6, F7, F8b, F9): the request shares no strong term with the
   right record. `search_patterns` (BM25) ranks the same wrong records first on these requests, so
   it is a discovery limit shared by every lexical surface, not a selection-rule bug.
2. **Conservative selection refuses a correct top candidate** (F2 `toasts`, F5 `file-uploads`,
   F10 `honeypot`): discovery ranked the right record first, but its evidence was a partial
   description overlap, which selection treats as *unmatched* by design (it would rather adopt
   nothing than a wrong record). The plan names it as "closest weak overlap", so an agent can
   recover with `ids` — the taught workflow — but a single call does not.
3. **Description-only evidence selected a wrong record** (F4, F7): when no rival scored within the
   ambiguity ratio, a partial description match was adopted alone. This is the precision failure
   and the more serious one: it adds wrong steps (and F7's spurious `container-host`).
4. **Ambiguity is detected only as "unmatched"** (F9, F10): nothing was adopted — the correct
   outcome — but F9 names no candidate and F10 names only `honeypot`. The metric credits "nothing
   adopted"; the plan does not meet the stronger bar of naming the candidates.

**Resolution (proposed, not applied).** Tuning the planner against this set and re-reporting it
as independent is forbidden, so the frozen result stands. The justified changes are: (a) a
description-only match never selects on its own — it returns candidates (removes cause 3, at no
recall cost on the fresh set); (b) a discovery lane for paraphrase (§8); (c) "unmatched" lists the
top candidates as an ambiguity when several weak ones exist. Each needs a **new** blind set to
evaluate; this one is now exposed.

**Record relationships the reviewer questions** (not changed; verify before editing):
`funnels` reads only data `pageview-collector` produces but declares no relationship to it;
`desk-explorer` and `desk-spreadsheet-panel` call `getPanelMenus` without declaring
`desk-panel-menus`; `pageview-collector` uses `deferAfterResponse`, `createLimiter` and consent
tiers without declaring `critical-path-deferred-tail`, `rate-limiting` or `consent-gated-sessions`;
the `data-retention` capability collision (§8). The reviewer agreed `singleflight` is not required
for a single-process emulation.

**One change after scoring, unrelated to the fresh set.** The final `validate` run found, through
the stdio server's test, that a need's "from" list named every record carrying it at *any* level, so
an open optional part (`graph-rag`) read as a source of `layered-rag`'s required needs. Attribution
now lists only the records that carry the need at its stated level (`query.ts` `needText`). It
changes no step, need or level, so no score moves; the fresh result file keeps the plans as scored.

## 10. Tests added or changed

`pattern-graph.test.ts` (36: selection, independent conditions, alternatives vs conjunctions, need
conditions, reference fixtures, compatible overrides) · `relationships.test.ts` (override
negatives) · `specialization.test.ts` · `planner.test.ts` (21 contract and adversarial cases) ·
`reconciliation/lineage.test.ts` (7) · `telemetry/queries.pglite.test.ts` (lineage) ·
`tools.test.ts`, `search.test.ts`, `sdk-interop.test.ts`, `surfaces.test.ts`,
`pattern-explorer.test.ts`, `next-actions.gate.test.ts` updated.

## 11. Regenerated surfaces

`patterns:build` (pages, new `docs/pattern-library/asset-production-engine.md`), `skills:build`,
`mcp:bundle:build`, `mcp:apps:build`, `mcp:excerpts:build`. RAG ingest not run (cloud: no
database); the new and changed pages are release-checklist rows 2 and 13.

## 12. Remaining issues and limits

- Natural-language selection does not generalize (§9). This is the main open issue.
- The four questioned relationships in §9 are unverified.
- Telemetry row counts, RAG reconciliation and CDN checks: unknown until the post-ship inventory.
- `getPatternUsage` needs `releasedAt` set at ship time.
- `tools/list` grew 29%.
- Vercel `maxDuration` notes (Hobby → Pro) are unrelated and untouched.

## 13. Validation (final tree, cloud, 2026-11-28)

| Check | Result |
|---|---|
| `bun run validate` | **pass**: svelte-check 0 errors; biome clean (2 warnings, 1 info, pre-existing); vitest 416 files / **5002 tests**; stdio `bun test` 25; bundle, apps, registry, pages, skills, excerpts, i18n, content, opacity checks OK |
| `bun run validate:build` | **pass**: production build, 5 perf ratchets within ceilings |
| `bun run mcp:conformance` (dev server) | **pass**: every revision matches its baseline |
| Claude Code compat kit (`check.sh`, list mode) | **pass**: Claude Code 2.1.332, stdio and http × 5 field sets, connected, 9 tools kept |
| `mcp:bench`, `patterns:bench` (revised, original, fresh) | recorded in `pattern-library/bench/` |

**Not run:** `db:ingest-docs` and every database or production step (no database, no authorization);
the compat kit's `--call` mode; ApeDevil's local `verify.sh`; a browser check of the explorer View
(its bundle is unchanged apart from the shared tool list). The fresh scenario file was reformatted
by biome after scoring (whitespace only; content verified identical).
