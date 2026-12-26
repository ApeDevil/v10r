---
description: "One orchestrator serves two assistants, a read-only chatbot and a deskbot that can act."
---

# AI Surfaces: chatbot & deskbot

The AI subsystem serves **two product surfaces** through **one orchestrator**. They are told apart by an explicit `surface` discriminant — not by implicit request-flag truthiness.

## The two surfaces

| | **chatbot** | **deskbot** |
|---|---|---|
| **Role** | The v10r **expert** — *why* and *how* the project is built | The in-desk **operator** — does anything a user can do via the desk UI |
| **Mode** | Read-only, grounded, citation-faithful Q&A | Agentic, mutating, approval-gated |
| **Route** | `POST /api/ai/chatbot` | `POST /api/ai/deskbot` |
| **Client** | `composites/chatbot/Chatbot.svelte` — persistent, minimizable, non-modal panel; live thread owned by the `chatbot-session` singleton (see [../app-shell/ai-assistant.md](../app-shell/ai-assistant.md)) | `desk/panels/bot/ChatPanel.svelte` |
| **Profile** | `CHATBOT_PROFILE` (`ai/profile/chatbot.ts`) — capabilities: completion · project-map · project-docs · catalog · navigation · pattern-library · site-awareness · compaction | `DESKBOT_PROFILE` (`ai/profile/deskbot.ts`) — capabilities: completion · desk-awareness · desk-files · desk-edit · desk-create · desk-delete · desk-ask · desk-plan · compaction |
| **Harness** | the chatbot capabilities' tools → `chatbotToolMeta` | the scoped desk capabilities' tools → `deskbotToolMeta` |
| **Tools** | `search_catalog`, `search_project_docs`, `search_pattern_library`, `render_surface` | `desk_*` read/write/create/delete/arrange, `desk_propose_plan`, `delegate_architecture_review` — zero overlap with the chatbot set. (`resolve_ref` mounts on both harnesses but is compaction infra, deliberately outside `TOOL_MANIFEST`.) |
| **System prompt** | Vely's identity + the capabilities' guidance + `<project-overview>`/`<catalog-map>` ‖ `<current-page>` + retrieved context + guides — composed by `composeTurn` ([profiles.md](./profiles.md)) | the operator's identity + the granted capabilities' guidance ‖ `<permissions>` + workspace + `<desk-context>` + `<desk-layout>` + `<planning>` on demand — same composer |
| **Corpus (retrieval)** | System-owned (`source IN docs,catalog`, `SYSTEM_DOCS_USER_ID`) — curated, static (catalog slice graph-seeded; docs-corpus graph tier dormant) | The user's **own** desk files — per-user, mutable, not graph-seeded, private |
| **Location-awareness** | **site-awareness** — the current public route as a thin server-resolved page label (public-catalog only); _live, see [site-awareness.md](./site-awareness.md)_ | **desk-awareness** — live desk state (`panelContext`/`deskLayout`/`activeWorkspace`): which panels & files are open; _live_ |
| **Invariants** | Never emits a `DeskEffect`; never creates a proposal | All mutations route through `db/desk`; write & destructive tools require human approval (proposal → approve-route), never mutating in-loop; only reversible creates run in-loop |

(A third `rag-demo` value once drove the showcase retrieval-pipeline demo; it was retired 2026-08 when the architecture pages at `/showcases/ai/chatbot` + `/showcases/ai/deskbot` absorbed the retrieval pedagogy — `AiSurface` is a closed two-member union again.)

## Dispatch — the `surface` discriminant

`ChatInput.surface: AiSurface` (`'chatbot' | 'deskbot'`) is the single named dispatch decision in `chat-orchestrator.ts`. The two per-surface routes set it explicitly — it is a **required** field, never derived from request flags (the legacy `useLlmwiki`/`useRetrieval` derivation was removed with the rag-demo surface):

| Route | Surface |
|---|---|
| `POST /api/ai/chatbot` | `orchestrateChat({ surface: 'chatbot' })` |
| `POST /api/ai/deskbot` | `orchestrateChat({ surface: 'deskbot' })` |

Both share one entry guard, `guardAiRequest()` (`guard.ts`), which dedups auth → `aiConfigured` → (rate-limit ∥ daily-budget — two independent Redis reads issued together, the rate-limit answer taking precedence when both deny) so the routes stay thin and the rate-limit key can't drift across copies. The chatbot surface additionally requires a *fresh user turn*; any other turn is refused with a 400 (`not_a_user_turn`), never run as the deskbot. There is no "resume after approval" turn any more: an approved plan's outcome reaches the model as the **execution receipt message** the approve door persists (see the one-door rule), so no model call follows an approval and a failed plan cannot fall through into a mutating turn.

```
orchestrateChatInner → resolve surface →
  surface === 'chatbot'  → corpus-map-anchored grounded turn (+ relevance-gated docs prefetch)
  surface === 'deskbot'  → agentic desk tool loop
```

## Harness split (zero tool overlap)

The two tool collections are **physically and semantically disjoint** and grow independently:

- `chatbotToolMeta` — read and view tools. **No `scope` field** (uses surface-neutral `ToolMeta`/`ToolRisk`).
- `deskbotToolMeta` — desk CRUD/action tools, each carrying its gating `DeskToolScope` (`DeskToolMeta`).
- `TOOL_MANIFEST` — every tool regardless of surface; both maps are derived from it.

Every tool also declares its `executor`. All chatbot tools and all deskbot data tools are `server`; the deskbot's three workspace tools (`desk:arrange`) are `client` — **client actions**, run by the browser that sent the turn and never able to change stored data ([agent-actions.md](./agent-actions.md)).

A chatbot tool never carries a desk scope; a deskbot tool always does. The `/admin/ai/tools` topology view derives branch from membership (`name in chatbotToolMeta`), not from a scope artifact.

## One-door rule (deskbot mutations)

Every deskbot mutation flows through the single SSOT `executeDeskToolCall()` (`tools/desk-execute.ts`) — the **one door** — the in-loop creates included. **Write and destructive** tools never mutate in the agent loop: their `execute` reads the target and returns a `requiresApproval` sentinel carrying the **reviewed baseline** (`ProposedTarget`: file id, kind, name, `version`, `updatedAt`), which the orchestrator turns into a pending `agent_proposal` (a PlanCard). `desk_propose_plan` does the same for a whole sequence after `validateProposedPlan` (`proposals/plan-validation.ts`) has checked every step against the door it will go through: a known mutation tool, args that parse against the tool's contract (`DESK_MUTATION_INPUTS`, the one valibot schema per tool that also produces the model-facing JSON Schema), an owned target of the right kind. Risk and recovery wording on the card are derived from the tool, never model-authored. The step that asked for approval is the turn's last (`stoppedAtApproval` in `stopWhen`) — the **approval boundary** — so a turn has exactly one proposal and no "awaiting approval" prose behind it.

The mutation runs **only** via `POST /api/ai/proposals/[id]/approve` → `executeProposal` (`proposals/execute-proposal.ts`), which records a real `approvedBy`/`approvedAt` and, per step, writes a **step receipt** (`ai.agent_proposal_step`) INSIDE the transaction that runs the step's mutation: a mutation and its receipt commit or roll back together, the receipts' primary key refuses a second execution of a step, and after a crash the completed set is exactly the receipts (a row still `executing` past its lease heals to `failed('interrupted')` on the next read). The door re-parses the persisted args and compares the reviewed baseline — `expectedVersion` for cell and markdown writes, `updatedAt` for rename and delete — so a file that moved on since review is a `conflict` receipt, never a silent overwrite. Only the plan's own earlier steps on the same file move that baseline on. The plan is a sequence: it stops at the first non-`ok` step and the earlier steps stay (no rollback), which the receipts say. Reversible **creates** (soft-delete-recoverable) mutate in-loop, auto-approved, through the same door.

A plan that ran can be **undone** once: `POST /api/ai/proposals/[id]/revert` → `revertProposal` (`proposals/revert-proposal.ts`). Every `ok` step wrote a **recovery point** on its receipt (`agent_proposal_step.recovery`, server-only): the state it left the file in and what puts it back (a pre-image revision id, the previous name, the deletion time, the created file). The revert claims `revert_status` from null — one undo per proposal, and the claim itself requires the caller to own the conversation, so no door can spend another user's undo — refuses a plan whose steps recorded no recovery point (they ran before undo existed), walks the receipts in reverse, and runs one compensating desk mutation per step in its own transaction with a **revert receipt** (`agent_proposal_revert_step`, keyed by the forward step it undoes) behind the same fence and heartbeat as the run. Each undo is a compare-and-swap against what the plan left behind, chained per file; a file the user touched since is a `conflict`, left as it is and named in the deterministic revert message, while the other files are still undone. A revert whose process died is healed to `revert_failed` by the next status read (`GET /api/ai/proposals/[id]`), and only the client's own request in flight holds the desk bot busy. Compensation, not rollback: there is no all-or-nothing claim. The restores go to the desk domain directly as the asking user — they never pass through `executeDeskToolCall`, so the model's tool surface is unchanged.

What the user reads afterwards is deterministic: `executeProposal` persists an **execution receipt message** (one assistant row: "Ran the approved plan (2 of 3 steps) … 2. Rename — conflict …") and answers with the `ProposalOutcome` (`#lib/types/ai-proposal`: status, receipts, the `DeskEffect[]` of the completed steps derived by `effectsForStep`, the receipt message). The desk-bot session (`panels/bot/desk-bot-session.svelte.ts`) moves the card's **proposal run** through `approving` to that status, dispatches the effects — a `desk:refresh_file` reloads the open sheet or document, which answers `ai:file_refreshed` so the I/O log records what the panel now shows — and puts the receipt message into the thread, where the model reads it as history on the next user turn. `GET /api/ai/proposals/[id]` answers the same outcome for a lost response, a 409 or a remount; the run is `unknown` until it does.

These tests guard distinct properties of the door. `index.test.ts` drift-guards tool *name* coverage — it fails if a mutating deskbot tool lacks a replay case, a scope, a recovery or an input schema, so the replay path can never silently fall behind the live tool set. `desk-execute.test.ts` guards the contract — empty args are refused by the schema before any read, a missing baseline refuses an update/rename/delete, a moved-on file is a `conflict`. `execute-proposal.pglite.test.ts` guards the receipts — a step whose receipt cannot be written rolls back with it, a receipted step is never run twice, the search copy of a deleted file goes only after the deletion committed. `approval-model.pglite.test.ts` walks every reachable state of one proposal (decisions, strangers, expiry, a lapsed lease, a user save, a process that dies between two statements) and compares each with a model: at most one write, only the owner's. `revert-proposal.pglite.test.ts` guards the undo — every step kind is put back, a file edited after the plan is left alone as a conflict, an undo runs once, another user's undo reaches none of the files.

## Retrieval: one shared kernel, two profiles, two corpora

The subsystem is called **retrieval** everywhere — `server/retrieval/`, `/api/retrieval/*`, the `retrieval` pgSchema and `/admin/ai/retrieval`. It spans the chunk engine, the ingest door and the corpus map (`retrieval.corpus_map`, the ingest-built map of a collection's corpus), so a definition naming only the engine is incomplete. The informal umbrella "retrieval" was retired in favour of the one word the code uses.

The retrieval **engine** (`retrieval/retrieve()` — embed → tiers → RRF fusion, with the single `user_id` tenant-isolation filter) is **shared mechanism**. The two surfaces exercise it as distinct **profiles**:

| | chatbot profile | deskbot profile |
|---|---|---|
| Corpus | `SYSTEM_DOCS_USER_ID` (docs/catalog) | The user's own desk files |
| Tiers | Designed 1–3 (graph tier valuable — catalog is Neo4j-seeded); **live: the chatbot requests tier-1 only** — tiers 2–3 unexercised by the chatbot today | 1–2 (no graph — desk files aren't graph-seeded) |
| Grounding | Injected `<project-overview>` corpus map + relevance-gated docs prefetch + catalog grounding; post-stream path verification | `desk:ask` read-only tool (`desk_search_knowledge`); no citation chips. Read-only: excluded from `hasMutatingScope`/the desk step budget/the plan gate — it never triggers plan-before-execute (only the turn's mutating tools do) |
| Freshness | Static curated corpus | Mutable — `aiContext` opt-in; reconciled off the hot path by the `desk-retrieval-sync` job (polls `updatedAt`), not on each save |

The kernel is never forked (a duplicated `user_id` filter would be a cross-tenant-leak risk); the corpus boundary is purely `document.userId`.

## Context assembly — one door: the profile

Everything that decides what enters a surface's system prompt and tool set lives in its **profile** ([profiles.md](./profiles.md)): the identity, and one capability per thing the assistant can do — its tools, its when-to-use guidance, the rule that activates it, its grounding lane, its on-demand guide, its verifier. `composeTurn(profile, turn, recorder)` (`ai/profile/profile.ts`) runs the capabilities' rules, the grounding lanes in parallel under one shared query embedding, assembles the prompt block by block in cache order (identity → guidance → stable grounding ‖ awareness → dynamic grounding → guides), mounts the active capabilities' tools and hands back the step budget — and records every decision on the turn trace. The chatbot's gates are its capabilities' rules: the triviality gate (`project-docs`), the deixis gate (`site-awareness`), the navigation gate (`navigation`); the deskbot's plan rule is `desk-plan`'s, its `<permissions>` block is rendered from the scoped capabilities × the granted scopes (`desk-awareness`).

Nothing runs the pre-generation half a second time: the "Turn inspector" section of `/showcases/ai/chatbot` (`#orchestration`) opens a **persisted** turn — the committed fixture signed-out, any of the viewer's own turns signed in — and shows what the profile made available, what the lanes considered, what entered each model call, what ran and what was cited ([turn-trace.md](./turn-trace.md)). `GET /api/ai/profiles/[surface]` answers the profile itself — identity text, capabilities with guidance and tool schemas, grounding inventory — for a signed-in viewer; it is the inspector's AVAILABLE side.

## Location-awareness — two profiles

Each surface knows **where the user currently is**, so deixis ("this", "here") resolves to their actual location. This is **location-awareness** — one idea, two surface-specific profiles:

- **site-awareness** (chatbot) — Vely's awareness of the public route you're viewing, as a thin server-resolved page label (public-catalog routes only, never the raw path or DOM). *Live.*
- **desk-awareness** (deskbot) — the deskbot's awareness of your live desk state: which panels and files are open (`panelContext`/`deskLayout`/`activeWorkspace`), first-party and mutable. *Live.*

**Same concept, different depth.** Site-awareness and desk-awareness are two profiles of one idea — ground the user's *here*/*this* in their current location — at deliberately unequal depth. Desk-awareness is rich, first-party, and mutable (full panel and file content); site-awareness is intentionally thin — a single server-resolved route label, public-catalog routes only, never DOM-scraped. The asymmetry is **by design, not a parity gap**: deeper page extraction (DOM, selected text) is a standing security finding, not missing work.

The **mechanism** behind site-awareness is **page-awareness** — resolving `page.route.id` to a `<current-page>` label. "Location-awareness" is the family, "site-awareness"/"desk-awareness" the two profiles, and "page-awareness" the chatbot-side mechanism. Full design: [site-awareness.md](./site-awareness.md).

## Status

**Live:** the naming + dispatch discriminant; the **per-surface route split** (`/api/ai/chatbot` · `/api/ai/deskbot`) behind the shared `guardAiRequest`; the harness split (zero overlap); the one-door rule (validated plans, reviewed baselines, step receipts in the mutation's transaction, deterministic execution receipt message, no resume turn — approval binds execution); the **tool-layer approval gate** (every write/overwrite/delete — even single-target — returns a `requiresApproval` sentinel and mutates only through a human-approved proposal recorded with `approvedBy`/`approvedAt`; the model-minted `confirmed` self-handshake is gone; `shouldRequirePlan` widened to `mutatingScopeGranted && destructiveIntent`, now soft planning guidance; a pre-image `desk.file_revision` snapshot makes an approved overwrite/delete recoverable); the `surface` analytics column (`ai_surface` enum on `ai.conversation` + `ai.model_call`, stamped at creation, `model_call_surface_idx`); the chatbot retrieval profile (relevance-gated system-docs prefetch); and the **deskbot retrieval profile** — `desk:ask` read-only grounding tool (`desk_search_knowledge`) over the user's own `aiContext` desk files, ingested via the shared kernel (`source = 'desk'`) and kept fresh by the `desk-retrieval-sync` job (polls `desk.file.updatedAt`).

**Browser-verified 2026-06-25:** the chatbot's Phase-C foundation grounding is live — an injected `<project-overview>` corpus map (today `loadProjectMap()` → `getCorpusMap([SYSTEM_DOCS_USER_ID], PROJECT_DOCS_COLLECTION_ID)`) plus **tier-1-only** retrieval. The anchor is the load-bearing fix for the original broad-question bug: "how do I use v10r?" now answers correctly with real `/docs/...` citations (5/5 functional probes green). Hierarchical docs chunking landed too, but is groundwork for future tier-2 surfaces — it does not change chatbot answers today, and the corpus conversion is partial (36/93 docs, quota-gated). See [knowledge-base.md](./knowledge-base.md#wired-vs-scaffold-the-honest-map).

**Built 2026-09-12:** the per-surface **profiles** (`ai/profile/`, `ai/capabilities/`; [profiles.md](./profiles.md)) — identity + capabilities composed per turn, one owner per rule, Vely's own identity. **Planned:** the physical `_shared`/`chatbot`/`deskbot` directory layout — both surfaces still dispatch from one `chat-orchestrator.ts`. Also planned: a DB `ai_tool` registry behind the declarative `TOOL_MANIFEST`. **Site-awareness** — the chatbot's [location-awareness](#location-awareness--two-profiles) profile ([site-awareness.md](./site-awareness.md)) — is built and live; its sibling **desk-awareness** ships as the deskbot's `panelContext`/`deskLayout` injection.
