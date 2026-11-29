# Slice 4.1 — Semantic discovery and selection

Authorized by ApeDevil on 2026-11-29 from `53997a6` (Slice 4). Implementation frozen in `4819243`; blind
set frozen in `83839b4` before any run against it; scored once. Stops at the Slice 4.1 checkpoint: no
Slice 5, no merge, no deploy.

**Principle kept throughout.** Registry = knowledge; ontology = meaning; discovery = candidates;
selection = decision; assembly = deterministic plan. Natural language may be probabilistic; canonical
knowledge and assembly stay deterministic and verifiable.

## 1. Root cause of the Slice 4 fresh failure (now an exposed set)

`composition-fresh.json` (frozen `16d360d`) is **exposed**: its 12 scenarios were diagnosed request by
request. It is used below for diagnosis and regression only, never as independent evidence.

| Cause | Evidence | Effect |
|---|---|---|
| Long paraphrases dilute coverage | IDF coverage of every candidate falls below the partial threshold, so nearly every hit is graded weak | Correct records found but refused |
| Vocabulary gap user words ↔ record words | Correct roots ranked 28, 66, 84… lexically for F1, F6, F7 | Not found at all by lexical search |
| Description-only evidence adopted | F4 → `provenance-record`, F7 → `external-service-runtime` came from summary/when_to_use words | Wrong adoptions |
| Top-5 truncation before evidence classification | Checked: discovery cut to five before grading. It did not cause the Slice 4 misses (the right roots were far beyond rank 5) | Fixed anyway: the whole population is graded before anything is cut |

## 2. Discovery: lexical, semantic, agent-assisted

**A. Lexical (deterministic, offline, the default for every client).**
- Evidence classes, in order: name, declared capability, **overlap** (new: ≥ 60% of the request in the
  record's own naming fields and keywords, ≥ 25% in its name or capabilities), keyword, text, semantic.
- **Technical synonyms** (`pattern-library/synonyms.json`, 65 groups): phrase level, word for word. A
  record matches an alternative only with every word of it, only through what the record declares
  (name, capabilities, keywords — never prose), at 0.8 of the request word's weight, one record phrase
  per request concept. A synonym maps words to words, never to a record id.
- Collisions found and removed (D-07): `registration` (sign-up vs MCP dynamic client registration vs
  service-worker registration); `lcp`/`cls`/`inp` (members of "web vitals", not synonyms of it);
  `step-up` collapsing to `step` (stopword); single-word keyword `view` (now only a keyword covering
  ≥ 50% of the request authorizes).
- Search relevance (`mcp:bench`, dev / holdout / holdout2) is unchanged by the synonyms: every query's
  top-3 equals the Slice 4 result.

**B. Semantic (optional lane, `pattern-library/semantic-index.ts`).**
- A regenerable index of `semanticDocument(record)` vectors carrying the registry digest and the
  model id; a lookup against another digest or model **refuses** (`stale-registry`, `model-mismatch`).
  Results resolve to current ids only. No graph database, no second registry, no provider in the
  module: without an index the planner is purely lexical, so offline MCP never needs a provider.
- Semantic hits are discovery evidence only: they rank candidates and never adopt.
- **Not wired to a production provider.** Hugging Face, OpenAI, Voyage and jsDelivr are blocked here and
  there is no Gemini key, so no provider-backed run happened. All semantic numbers below come from a
  **local proxy**: all-MiniLM-L6-v2 ONNX (sha256 `6fd5d72f…6452`), run with
  `@huggingface/transformers@3.7.6`. Reproduce: build `semanticDocument` for every record, embed with
  the production model, write `{request: [{id, similarity}]}` top 10, then
  `bun run patterns:bench --scenarios <set> --semantic <rankings.json>`.

**C. Agent-assisted (`scripts/patterns/agent-eval.ts`).** The client agent splits the request, calls
`search_patterns`, reads `get_pattern` fitness, decides ambiguity, and calls `recommend_emulation_plan`
with ids. No LLM inside the server. The tool instructions now teach this path.

**Comparison on the exposed set** (diagnosis probe, 12 requests, before the final lexical rules):

| Retrieval | R@1 | R@5 | R@10 | MRR |
|---|---|---|---|---|
| Lexical | 4 | 6 | 7 | 0.42 |
| Semantic (MiniLM proxy) | 9 | 11 | 11 | 0.80 |
| Hybrid (RRF) | 5 | 9 | 11 | 0.56 |

Exposed-set single call now: precision 100, recall 54.5, capability selection 33.3, 0 spurious needs
(Slice 4: 61.5 / 36.4 / 16.7, 1 spurious).

## 3. Selected architecture

1. **Lexical discovery + evidence-gated selection** for every client, offline included.
2. **Agent-assisted workflow as the primary natural-language path.** The agent resolves wording; the
   server stays deterministic. Measured best (§6).
3. **Semantic lane as an optional discovery aid**: it lifts recall of candidates (R@5 91.2 → 97.1 on the
   blind set with the proxy) but cannot change what is adopted. Production wiring (Gemini through the
   existing embedding connection, index rebuilt by `patterns:build` and refused when stale) is
   **proposed, not shipped**: it is unverifiable here and the public endpoint's per-query embedding
   cost is ApeDevil's decision.

Why not adopt on semantic or description evidence: on the blind set those would have been the only way
to raise single-call recall, and the exposed set shows exactly that path producing wrong adoptions.

## 4. Selection contract (updated query contract)

`recommend_emulation_plan` per capability:

| Status | When | What the plan says |
|---|---|---|
| `selected` | exact id/title; name or declared capability (literal or through a technical synonym); strong overlap; a complete keyword ≥ 50% of the request | the record, its evidence, and any synonym used |
| `ambiguous` | several records with equally strong ownership evidence | candidates, reason, recover: read them, call again with `ids` |
| `insufficient` (new) | candidates exist but only description or semantic evidence | **not enough evidence**, nothing adopted; up to 5 ranked candidates; recover: `get_pattern` fitness, then `ids`, or rephrase with the technical term |
| `unmatched` | nothing relates | the registry may not cover it |

Description-only and semantic evidence never adopt. Ranking for recovery (`rankCandidates`): authorizing
candidates first, then lexical and semantic candidates interleaved. Exact ids skip selection.

## 5. Ontology corrections (code-verified)

| Record | Change | Evidence |
|---|---|---|
| funnels | `builds_on` pageview-collector (data contract, not the implementation; an equivalent collector satisfies it) | `getFunnelSteps` joins pageview events to sessions on `humanConfirmedAt` |
| pageview-collector | capabilities narrowed; `builds_on` consent-gated-sessions, critical-path-deferred-tail; `references` rate-limiting with `onError: 'open'` (does **not** inherit fail-closed KV); key-value-store optional | the hook defers the write, gates on consent, rate-limits open |
| analytics-rollups | `references` data-retention; retention capability moved off | the rollup job reads retention windows, retention owns deletion |
| passkeys → split | passkeys keeps WebAuthn sign-in; new light record **step-up-verification** owns `step-up.ts` with a **required** key-value-store (fails closed without Redis, contract unchanged) | `src/lib/server/auth/step-up.ts`, `step-up.test.ts` |
| user-journeys | `builds_on` pageview-collector | `getTopTransitions` over session-keyed events, human-confirmed only; **found by the blind evaluator and applied after scoring** — scored results predate it |
| Desk panels | recorded only: ExplorerPanel and SpreadsheetPanel call `getPanelMenus`; no registry change (D-14, Desk refactor) | |

Every change is in `reconciliation/manifest.json` or `relationships.json`; the preservation gate now
follows targets through later splits.

Further evaluator findings, **not applied** (for review): comments needs signed-in auth and admin route
guards; notification-outbox's serverless sweep runs through job-scheduling; markdown-editor is coded as a
Desk panel; chatbot-session assumes ai-surfaces; graph-traversal has no link to neo4j-connection. And one
capability collision behind the only wrong blind adoption: `agentic-parametric-modeling` declares the
generic capability `mcp server`, so "use tools from third-party MCP servers" selected it.

## 6. Results on the new independent set (`composition-fresh-2.json`, 40 scenarios)

**Targets** (ApeDevil's, set in the authorization before scoring) and outcomes. Layers are reported
separately; the single call and the agent run are never combined.

| Layer | Metric | Target | Single call, lexical | + semantic proxy | Agent-assisted |
|---|---|---|---|---|---|
| Discovery (34 answerable) | Recall@1 / @5 / @10 | R@5 ≥ 95 | 76.5 / **91.2** ❌ / 97.1 | 76.5 / **97.1** ✅ / 100 | — |
| | mean first rank | — | 3.7 | 1.6 | — |
| | ambiguous candidates in top 5 | — | 60.4 | 70.2 | — |
| Selection | precision | ≥ 90 | **90.0** ✅ (9/10) | 90.0 | **100** ✅ |
| | recall | ≥ 80 | **26.5** ❌ | 26.5 | **97.1** ✅ (33/34) |
| | abstention | — | 70.6 | 70.6 | — |
| | ambiguous / unsupported handled | none adopted | **7/7** ✅ | 7/7 | **7/7** ✅ |
| Assembly | exact-id scenarios | 100 | **100** ✅ (3/3) | — | — |
| | oracle (golden roots by id) precision / recall | — | 100 / 91.1 | — | — |
| | spurious required needs, correctly selected plans | 0 | **0** ✅ | 0 | **0** ✅ |
| End to end | plan precision / recall | — | 87.5 / 35.4 | 87.5 / 35.4 | **100 / 88.9** |
| | required infrastructure recall | 100 | 33.3 | 33.3 | **100** |

**Causes of every miss.**
- Single-call selection: 24 abstentions where discovery ranked the right record first in most cases
  (R@1 76.5) but its only evidence was description or a paraphrase. By design: the gate refuses rather
  than guesses. The one wrong adoption (G37) is the `mcp server` capability collision above, and it
  brought the run's only 2 spurious needs.
- Lexical discovery misses at R@5: G9 ("throw away old personal records", rank 68), G20, G40 (rank 8).
- Oracle assembly below 100: G18 (registry lacked user-journeys → pageview-collector; after the
  post-score correction the oracle recall is 96.2), G37, G20, G36 (conditions the request settles but an
  id-only call leaves open: the `conditions` contract, not a defect), G39 (the scenario passes `email`,
  not a vocabulary word; the tool rejects it with the vocabulary — a golden-audit finding, the set is
  not edited).
- Agent run: G37 chose `mcp-client` alone instead of the agentic whole (the scenario notes it as a fair
  root, scored as a miss); G18 the registry gap; G36 the agent set `external-api` unsatisfied.

**Known-benchmark regression.** Design, holdout and exposed holdout: precision, recall, capability
selection 100, 0 spurious needs (unchanged). Search relevance unchanged.

## 7. Agent workflow: examples and measurements

37 natural-language scenarios, one headless Claude Code turn each, only the v10r stdio server
(`--strict-mcp-config`), model `claude-fable-5-2` (Claude Code's default here), 2026-11-29.

| | Value |
|---|---|
| Completed | 37/37 |
| Tool calls per scenario | median 5, max 10 (93 search, 33 get_pattern, 5 trace_capability, 38 plan, 37 Claude Code ToolSearch) |
| Tokens (all 37) | input 347 + cache-write 777,245 + cache-read 8,263,228; output 47,917 |
| Cost | $16.01 total, ≈ $0.43 per scenario (mostly Claude Code's own context, ≈ 21k cache-write per turn) |

Typical path (G1 "sign in by clicking a link we email them"): `search_patterns` ×3 → `get_pattern`
(passwordless-auth fitness) → `recommend_emulation_plan {ids:["passwordless-auth"]}`. Ambiguous G21
("make the app faster"): 4 calls, nothing adopted, the parts named. Unsupported G27 (video transcoding):
10 calls, nothing adopted.

## 8. Tokens and latency

- `tools/list`: 3,156 → **2,693** estimated tokens (+9.9% over Slice 3's ≈ 2,450; target ≤ +10%). Cut:
  the 24-word infrastructure enum listed once (the handler validates and names the vocabulary), shorter
  descriptions for the plan, explorer and architecture tools, redundant workload-factor labels.
  Decision-critical content kept: evidence gate, statuses, condition/select semantics, vocabulary.
- Single call plan: median 14.5 ms, ≈ 370 tokens per scenario. Semantic proxy: 6.9 s to embed 172 records,
  6.2 ms median per query on CPU.
- Whole workflow: the single call costs one call; the agent path costs ≈ 5 calls and ≈ 1.3k output tokens
  per request, and buys selection recall 26.5 → 97.1 at precision 100.

## 9. D-07 (capability vocabulary)

Recommendation unchanged: **keep capabilities free text**. The separations Slice 4.1 makes are enough:
canonical id (exact, never aliased), declared capability (may adopt), technical synonym (discovery only,
phrase level, `synonyms.json`), contextual keyword (adopts only when it is most of the request),
reference-implementation terms (prose: never adopt). No one-capability-one-owner gate. One narrow lint
is warranted: a generic capability phrase that is another record's title (`mcp server` on
agentic-parametric-modeling vs hosted-mcp) — proposed, not built. *Built after acceptance (§12): `patterns:validate` fails a capability that is exactly another record's title or bare id.*

## 10. Is discovery reliable for real-world agent use?

**Yes, through the agent-assisted path**: 97.1% root recall, 100% precision, 7/7 unresolvable requests
refused, required infrastructure 100% on a set the implementation never saw — but its final **plan** recall
is 88.9%, narrowly below the 90% agent-assisted target: correct roots are not the same as complete plans.
The evidence is enough to proceed; it does not establish universal correctness or generalization across
AI models. **The single call is
reliable as a gate, not as a resolver**: it adopts rarely and almost never wrongly (90% precision,
one collision), and always returns ranked candidates (R@5 91.2 lexical) for the agent to finish. Exact
ids are deterministic (100%).

## 11. Validation and limits

Cloud, 2026-11-29:

| Check | Result |
|---|---|
| `bun run validate` (typecheck, biome, all tests, registry, surfaces, skills, excerpts, i18n, content) | pass (1,875 pattern/MCP/AI tests included; registry 172 records, 0 errors) |
| `bun run validate:build` (production build, perf ratchet) | pass, 5 ratchets within ceilings |
| `bun run mcp:conformance` (dev server) | pass: every revision matches its baseline |
| Hosted/offline parity (`parity.test.ts`, in validate) | pass |
| Claude Code compat kit, list and `--call` | pass: stdio and http, all 5 field sets, connected, 9 tools, tool called (Claude Code 2.1.332) |
| Composition bench: design, holdout, exposed | 100 / 100, 0 spurious needs |
| Retrieval bench (`mcp:bench`) | relevance unchanged; tools/list 2,693 |
| Not run | RAG ingest (`db:ingest-docs`, needs the database), live telemetry counts, CDN checks, a provider-backed semantic run |

Release-blocking requirements kept: the passkeys split and the new step-up-verification page need the RAG
re-ingest and cache checks of the release checklist (row 14) before a deployment counts as complete.

Limits:
- No provider-backed semantic run (blocked network, no key); the proxy is a small general model.
- One agent model, one run per scenario: no variance measured.
- The blind set's evaluator report summarized its scenarios to the implementer **after** the
  implementation was frozen (`4819243`); no implementation change followed except the post-score
  user-journeys correction, reported as such. A further change scored on this set makes it exposed.
- Not run in the cloud: the RAG ingest (needs the database), live MCP telemetry, CDN checks.

## 12. Acceptance and targeted corrections (2026-11-29)

**Accepted by ApeDevil** with its documented limits. Rulings that change how this report reads:
- The primary natural-language workflow is **Discover → Inspect applicability → Select canonical ids →
  Assemble**, done by the consuming agent; no internal LLM.
- The single-call planner is a **conservative selection mechanism**, not a natural-language resolver. The
  ≥ 80% single-call selection recall target is **revised: no longer release-blocking**. It was **not
  achieved** (26.5%) and is not reported as achieved.
- Results above stay as scored. `composition-fresh-2.json` is now **regression-only**; no further large paid
  agent evaluation to raise the score.
- Semantic search: no production provider in this slice; the optional, freshness-checked lane stays.
  Reconsidered in Slice 6, starting with the already-configured provider (Gemini) and the validation list
  ApeDevil set (vector dimensions and finite values, index format and completeness, registry and document
  freshness, model identity, malformed or empty vectors, lexical fallback, query cost, latency and abuse).
  Semantic similarity never authorizes adoption. Local-model results stay labelled as a proxy.

**Capability ownership.** A sweep for capabilities that name another record, or that a record holds only by
inheritance:

| Record | Was | Now | Why |
|---|---|---|---|
| agentic-parametric-modeling | `mcp server`, `mcp app` | `3d modeling mcp tools`, `3d preview mcp app` | It provides modeling; the graph already says it builds on hosted-mcp and optionally composes mcp-app-provider |
| pattern-mcp | `mcp server` | `pattern registry mcp server` | Serving any MCP server is not this record; consuming one is mcp-client |
| admin-area | `route guards` | `admin area layout` | Inherited: it builds on route-guards, which owns guarding |
| component-system | `design tokens` | (keyword) | design-tokens owns the token system |
| ai-surfaces | `deskbot` | (keyword) | ai-deskbot is the deskbot; ai-surfaces owns the surface split |
| intent-preloading | `idle work` | `idle-time preloading` | idle-work owns idle work in general |

Gate: `patterns:validate` now fails a capability that is exactly another record's name (title or bare
id); nothing else about overlap is gated. Kept on purpose: overlaps between a specialization and its generalization (`glb export`, `mesh validation`,
`deterministic build`) and genuine shared properties (`fail-closed`, `circuit breaker`, `db connection`). No
one-capability-one-owner rule. Every dropped capability is recorded in `reconciliation/manifest.json`.
Regression test: "use tools from third-party MCP servers" (alone and in G37's wording) adopts neither the
modeling record nor pattern-mcp (`planner.test.ts`); it now returns candidates led by mcp-client.

**Evaluator findings, checked against code** (relationships in `reconciliation/relationships.json`):

| Finding | Verdict | Change |
|---|---|---|
| Comments need authenticated access | Prerequisite: posting is `guardApiUser`, every row references its author | comments **builds on** route-guards (a target's own guards satisfy it) |
| Comments need admin authorization | Same contract: hide/unhide/remove are `guardApiAdmin` | covered by the same edge |
| Notification outbox ↔ scheduled delivery | The contract is the existing conditional `scheduler` need; the job registry is v10r's way of meeting it | **references** job-scheduling (planning-neutral) |
| Markdown editor ↔ Desk | Implementation detail tied to the Desk (`EditorPanel` imports `desk/file-panel.ts`) | none (D-14); recorded in `docs/blueprint/desk/README.md` for the Desk refactor |
| Chatbot session ↔ AI surfaces | Prerequisite: the session keeps an existing AI SDK chat alive | chatbot-session **builds on** ai-surfaces (a target's own streaming chat satisfies it) |
| Graph traversal ↔ Neo4j | Traversal is written against the graph model (prerequisite); the Neo4j HTTP connection is how v10r reaches it | **builds on** graph-modeling; **references** neo4j-connection; need stays `graph-db` |

**Post-correction regression results** (labelled apart; the independent results in §6 are unchanged):

| Set | Result after the corrections |
|---|---|
| Design, holdout, exposed holdout | precision, recall, level accuracy, capability selection 100; 0 spurious needs |
| Slice 4 fresh (exposed) | precision 92.3 (was 100), recall 54.5: F4's frozen golden predates the comments → route-guards prerequisite, which now appears as a step |
| `composition-fresh-2.json` single call (regression) | selection precision 100 (9/9, the G37 wrong adoption is gone), recall 26.5, plan precision 100 / recall 35.4, 0 spurious needs, oracle recall 96.2 (G18 fixed), R@5 91.2 |
| `composition-fresh-2.json` agent plans, rescored on today's registry | plan precision 100 / recall 88.9 (recorded runs, not re-run) |

Stored: `pattern-library/bench/composition-fresh-2-regression-post-4.1-corrections.json`.
