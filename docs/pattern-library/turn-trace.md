---
title: "Turn trace and turn graph"
description: "Every chatbot and deskbot turn records what was available, considered, included per model call, executed and cited — from the actual execution, never a second…"
category: "AI"
---

# Turn trace and turn graph

> Generated from `pattern-library/registry.json` — do not edit by hand; change the registry and run `bun run patterns:build`.

_Index card — the docs below are the canonical explanation; deep-tier pattern pages additionally carry invariants and emulation notes._

**Kind:** pattern — build it in the target project

**Category:** AI · **Tier:** light · **Maturity (derived):** demonstrated (health: 2 unverified-showcase) · **Risk:** medium — stores prompt bodies and tool I/O per turn; retention and ownership guard them

Every chatbot and deskbot turn records what was available, considered, included per model call, executed and cited — from the actual execution, never a second run — streams it while the turn runs, persists it once, and lets the turn’s owner open it as a three-column turn graph (sources → context and model calls → tools, recorded relations only), a tree and a timeline on the showcase pages.

**When to use:** Use when an AI feature must be explainable after the fact: what the prompt contained block by block, what retrieval considered versus what the prompt took, which tools ran with what result, how provider attempts rotated, and what the answer actually cited.

**Capabilities:** turn trace · observability · turn inspector · turn graph · prompt provenance

[Explore its composition, dependencies, evidence and adoption plan](/ontology/turn-trace)

**Needs:** required llm-provider (via ai-surfaces, ai-tool-harness), relational-db

## Avoid when

- Prompts may not be stored at all: keep token counts, timings and hashes only

## Alternatives

- **OpenTelemetry spans to a tracing backend** — prefer when operators need latency and errors across services, and the turn’s owner does not need to read the turn

## Docs

- [docs/blueprint/ai/turn-trace.md](/docs/blueprint/ai/turn-trace) ([GitHub](https://github.com/ApeDevil/v10r/blob/main/docs/blueprint/ai/turn-trace.md) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/docs/blueprint/ai/turn-trace.md))

## Code

- `src/lib/types/turn-trace.ts` — The contract: one shape recorded, streamed and persisted ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/types/turn-trace.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/types/turn-trace.ts))
- `src/lib/server/ai/trace/recorder.ts` — The one author of a turn’s trace ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/ai/trace/recorder.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/ai/trace/recorder.ts))
- `src/lib/showcases/ai/inspector.ts` — Pure projection of a persisted turn into the inspector tree, timeline and spine ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/showcases/ai/inspector.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/showcases/ai/inspector.ts))
- `src/lib/showcases/ai/turn-graph.ts` — Pure projection into the three-column turn graph — nodes, recorded-relation edges, folding, what a selection lights up ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/showcases/ai/turn-graph.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/showcases/ai/turn-graph.ts))
- `src/lib/showcases/ai/turn-graph-layout.ts` — Its geometry, pure too — groups for nested records, edges routed through gutters, a rail and a detour so none crosses a card ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/showcases/ai/turn-graph-layout.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/showcases/ai/turn-graph-layout.ts))

## Evidence

_What each check covers and its current result (generated ledger; proven = every declared invariant is verified by applicable, current evidence; not mathematical proof and not a claim of universal correctness)._

- unit-test `src/lib/server/ai/trace/recorder.test.ts` — supports claims only (passed, current; covers no invariant) · claims: The streamed snapshot carries every trace key with block text, tool input/output and tool definitions withheld, while the full trace keeps them, and every change notifies the subscriber. Model calls join the middleware's request with the step hook's response per attempt in order, open themselves when no middleware reported, and close as errors when an attempt fails. Tool executions merge hook timing with step status by tool call id in execution order, and oversized model-facing results are capped to a preview with any reported compaction recorded. Cited grounding items are marked on their sources, a tool-surfaced item keeps its call and place, and a source recorded twice is replaced rather than appended. The history outline sizes every part and names compacted tool results by ref without quoting text. persist writes the trace once (repeated persist calls save once) with a profile version hashed from stable blocks only, and a save failure is logged and resolves without throwing. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/ai/trace/recorder.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/ai/trace/recorder.test.ts))
- unit-test `src/lib/showcases/ai/inspector.test.ts` — supports claims only (passed, current; covers no invariant) · claims: inspectorTree walks the states in order, lists the profile under AVAILABLE, grounding items with citations under CONSIDERED, prompt blocks then history, nests executions under their issuing call, resolves citations, and gives only deskbot turns a proposal group. visibleNodes yields unique row ids with depth and parent and names the ancestors a selection must expand; timelineRows lays out lanes, calls with nested executions and finalize stages after the last call. spineOf lights chatbot and deskbot bands from recorded facts only, profileDrifted reports changed identity, guidance or tool definitions and makes no claim from absent bodies, and scrubTurn renames ids consistently, leaves no UUID and is idempotent. The chatbot and deskbot demo fixtures carry demo ids only, sizes matching their bodies, stable-first blocks, manifest-known tools, and citations and receipts that refer to recorded items and steps. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/showcases/ai/inspector.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/showcases/ai/inspector.test.ts))
- unit-test `src/lib/showcases/ai/turn-graph.test.ts` — supports claims only (passed, current; covers no invariant) · claims: For each of three fixtures the turn graph has unique node ids, edges joining existing nodes, one card per execution on its recorded call, and inclusion, request and result edges drawn only from recorded relations, with no citation edge for an unsurfaced path. On the chatbot fixture the graph opens collapsed with edges lifted onto sources, unfolds blocks in cache order, folds omitted chunks, follows a chunk forward to what the answer cited, says 'not recorded' when a call lacks tool results, renders the streaming snapshot with the persisted turn's nodes, and marks an open call active. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/showcases/ai/turn-graph.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/showcases/ai/turn-graph.test.ts))
- unit-test `src/lib/showcases/ai/turn-graph-layout.test.ts` — supports claims only (passed, current; covers no invariant) · claims: For each fixture the layout places every visible node, encloses group members without overlap, never overlaps two roots of a column, keeps vertical runs in gutters on separate tracks and routes two-column edges on a detour. Orthogonal paths become axis-aligned corner points without zero-length legs and are drawn with M, L and Q commands only, starting and ending on the endpoints. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/showcases/ai/turn-graph-layout.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/showcases/ai/turn-graph-layout.test.ts))
- unit-test `src/lib/server/ai/trace/model-call-middleware.test.ts` — supports claims only (passed, current; covers no invariant) · claims: The per-call outline holds a hash of the system prompt, counts and tool names, not the text. Each stream call is reported and the provider’s stream is returned untouched. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/ai/trace/model-call-middleware.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/ai/trace/model-call-middleware.test.ts))
- unit-test `src/lib/server/ai/trace/snapshot-frames.test.ts` — supports claims only (passed, current; covers no invariant) · claims: The client holds the whole snapshot after every partial frame. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/ai/trace/snapshot-frames.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/ai/trace/snapshot-frames.test.ts))

## Proof

- [`/showcases/ai/chatbot`](/showcases/ai/chatbot) — #orchestration — the turn graph over the authored turn or the viewer’s own, following the embedded Vely thread above it
- [`/showcases/ai/deskbot`](/showcases/ai/deskbot) — #orchestration — the same graph and tree with the proposal and its receipts as nodes

## Relationships

**Builds on (must be available; the target’s own equivalent satisfies it)**

- [AI surfaces](/docs/pattern-library/ai-surfaces) — It records the turns of the chatbot and deskbot surfaces from their actual execution.

**Assumes (platform conventions in scope)**

- [Multi-client core](/docs/pattern-library/multi-client-core) — Server-side records put their logic in a framework-free domain module behind thin adapters (UI, AI tools, REST, jobs); they assume this layering instead of rebuilding it.

**Part of**

- [Agentic architecture](/docs/pattern-library/agentic-architecture) (required)

**Built on by**

- [Turn trace as OpenTelemetry GenAI spans](/docs/pattern-library/agent-observability)
- [AI eval regression suite](/docs/pattern-library/ai-eval-regression-suite)


---

_Machine-readable record: `turn-trace` in `pattern-library/registry.json`._
