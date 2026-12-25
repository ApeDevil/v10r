---
title: "Critical rendering path"
description: "What the first viewport needs paints from the server HTML and its render-blocking CSS: no hydration gate on visible content, and a late-discovered LCP graphic…"
category: "Runtime Velocity"
---

# Critical rendering path

> Generated from `pattern-library/registry.json` — do not edit by hand; change the registry and run `bun run patterns:build`.

**Kind:** pattern — build it in the target project

**Category:** Runtime Velocity · **Tier:** deep · **Maturity (derived):** demonstrated · 0/3 invariants verified, 1 partial · **Risk:** low — rendering only; the cost is document weight on one page

What the first viewport needs paints from the server HTML and its render-blocking CSS: no hydration gate on visible content, and a late-discovered LCP graphic inlined server-side once, with a hashed CSS-mask fallback for client navigation.

**When to use:** Use when lab or field data shows LCP landing with hydration or the load event — the LCP element is hidden until JavaScript runs, or is an image found only after CSS and layout.

**Capabilities:** largest contentful paint · server-side rendering · progressive enhancement · resource discovery

[Explore its composition, dependencies, evidence and adoption plan](/ontology/critical-rendering-path)

## Avoid when

- The LCP asset is large (over roughly 50 KB gz), so inlining it re-sends those bytes in every uncached document
- Most traffic is repeat visits on fast links, where a cached file beats bytes re-sent in HTML
- The LCP element is a photo — an <img> with fetchpriority="high" and declared dimensions is the right tool

## Alternatives

- **<link rel="preload"> for the late asset** — prefer when a measurement shows the earlier fetch finishing earlier — on a link saturated by module preloads it did not (v10r's logo: 450 ms earlier start, same finish)
- **an <img> with fetchpriority="high"** — prefer when the LCP element is a raster image that can be a real element rather than a CSS background or mask

## Docs

- [docs/blueprint/velocity/runtime.md#critical-rendering-path](/docs/blueprint/velocity/runtime) — The measurements, the {@html} hydration rule and the price ([GitHub](https://github.com/ApeDevil/v10r/blob/main/docs/blueprint/velocity/runtime.md) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/docs/blueprint/velocity/runtime.md))

## Code

- `src/lib/components/primitives/logo/LogoHero.svelte` — Server-only inline value, non-empty client placeholder, hashed mask fallback ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/components/primitives/logo/LogoHero.svelte) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/components/primitives/logo/LogoHero.svelte))
- `src/routes/[[locale=locale]]/(public)/_components/fadeIn.ts` — Hides only nodes still below the fold, so painted content never blinks out ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/routes/[[locale=locale]]/(public)/_components/fadeIn.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/routes/[[locale=locale]]/(public)/_components/fadeIn.ts))
- `scripts/perf/minimum-page-probe.ts` — Derives the least document that shows the same first screen and fails when it differs ([GitHub](https://github.com/ApeDevil/v10r/blob/main/scripts/perf/minimum-page-probe.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/scripts/perf/minimum-page-probe.ts))

## Evidence

_What each check covers and its current result (generated ledger; proven = every declared invariant is verified by applicable, current evidence; not mathematical proof and not a claim of universal correctness)._

- unit-test `src/lib/components/primitives/logo/logo-hero.render.test.ts` — partially verifies (passed, current) · covers first-viewport-no-js (partly) · claims: The server document holds the drawing itself, not the mask placeholder. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/components/primitives/logo/logo-hero.render.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/components/primitives/logo/logo-hero.render.test.ts))
- unit-test `src/routes/[[locale=locale]]/(public)/_components/fadeIn.test.ts` — partially verifies (passed, current) · covers first-viewport-no-js (partly) · claims: A node that starts below the viewport is revealed when any part of it enters. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/routes/[[locale=locale]]/(public)/_components/fadeIn.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/routes/[[locale=locale]]/(public)/_components/fadeIn.test.ts))

## Invariants

- `first-viewport-no-js` [partially verified] Content in the first viewport is visible without JavaScript — an entrance animation runs as CSS from first paint, never behind a hydration $effect.
- `preload-is-measured` [not verified] A preload is a measurement, not a default; it ships only when the lab shows the resource finishing earlier and first paint not getting later.
- `inlined-asset-ships-once` [not verified] An inlined asset ships once: a server-only value, never also in the client bundle.

## Emulation notes

- Chrome does not count an opacity:0 element as LCP. Revealing the hero in a hydration $effect made v10r's mobile LCP wait for ~245 KB gz of JavaScript, and with failed JavaScript the hero never appeared.
- {@html} hydration decides the trick: for a non-empty client value that differs from the server's, Svelte keeps the server nodes (warning hydration_html_changed, suppressed in place); an EMPTY client value discards them. Give the client a one-element placeholder, never ''.
- Inlining on both sides ships the string twice (+42 KB gz of JavaScript in v10r's case). Branch on import.meta.env.SSR so the client build tree-shakes the markup out.
- Measured in the lab only (Slow 4G, 4x CPU, n=5): mobile home LCP 4,276 -> 1,624 ms, reproduced 4,344 -> 1,632; desktop at parity. The document grew 8 -> 50 KB; doc_html_kb holds only the largest prerendered document, so it does not guard this page. Confirm in field data before calling it a win.
- Measure a page against its own lower bound: the home page needed 83 KB and 4 requests for its first screen and moved 337 KB and 130 (lab, before the start scripts were trimmed).
- Module preloads can delay first paint: over 100 of them shared a slow link with the stylesheets. Without them first paint fell from 2,700 to 732 ms and the first answered press came 0.3 s later (lab, slow 4G, 4x CPU, n=5). Check on the real platform before you drop them.

## Relationships

**Applies (principles to review the work against)**

- [Design philosophy & three-tier theming](/docs/pattern-library/design-philosophy) — Visual design decisions and new tokens in these records follow its content-first, accessibility-driven principles and the three-tier token layering.

**Assumes (platform conventions in scope)**

- [Component-first UI system](/docs/pattern-library/component-system) — UI records are built from the layered component system (component-first); they assume it rather than build it.


---

_Machine-readable record: `critical-rendering-path` in `pattern-library/registry.json`._
