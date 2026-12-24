---
title: "AI desk effects"
description: "AI tool results dispatch typed desk effects (open or focus a file's panel, refresh a file or the explorer, mark a tab) through an EffectActions facade; the…"
category: "Desk Workspace"
---

# AI desk effects

> Generated from `pattern-library/registry.json` — do not edit by hand; change the registry and run `bun run patterns:build`.

_Index card — the docs below are the canonical explanation; deep-tier pattern pages additionally carry invariants and emulation notes._

**Kind:** pattern — build it in the target project

**Category:** Desk Workspace · **Tier:** light · **Maturity (derived):** demonstrated (health: 1 unverified-showcase) · **Risk:** low — effects are client-side; mutations sit behind the deskbot approval gate

AI tool results dispatch typed desk effects (open or focus a file's panel, refresh a file or the explorer, mark a tab) through an EffectActions facade; the dispatcher returns applied/failed per effect and failures surface in the I/O Log panel instead of being swallowed.

**When to use:** Use when an AI assistant should manipulate a live UI workspace: effects go through the same single-writer actions as user input, so AI behavior stays consistent with direct manipulation.

**Capabilities:** ai-driven ui effects · tool result dispatch

[Explore its composition, dependencies, evidence and adoption plan](/ontology/desk-ai-effects)

**Needs:** required llm-provider (via ai-deskbot, ai-surfaces, ai-tool-harness, deskbot-approval-gate), relational-db (via ai-deskbot, desk-workspace, deskbot-approval-gate, durable-step-execution)

## Avoid when

- The assistant must learn whether the workspace did it: that is a client action with a reported result, not an effect

## Alternatives

- **Client-side tools that return a result (AI SDK onToolCall)** — prefer when the next model step depends on what the interface did

## Docs

- `docs/blueprint/desk/README.md` — § Desk Effect Contract + DeskBus ai:* channels ([GitHub](https://github.com/ApeDevil/v10r/blob/main/docs/blueprint/desk/README.md) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/docs/blueprint/desk/README.md))

## Code

- `src/lib/components/desk/dispatch-desk-effect.ts` — Effect dispatcher over the EffectActions facade; boolean result per effect ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/components/desk/dispatch-desk-effect.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/components/desk/dispatch-desk-effect.ts))
- `src/lib/components/desk/io-log.state.svelte.ts` — I/O Log state — where failed effects surface ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/components/desk/io-log.state.svelte.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/components/desk/io-log.state.svelte.ts))

## Evidence

_What each check covers and its current result (generated ledger; proven = every declared invariant is verified by applicable, current evidence; not mathematical proof and not a claim of universal correctness)._

- unit-test `src/lib/components/desk/dispatch-desk-effect.test.ts` (1 selected test group) — supports claims only (passed, current; covers no invariant) · claims: desk:open_panel adds a panel with id <type>-<fileId> when no panel shows the file, and focuses the existing instance (whatever id it carries) instead of adding when one does. desk:refresh_file and desk:refresh_explorer publish ai:refresh_file / ai:refresh_explorer on the bus; desk:tab_indicator sets ai-modified for modified and clears it otherwise, and reports applied with no open panel. An unknown effect type, null or undefined returns false (not applied) without throwing or calling any action. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/components/desk/dispatch-desk-effect.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/components/desk/dispatch-desk-effect.test.ts))
- unit-test `src/lib/components/desk/dispatch-desk-effect.test.ts` (1 selected test group) — supports claims only (passed, current; covers no invariant) · claims: On a real dock, an open effect focuses the file's panel once whatever its id, reopens it when it was closed first, and a tab mark for a closed panel changes nothing. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/components/desk/dispatch-desk-effect.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/components/desk/dispatch-desk-effect.test.ts))

## Proof

- [`/showcases/desk`](/showcases/desk)

## Relationships

**Builds on (must be available; the target’s own equivalent satisfies it)**

- [Desk workspace](/docs/pattern-library/desk-workspace) — Effects open, focus and refresh panels of the workspace.
- [Deskbot](/docs/pattern-library/ai-deskbot) — The effects are dispatched from the deskbot’s tool results.

**Applies (principles to review the work against)**

- [Design philosophy & three-tier theming](/docs/pattern-library/design-philosophy) — Visual design decisions and new tokens in these records follow its content-first, accessibility-driven principles and the three-tier token layering.

**Assumes (platform conventions in scope)**

- [Component-first UI system](/docs/pattern-library/component-system) — UI records are built from the layered component system (component-first); they assume it rather than build it.


---

_Machine-readable record: `desk-ai-effects` in `pattern-library/registry.json`._
