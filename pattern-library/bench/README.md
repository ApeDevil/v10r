# Benchmark sets and results

What each file in this directory is, and — for every evaluation set — whether it may still be
used as independent evidence. A set whose expectations were inspected while the implementation
changed is **exposed**: it stays useful for diagnosis and regression, and is never again reported
as independent. The rule and the procedure: `docs/blueprint/architecture/pattern-ontology-engineering/slice-4-1.md`.

## Search relevance (`bun run mcp:bench`)

| File | Status |
|---|---|
| `dev-queries.json` | Author-labelled, tuned against. Regression only. |
| `holdout-queries.json` | Labelled blind before the ranking work; since inspected. Regression only. |
| `holdout2-queries.json` | Labelled blind after the ranking work. Regression only. |
| `workflows.json` | Scripted agent workflows (an oracle that knows the answer): interface token cost, not choice quality. |
| `baseline.json`, `results.json` | Retrieval bench baseline and the latest run. |

## Everyday requests

| File | Status |
|---|---|
| `everyday-requests.json` | 54 requests in a visitor's plain words, written before `../everyday-requests.json` and then tuned against. Regression only: `../everyday-requests.test.ts` holds the result. |

The `topics` of `../everyday-requests.json` (menu, search, layout, …) were chosen after reading which
ambiguous requests of the sets on this page the first version adopted wrongly, so those sets measure
them no longer independently. Since the `one-time-payment` record exists (December 2026), the "no
record covers payments" labels in the language and ambiguity sets are out of date for a single
payment; they still hold for subscriptions. `dev-queries.json` was relabelled, the frozen sets were not.

## Plan composition (`bun run patterns:bench`)

| File | Status |
|---|---|
| `composition-scenarios.json` | Design scenarios and the Slice 3 holdouts (H5 exposed since Slice 4). Tuned against. |
| `composition-baseline*.json`, `composition-results*.json` | Earlier runs and their rescoring. |
| `composition-fresh.json` | Slice 4 blind set, frozen in `16d360d`, scored once in Slice 4 (`composition-fresh-results.json`). **Exposed since Slice 4.1**: its failures were diagnosed request by request. Diagnosis and regression only. |
| `composition-fresh-2.json` | Slice 4.1 blind set (40 scenarios, per-request `roots`), written by an evaluator that saw no planner, search, synonym, scenario or fixture file; frozen in `83839b4` before any run; scored once against the implementation frozen in `4819243`. Not to be edited to fit results. |
| `composition-fresh-2-lexical.json` | That score: the deterministic single call, lexical discovery only. |
| `composition-fresh-2-semantic-minilm.json` | Semantic rankings for its requests from a local all-MiniLM-L6-v2 proxy (not a production embedding). |
| `composition-fresh-2-hybrid.json` | The single call with those rankings as a semantic discovery lane. |
| `composition-fresh-2-agent.json` | The agent-assisted run (`scripts/patterns/agent-eval.ts`): reported apart, never combined with the single call. |

## Domain Lexicon (LE-1 onwards)

| File | Status |
|---|---|
| `lexicon-holdout.json` | Fresh blind holdout for the Domain Lexicon (60 requests: English paraphrase, compact forms, German, Russian, ambiguous, unknown), written by an evaluator that saw only the public pattern pages and record titles; frozen before any lexicon vocabulary, SHA-256 `affc000c…fe18d` pinned by `lexicon-holdout.test.ts`. Vocabulary authors never read it. First scored at the end of LE-3 (2026-12-11, rows in `lexicon-holdout-le3.json`, `bun run patterns:lexicon-holdout`); exposed since. Design: `docs/blueprint/architecture/domain-lexicon/evaluation.md` §2. |
| `lexicon-holdout-le3.json` | The holdout's first scoring, after LE-3 (#100): per stratum and per request (top record, first correct rank, selection, resolver status), without request texts. Main-vs-LE-3 comparison: `docs/blueprint/architecture/domain-lexicon/discovery.md`. |
| `lexicon-holdout-le6.json` | The holdout's second scoring, after LE-6 (#106) added the `domain-lexicon` record: same shape as the LE-3 file. Comparison: `docs/blueprint/architecture/domain-lexicon/pattern.md`. |

## Agent context (#407)

| File | Status |
|---|---|
| `agent-context/tasks.json` | Four representative change requests with graders. The excerpt script was tuned on them. Regression only. |
| `agent-context/holdout.json` | Six change requests written blind, frozen after the excerpt script. Scored on 2026-12-24, **exposed** since. |
| `agent-context/results.json` | The 48 recorded runs. Method, findings and decision: `agent-context/README.md`. |

## Fixed context overhead (#526)

| File | Status |
|---|---|
| `context-overhead/copies.json` | Generated copies and old records hidden in one arm, frozen before the runs. |
| `context-overhead/results.json` | The 35 recorded runs on the #407 tasks, sizes and grades only. Method, findings and decision: `context-overhead/README.md`. |

## Local comprehension (#424)

| File | Status |
|---|---|
| `local-comprehension/trial.json` | Three reading questions and two change requests about the starting design. Written by the author of the refactor before it, **exposed** since 2026-12-24. |
| `local-comprehension/results.json` | The 36 recorded runs. Method, findings and decision: `local-comprehension/README.md`. |

## Discovery by intent (#434)

| File | Status |
|---|---|
| `intent-holdout.json` | 104 requests: 48 everyday descriptions, 16 synonyms, 20 ambiguous, 20 that nothing covers. Written from record cards alone, committed before the change. **Exposed**: its misses led to corrections. |
| `intent-holdout2.json` | 144 requests on other records (60, 24, 30, 30), written the same way by another evaluator after those corrections. Scored once, **exposed** since. |
| `intent-results.json` | Every row of both sets before and after, and what AI agents picked. |

Method, results and limits: `intent-discovery.md`. Run: `bun run patterns:intent-bench --misses`.

## Discovery in German and Russian (#527)

| File | What it is |
|---|---|
| `language-dev.json` | 104 German and Russian requests the word tables were tuned on. |
| `language-holdout.json` | 192 requests, the same 40 records and 24 other topics in German, Russian and English. Committed before tuning, **exposed** since. |
| `language-results.json` | Every row on the base, on the blind first run and as shipped. |

Method, results and limits: `language-discovery.md`. Run: `bun run patterns:intent-bench --sets languageDev,languages --misses`.

## Unclear requests (#528)

| File | Status |
|---|---|
| `ambiguity-dev.json` | 58 unclear requests written by the author of the change with the code in view. Regression only. |
| `ambiguity-holdout.json` | 294 requests: 150 unclear (90 of them new wordings of the #434 topics), 108 clear, 36 that nothing covers, in English, German and Russian. Written from the cards alone, **exposed** since its first run. |
| `ambiguity-holdout2.json` | 280 requests by another evaluator (160, 100, 20), mostly English and worded to tempt a wrong pick. **Exposed** since its first run. |
| `ambiguity-results.json` | Every row of both on the base, on the blind first run and as shipped. |

Method, results and limits: `ambiguity.md`. Run: `bun run patterns:intent-bench --sets ambiguity,ambiguity2 --misses`.

## Answer size (#435)

| File | Status |
|---|---|
| `mcp-payload-calls.json` | Recorded MCP calls of four adoption workers on `16c9dab`. Size comparison only, not a relevance set. |

Method, results and limits: `mcp-payload.md`. Run: `bun run mcp:payload --base <checkout>`.

## State architectures (#443)

| File | Status |
|---|---|
| `state-architectures/results.json` | Time, memory, rendering and every order of events for three ways to hold an edited document. Written by the probe. |
| `state-architectures/adoption/trials.json` | Six adoption runs with their hidden check. The need is **exposed** since 2026-12-25. |

Method, findings and decision: `state-architectures/README.md`.

## Application delivery (#537)

| File | Status |
|---|---|
| `application-delivery/requirements`, `evaluator` | Two applications with 53 hidden checks, frozen by `application-delivery.test.ts` before any counted run. **Exposed** since #538 and #539 ran on 2026-12-25. |
| `application-delivery/pilots.json` | Five pilot builds that tested the checks. Never counted. |

Protocol, calibration and limits: `application-delivery/README.md`.

| File | Status |
|---|---|
| `application-delivery-asset-list/operator/runs.json` | The 18 counted runs of the small application (#538). The checks of `asset-list` count as **exposed** since 2026-12-25. |
| `application-delivery-asset-list/applications.json` | The first attempt of every run. |
| `application-delivery-asset-workspace/operator/runs.json` | The 18 counted runs of the large application (#539). The checks of `asset-workspace` count as **exposed** since 2026-12-25. |
| `application-delivery-asset-workspace/repeats.json` | The second scoring, with one mistake of the checks corrected. |
| `application-delivery-asset-workspace/applications.json` | The first attempt of every run. |

Findings, failures and decision: `application-delivery-asset-list/README.md` and `application-delivery-asset-workspace/README.md`.

| File | Status |
|---|---|
| `application-outcomes/operator/runs.json` | 16 further runs of the large application with fitting cards printed in the brief (#540), checks corrected. |
| `application-outcomes/operator/runs-frozen-checks.json` | The same runs with the frozen checks. |
| `application-outcomes/applications.json` | The first attempt of every run. |

Outcome over all 52 runs and decision: `application-outcomes/README.md`.

## Application maintenance (#541)

| File | Status |
|---|---|
| `application-maintenance/changes`, `evaluator` | One held-out change for both applications with 12 added checks each, frozen by `application-maintenance.test.ts`. **Exposed** since 2026-12-25. |
| `application-maintenance/results/*/runs.json` | The 36 counted changes, one per application of #538 and #539. |
| `application-maintenance/results/*/applications.json` | Every file the workers changed. |
| `application-maintenance/results/*/resources.json` | Packages, bytes, latency and memory before and after. |

Method, findings, limits and decision: `application-maintenance/README.md`.

## Application comparisons (#542)

| File | Status |
|---|---|
| `application-comparisons/figures.json` | Aggregate figures of the 88 application runs above and of the small tasks below, worked out from the stored runs. |

The report over all of them, with counterexamples, limits and how to reproduce a comparison: `application-comparisons/README.md`.

## Implementation accuracy (#436)

| File | Status |
|---|---|
| `implementation-accuracy/tasks/*.json` | 14 change requests in small projects with hidden checks, written by independent authors and frozen before any run. **Exposed** since 2026-12-25. |
| `implementation-accuracy/results.json` | The 56 recorded runs, with and without the library. Method, findings and decision: `implementation-accuracy/README.md`. |

## Smallest sufficient context (#529)

| File | Status |
|---|---|
| `smallest-context/results.json` | The 108 new runs on the #436 tasks and the #407 held-out tasks, both already exposed. Method, findings and decision: `smallest-context/README.md`. |

A future implementation change that is scored against `composition-fresh-2.json` makes it exposed
too; independent evidence after that needs a new blind set.
