# Can a stranger adopt the Intelligence patterns?

Trials of 24 December 2026 for issue #430, with the method of [`../data-adoption`](../data-adoption/README.md). Library revision `3029358`. No product surface
reads this directory.

**Decision: yes for the six records tried, without SvelteKit, without the AI SDK and without a real model. The cards point to the wrong files and leave out
the rules an adopter needs.** Five fresh workers, given only a card and its links, each built a module that passes every hidden check. With a one-page
guide, five others read 212 KB of the library instead of 669 KB. Correctness did not change: it was complete in both rounds. The workers also
found faults in v10r and one in a guide (below). The other 22 records were assessed, not tried.

## All 28 records

`reconciliation.json` holds every record with its earlier review and the files its cited code pulls in without naming them. Before this issue none had an
independent trial: 16 read-throughs and 12 self-checks by the reviewer. 17 import 100 files or more that the card does not cite.

| Now | Records |
|---|---|
| Tried together, one need | `layered-rag`, `retrieval-endpoints` (chunker and ingest rules; not its HTTP routes) |
| Tried | `ai-tool-harness`, `deskbot-approval-gate`, `untrusted-content-boundary`, `provider-routing` |
| Assessed, runs with local stubs: next candidates | `mcp-client`, `agent-to-agent`, `generative-ui`, `agent-actions`, `ag-ui-endpoint`, `mcp-app-provider`, `portable-experience`, `webmcp`, `chatbot-session`, `chatbot-site-awareness`, `turn-trace`, `domain-lexicon`, `pim-sheet-transform`, `ai-eval-regression-suite`, `image-metadata-reader` |
| Assessed, needs a real Neo4j | `graph-rag` |
| Assessed, covered best through the records above | `ai-surfaces`, `ai-deskbot` |
| Assessed, small modules or a checklist | `agent-observability`, `ai-cost-monitoring`, `agent-harness-lens`, `toon-context-format` (no code) |

Chosen: retrieval and tool contracts (required by the issue), then the records with rules that fail silently: approval, strangers' text, fallback.
Uncited files behind the cards: 176 to 288 for three of the needs, 20 for `provider-routing`, one for `ai-tool-harness`, which shows what that count misses.

## Method

1. `needs.md`, `checks/` and the author's `examples/` were committed before the first trial. A blank project passes no check. No worker saw the examples.
2. `checks/model-stub.mjs` plays the provider: a local HTTP server that speaks Chat Completions, streamed or not, and can be wrong, slow, silent, limited or hostile.
   Embeddings are a small function that knows a few word groups and can be switched off.
3. **Card only**: one new worker per need, a blank project (Node 22, TypeScript 6), the local MCP package and a reader for the card's links. Every read was logged.
   Workers got `../data-adoption/worker-instructions.md` plus one line: write a stand-in for what the need says is given.
4. The reports, compared with the code, became `guides/`, committed before the retry.
5. **Card and guide**: five new workers, same needs. All ten modules passed the final checks in three runs each.

29 faults were planted in the examples, one at a time. The checks caught 28. The one that passed drops the test for a missing end of the stream: the checks
break the connection hard, which `fetch` reports by itself; a connection closed in an orderly way half-way through is not covered.

## Results

Card only → card and guide, one worker each. Lab values. Every reported gap: `trials.json`.

| Need | Checks passed | Worked on try | Library files opened | KB read | Seconds | Tokens (thousand) | Setup |
|---|---|---|---|---|---|---|---|
| `knowledge-base` | 15 → 15 of 15 | 2 → 1 | 23 → 8 | 198 → 46 | 306 → 255 | 194 → 132 | 2 packages, `create extension` |
| `tool-assistant` | 22 → 22 of 22 | 1 → 2 | 12 → 4 | 110 → 32 | 187 → 165 | 139 → 119 | none |
| `approval-gate` | 15 → 15 of 15 | 2 → 2 | 9 → 3 | 90 → 49 | 224 → 153 | 145 → 127 | 1 package |
| `mail-assistant` | 27 → 27 of 27 | 2 → 3 | 8 → 5 | 80 → 38 | 223 → 223 | 136 → 129 | 2 packages and types |
| `provider-fallback` | 23 → 23 of 23 | 1 → 1 | 7 → 3 | 191 → 47 | 193 → 153 | 143 → 123 | none |
| **Sum** | 102 → 102 of 102 | 8 → 9 | 59 → 23 | 669 → 212 | 1,133 → 949 | 757 → 630 | |

"KB read" counts cards, documents and code, not the guide (2 to 3 KB). "Worked on try" is the worker's own statement. The retry's blank project had lost two lines from its
`package.json`, so three of its workers had to reinstall the compiler after adding a package: their tries and seconds are too high.
About 75,000 tokens are loaded before a worker's first action (#407), so the totals hide much of the difference. With one worker per cell, only the drop in library reading, seen in
all five, is more than a direction.

## Faults found in v10r

Not changed here: they lie outside this directory.

| Where | Fault | Checked |
|---|---|---|
| `ai/chat-orchestrator.ts`, `coolProvider` | `Retry-After` is never read; the pause is always a minute. The card reads as if the header counted | Read |
| `retrieval/index.ts`, `retrieve` | A failed embedding ends the search before the word lane runs, although words alone could answer | Read |
| `retrieval/ingest/index.ts` | Everything after the 50th chunk of a document is dropped without a word | Read |
| `retrieval/tiers/contextual.ts` | `plainto_tsquery` needs every word of the question in one chunk, so a whole question seldom matches by words. The comment and `knowledge-base.md` call the rank BM25; it is `ts_rank_cd` | Read |
| `retrieval/markdown-split.ts` | A fence of four backticks is closed by three; a `#` line inside then starts a section | Run |
| `src/lib/utils/markdown.ts` | An unclosed `<textarea>` or `<script>` in an answer hides the rest of it; a removed image takes its alternative text along | Run |
| `ai/untrusted-content.ts` | Only tool results and their errors are bounded. An earlier answer or a tool argument that quotes a stranger is replayed outside the element | Read |

Paths without a start are below `src/lib/server/`. The link rule of `markdown.ts` was tried with nine hostile addresses; none left the site.

## Proposed card changes for #445

| Record | Change |
|---|---|
| `layered-rag` | Code: add `retrieval/markdown-split.ts`, `db/content-hash.ts`, `ai/catalog-citations.ts`. Notes: search fails when embedding fails; the word lane needs all words; an exact code needs its own weight; on HNSW a small owner needs `hnsw.iterative_scan`. Reword `single-tenant-filter`: one kernel, the condition stands in each lane |
| `retrieval-endpoints` | Code: add `db/content-hash.ts`. Notes: embed first, replace in one transaction; no hard chunk size; 50 chunks per document |
| `ai-tool-harness` | Code: `src/lib/types/ai-tools.ts` (the manifest) instead of `tools/_types.ts`, which only passes types on; add `tools/desk-execute.ts`. Correct the note "the manifest is not a single file". Notes: the order surface, input, approval, time limit, shorten; approval may be an awaited function |
| `deskbot-approval-gate` | Code: add `proposals/lifecycle.ts` and `db/ai/proposals.ts`. Notes: when all targets share one database, one transaction replaces steps, leases and fence; `durable-step-execution` then becomes conditional. Undo compares revisions, not texts |
| `untrusted-content-boundary` | `relational-db` only for stored proposals. Notes: packages `marked` and `sanitize-html`; without the AI SDK, wrap when the tool message is stored; the model's own replayed words can quote strangers; parse a link without a base first |
| `provider-routing` | Code: add `resilience/breaker.ts`. `avoid_when`: v10r does not read `Retry-After`. Say that sign-in and unknown errors do not move on, and name the time limits to choose. Light record: the sentences fit `summary`, `avoid_when` and code notes |

For all: name the few files that are the pattern. The deep records list rules well; what was missing each time was where the code is and what can be left out.

## Corrections made after seeing results

- `knowledge-base`: the stand-in embedding could not tell two sections about leave apart, so the first module failed a check by chance. "Sick" became a word
  group of its own; needs, module and example stayed as they were, and all were measured again.
- `mail-assistant`: the guide's link rule, taken from the author's example, let `https:evil.example` through, which leaves the site from a page served over `http`. The second worker
  noticed. Rule and example are corrected, a check was added and all modules measured again; both workers' modules had it right.
- Before the first trial, one tool check passed on a blank project and one planted fault of the renderer went unseen; both checks were tightened.
- After the retry each guide got a last section. Those sections and the corrected link rule were not tried by a worker.

## Limits

One need and one worker per cell, all the same kind of AI agent as the author, in sessions that know this repository's rules. No human adopter, no real model or provider: whether a
model obeys text inside the element, or answers well from the passages, was not judged. One database connection, a few documents, no vector index. The checks cover what a need states,
not everything a record claims. All commands of the ten workers were searched: none opened the repository, project memory, an example or another trial. The ten modules
are not in the repository.

## Run it

In an empty folder, with `<repo>` as the path of this repository:

```bash
printf '{"type":"module","private":true}' > package.json
printf '{"compilerOptions":{"target":"ES2023","module":"NodeNext","strict":true,"outDir":"dist","rootDir":"src","skipLibCheck":true,"types":["node"]},"include":["src"]}' > tsconfig.json
npm i typescript@6 @types/node@22 @electric-sql/pglite@0.6.4 @electric-sql/pglite-pgvector@0.2.0 marked@15 sanitize-html@2.17.5 @types/sanitize-html
mkdir src && cp <repo>/pattern-library/review/intelligence-adoption/examples/chat-model.ts src/
cp <repo>/pattern-library/review/intelligence-adoption/examples/provider-fallback.ts src/index.ts
npx tsc && node <repo>/pattern-library/review/intelligence-adoption/checks/provider-fallback.mjs .
bun <repo>/pattern-library/review/intelligence-adoption/reconcile.ts     # prints reconciliation.json, run in the repository
```

A new trial uses the kit described in `../data-adoption/README.md`.

## Sources

- [OWASP, LLM prompt injection prevention](https://cheatsheetseries.owasp.org/cheatsheets/LLM_Prompt_Injection_Prevention_Cheat_Sheet.html): "do not treat text labels or prompt wording as an
  enforcement boundary"; "Require human approval for consequential tool actions before execution". So the checks test sending and rendering, not only the marking.
- [pgvector](https://github.com/pgvector/pgvector#hybrid-search): full-text search and reciprocal rank fusion for hybrid search; iterative index scans for filtered queries.
