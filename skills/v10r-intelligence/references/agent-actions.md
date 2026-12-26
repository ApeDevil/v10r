# Agent actions

> Generated from `pattern-library/registry.json` by `scripts/agent-skills/build.ts` — do not edit; change the registry and run `bun run skills:build`.

**Kind:** pattern — build it in the target project

**Category:** AI · **Tier:** deep · **Maturity (derived):** demonstrated · 1/7 invariants verified, 6 partial · **Risk:** medium — a browser executes model-chosen operations; held to view-only changes by a gate test

Every action the assistant may take is one tool-catalogue entry with a risk (what it changes) and an executor (server or client). A client action has no server execute: the call streams to the browser that sent the turn, a registered handler validates it, acts, reads the interface back and answers a bounded result, and the same turn continues — so one turn can find a file on the server and open it in a panel, without a second registry, transport or orchestrator.

**When to use:** Use when an in-app assistant must operate live interface state (layout, focus, selection, navigation) as part of the same turn that reads or proposes changes to server data, and must report honestly whether the interface change happened.

**Capabilities:** agent actions · client-side tools · frontend tool execution · cross-surface agent turn · ui automation by registered actions · action discovery · dynamic tool availability · execution confirmation

[Explore its composition, dependencies, evidence and adoption plan](https://www.v10r.dev/ontology/agent-actions)

**Needs:** required llm-provider, relational-db (via deskbot-approval-gate, durable-step-execution)

## Avoid when

- The operation changes stored data — make it a server tool so approval, receipts and undo apply; a browser's word must never stand in for a write
- No user is watching the turn (a job, an external MCP client) — there is no browser to execute or answer
- The UI change is only a consequence of a server tool the model already called and the model does not need the outcome — a fire-and-forget desk effect is enough

## Alternatives

- **Server-derived UI effects on tool results (desk-ai-effects)** — prefer when the server already knows what the UI should do after its own tool ran, and no result has to reach the model
- **A server-held pending-action queue with a push channel and a result endpoint** — prefer when actions must reach a browser other than the one that sent the turn, or outlive the request — and you can afford shared state across instances

## Docs

- `docs/blueprint/ai/agent-actions.md` — The pattern and its decision record: axes, flow, alternatives, invariants, emulation ([GitHub](https://github.com/ApeDevil/v10r/blob/main/docs/blueprint/ai/agent-actions.md) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/docs/blueprint/ai/agent-actions.md))
- `docs/blueprint/ai/untrusted-content.md` — Why a browser-produced result is user-origin content ([GitHub](https://github.com/ApeDevil/v10r/blob/main/docs/blueprint/ai/untrusted-content.md) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/docs/blueprint/ai/untrusted-content.md))

## Code

- `src/lib/types/ai-tools.ts` — TOOL_MANIFEST: executor and the view risk beside every other tool fact ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/types/ai-tools.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/types/ai-tools.ts))
- `src/lib/client-actions/contract.ts` — ClientActionContract and the bounded ClientActionResult — framework-free ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/client-actions/contract.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/client-actions/contract.ts))
- `src/lib/client-actions/runner.ts` — Register/unmount, available(), run(): always answers, never throws, runs a call id once ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/client-actions/runner.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/client-actions/runner.ts))
- `src/lib/desk/arrange-actions.ts` — The Desk's three declarations, read by server and browser; the per-turn budget ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/desk/arrange-actions.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/desk/arrange-actions.ts))
- `src/lib/components/desk/arrange-action-handlers.ts` — Svelte adapter: precondition, act through the user's verbs, read back, report ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/components/desk/arrange-action-handlers.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/components/desk/arrange-action-handlers.ts))
- `src/lib/server/ai/tools/desk-arrange.ts` — Model-facing tools derived from the contracts, with no execute ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/ai/tools/desk-arrange.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/ai/tools/desk-arrange.ts))
- `src/lib/server/ai/capabilities/desk-arrange.ts` — Offered only when scope granted, handler advertised, budget left ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/ai/capabilities/desk-arrange.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/ai/capabilities/desk-arrange.ts))
- `src/lib/server/ai/client-action-results.ts` — The door a browser-produced result is read through before a model sees it ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/ai/client-action-results.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/ai/client-action-results.ts))
- `src/lib/components/desk/panels/bot/desk-bot-session.svelte.ts` — Runs a call once, writes the result into the thread, continues only for a step it settled ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/components/desk/panels/bot/desk-bot-session.svelte.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/components/desk/panels/bot/desk-bot-session.svelte.ts))

## Evidence

_What each check covers and its current result (generated ledger)._

- unit-test `src/lib/server/ai/client-actions.gate.test.ts` (2 selected test groups) — verifies (passed, current) · covers risk-executor-catalogue (partly), client-tool-not-server (partly), result-never-authorizes (partly) · claims: Every client action contract bounds its handler timeout to 1..10000 ms. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/ai/client-actions.gate.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/ai/client-actions.gate.test.ts))
- unit-test `src/lib/server/ai/client-actions.gate.test.ts` (1 selected test group) — verifies (passed, current) · covers client-tool-not-server (partly) ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/ai/client-actions.gate.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/ai/client-actions.gate.test.ts))
- unit-test `src/lib/server/ai/client-actions.gate.test.ts` (1 selected test group) — partially verifies (passed, current) · covers registered-operations-only (partly) · claims: The chatbot request schema drops clientActions and no chatbot manifest tool is client-executed. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/ai/client-actions.gate.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/ai/client-actions.gate.test.ts))
- unit-test `src/lib/client-actions/runner.test.ts` — partially verifies (passed, current) · covers requested-not-confirmed (partly), offer-conditions (partly), registered-operations-only (partly) · claims: A call id runs once: concurrent and repeated runs with the same id return the first result. parseClientActionResult reads unknown statuses, extra keys, oversized or nested observations and non-code codes as malformed_result. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/client-actions/runner.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/client-actions/runner.test.ts))
- unit-test `src/lib/components/desk/arrange-action-handlers.test.ts` — partially verifies (passed, current) · covers requested-not-confirmed (partly) · claims: desk_open_file never covers the conversation panel, honours placement right, brings an open file forward, and joins a tab at maximum dock depth. Handlers refuse a non-desk file id before lookup, a file type with no panel, unsaved work, the conversation panel and non-closable panels. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/components/desk/arrange-action-handlers.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/components/desk/arrange-action-handlers.test.ts))
- unit-test `src/lib/server/ai/client-action-results.test.ts` — verifies (passed, current) · covers client-tool-not-server (partly), requested-not-confirmed (partly), offer-conditions (partly) · claims: Only the last step is reported as a continuation, client errors become bounded failed results, and server tool parts are left untouched. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/ai/client-action-results.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/ai/client-action-results.test.ts))
- unit-test `src/lib/server/ai/chat-orchestrator.test.ts` (1 selected test group) — verifies (passed, current) · covers offer-conditions (partly), client-tool-not-server (partly), requested-not-confirmed (partly), result-never-authorizes (partly) · claims: A continuation into a conversation the caller does not own is refused 404 before any stream or save. A continuation streams under the client's message id with its own assistant row and trace, recording only the last step's results. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/ai/chat-orchestrator.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/ai/chat-orchestrator.test.ts))
- unit-test `src/lib/components/desk/panels/bot/desk-bot-session.svelte.test.ts` (2 selected test groups) — partially verifies (passed, current) · covers continue-only-settled (partly), offer-conditions (partly) · claims: A server search followed by desk_open_file opens the file in its own pane on a real dock, and the server reader reads the same observed result the dock shows. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/components/desk/panels/bot/desk-bot-session.svelte.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/components/desk/panels/bot/desk-bot-session.svelte.test.ts))
- unit-test `src/lib/components/desk/panels/bot/desk-bot-session.svelte.test.ts` (2 selected test groups) — supports claims only (passed, current; covers no invariant) · claims: The client approval and undo runs take the status route as the verdict, never regress a settled run, append the receipt once, deliver effects on attach, and refuse a second decision or undo in flight. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/components/desk/panels/bot/desk-bot-session.svelte.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/components/desk/panels/bot/desk-bot-session.svelte.test.ts))
- unit-test `src/lib/server/ai/client-actions.gate.test.ts` (1 selected test group) — partially verifies (passed, current) · covers registered-operations-only (partly) ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/ai/client-actions.gate.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/ai/client-actions.gate.test.ts))
- db-test `src/routes/api/ai/approval-authority.pglite.test.ts` (1 selected test group) — partially verifies (passed, current) · covers result-never-authorizes (partly) ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/routes/api/ai/approval-authority.pglite.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/routes/api/ai/approval-authority.pglite.test.ts))

## Invariants

- `risk-executor-catalogue` [partially verified] Every agent action is one catalogue entry declaring risk (what it changes) and executor (where it runs) separately; the forbidden combination — client-executed and data-changing — fails a gate test.
- `client-tool-not-server` [verified] A client-executed tool has no server execute, is never replayable by the approval door, and its result is user-origin content read through the contract before any model sees it.
- `requested-not-confirmed` [partially verified] Requested, executed and confirmed are distinct: a handler answers completed only for a state it observed after acting, and a call nobody answered is dropped, never assumed.
- `offer-conditions` [partially verified] A client action is offered only when its scope is granted, the requesting browser advertises a mounted handler for it, and the turn's action budget is not spent.
- `result-never-authorizes` [partially verified] A client action result never authorizes anything; every change to stored data stays a server tool behind the approval gate.
- `continue-only-settled` [partially verified] The client continues the turn on its own only for a client action it just settled — never for a step that ended on a server tool, so the approval boundary still waits for the user.
- `registered-operations-only` [partially verified] No action accepts a script, a selector or a free-form command; the model names registered operations with schema-validated input.

## Emulation notes

- Do not build a second registry or a push channel first: the turn's own response stream already ends in the one browser that asked. With the AI SDK that is a tool without execute plus onToolCall and addToolOutput.
- Write your own sendAutomaticallyWhen. The stock 'last assistant message is complete with tool calls' predicate also fires on steps that ended on a server tool and would resend a turn waiting at an approval.
- Before you continue, look for an open approval in the whole step: the session here still misses one beside a settled client action.
- On a continuation, start the stream with the client's existing assistant message id, or the SDK client appends a second bubble.
- Declare each action once (name, input schema, timeout) in a module neither side's framework appears in; derive the model-facing schema and the client-side validation from it.
- Let the model supply ids only; have the handler fetch names and types from an owner-scoped route as the signed-in user.
- Give the agent less than the user where a human would be asked first (unsaved work, the conversation's own panel).
- Bound client actions per user turn — each result starts another model request.
- Check the abort signal after every wait, or an action reported as timed out still acts.
- The thread comes from the browser here. If your server keeps it, store open calls and claim each result and decision once.
- WebMCP registerTool or a UI SDK action list can be generated from the same contracts for external agents; treat them as optional adapters, not as the architecture.

## Relationships

**Builds on (must be available; the target’s own equivalent satisfies it)**

- [AI tool manifest and harness split](ai-tool-harness.md) — Every action is one entry of the tool catalogue the harness owns.
- [AI surfaces](ai-surfaces.md) — Client actions stream to the browser that sent the turn of an agent surface.
- [Deskbot approval gate](deskbot-approval-gate.md) — Write actions are proposals approved by a person, never executed in the loop.
- [Untrusted-content boundary](untrusted-content-boundary.md) — A client action’s result is user-origin content and reaches the model only escaped.

**Applies (principles to review the work against)**

- [Design philosophy & three-tier theming](https://github.com/ApeDevil/v10r/blob/main/docs/pattern-library/design-philosophy.md) — Visual design decisions and new tokens in these records follow its content-first, accessibility-driven principles and the three-tier token layering.
- [Agent-harness audit lens](https://github.com/ApeDevil/v10r/blob/main/docs/pattern-library/agent-harness-lens.md) — Records that add or move an agent-harness primitive (loop, context, policy, tools) are audited with the lens, so each primitive has exactly one owning slice.

**Assumes (platform conventions in scope)**

- [Multi-client core](https://github.com/ApeDevil/v10r/blob/main/docs/pattern-library/multi-client-core.md) — Server-side records put their logic in a framework-free domain module behind thin adapters (UI, AI tools, REST, jobs).
- [Component-first UI system](https://github.com/ApeDevil/v10r/blob/main/docs/pattern-library/component-system.md) — UI records are built from the layered component system (component-first).

**Part of**

- [Agentic architecture](https://github.com/ApeDevil/v10r/blob/main/docs/pattern-library/agentic-architecture.md) (required)

**Built on by**

- [WebMCP publication of client actions](https://github.com/ApeDevil/v10r/blob/main/docs/pattern-library/webmcp.md)
- [AG-UI endpoint over the turn stream](https://github.com/ApeDevil/v10r/blob/main/docs/pattern-library/ag-ui-endpoint.md)


---

_Machine-readable record: `agent-actions` in `pattern-library/registry.json`._
