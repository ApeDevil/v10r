---
title: "Toasts"
description: "Ephemeral, stacking feedback messages (success/error/warning/info) shown in response to user-initiated actions, distinct from the persistent notification…"
category: "App Shell & Navigation"
---

# Toasts

> Generated from `pattern-library/registry.json` — change it there and run `bun run patterns:build`.

**Kind:** pattern — build it in the target project

**Category:** App Shell & Navigation · **Tier:** deep · **Maturity (derived):** demonstrated (health: 1 unverified-showcase) · 1/4 invariants verified, 2 partial · **Risk:** low — structural pattern, no external services

Ephemeral, stacking feedback messages (success/error/warning/info) shown in response to user-initiated actions, distinct from the persistent notification center.

**When to use:** Reach for it when giving immediate feedback for a user action such as a save, delete, or copy, optionally with an undo affordance.

**Capabilities:** toast notifications · stacking feedback

[Explore its composition, dependencies, evidence and adoption plan](/ontology/toasts)

## Avoid when

- The message is the only place to learn a fact or fix an error: keep it in the page

## Alternatives

- **Inline status next to the control** — prefer when the result belongs to one field or button

## Docs

- [docs/blueprint/app-shell/toast.md](/docs/blueprint/app-shell/toast) ([GitHub](https://github.com/ApeDevil/v10r/blob/main/docs/blueprint/app-shell/toast.md) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/docs/blueprint/app-shell/toast.md))

## Code

- `src/lib/components/composites/toast/` ([GitHub](https://github.com/ApeDevil/v10r/tree/main/src/lib/components/composites/toast) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/tree/main/src/lib/components/composites/toast))
- `src/lib/state/toast.svelte.ts` ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/state/toast.svelte.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/state/toast.svelte.ts))
- `src/lib/state/toast.svelte.test.ts` — The lifetime rules as runnable examples ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/state/toast.svelte.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/state/toast.svelte.test.ts))

## Evidence

_What each check covers and its current result (generated ledger)._

- unit-test `src/lib/state/toast.svelte.test.ts` (1 selected test group) — verifies (passed, current) · covers clock-starts-on-screen (partly), clock-stops-for-reader (partly), persistent-until-removed · claims: A toast expires only after it was on screen, and its clock stops while the reader is on it ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/state/toast.svelte.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/state/toast.svelte.test.ts))

## Proof

- [`/showcases/shell/toasts`](/showcases/shell/toasts)

## Invariants

- `clock-starts-on-screen` [partially verified] A toast’s time starts when it is on screen. One waiting behind the visible stack never expires unseen.
- `clock-stops-for-reader` [partially verified] The clock stops while the pointer or the focus is on a toast, then gives it the full time again, so its action can be reached.
- `persistent-until-removed` [verified] A toast with duration 0 stays until it is removed, and removing any toast clears its timer.
- `region-exists-first` [not verified] The live region is in the page before the first toast; a region added together with its message may not be announced.

## Emulation notes

- Two files are the pattern: the state (a list, one timer per toast, `countDown`, `hold`, `remove`) and one container that renders the oldest five. In React, countDown belongs in the mount effect of a toast and hold in its cleanup.
- Create the state once per request in the root layout and hand it down through context. A module-level list on the server is shared by all visitors.
- Pass duration 0 when the toast holds the only Undo, or repeat the action in the page: five seconds is short for a screen reader or a slow hand.
- Raise the toast after the server confirmed the action, or word it as pending; “Saved” before the answer is a lie the next toast has to take back.

## Relationships

**Applies (principles to review the work against)**

- [Design philosophy & three-tier theming](/docs/pattern-library/design-philosophy) — Visual design decisions and new tokens in these records follow its content-first, accessibility-driven principles and the three-tier token layering.

**Assumes (platform conventions in scope)**

- [Component-first UI system](/docs/pattern-library/component-system) — UI records are built from the layered component system (component-first).


---

_Machine-readable record: `toasts` in `pattern-library/registry.json`._
