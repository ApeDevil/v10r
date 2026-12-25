---
title: "AI tool manifest and harness split"
description: "Tool definitions are thin wrappers whose risk-tier metadata and per-surface membership live in a registry, with harness concerns (agent loop, compaction…"
category: "AI"
---

# AI tool manifest and harness split

> Generated from `pattern-library/registry.json` — do not edit by hand; change the registry and run `bun run patterns:build`.

**Kind:** pattern — build it in the target project

**Category:** AI · **Tier:** deep · **Maturity (derived):** demonstrated · 2/4 invariants verified, 2 partial · **Risk:** high — governs what an LLM is allowed to execute

Tool definitions are thin wrappers whose risk-tier metadata and per-surface membership live in a registry, with harness concerns (agent loop, compaction, policy) factored out separately.

**When to use:** Use as soon as an LLM gets tools: the manifest/harness split is what keeps tool permissions auditable and surfaces honest.

**Capabilities:** ai tools · tool calling · tool registry · tool risk metadata · agent loop · tool manifest

[Explore its composition, dependencies, evidence and adoption plan](/ontology/ai-tool-harness)

**Needs:** required llm-provider · v10r's implementation uses relational-db

## Avoid when

- The model gets no tools — a plain completion has no execution, risk tier or compaction for a harness to govern
- A developer CLI or IDE agent — this is the product-embedded subset; SKILL.md files and visible subagent delegation were left out on purpose

## Alternatives

- **Adopt a full agent framework (Mastra) for loop, tools and memory** — prefer when the bot's scope is large enough that the framework's weight pays back over hand-owned loop, policy and compaction seams
- **Per-tool needsApproval flags on the AI SDK tool definitions** — prefer when there are only one or two mutating tools, so approval fatigue has no room to build up

## Docs

- [docs/blueprint/ai/surfaces.md](/docs/blueprint/ai/surfaces) — Tool calling and per-surface tool membership ([GitHub](https://github.com/ApeDevil/v10r/blob/main/docs/blueprint/ai/surfaces.md) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/docs/blueprint/ai/surfaces.md))
- [docs/blueprint/ai/harness-lens.md](/docs/blueprint/ai/harness-lens) — Harness audit lens: loop, policy, compaction ([GitHub](https://github.com/ApeDevil/v10r/blob/main/docs/blueprint/ai/harness-lens.md) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/docs/blueprint/ai/harness-lens.md))

## Code

- `src/lib/server/ai/tools/index.ts` — chatbotToolMeta/deskbotToolMeta, derived from TOOL_MANIFEST ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/ai/tools/index.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/ai/tools/index.ts))
- `src/lib/types/ai-tools.ts` — TOOL_MANIFEST: risk, surface, origin and reach per tool ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/types/ai-tools.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/types/ai-tools.ts))
- `src/lib/server/ai/policy/governor.ts` — requiresApproval(risk) — the stated rule; shouldRequirePlan lives in capabilities/desk-plan.ts ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/ai/policy/governor.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/ai/policy/governor.ts))
- `src/lib/server/ai/tool-leak-guard.ts` — Guard against tool/surface leakage ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/ai/tool-leak-guard.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/ai/tool-leak-guard.ts))
- `src/lib/server/ai/loop/compact.ts` — Loop compaction (harness side) ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/ai/loop/compact.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/ai/loop/compact.ts))
- `src/lib/server/ai/policy/step-budget.ts` — answerOnLastStep(): the last allowed step runs without tools ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/ai/policy/step-budget.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/ai/policy/step-budget.ts))
- `src/lib/server/ai/tools/desk-execute.ts` — executeDeskToolCall: the one mutation door ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/ai/tools/desk-execute.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/ai/tools/desk-execute.ts))

## Evidence

_What each check covers and its current result (generated ledger; proven = every declared invariant is verified by applicable, current evidence; not mathematical proof and not a claim of universal correctness)._

- unit-test `src/lib/server/ai/tools/index.test.ts` — supports claims only (passed, current; covers no invariant) · claims: chatbotToolMeta and deskbotToolMeta hold exactly their surface's manifest tools; every deskbot entry carries a scope and no chatbot entry has one. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/ai/tools/index.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/ai/tools/index.test.ts))
- unit-test `src/lib/server/ai/policy/governor.test.ts` — partially verifies (passed, current) · covers risk-tier-approval (partly) ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/ai/policy/governor.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/ai/policy/governor.test.ts))
- unit-test `src/lib/server/ai/tool-leak-guard.test.ts` — supports claims only (passed, current; covers no invariant) · claims: stripTextualToolCall and the stream guard remove textual tool-call leaks while leaving legitimate prose and non-text parts untouched. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/ai/tool-leak-guard.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/ai/tool-leak-guard.test.ts))
- unit-test `src/lib/server/ai/loop/compact.test.ts` — supports claims only (passed, current; covers no invariant) · claims: Oversized tool results become ref projections within a compaction context, resolvable by resolveRef, scoped to the top-level run. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/ai/loop/compact.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/ai/loop/compact.test.ts))
- unit-test `src/lib/server/ai/tool-approval.gate.test.ts` (1 selected test group) — partially verifies (passed, current) · covers risk-tier-approval (partly) ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/ai/tool-approval.gate.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/ai/tool-approval.gate.test.ts))
- unit-test `src/lib/server/ai/tool-approval.gate.test.ts` (1 selected test group) — partially verifies (passed, current) · covers single-mutation-door (partly) ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/ai/tool-approval.gate.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/ai/tool-approval.gate.test.ts))
- unit-test `src/lib/server/ai/profile/profile.test.ts` (1 selected test group) — verifies (passed, current) · covers profile-step-budget ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/ai/profile/profile.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/ai/profile/profile.test.ts))
- unit-test `src/lib/server/ai/policy/step-budget.test.ts` — verifies (passed, current) · covers last-step-answers ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/ai/policy/step-budget.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/ai/policy/step-budget.test.ts))

## Invariants

- `risk-tier-approval` [partially verified] Risk-tiered approval gates, not per-tool needsApproval flags — approval fatigue is reproducible; the tier rule is the working pattern.
- `single-mutation-door` [partially verified] Every tool call that changes data runs through one function, which checks scope and approval (executeDeskToolCall in v10r).
- `profile-step-budget` [verified] Every profile states a step budget per scope and the loop stops at it (v10r: 3 for reading, 5 for changes).
- `last-step-answers` [verified] The last step the budget allows gets no tools, so a turn ends in an answer and not in an unanswered call.

## Emulation notes

- Check a call in this order: surface, input, approval, time limit, then shorten the result.
- Write the drift-guard test early — it is what keeps the manifest honest as tools accumulate.
- Withhold tools on the last step by listing none as active; forbidding them through toolChoice makes ai 7 throw when a model calls one anyway.
- Steps are only one budget: bound time too, as v10r does per model call with a deadline. Return a failed or timed-out tool to the model as a short result without the raw error, or one bad tool ends the turn.
- Compaction here shortens single tool results, and its refs live for one request. It does not keep what was agreed early in a long conversation; v10r only sends the last turns.

## Relationships

**Applies (principles to review the work against)**

- [Agent-harness audit lens](/docs/pattern-library/agent-harness-lens) — Records that add or move an agent-harness primitive (loop, context, policy, tools) are audited with the lens, so each primitive has exactly one owning slice.

**Assumes (platform conventions in scope)**

- [Multi-client core](/docs/pattern-library/multi-client-core) — Server-side records put their logic in a framework-free domain module behind thin adapters (UI, AI tools, REST, jobs); they assume this layering instead of rebuilding it.

**Built on by**

- [AI surfaces](/docs/pattern-library/ai-surfaces)
- [Deskbot approval gate](/docs/pattern-library/deskbot-approval-gate)
- [Untrusted-content boundary](/docs/pattern-library/untrusted-content-boundary)
- [Agent actions](/docs/pattern-library/agent-actions)
- [MCP client](/docs/pattern-library/mcp-client)


---

_Machine-readable record: `ai-tool-harness` in `pattern-library/registry.json`._
