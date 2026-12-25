---
title: "Heavy dependency quarantine"
description: "Optional heavyweight capabilities load behind dynamic-import boundaries, and the gated metric is not the route's own size but the shared baseline every other…"
category: "Runtime Velocity"
---

# Heavy dependency quarantine

> Generated from `pattern-library/registry.json` — do not edit by hand; change the registry and run `bun run patterns:build`.

**Kind:** pattern — build it in the target project

**Category:** Runtime Velocity · **Tier:** deep · **Maturity (derived):** demonstrated (health: 1 unverified-showcase) · 0/3 invariants verified, 2 partial · **Risk:** medium — the gate fails a build, which is the point

Optional heavyweight capabilities load behind dynamic-import boundaries, and the gated metric is not the route's own size but the shared baseline every other route pays — `baseline_js_kb`, ratcheted just above its measured value.

**When to use:** Use when a dependency is large, feature-specific, rarely used, browser-only or expensive to initialize — 3D, maps, charts, editors, graph visualization.

**Capabilities:** code splitting · bundle budget · dynamic import · dependency isolation

[Explore its composition, dependencies, evidence and adoption plan](/ontology/heavy-dependency-quarantine)

## Avoid when

- The dependency is small or needed by most routes, so splitting it out moves no weight off the shared baseline
- The page weight is images or fonts rather than client JavaScript — that is asset delivery's problem

## Alternatives

- **import the module directly instead of through a barrel** — prefer when the weight comes from an unrelated sibling the barrel drags in, not from the capability itself
- **asset delivery work (responsive images, AVIF/WebP, font subsetting)** — prefer when images or fonts, not client JavaScript, dominate page load

## Docs

- [docs/blueprint/velocity/runtime.md#heavy-dependency-quarantine](/docs/blueprint/velocity/runtime) — Why the baseline is the number that matters ([GitHub](https://github.com/ApeDevil/v10r/blob/main/docs/blueprint/velocity/runtime.md) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/docs/blueprint/velocity/runtime.md))

## Code

- `scripts/perf/snapshot.ts` — Walks the Vite manifest import graph and gzips each chunk ([GitHub](https://github.com/ApeDevil/v10r/blob/main/scripts/perf/snapshot.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/scripts/perf/snapshot.ts))
- `src/lib/server/perf/budgets.json` — baseline_js_kb ceiling — the shared cost of every route ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/perf/budgets.json) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/perf/budgets.json))
- `src/lib/components/shell/AppShell.svelte` — Command palette imported on first open, warmed at idle ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/components/shell/AppShell.svelte) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/components/shell/AppShell.svelte))
- `src/lib/components/shell/UserMenu.svelte` — A stand-in button that hands the press and the focus to the menu it loads ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/components/shell/UserMenu.svelte) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/components/shell/UserMenu.svelte))

## Evidence

_What each check covers and its current result (generated ledger; proven = every declared invariant is verified by applicable, current evidence; not mathematical proof and not a claim of universal correctness)._

- unit-test `src/lib/server/perf/snapshot.gate.test.ts` (1 selected test group) — partially verifies (passed, current) · covers heavy-off-shared-baseline (partly), review-other-routes-weight (partly) · claims: The committed snapshot's baseline_js_kb, route_js_kb, median, total and doc HTML metrics are at or below their ceilings. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/perf/snapshot.gate.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/perf/snapshot.gate.test.ts))

## Proof

- [`/showcases/observability/budgets`](/showcases/observability/budgets)

## Invariants

- `heavy-off-shared-baseline` [partially verified] An optional heavy capability does not enter the shared baseline without explicit justification.
- `browser-only-off-ssr` [not verified] Browser-only capabilities stay off SSR paths unless needed.
- `review-other-routes-weight` [partially verified] The question a bundle review answers is 'did this capability make every OTHER route heavier', not 'is this route big'.

## Emulation notes

- A barrel of Svelte components keeps every component it re-exports unless the component tree is declared side-effect free — see side-effect-free-components. Barrels of plain modules still need care: v10r imports `CodeBlock` directly because the composites barrel would pull the markdown sanitizer along.
- The bundle gate must run a PRODUCTION build; a dev-mode build compiles both halves differently and inflates client JS ~9%. Note that v10r's `validate` has no build step — bundle regressions are only caught by `validate:build`.
- A closed-by-default surface in a layout every route shares (a command palette, a dialog, an auth client used by one button) is a heavy capability too. Import it on first intent and warm it at idle; warming trades bytes for waiting, so leave it out when unused bytes are the problem. v10r's palette and better-auth client moved the median route 241.9 -> 231.1 KB gz.
- Rank a dependency by the packages that leave with it, not by its own folder: a package another dependency still needs frees nothing.
- Measure the whole site too: many small chunks compress worse, so a split can shrink every page and still grow the total. Say what the page shows when the import fails.

## Relationships

**Builds on (must be available; the target’s own equivalent satisfies it)**

- [Performance budget and ratchet](/docs/pattern-library/performance-budget-ratchet) — The gated metric, the shared baseline, is a ratchet ceiling.

**Applies (principles to review the work against)**

- [Design philosophy & three-tier theming](/docs/pattern-library/design-philosophy) — Visual design decisions and new tokens in these records follow its content-first, accessibility-driven principles and the three-tier token layering.

**Assumes (platform conventions in scope)**

- [Multi-client core](/docs/pattern-library/multi-client-core) — Server-side records put their logic in a framework-free domain module behind thin adapters (UI, AI tools, REST, jobs); they assume this layering instead of rebuilding it.
- [Component-first UI system](/docs/pattern-library/component-system) — UI records are built from the layered component system (component-first); they assume it rather than build it.

**Part of**

- [Adaptive spatial rendering](/docs/pattern-library/adaptive-spatial-rendering) (required)

**Referenced by**

- [Adaptive feature supply](/docs/pattern-library/adaptive-feature-supply)


---

_Machine-readable record: `heavy-dependency-quarantine` in `pattern-library/registry.json`._
