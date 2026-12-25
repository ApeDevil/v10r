---
title: "Virtualized rendering"
description: "A long list costs the size of the viewport instead of the size of the data; the windowing arithmetic lives in a pure module so its edge cases are testable…"
category: "Interaction Velocity"
---

# Virtualized rendering

> Generated from `pattern-library/registry.json` — do not edit by hand; change the registry and run `bun run patterns:build`.

**Kind:** pattern — build it in the target project

**Category:** Interaction Velocity · **Tier:** deep · **Maturity (derived):** demonstrated (health: 1 unverified-showcase) · 0/4 invariants verified, 4 partial · **Risk:** low — presentational; the data contract is unchanged

A long list costs the size of the viewport instead of the size of the data; the windowing arithmetic lives in a pure module so its edge cases are testable without a browser, while the component owns only the effects.

**When to use:** Use above roughly 200 rows for tables, trees, explorer lists, timelines, feeds and logs. Below that, windowing adds more complexity than it removes.

**Capabilities:** virtualization · windowing · long lists · large tables

[Explore its composition, dependencies, evidence and adoption plan](/ontology/virtualized-rendering)

## Avoid when

- The collection stays under roughly 200 rows — windowing adds more complexity than it removes
- Rows have variable heights — measurement, a resize observer and an offset table are a different pattern, not an option on this one
- The full height passes the browser's element limit (about 33.5 million px in Chromium and Safari, less in Firefox): later rows cannot be reached
- People rely on the browser's find in page: it cannot see rows that are not rendered, so the list needs its own search

## Alternatives

- **Render the full list** — prefer when the collection is small enough that its DOM, layout and hit-testing cost go unnoticed
- **A measured variable-height virtualizer (resize observer plus a running offset table)** — prefer when row heights genuinely vary and the scroll-jump risk that measurement brings is accepted

## Docs

- [docs/blueprint/velocity/interaction.md#virtualized-rendering](/docs/blueprint/velocity/interaction) — Why uniform row height only ([GitHub](https://github.com/ApeDevil/v10r/blob/main/docs/blueprint/velocity/interaction.md) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/docs/blueprint/velocity/interaction.md))

## Code

- `src/lib/components/primitives/virtual-list/virtual-list.ts` — Pure windowing arithmetic ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/components/primitives/virtual-list/virtual-list.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/components/primitives/virtual-list/virtual-list.ts))
- `src/lib/components/primitives/virtual-list/VirtualList.svelte` — The component: scroll, keyboard, listbox semantics ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/components/primitives/virtual-list/VirtualList.svelte) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/components/primitives/virtual-list/VirtualList.svelte))

## Evidence

_What each check covers and its current result (generated ledger; proven = every declared invariant is verified by applicable, current evidence; not mathematical proof and not a claim of universal correctness)._

- unit-test `src/lib/components/primitives/virtual-list/virtual-list.test.ts` — partially verifies (passed, current) · covers hidden-items-no-dom (partly), scroll-clamps-past-end (partly), spacer-full-height (partly) · claims: For every scroll position stepped through a 10,000-row list, the window contains all on-screen rows. Empty lists and an unmeasured (0px) viewport render no rows; offsetForIndex clamps out-of-range indices. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/components/primitives/virtual-list/virtual-list.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/components/primitives/virtual-list/virtual-list.test.ts))
- browser-test `tests/browser/virtual-list.spec.ts` — partially verifies (passed, current) · covers keyboard-a11y-correct (partly), scroll-clamps-past-end (partly) ([GitHub](https://github.com/ApeDevil/v10r/blob/main/tests/browser/virtual-list.spec.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/tests/browser/virtual-list.spec.ts))
- unit-test `src/lib/components/primitives/virtual-list/virtual-list.render.test.ts` — partially verifies (passed, current) · covers spacer-full-height (partly), keyboard-a11y-correct (partly) · claims: Before its viewport is measured the list renders no rows and names no active one. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/components/primitives/virtual-list/virtual-list.render.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/components/primitives/virtual-list/virtual-list.render.test.ts))

## Proof

- [`/showcases/velocity/interaction`](/showcases/velocity/interaction)

## Invariants

- `hidden-items-no-dom` [partially verified] Hidden items create no DOM or layout cost — the saving is layout and hit-testing, not only node count, which is why a long list gets slower to SCROLL and not merely slower to appear.
- `keyboard-a11y-correct` [partially verified] Keyboard navigation and accessibility stay correct: the list owns focus and moves a roving `aria-activedescendant`, set only while its row is rendered; every row carries `aria-setsize` and `aria-posinset`, or a screen reader counts the window instead of the list.
- `scroll-clamps-past-end` [partially verified] Scroll position stays stable — a `scrollTop` past the end clamps instead of stranding the user on a blank screen they cannot scroll out of.
- `spacer-full-height` [partially verified] A spacer carries the full data height so the scrollbar describes the list rather than the rendered window.

## Emulation notes

- Uniform row height only, on purpose. Variable heights need measurement, a resize observer and a running offset table, and every one of those is a source of scroll jump. A list that needs them is a different pattern, not an option on this one.
- Split the arithmetic from the component: the maths has the edge cases worth pinning and can be tested in a node environment, where the component's effects never run.
- Give rows a `key` when the data changes: without one a row's own state and the active row stay with the position, not the item.

## Relationships

**Applies (principles to review the work against)**

- [Design philosophy & three-tier theming](/docs/pattern-library/design-philosophy) — Visual design decisions and new tokens in these records follow its content-first, accessibility-driven principles and the three-tier token layering.

**Assumes (platform conventions in scope)**

- [Component-first UI system](/docs/pattern-library/component-system) — UI records are built from the layered component system (component-first); they assume it rather than build it.


---

_Machine-readable record: `virtualized-rendering` in `pattern-library/registry.json`._
