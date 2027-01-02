# Deskbot approval gate

> Generated from `pattern-library/registry.json` by `scripts/agent-skills/build.ts` — do not edit; change the registry and run `bun run skills:build`.

**Kind:** pattern — build it in the target project

**Category:** AI · **Tier:** deep · **Maturity (derived):** demonstrated · 3/8 invariants verified, 5 partial · **Risk:** high — the safety boundary for AI mutation

Write/destructive desk tools never mutate inside the agent loop; they return a requiresApproval sentinel that becomes a proposal (PlanCard), executed only via an approve-route replay that records the real approver and a receipt per step — and a plan that ran can be undone once, step by step, by compare-and-swap compensation.

**When to use:** Mandatory companion to any mutating AI tool: it converts 'the model wants to write' into an auditable human decision.

**Capabilities:** approval gate · human in the loop · mutating ai tools · proposals · plan gating · ai safety · undo · compensating transaction · change set

[Explore its composition, dependencies, evidence and adoption plan](https://www.v10r.dev/ontology/deskbot-approval-gate)

**Needs:** required llm-provider, relational-db

## Avoid when

- Every tool is read-only or a reversible create — requiresApproval gates write and destructive risk only, so nothing would become a proposal
- The agent runs unattended with no human to approve — proposals would sit pending and the mutation would never execute

## Alternatives

- **Mutate in the loop and rely on reversal (soft delete, pre-image revision)** — prefer when every mutation is cheaply reversible, as desk creates are, so an auto-approved in-loop run loses nothing

## Docs

- `docs/blueprint/ai/harness-lens.md` — Where the gate sits in the harness ([GitHub](https://github.com/ApeDevil/v10r/blob/main/docs/blueprint/ai/harness-lens.md) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/docs/blueprint/ai/harness-lens.md))
- `docs/blueprint/ai/desk-integration.md` — Proposal lifecycle in the desk ([GitHub](https://github.com/ApeDevil/v10r/blob/main/docs/blueprint/ai/desk-integration.md) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/docs/blueprint/ai/desk-integration.md))
- `docs/blueprint/ai/surfaces.md` — The one door, receipts, and undo ([GitHub](https://github.com/ApeDevil/v10r/blob/main/docs/blueprint/ai/surfaces.md) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/docs/blueprint/ai/surfaces.md))

## Code

- `src/lib/server/ai/tools/propose-plan.ts` — Proposal creation ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/ai/tools/propose-plan.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/ai/tools/propose-plan.ts))
- `src/lib/server/ai/tools/desk-execute.ts` — executeDeskToolCall — the one door ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/ai/tools/desk-execute.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/ai/tools/desk-execute.ts))
- `src/lib/server/ai/policy/governor.ts` — requiresApproval(risk): write/destructive gated, read/create not ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/ai/policy/governor.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/ai/policy/governor.ts))
- `src/routes/api/ai/proposals/[id]/approve/+server.ts` — Approve-route replay ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/routes/api/ai/proposals/[id]/approve/+server.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/routes/api/ai/proposals/[id]/approve/+server.ts))
- `src/lib/server/ai/proposals/execute-proposal.ts` — Replay: receipt + recovery point per step, fenced ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/ai/proposals/execute-proposal.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/ai/proposals/execute-proposal.ts))
- `src/lib/server/ai/proposals/revert-proposal.ts` — Undo: chained compare-and-swap compensation with revert receipts ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/ai/proposals/revert-proposal.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/ai/proposals/revert-proposal.ts))
- `src/routes/api/ai/proposals/[id]/revert/+server.ts` — Undo route — one revert per proposal ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/routes/api/ai/proposals/[id]/revert/+server.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/routes/api/ai/proposals/[id]/revert/+server.ts))
- `src/lib/server/ai/proposals/lifecycle.ts` — Approve, reject, read and undo, each for the owner only ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/ai/proposals/lifecycle.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/ai/proposals/lifecycle.ts))

## Evidence

_What each check covers and its current result (generated ledger)._

- unit-test `src/lib/server/ai/tools/desk-gated.test.ts` (5 selected test groups) — partially verifies (passed, current) · covers tool-layer-sentinel (partly) · claims: Gated tools check ownership with the closure userId and return errors for missing or wrong-type targets. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/ai/tools/desk-gated.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/ai/tools/desk-gated.test.ts))
- unit-test `src/lib/server/ai/tools/desk-gated.test.ts` (3 selected test groups) — supports claims only (passed, current; covers no invariant) · claims: desk_get_open_panels maps the injected layout, a long-document rewrite is redirected to desk_edit_markdown, and desk_propose_plan steps require args and carry no risk field. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/ai/tools/desk-gated.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/ai/tools/desk-gated.test.ts))
- unit-test `src/lib/server/ai/tools/desk-execute.test.ts` (2 selected test groups) — verifies (passed, current) · covers approval-binds-execution (partly) ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/ai/tools/desk-execute.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/ai/tools/desk-execute.test.ts))
- unit-test `src/lib/server/ai/tools/desk-execute.test.ts` (3 selected test groups) — supports claims only (passed, current; covers no invariant) · claims: executeDeskToolCall normalises cell case, refuses unshowable addresses and empty args before the database, rejects unknown tools, and converts exceptions into failed outcomes. It derives the same desk effects from a live run and a persisted receipt, and every executable tool declares a scope and a recovery. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/ai/tools/desk-execute.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/ai/tools/desk-execute.test.ts))
- unit-test `src/lib/server/ai/policy/governor.test.ts` — partially verifies (passed, current) · covers tool-layer-sentinel (partly) ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/ai/policy/governor.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/ai/policy/governor.test.ts))
- db-test `src/lib/server/ai/proposals/execute-proposal.pglite.test.ts` (3 selected test groups) — verifies (passed, current) · covers approval-binds-execution (partly) ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/ai/proposals/execute-proposal.pglite.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/ai/proposals/execute-proposal.pglite.test.ts))
- db-test `src/lib/server/ai/proposals/execute-proposal.pglite.test.ts` (1 selected test group) — partially verifies (passed, current) · covers interrupted-run-fenced (partly) ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/ai/proposals/execute-proposal.pglite.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/ai/proposals/execute-proposal.pglite.test.ts))
- db-test `src/lib/server/ai/proposals/execute-proposal.pglite.test.ts` (3 selected test groups) — supports claims only (passed, current; covers no invariant) · claims: A step whose receipt write fails is rolled back, a step with an existing receipt is never rerun, and a settled outcome is rebuilt from its receipts. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/ai/proposals/execute-proposal.pglite.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/ai/proposals/execute-proposal.pglite.test.ts))
- db-test `src/lib/server/ai/proposals/revert-proposal.pglite.test.ts` (4 selected test groups) — partially verifies (passed, current) · covers undo-is-compensation (partly) ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/ai/proposals/revert-proposal.pglite.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/ai/proposals/revert-proposal.pglite.test.ts))
- db-test `src/lib/server/ai/proposals/revert-proposal.pglite.test.ts` (6 selected test groups) — verifies (passed, current) · covers undo-owner-only, undo-outside-tool-surface (partly) ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/ai/proposals/revert-proposal.pglite.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/ai/proposals/revert-proposal.pglite.test.ts))
- unit-test `src/lib/components/desk/panels/bot/desk-bot-session.svelte.test.ts` (2 selected test groups) — supports claims only (passed, current; covers no invariant) · claims: The client takes the status route as the verdict for approval and undo, appends the receipt and undo messages once, refreshes affected files, and refuses a second decision or undo while one is in flight. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/components/desk/panels/bot/desk-bot-session.svelte.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/components/desk/panels/bot/desk-bot-session.svelte.test.ts))
- unit-test `src/lib/components/desk/panels/bot/desk-bot-session.svelte.test.ts` (2 selected test groups) — supports claims only (passed, current; covers no invariant) · claims: The session does not auto-resend a turn that ended on a server tool returning requiresApproval. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/components/desk/panels/bot/desk-bot-session.svelte.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/components/desk/panels/bot/desk-bot-session.svelte.test.ts))
- db-test `src/lib/server/ai/proposals/execute-proposal.pglite.test.ts` (4 selected test groups) — verifies (passed, current) · covers approval-binds-execution (partly), undo-is-compensation (partly) ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/ai/proposals/execute-proposal.pglite.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/ai/proposals/execute-proposal.pglite.test.ts))
- db-test `src/lib/server/ai/proposals/lifecycle.pglite.test.ts` (1 selected test group) — partially verifies (passed, current) · covers approval-binds-execution (partly), undo-owner-only (partly), approval-single-use (partly) ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/ai/proposals/lifecycle.pglite.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/ai/proposals/lifecycle.pglite.test.ts))
- unit-test `src/lib/server/ai/proposals/approval-boundary.test.ts` (2 selected test groups) — partially verifies (passed, current) · covers tool-layer-sentinel (partly) ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/ai/proposals/approval-boundary.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/ai/proposals/approval-boundary.test.ts))
- unit-test `src/lib/server/ai/tool-approval.gate.test.ts` (1 selected test group) — partially verifies (passed, current) · covers tool-layer-sentinel (partly) ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/ai/tool-approval.gate.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/ai/tool-approval.gate.test.ts))
- unit-test `src/lib/server/ai/proposals/plan-validation.test.ts` (1 selected test group) — supports claims only (passed, current; covers no invariant) · claims: A plan with a read step, an unknown tool, bad arguments, a missing file or a target of the wrong kind is refused before a card is shown. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/ai/proposals/plan-validation.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/ai/proposals/plan-validation.test.ts))
- unit-test `src/lib/server/ai/tool-approval.gate.test.ts` (1 selected test group) — verifies (passed, current) · covers undo-outside-tool-surface (partly) ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/ai/tool-approval.gate.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/ai/tool-approval.gate.test.ts))
- db-test `src/lib/server/ai/proposals/approval-model.pglite.test.ts` (1 selected test group) — partially verifies (passed, current) · covers approval-single-use (partly), undo-owner-only (partly) ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/ai/proposals/approval-model.pglite.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/ai/proposals/approval-model.pglite.test.ts))
- unit-test `src/lib/server/ai/capabilities/desk-plan.test.ts` (2 selected test groups) — partially verifies (passed, current) · covers planning-is-soft (partly) ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/ai/capabilities/desk-plan.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/ai/capabilities/desk-plan.test.ts))
- db-test `src/routes/api/ai/approval-authority.pglite.test.ts` (1 selected test group) — verifies (passed, current) · covers approval-binds-execution (partly), undo-outside-tool-surface (partly) ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/routes/api/ai/approval-authority.pglite.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/routes/api/ai/approval-authority.pglite.test.ts))

## Invariants

- `tool-layer-sentinel` [partially verified] The hard gate is at the tool layer — write/destructive tools return a requiresApproval sentinel; requiresApproval(risk) is the single rule.
- `planning-is-soft` [partially verified] Planning is soft guidance, not the gate — shouldRequirePlan only decides whether to instruct the model to plan.
- `approval-binds-execution` [verified] Approval binds execution — the persisted args replay under the scopes frozen at proposal time, against the reviewed baseline (moved on only by the plan’s own earlier steps on the same file), and no model turn follows: the door writes a deterministic execution receipt message.
- `interrupted-run-fenced` [partially verified] A run healed to failed('interrupted') is fenced: each step's transaction locks the proposal and refuses unless it is still executing, so a stalled executor cannot commit behind the terminal status.
- `undo-is-compensation` [partially verified] Undo is compensation, not rollback: one compensating step per receipt, in reverse, each a compare-and-swap against the state the plan left (chained per file) — work the user did since is reported as a conflict, never overwritten.
- `undo-outside-tool-surface` [verified] Undo never widens the model's surface: restores go to the desk domain directly as the asking user, outside executeDeskToolCall and the tool manifest.
- `undo-owner-only` [verified] The one undo a plan has belongs to the owner of its conversation — checked in the claim itself, so no door can spend it for someone else; a plan whose steps recorded no recovery point is refused rather than 'undone' as a no-op.
- `approval-single-use` [partially verified] An approval is claimed once, by the owner of its conversation, before it expires on the database clock; every later or concurrent claim is refused.

## Emulation notes

- An earlier design (inline ConfirmCard with a model-minted confirmed=false→true handshake) was superseded and never shipped — do not emulate it; the proposal→approve flow is the proven shape.
- Record who approved and when at the approve route — the audit trail is the point.
- Capture what an undo needs when the step runs (its recovery point, on the receipt, in the same transaction) — reconstructing it later from the current file is guessing.
- Key the revert receipt by the forward step it undoes, with a foreign key onto that receipt: a revert of a step that never ran, or a second undo of one step, then cannot be written at all.
- When one plan has two steps on the same file, chain the reviewed baseline on what the earlier step left. Comparing both with the original version makes the plan conflict with itself; dropping the check hides a real edit by the user.
- Recognise an approval request by the identity of the object the gate issued, not by its shape: stored content relayed by a tool can have the same shape.
- A gate for one change at a time needs neither durable steps nor undo: claim, change and approval record fit one transaction. Show the person the stored arguments, not only a description the model wrote.
- Start work that follows a stored change only after the commit: started earlier it still sees the old state. Undo compares revisions, not texts.

## Relationships

**Builds on (must be available; the target’s own equivalent satisfies it)**

- [AI tool manifest and harness split](ai-tool-harness.md) — The gate lives at the tool layer: write tools return a sentinel instead of mutating inside the agent loop.
- [AI surfaces](ai-surfaces.md) — Proposals belong to the mutating agent surface; the read-only chatbot never creates one.

**Composes (constituents of its solution)**

- [Durable step execution](https://github.com/ApeDevil/v10r/blob/main/docs/pattern-library/durable-step-execution.md) — required: An approved plan executes step by step with a claim, a lease and a receipt per step, and can be compensated once.

**Applies (principles to review the work against)**

- [Agent-harness audit lens](https://github.com/ApeDevil/v10r/blob/main/docs/pattern-library/agent-harness-lens.md) — Records that add or move an agent-harness primitive (loop, context, policy, tools) are audited with the lens, so each primitive has exactly one owning slice.

**Assumes (platform conventions in scope)**

- [Multi-client core](https://github.com/ApeDevil/v10r/blob/main/docs/pattern-library/multi-client-core.md) — Server-side records put their logic in a framework-free domain module behind thin adapters (UI, AI tools, REST, jobs).

**Built on by**

- [Deskbot](https://github.com/ApeDevil/v10r/blob/main/docs/pattern-library/ai-deskbot.md)
- [Untrusted-content boundary](untrusted-content-boundary.md)
- [Agent actions](agent-actions.md)
- [MCP client](https://github.com/ApeDevil/v10r/blob/main/docs/pattern-library/mcp-client.md)
- [Agent to agent](https://github.com/ApeDevil/v10r/blob/main/docs/pattern-library/agent-to-agent.md)

**Referenced by**

- [Contributions from outside](https://github.com/ApeDevil/v10r/blob/main/docs/pattern-library/outside-contributions.md)


---

_Machine-readable record: `deskbot-approval-gate` in `pattern-library/registry.json`._
