---
title: "Latent Cards — actions that rest neutral and wake on intent"
description: "A card whose actions sit in their final place, neutral but enabled, and take their colour when the user engages the card: hover (only under hover: hover)…"
category: "UI Components & Design System"
---

# Latent Cards — actions that rest neutral and wake on intent

> Generated from `pattern-library/registry.json` — change it there and run `bun run patterns:build`.

**Kind:** pattern — build it in the target project

**Category:** UI Components & Design System · **Tier:** deep · **Maturity (derived):** demonstrated · 1/6 invariants verified, 5 partial · **Risk:** low — frontend only

A card whose actions sit in their final place, neutral but enabled, and take their colour when the user engages the card: hover (only under hover: hover), keyboard focus via :focus-within, on touch screens the card nearest the screen's center as the user scrolls, or a touch tap on the card's surface that pins it until an outside tap or Escape. Three disclosure levels: the card (always), latent actions (always operable, emphasised on engagement), and depth (a scroll area, accordion or carousel) opened only by a deliberate act. Explosive Discovery at the scale of one card.

**When to use:** A grid or list of comparable cards that each offer the same few actions, where showing every card's actions at full strength would turn the content into a wall of buttons.

**Capabilities:** neutral-at-rest actions · hover, focus and touch engagement · center engagement while scrolling on touch · touch pin with outside-tap and Escape release · level-2 depth: scroll area, accordion, carousel

[Explore its composition, dependencies, evidence and adoption plan](/ontology/latent-cards)

## Avoid when

- One or two actions dominate the card — show them at full strength
- Actions users repeat all day (triage queues, expert consoles), where the resting grey costs a beat every time
- A single card that is already the page's focus
- More than about four actions — group them into an overflow menu first; latency is not a substitute for structure

## Alternatives

- **A plain Card with full-strength actions** — prefer when the actions are few, repeated constantly, or the card stands alone
- **An overflow menu (kebab) per card** — prefer when the actions are many or rarely used and need no visual presence at all

## Docs

- [docs/blueprint/design/latent-cards.md](/docs/blueprint/design/latent-cards) — The three levels, the six rules, how the engaged look is built, depth primitives, when not to use it ([GitHub](https://github.com/ApeDevil/v10r/blob/main/docs/blueprint/design/latent-cards.md) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/docs/blueprint/design/latent-cards.md))
- [docs/blueprint/design/explosive-discovery.md](/docs/blueprint/design/explosive-discovery) — The review method this applies at card scale ([GitHub](https://github.com/ApeDevil/v10r/blob/main/docs/blueprint/design/explosive-discovery.md) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/docs/blueprint/design/explosive-discovery.md))

## Code

- `src/lib/components/composites/latent-card/LatentCard.svelte` — The card: CSS engagement (hover under hover: hover, :focus-within), the touch pin as data-pinned, footer or corner actions, the depth slot ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/components/composites/latent-card/LatentCard.svelte) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/components/composites/latent-card/LatentCard.svelte))
- `src/lib/components/composites/latent-card/latent-card.ts` — Action and tone types; the touch-pin rule (nextPinned, isSurfaceTap) and the center rule (pickCenteredCard) ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/components/composites/latent-card/latent-card.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/components/composites/latent-card/latent-card.ts))
- `src/lib/components/composites/latent-card/center-engagement.ts` — One page-wide tracker: passive scroll and resize, one measure per frame, only under (hover: none) and (pointer: coarse) ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/components/composites/latent-card/center-engagement.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/components/composites/latent-card/center-engagement.ts))

## Evidence

_What each check covers and its current result (generated ledger)._

- unit-test `src/lib/components/composites/latent-card/latent-card.test.ts` — partially verifies (passed, current) · covers one-centered-card (partly) · claims: A touch or pen tap on the card surface toggles the pin, a mouse click or a tap on a control does not count as a surface tap, and an outside tap or Escape releases the pin and never sets it. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/components/composites/latent-card/latent-card.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/components/composites/latent-card/latent-card.test.ts))
- unit-test `src/lib/components/composites/latent-card/latent-card.render.test.ts` (1 selected test group) — partially verifies (passed, current) · covers hover-never-opens-depth (partly) ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/components/composites/latent-card/latent-card.render.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/components/composites/latent-card/latent-card.render.test.ts))
- browser-test `tests/browser/ui-showcases.spec.ts` (2 selected test groups) — supports claims only (passed, current; covers no invariant) · claims: Resting actions work; hover and focus recolour without moving; depth opens on click only. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/tests/browser/ui-showcases.spec.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/tests/browser/ui-showcases.spec.ts))
- unit-test `src/lib/components/composites/latent-card/latent-card.render.test.ts` (2 selected test groups) — verifies (passed, current) · covers resting-action-enabled (partly), engagement-not-capability (partly), actions-hold-place (partly), hover-under-media-query · claims: The action group is named from the card title, in both placements. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/components/composites/latent-card/latent-card.render.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/components/composites/latent-card/latent-card.render.test.ts))
- unit-test `src/lib/components/composites/latent-card/center-engagement.test.ts` (1 selected test group) — partially verifies (passed, current) · covers one-centered-card (partly) · claims: One listener serves every card and is removed with the last one. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/components/composites/latent-card/center-engagement.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/components/composites/latent-card/center-engagement.test.ts))

## Proof

- [`/showcases/ui/cards`](/showcases/ui/cards)

## Invariants

- `resting-action-enabled` [partially verified] A resting action is enabled and meets text contrast: muted token, no fill, no accent — never opacity or a disabled look
- `engagement-not-capability` [partially verified] Engagement changes emphasis, never capability: no action exists only on hover, none is removed at rest
- `actions-hold-place` [partially verified] Actions hold their place in both looks; engaging a card never reflows the grid
- `hover-never-opens-depth` [partially verified] Hover never opens level-2 depth; only a click, scroll, swipe or key does
- `hover-under-media-query` [verified] Hover styles live under @media (hover: hover); keyboard engagement is :focus-within and needs no script
- `one-centered-card` [partially verified] On touch, at most one card is centered at a time, and only a card whose own center is on screen

## Emulation notes

- Keep the engaged look in CSS; the only state is the touch pin, so the card works before hydration
- Give depth a fixed resting footprint (a ScrollArea height, a closed Accordion, a Carousel without autoplay)
- Name the action group from the card title so a screen reader hears which card the actions belong to
- Pin on pointerup, not pointerdown: a scroll that starts on a card ends in pointercancel, so it never pins

## Relationships

**Applies (principles to review the work against)**

- [Design philosophy & three-tier theming](/docs/pattern-library/design-philosophy) — Visual design decisions and new tokens in these records follow its content-first, accessibility-driven principles and the three-tier token layering.
- [Explosive Discovery — nested depth for dense menus and pages](/docs/pattern-library/explosive-discovery) — Menus, toolbars and command surfaces that offer many actions are reviewed against it (directions that narrow intent, an expert path beside every discovery path); latent cards apply it at the scale of one card.

**Assumes (platform conventions in scope)**

- [Component-first UI system](/docs/pattern-library/component-system) — UI records are built from the layered component system (component-first).


---

_Machine-readable record: `latent-cards` in `pattern-library/registry.json`._
