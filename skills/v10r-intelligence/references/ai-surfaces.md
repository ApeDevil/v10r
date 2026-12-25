# AI surfaces

> Generated from `pattern-library/registry.json` by `scripts/agent-skills/build.ts` — do not edit; change the registry and run `bun run skills:build`.

**Kind:** pattern — build it in the target project

**Category:** AI · **Tier:** deep · **Maturity (derived):** proven (health: 2 unverified-showcase) · 3/3 invariants verified · **Risk:** high — user-facing LLM behavior and permissions

Two AI surfaces over one shared guard: a read-only, citation-faithful chatbot (Vely) and an agentic, mutating, approval-gated deskbot. The route decides the surface; request content never does.

**When to use:** Use when one product needs both a safe answer-bot and an acting agent: splitting the surface (not forking the stack) keeps permissions and prompts honest per surface.

**Capabilities:** ai chat · chatbot · ai surface split · streaming chat · ai assistant · chat orchestration

[Explore its composition, dependencies, evidence and adoption plan](https://www.v10r.dev/ontology/ai-surfaces)

**Needs:** required llm-provider · conditional relational-db (when conversations are kept beyond the page)

## Avoid when

- The product needs only a read-only answer-bot — ship that one surface and add the acting agent later, together with its approval gate
- Both assistants would share tools, corpus and permissions — the split earns its keep through zero tool overlap and separate corpora

## Alternatives

- **One assistant whose request flags toggle retrieval and tools** — prefer when there is one permission set and one corpus, so there is no surface to dispatch on

## Docs

- `docs/blueprint/ai/surfaces.md` — The surface split and per-surface rules ([GitHub](https://github.com/ApeDevil/v10r/blob/main/docs/blueprint/ai/surfaces.md) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/docs/blueprint/ai/surfaces.md))
- `docs/blueprint/ai/README.md` — AI subsystem hub ([GitHub](https://github.com/ApeDevil/v10r/blob/main/docs/blueprint/ai/README.md) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/docs/blueprint/ai/README.md))
- `docs/blueprint/ai/desk-integration.md` — How the deskbot integrates with the desk ([GitHub](https://github.com/ApeDevil/v10r/blob/main/docs/blueprint/ai/desk-integration.md) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/docs/blueprint/ai/desk-integration.md))
- `docs/stack/ai/ai-sdk.md` — Chat assistant — The chat-orchestrator module streams multi-provider LLM responses through Vely, v10r's floating chat assistant, using Vercel AI SDK v6. Reach for it when a product needs a streaming, tool-capable chat UI backed by interchangeable LLM providers. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/docs/stack/ai/ai-sdk.md) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/docs/stack/ai/ai-sdk.md))

## Code

- `src/lib/server/ai/guard.ts` — guardAiRequest() — the one shared gate ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/ai/guard.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/ai/guard.ts))
- `src/lib/server/ai/chat-orchestrator.ts` — Chatbot orchestration ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/ai/chat-orchestrator.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/ai/chat-orchestrator.ts))
- `src/lib/server/ai/profile/` — One profile per surface — identity + capabilities, composed per turn by composeTurn() ([GitHub](https://github.com/ApeDevil/v10r/tree/main/src/lib/server/ai/profile) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/tree/main/src/lib/server/ai/profile))
- `src/lib/server/ai/capabilities/` — One file per capability: its tools, guidance, activation rule, grounding lane, guide, verifier ([GitHub](https://github.com/ApeDevil/v10r/tree/main/src/lib/server/ai/capabilities) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/tree/main/src/lib/server/ai/capabilities))
- `src/lib/server/ai/deskbot-retrieval.ts` — Deskbot retrieval side ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/ai/deskbot-retrieval.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/ai/deskbot-retrieval.ts))
- `src/routes/api/ai/chatbot/+server.ts` — Chatbot route adapter ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/routes/api/ai/chatbot/+server.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/routes/api/ai/chatbot/+server.ts))
- `src/routes/api/ai/deskbot/+server.ts` — Deskbot route adapter ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/routes/api/ai/deskbot/+server.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/routes/api/ai/deskbot/+server.ts))
- `src/lib/components/composites/chatbot/` — Chatbot UI ([GitHub](https://github.com/ApeDevil/v10r/tree/main/src/lib/components/composites/chatbot) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/tree/main/src/lib/components/composites/chatbot))

## Evidence

_What each check covers and its current result (generated ledger; proven = every declared invariant is verified by applicable, current evidence; not mathematical proof and not a claim of universal correctness)._

- unit-test `src/lib/server/ai/chat-orchestrator.test.ts` (1 selected test group) — partially verifies (passed, current) · covers chatbot-no-desk-effects (partly) ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/ai/chat-orchestrator.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/ai/chat-orchestrator.test.ts))
- unit-test `src/lib/server/ai/chat-orchestrator.test.ts` (5 selected test groups) — supports claims only (passed, current; covers no invariant) · claims: orchestrateChat answers 503/404/403 pre-stream refusals and a DbError as a DB envelope. Chatbot turns stamp timings, use the last-step rule, rotate a pre-text 429 to another connection, cool the provider only for rate limits, and persist what streamed when cancelled. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/ai/chat-orchestrator.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/ai/chat-orchestrator.test.ts))
- unit-test `src/lib/server/ai/profile/profile.test.ts` (1 selected test group) — partially verifies (passed, current) · covers scope-follows-surface (partly), chatbot-no-desk-effects (partly) ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/ai/profile/profile.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/ai/profile/profile.test.ts))
- unit-test `src/lib/server/ai/profile/profile.test.ts` (3 selected test groups) — supports claims only (passed, current; covers no invariant) · claims: Exactly two profiles exist; the chatbot identity is Vely, read-only and free of workspace wording; step budgets are 3 for chatbot and read-only desk turns and 5 with a mutating scope. composeTurn orders blocks for the cache, records each capability verdict, degrades with no tools when providers are cooled, and keeps the stable prefix identical across questions. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/ai/profile/profile.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/ai/profile/profile.test.ts))
- unit-test `src/lib/server/ai/tool-leak-guard.test.ts` — supports claims only (passed, current; covers no invariant) · claims: stripTextualToolCall blanks a turn that is entirely a textual tool-call leak (several marker forms, case-insensitive) and leaves legitimate prose untouched. The stream guard suppresses a leak split across deltas, passes non-text parts through, does not gag a later step, and releases buffered text at step end. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/ai/tool-leak-guard.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/ai/tool-leak-guard.test.ts))
- unit-test `src/lib/server/ai/chat-orchestrator.test.ts` (1 selected test group) — verifies (passed, current) · covers route-decides-surface ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/ai/chat-orchestrator.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/ai/chat-orchestrator.test.ts))
- unit-test `src/lib/server/ai/tool-approval.gate.test.ts` (1 selected test group) — verifies (passed, current) · covers chatbot-no-desk-effects (partly) ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/ai/tool-approval.gate.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/ai/tool-approval.gate.test.ts))
- unit-test `src/lib/server/ai/tools/index.test.ts` (1 selected test group) — verifies (passed, current) · covers scope-follows-surface ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/ai/tools/index.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/ai/tools/index.test.ts))
- db-test `src/routes/api/ai/approval-authority.pglite.test.ts` (1 selected test group) — verifies (passed, current) · covers chatbot-no-desk-effects (partly) ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/routes/api/ai/approval-authority.pglite.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/routes/api/ai/approval-authority.pglite.test.ts))

## Proof

- [`/showcases/ai/chatbot`](https://www.v10r.dev/showcases/ai/chatbot) — Chatbot architecture page; the sibling deskbot page mirrors its anchor set
- [`/showcases/ai/deskbot`](https://www.v10r.dev/showcases/ai/deskbot) — Deskbot architecture page; the live deskbot runs at /showcases/desk

## Invariants

- `chatbot-no-desk-effects` [verified] The chatbot never emits a DeskEffect and never creates a proposal.
- `scope-follows-surface` [verified] A chatbot tool never carries a desk scope; a deskbot tool always does — topology derives from manifest membership, not a scope artifact.
- `route-decides-surface` [verified] The route decides the surface: a chatbot request that is not a fresh user turn is refused, never run as the deskbot.

## Emulation notes

- Start with the read-only surface; add the mutating surface only with the approval gate (see deskbot-approval-gate).
- Route adapters stay thin — both surfaces call the same guard then their orchestrator.

## Relationships

**Builds on (must be available; the target’s own equivalent satisfies it)**

- [AI tool manifest and harness split](ai-tool-harness.md) — Both surfaces run turns over the one tool registry and harness; the target’s own tool harness satisfies it.

**Applies (principles to review the work against)**

- [Design philosophy & three-tier theming](https://github.com/ApeDevil/v10r/blob/main/docs/pattern-library/design-philosophy.md) — Visual design decisions and new tokens in these records follow its content-first, accessibility-driven principles and the three-tier token layering.
- [Agent-harness audit lens](https://github.com/ApeDevil/v10r/blob/main/docs/pattern-library/agent-harness-lens.md) — Records that add or move an agent-harness primitive (loop, context, policy, tools) are audited with the lens, so each primitive has exactly one owning slice.

**Assumes (platform conventions in scope)**

- [Multi-client core](https://github.com/ApeDevil/v10r/blob/main/docs/pattern-library/multi-client-core.md) — Server-side records put their logic in a framework-free domain module behind thin adapters (UI, AI tools, REST, jobs).
- [Component-first UI system](https://github.com/ApeDevil/v10r/blob/main/docs/pattern-library/component-system.md) — UI records are built from the layered component system (component-first).

**Built on by**

- [Deskbot approval gate](deskbot-approval-gate.md)
- [Persistent minimizable chatbot session](https://github.com/ApeDevil/v10r/blob/main/docs/pattern-library/chatbot-session.md)
- [Turn trace and turn graph](https://github.com/ApeDevil/v10r/blob/main/docs/pattern-library/turn-trace.md)
- [Agent actions](agent-actions.md)


---

_Machine-readable record: `ai-surfaces` in `pattern-library/registry.json`._
