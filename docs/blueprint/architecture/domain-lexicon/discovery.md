# Discovery — the lexicon in pattern search and the planner (LE-3)

LE-3 (#100) made pattern search (`pattern-library/search.ts`) and the planner's discovery
(`pattern-library/planner.ts`) read the resolver ([resolver.md](./resolver.md)) instead of the Slice 4.1
phrase groups. There is still one scorer: the stdio MCP, the hosted MCP and Vely's
`search_pattern_library` all call it, and no second retrieval path exists. Canonical-id lookup,
assembly, the graph and the selection rules are unchanged.

## What widens a request

`lexicalExpansion(request, patterns)` runs `resolveTerms` once per request over an index compiled once
per registry, then reads each span:

| Span | Widening |
|---|---|
| `exact` or `resolved`, not negated | the English stand-in labels (preferred, equivalent, hidden) of the lexicon **entry** holding the matched label: an entry is one sense, so `signup` widens to `registration`, never to `login` in the same record's sign-in entry |
| `contextual` (broader, narrower, related, technology), not negated | every English label of the entry, at half the weight of a stand-in (`CONTEXTUAL_SHARE`) |
| `ambiguous` or negated | nothing |
| none (`unmatched`) or the request refused | nothing; the literal words are scored as before |

A span written in a script the scorer's ASCII tokenizer cannot read (German umlauts, Cyrillic) is
blanked from the literal text and stands in the request as one concept of its own, weighted like any
word absent from the registry. This is how `ограничение скорости` finds `rate-limiting` and `Übersetzung`
finds `translated-messages`, where both found nothing before (defect D1, for words the lexicon knows).

Words the lexicon does not list are translated one by one through `pattern-library/word-translations.json` (#527).
That table is not vocabulary: it names English search terms, not concepts, so it ranks hits and never completes
a name or capability. Measured in `pattern-library/bench/language-discovery.md`. A word nothing translates still
finds nothing, and it weighs against an adoption.

Record titles and capability phrases are not added as alternatives: measured, `signup → auth form`
let a request about bots on a sign-up form adopt the auth forms (fresh-2 G24).

## What a lexicon match may and may not do

- It changes which records are found and how a hit explains itself: `Scored.viaSynonym` carries the
  word said, the record phrase matched, the concept (`kind:id`) and the label's kind and language;
  planner candidates keep `synonyms` ("said → matched"), and Vely's rows add `match.lexicon` when one
  applied.
- Only a stand-in label may complete a name or a declared capability in the planner (`phraseFit`); a
  contextual label never does.
- It counts toward the `overlap` evidence (`ownCoverage`, `structuredCoverage`) only when the alternative
  IS one of the record's own phrases: `registration` does not make `client registration` the record's
  naming of a sign-up request, and a related term never counts.
- Selection rules, ambiguity and the recovery candidates are Slice 4.1's, unchanged.

## Measured (cloud container, 2026-12-11, registry `4198b1bc6d767c15`, 189 records)

Against `main` at `6ffff80`.

**Exposed sets.** `patterns:bench` (20 scenarios) and `patterns:bench --scenarios composition-fresh-2.json`
print identical metrics: composition precision, recall and capability selection 100; fresh-2 selection
precision 100, recall 26.5, abstention 73.5, unresolvable 7/7, discovery Recall@1/@5/@10 76.5/88.2/91.2.
`mcp:bench`: dev and holdout2 Acc@1, Recall@3 and MRR unchanged; holdout Acc@1 88 and Recall@3 88
unchanged, MRR 0.912 → 0.910 (h09 rank 7 → 8 and h10 6 → 8, both already outside the top 3). One
grading change: holdout2 g14 ("where do signups drop off", a miss before and after) now has
`mcp-authorization` on top as `partial`, through the LE-1 label `registration` meeting its
`client registration` capability; it is not selected.

**Fresh blind holdout** (`lexicon-holdout.json`, 60 requests, scored for the first time; rows in
`pattern-library/bench/lexicon-holdout-le3.json`, `bun run patterns:lexicon-holdout`). Main → LE-3:

| Stratum | Acc@1 | Recall@3 | No candidates | Selected | Wrong selections |
|---|---|---|---|---|---|
| all (60) | 52.8 → 54.7 | 49.9 → 51.8 | 14 → 12 | 14 → 14 | 5 → 5 |
| English paraphrase (18) | 61.1 → 61.1 | 69.4 → 69.4 | 0 → 0 | 4 → 2 | 0 → 0 |
| compact (8) | 75 → 75 | 68.8 → 68.8 | 2 → 2 | 3 → 4 | 0 → 0 |
| German (10) | 20 → 20 | 15 → 15 | 5 → 5 | 0 → 0 | 0 → 0 |
| Russian (10) | 20 → 30 | 20 → 30 | 7 → 5 | 3 → 4 | 1 → 1 |
| ambiguous (7) | 100 → 100 | 70.5 → 70.5 | 0 → 0 | 4 → 4 | 4 → 4 |
| unknown (7) | — | — | 0 → 0 | 0 → 0 | 0 → 0 (7/7 abstain) |

- **Gained:** `2fa` now selects `step-up-verification` (was ambiguous); a Russian translation request
  selects `translated-messages` (was unmatched); two Russian requests gain candidates.
- **Lost (corrections, not defects):** two English requests that `main` adopted now return
  `insufficient` with the right record first: one through `face id`, which LE-1 files as narrower than
  passkeys (a product, not the concept), one through `s3` and `bucket`, a technology and a related
  label of object storage. Under the doctrine a
  narrower or technology word finds a record but never adopts it.
- **Pre-existing, unchanged:** four single-word ambiguous requests (`cache`, `mcp server`, `tracing`,
  `translations`) are adopted by a literal name or capability match, and one Russian request about API
  rate limits adopts `rest-api-conventions` through its Latin `API`. Evaluation §2's hard gate (0
  ambiguous or unknown adoptions) therefore fails on `main` and LE-3 alike; it is literal selection
  policy, which LE-3 was asked to keep.
- **Limits:** German stays at 20 (the lexicon holds 4 German labels); the evaluator shares the authors'
  model family; the request texts of `lh01`–`lh06` were seen once by the LE-3 author before scoring
  (a file header), as `lh01`/`lh02` were by LE-1's. The holdout is exposed from now on.

**Cost.** Resolution adds one lexicon compile per registry per process (cold first search 21 → 40 ms)
and nothing measurable warm: 2,720 searches over the bench queries, median 0.636 → 0.607 ms, p95 1.81 →
1.60 ms. Composition latency medians 5.7 / 8.8 ms → 3.5 / 4.0 ms (noise-level, same machine). The
offline MCP bundle grows 738,916 → 749,216 bytes (the resolver). No client JavaScript, endpoint,
database or model call is added.
