---
title: "Generative UI"
description: "The model composes interfaces as A2UI v1.0 data from a closed catalog the application defines; a policy and the official validator refuse anything outside it…"
category: "AI"
---

# Generative UI

> Generated from `pattern-library/registry.json` — change it there and run `bun run patterns:build`.

**Kind:** pattern — build it in the target project

**Category:** AI · **Tier:** deep · **Maturity (derived):** demonstrated (health: 1 unscoped · 1 unverified-showcase) · 1/6 invariants verified, 5 partial · **Risk:** medium — fresh 0.x core that breaks often; pinned exactly and gated

The model composes interfaces as A2UI v1.0 data from a closed catalog the application defines; a policy and the official validator refuse anything outside it; a lazy Svelte 5 adapter over the lit-free core of @a2ui/web_core renders it with the app's own components and tokens, binds inputs locally and emits bounded view-risk actions. The catalog has a general section (layout, text, notices, disclosure, form fields with bound errors, a data-table bar chart, progress) and a domain section a derived app replaces. Each press carries an event id and a submission key, and is admitted once against the persisted conversation by a claimed row id, so a retry or double click starts no second turn. The human-facing record stays separate from the model prompt. A2UI Express is the model-output language (about 40 % fewer tokens than A2UI JSON, measured).

**When to use:** Use when the shape of an answer depends on the question and must be interactive — forms for missing inputs, comparisons, choices, updates to what is on screen.

**Capabilities:** generative ui · a2ui renderer · component catalog · declarative ui validation · surface actions · idempotent surface actions · multi-turn surface evaluation

[Explore its composition, dependencies, evidence and adoption plan](/ontology/generative-ui)

**Needs:** required llm-provider, relational-db (via deskbot-approval-gate, durable-step-execution)

## Avoid when

- The shape is known in advance — a fixed card fed structured data is cheaper and needs no catalog prompt
- The interface must persist data on its own — surfaces only emit events

## Alternatives

- **json-render with its official Svelte renderer** — prefer when bundle size dominates and no A2UI interop is needed
- **MCP Apps (sandboxed HTML)** — prefer when the view is a full application a third party ships

## Docs

- [docs/blueprint/ai/generative-ui.md](/docs/blueprint/ai/generative-ui) — Roles, catalog sections, measured comparison, security model, dedup rules, evaluation ([GitHub](https://github.com/ApeDevil/v10r/blob/main/docs/blueprint/ai/generative-ui.md) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/docs/blueprint/ai/generative-ui.md))

## Code

- `src/lib/generative-ui//` — Catalog (general + domain sections), limits, policy, surface action record and submission key ([GitHub](https://github.com/ApeDevil/v10r/tree/main/src/lib/generative-ui/) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/tree/main/src/lib/generative-ui/))
- `src/lib/components/composites/generative-surface//` — Lazy Svelte renderer ([GitHub](https://github.com/ApeDevil/v10r/tree/main/src/lib/components/composites/generative-surface/) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/tree/main/src/lib/components/composites/generative-surface/))
- `src/lib/server/ai/generative-ui//` — Express compiler, prompt, render_surface tool, surface history, surface action door ([GitHub](https://github.com/ApeDevil/v10r/tree/main/src/lib/server/ai/generative-ui/) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/tree/main/src/lib/server/ai/generative-ui/))

## Evidence

_What each check covers and its current result (generated ledger)._

- unit-test `src/lib/generative-ui/generative-ui.gate.test.ts` (1 selected test group) — partially verifies (passed, current) · covers surface-is-data (partly) ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/generative-ui/generative-ui.gate.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/generative-ui/generative-ui.gate.test.ts))
- unit-test `src/lib/generative-ui/generative-ui.gate.test.ts` (2 selected test groups) — partially verifies (passed, current) · covers renderer-lit-free-lazy (partly) ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/generative-ui/generative-ui.gate.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/generative-ui/generative-ui.gate.test.ts))
- unit-test `src/lib/generative-ui/generative-ui.gate.test.ts` (3 selected test groups) — supports claims only (passed, current; covers no invariant) · claims: The scan covers more than ten source files, @a2ui/agent is imported only under src/lib/server or scripts, and catalog schemas are the app's zod 3 and refuse an onClick field. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/generative-ui/generative-ui.gate.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/generative-ui/generative-ui.gate.test.ts))
- unit-test `src/lib/generative-ui/policy.test.ts` (1 selected test group) — partially verifies (passed, current) · covers surface-is-data (partly) ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/generative-ui/policy.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/generative-ui/policy.test.ts))
- unit-test `src/lib/generative-ui/policy.test.ts` (1 selected test group) — partially verifies (passed, current) · covers surface-is-data (partly) ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/generative-ui/policy.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/generative-ui/policy.test.ts))
- unit-test `src/lib/generative-ui/policy.test.ts` (4 selected test groups) — partially verifies (passed, current) · covers policy-before-core (partly) ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/generative-ui/policy.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/generative-ui/policy.test.ts))
- unit-test `src/lib/generative-ui/policy.test.ts` (1 selected test group) — verifies (passed, current) · covers press-not-approval (partly) ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/generative-ui/policy.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/generative-ui/policy.test.ts))
- unit-test `src/lib/components/composites/generative-surface/rendered-surface.state.svelte.test.ts` (2 selected test groups) — partially verifies (passed, current) · covers policy-before-core (partly) · claims: The session renders scenarios into resolved catalog components, binds inputs two ways, applies follow-ups incrementally and streams with placeholders. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/components/composites/generative-surface/rendered-surface.state.svelte.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/components/composites/generative-surface/rendered-surface.state.svelte.test.ts))
- unit-test `src/lib/components/composites/generative-surface/rendered-surface.state.svelte.test.ts` (2 selected test groups) — supports claims only (passed, current; covers no invariant) · claims: web_core alone applies a batch partially; the session deletes and recreates surfaces, restores from a snapshot with user edits, replays a stored log to the same refusals, and refuses a snapshot that fails the policy. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/components/composites/generative-surface/rendered-surface.state.svelte.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/components/composites/generative-surface/rendered-surface.state.svelte.test.ts))
- unit-test `src/lib/server/ai/generative-ui/compile-surface.test.ts` — partially verifies (passed, current) · covers policy-before-core (partly) · claims: JSON and Express sources compile to the same surface, follow-ups compile only as updates of a shown surface, and the render_surface tool returns refusals as its result. Express naming a component outside the catalog or another surface, oversized sources and unparseable JSON are refused, and the renderer state never aliases caller messages. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/ai/generative-ui/compile-surface.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/ai/generative-ui/compile-surface.test.ts))
- unit-test `src/lib/server/ai/generative-ui/surface-action-door.test.ts` (1 selected test group) — verifies (passed, current) · covers press-not-approval (partly) · claims: Presses on unknown, stale, deleted or forged-render surfaces, from unknown or non-Button sources, or with undeclared events are refused, and context cannot close the untrusted boundary. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/ai/generative-ui/surface-action-door.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/ai/generative-ui/surface-action-door.test.ts))
- unit-test `src/lib/server/ai/generative-ui/surface-action-door.test.ts` (1 selected test group) — partially verifies (passed, current) · covers press-admitted-once (partly), human-record-model-view (partly) ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/ai/generative-ui/surface-action-door.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/ai/generative-ui/surface-action-door.test.ts))
- unit-test `src/lib/server/ai/generative-ui/surface-action-door.test.ts` (2 selected test groups) — partially verifies (passed, current) · covers human-record-model-view (partly) ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/ai/generative-ui/surface-action-door.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/ai/generative-ui/surface-action-door.test.ts))
- unit-test `src/lib/server/ai/generative-ui/surface-conversation.test.ts` — partially verifies (passed, current) · covers press-admitted-once (partly) · claims: A scripted thread tracks several surfaces independently, refuses crafted presses, recovers from invalid model output on the same surface, and a restored conversation enforces the same presses. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/ai/generative-ui/surface-conversation.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/ai/generative-ui/surface-conversation.test.ts))
- browser-test `tests/browser/interop-lab.spec.ts` — passed, scope not established (counts for nothing) · scope not established ([GitHub](https://github.com/ApeDevil/v10r/blob/main/tests/browser/interop-lab.spec.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/tests/browser/interop-lab.spec.ts))
- db-test `src/routes/api/ai/approval-authority.pglite.test.ts` (1 selected test group) — verifies (passed, current) · covers press-not-approval (partly) ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/routes/api/ai/approval-authority.pglite.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/routes/api/ai/approval-authority.pglite.test.ts))

## Proof

- [`/showcases/interop`](/showcases/interop) — Agentic Interoperability Lab — each section labels itself live, fixture or recorded

## Invariants

- `surface-is-data` [partially verified] A surface is data rendered by the app's own components: no HTML injection, no script URLs, no catalog functions.
- `policy-before-core` [partially verified] Every batch passes the policy (size, depth, cycles, bindings, catalog) before the protocol core sees it.
- `press-not-approval` [verified] A surface action is a bounded view-risk event; a button press is never an approval.
- `press-admitted-once` [partially verified] A press is admitted once: the same event id or the same submission key against the persisted conversation is refused, and the admitted row's id is claimed atomically.
- `human-record-model-view` [partially verified] What the user sees for a press and what the model reads are separate: the persisted row keeps the human record, the model gets the event as wrapped untrusted content.
- `renderer-lit-free-lazy` [partially verified] The renderer never imports Lit or the protocol's own web-component catalog, and loads only when a surface is shown.

## Emulation notes

- Build your own catalog over your components; the protocol's basic catalog module pulls in a web-component framework at import time.
- Measure the catalog prompt, not only the payload: it is the larger token cost.
- Keep the general section and replace the domain section with your product's own components; give every chart a text alternative by drawing it as data.
- The policy, limits and action contract are six files that need only a schema library; port those first, then your own catalog and renderer.

## Relationships

**Builds on (must be available; the target’s own equivalent satisfies it)**

- [Component-first UI system](/docs/pattern-library/component-system) — The closed catalogue renders through the app's own components and tokens; any component library with a closed catalogue satisfies it.
- [Untrusted-content boundary](/docs/pattern-library/untrusted-content-boundary) — Model-composed surfaces are untrusted data: policy and validator refuse anything outside the catalogue.

**Applies (principles to review the work against)**

- [Design philosophy & three-tier theming](/docs/pattern-library/design-philosophy) — Visual design decisions and new tokens in these records follow its content-first, accessibility-driven principles and the three-tier token layering.

**Assumes (platform conventions in scope)**

- [Multi-client core](/docs/pattern-library/multi-client-core) — Server-side records put their logic in a framework-free domain module behind thin adapters (UI, AI tools, REST, jobs).

**Part of**

- [Agentic architecture](/docs/pattern-library/agentic-architecture) (conditional)


---

_Machine-readable record: `generative-ui` in `pattern-library/registry.json`._
