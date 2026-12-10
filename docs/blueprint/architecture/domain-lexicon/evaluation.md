# Evaluation — baseline and blind holdout design

## 1. Baseline (captured 2026-12-10)

Commit `72c2e51`, registry digest `9f4b9097e42da924`, 185 records, cloud container, Bun 1.4.5.
Commands: `bun run mcp:bench`, `bun run patterns:bench`,
`bun run patterns:bench --scenarios pattern-library/bench/composition-fresh-2.json`. All sets are
exposed (`pattern-library/bench/README.md`), so these numbers are regression floors, not independent
evidence.

**Search relevance (`mcp:bench`).**

| Set | Queries | Acc@1 | Recall@3 | MRR@10 | Missing abstained | Answerable graded weak |
|---|---|---|---|---|---|---|
| dev | 66 | 100 | 100 | 1.000 | 4/4 | 1/62 |
| holdout | 30 | 88 | 88 | 0.912 | 5/5 | 6/25 |
| holdout2 | 40 | 82.4 | 83.3 | 0.842 | 4/6 | 11/34 |

Stored `results.json` (171 records): holdout MRR 0.906, holdout2 0.838. holdout2 misses: g02, g08, g13,
g14, g17, g18 rank the wrong record first; g35 and g37 (no answer exists) return results instead of
abstaining.

**Plan composition (`patterns:bench`, 20 scenarios: design, holdout, exposed).** Precision, recall,
need recall, level accuracy and capability selection 100; 0 spurious needs; latency median 5.9 ms,
max 50.7 ms.

**Blind set of Slice 4.1 (`composition-fresh-2.json`, 40 scenarios, single call, lexical).**

| Metric | Now | After the Slice 4.1 corrections (`composition-fresh-2-regression-post-4.1-corrections.json`) |
|---|---|---|
| Discovery Recall@1 / @5 / @10 | 76.5 / 88.2 / 91.2 | 76.5 / 91.2 / 97.1 |
| Mean first rank | 4.2 | 3.7 |
| Selection precision / recall / abstention | 100 (9/9) / 26.5 / 73.5 | 100 (9/9) / 26.5 / 73.5 |
| Unresolvable requests handled | 7/7 | 7/7 |
| Plan precision / recall | 100 / 35.4 | 100 / 35.4 |
| Spurious required needs | 0 | 0 |

The drop in Recall@5 and @10 coincides with registry growth since the corrections; it is not diagnosed
request by request here (the set is regression-only since Slice 4.1). Selection is unchanged. LE-3 reports against the "Now" column.

## 2. Fresh blind holdout (design)

Purpose: measure the lexicon on requests its authors never saw.

**Independence.**
1. Written by an evaluator who reads only the public pattern pages and record titles, and none of
   `synonyms.json`, the lexicon, `search.ts`, `planner.ts`, `pattern-library/bench/`, this directory's
   inventory probes, or the issue texts of LE-1 to LE-6.
2. Frozen in its own commit **before** LE-1 adds any vocabulary; its SHA-256 is recorded in the LE-1
   report, and a test fails if the file changes afterwards.
3. Vocabulary authors never read it. It is scored once at the end of LE-3 and once at LE-6; after the
   first scoring it is exposed for diagnosis, as the bench README rule requires.

**Shape (60 requests, *provisional* `pattern-library/bench/lexicon-holdout.json`).**

| Stratum | Count | What it tests |
|---|---|---|
| English paraphrase | 18 | everyday or product wording for a registry concept |
| Compact forms, acronyms, misspellings | 8 | hidden labels (`signup`, `2fa`, `e-mail`) |
| German | 10 | multilingual discovery, umlauts and compounds |
| Russian | 10 | Cyrillic tokenization and inflected forms |
| Ambiguous terms | 7 | words that name several concepts; expected outcome `ambiguous` with the targets |
| Unknown / out of scope | 7 | no concept exists; expected outcome `unknown`, no adoption |

Each request carries the expected outcome and the expected target ids (or none), labelled by the
evaluator against the registry ids.

**Metrics and gates.**

| Metric | Gate |
|---|---|
| Outcome accuracy per stratum | reported, no target invented in advance |
| Unknown and ambiguous requests adopted | 0 (hard) |
| Discovery Recall@5, German and Russian strata | reported against the baseline, which is 0 for Russian (no tokens) |
| Existing sets (dev, holdout, holdout2, composition, fresh-2) | no regression below §1; dev stays 100; exact ids stay 100 |
| Selection precision on fresh-2 | stays 100 |
| Added resolution time | median under 1 ms per request on the bench machine, reported with the max |
| Offline MCP bundle and client JS | measured by `mcp:bundle:check` and the perf ratchet; no client JS outside LE-5 routes |
