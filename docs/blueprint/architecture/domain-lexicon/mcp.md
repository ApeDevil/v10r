# MCP — lexical evidence in the shared pattern tools (LE-4)

LE-4 (#101) made the Pattern MCP's answers show how the Domain Lexicon read a request. Both
transports (stdio `mcp/tools.ts`, hosted `/api/mcp/public` and `/api/mcp/private`) render the
same text from `pattern-library/query.ts`, so parity is by construction and
`src/lib/server/mcp/patterns/parity.test.ts` runs the new cases through both. Rendering lives in
`pattern-library/lexical-evidence.ts`; the reading is `lexicalResolution` in `search.ts`, over the
index the scorer already widens with ([discovery.md](./discovery.md)).

## What each tool shows

| Tool | Default answer | On request |
|---|---|---|
| `search_patterns` | a hit matched through the lexicon names the bridge in its match line, `signup → registration (hidden)`, with the label language when not English; one `Lexicon:` line for terms the lexicon did not widen as themselves | `terms: true` adds a `## Terms` section: request status, targets, context, and per span its offsets, normalized form, steps, outcome, flags and candidates with label, kind, language, origin and reference |
| `trace_capability` | the `Lexicon:` line under the heading; `**Through the lexicon:**` on a traced record that matched through a label | — |
| `recommend_emulation_plan` | the `Lexicon:` note on the requested line it belongs to; selection reasons quote the synonym as authored (`throttle → rate limit`, not stems) | — |
| `explore_patterns` | an unknown id written as free text (not id-shaped) that the lexicon resolves to one record names that record and puts `explore_patterns {"id": …}` first in the next actions; the answer is still `not_found` | — |
| `get_pattern` | unchanged: ids are exact, never resolved | — |

The `Lexicon:` line lists, per span, `negated, not widened`; `ambiguous (declared)` with its targets;
`context only (technology)` with the concepts it is context for. A request the resolver refuses (over
64 words fits in 512 characters) says `not read (over 64 words); only the literal words were scored`
instead of dropping the lexicon silently. Spans that widened as themselves add no line: the hit rows
already show them.

What a term may do is unchanged: selection, ambiguity, `insufficient` and the recovery candidates are
the planner's ([discovery.md](./discovery.md)); the text only shows the evidence.

## Bounds and untrusted input

- The compact line shows at most 6 spans and 3 targets per span; the `## Terms` section at most 12
  spans and 5 candidates per span. Both count what they leave out (`+N more`).
- Echoed text is a span of the caller's own bounded query (512 characters, already echoed in the
  answer's heading) or a lexicon or registry literal. Next-action arguments are registry ids.
- The resolver's context is the `category` filter only after it is checked against the registry;
  the resolver drops any context that is not a registry category.
- `terms` that is not a boolean is `invalid_args`.

## One tool or an argument

A separate `resolve_terms` tool was not added. `tools/list` sits at its 2,695 ≈token budget
(`tools-list-budget.gate.test.ts`); a tool definition costs ≈100 ≈tokens before it is called, and its
answer would be the `## Terms` section of `search_patterns`, which an agent calls anyway. The
argument cost 28 characters; the search description was tightened by the same amount.
`lexical-evidence.test.ts` asserts no such tool exists.

## Measured (cloud container, 2026-12-12, against `main` at `db42967`)

`mcp:bench`: relevance, plans and workflow token totals identical. `tools/list` 2,695 → 2,695
≈tokens (10,780 characters, at the budget). Mean answer ≈tokens: `search_patterns` 752 → 754,
`trace_capability` 1,422 → 1,425, `recommend_emulation_plan` 883 → 883.

Over the 196 bench and holdout requests (dev, holdout, holdout2, lexicon holdout), each sent to
search, trace and plan (588 answers): 73 answers change; total size grows 0.47 % (search), 0.37 %
(trace), 0.62 % (plan); the largest single growth is 211 characters. `terms: true` adds a mean of
151 characters (p95 339, max 433); a 512-character adversarial request of repeated ambiguous and
contextual terms answers in 2,986 characters. A search costs about 0.05 ms more (one extra
resolution). No model, database or network call is added.
