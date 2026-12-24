---
title: "Asset delivery pipeline"
description: "Keeping images and fonts from dominating page load: metric-matched fallback faces generated from the font files, fonts deliberately not preloaded, and an R2…"
category: "Runtime Velocity"
---

# Asset delivery pipeline

> Generated from `pattern-library/registry.json` — do not edit by hand; change the registry and run `bun run patterns:build`.

**Kind:** pattern — build it in the target project

**Category:** Runtime Velocity · **Tier:** deep · **Maturity (derived):** demonstrated · 1/4 invariants verified, 2 partial · **Risk:** low — delivery concerns only; a wrong fallback is a cosmetic shift

Keeping images and fonts from dominating page load: metric-matched fallback faces generated from the font files, fonts deliberately not preloaded, and an R2 image redirect the CDN can actually cache (s-maxage, URL stable per presign window).

**When to use:** Use wherever fonts or media are served — the JavaScript budget usually gets the attention while the bytes and the layout shift are elsewhere.

**Capabilities:** font loading · layout shift · image delivery · CDN delivery · responsive images

[Explore its composition, dependencies, evidence and adoption plan](/ontology/asset-delivery-pipeline)

**Needs:** conditional object-storage (when assets are served from object storage)

## Avoid when

- The face renders unlike its default metrics (bold display headings, optical-size axes), where a computed fallback makes the swap shift worse
- Content with system fonts only, where there is no swap to cover

## Alternatives

- **font preload of the active faces** — prefer when a measurement shows LCP improving without first paint getting later — in v10r it delayed FCP 60–120 ms and added ~110 ms TBT
- **a fallback-metrics library (fontaine, next/font)** — prefer when the framework already ships one; v10r's generator parses woff2 with Node's zlib to avoid a dependency and lands within 0.5% of next/font's values

## Docs

- [docs/blueprint/velocity/runtime.md#asset-delivery](/docs/blueprint/velocity/runtime) ([GitHub](https://github.com/ApeDevil/v10r/blob/main/docs/blueprint/velocity/runtime.md) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/docs/blueprint/velocity/runtime.md))

## Code

- `scripts/fonts/build-fallback-faces.ts` — woff2 parser and metric generator; documents the serif exclusion ([GitHub](https://github.com/ApeDevil/v10r/blob/main/scripts/fonts/build-fallback-faces.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/scripts/fonts/build-fallback-faces.ts))
- `src/lib/styles/font-fallbacks.css` — Generated — rebuild, never hand-edit ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/styles/font-fallbacks.css) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/styles/font-fallbacks.css))
- `src/routes/api/blog/assets/[id]/image/+server.ts` — Published-only image redirect with a CDN-cacheable Cache-Control ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/routes/api/blog/assets/[id]/image/+server.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/routes/api/blog/assets/[id]/image/+server.ts))
- `scripts/pwa/generate-icons.ts` — sharp-generated icon set ([GitHub](https://github.com/ApeDevil/v10r/blob/main/scripts/pwa/generate-icons.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/scripts/pwa/generate-icons.ts))

## Evidence

_What each check covers and its current result (generated ledger; proven = every declared invariant is verified by applicable, current evidence; not mathematical proof and not a claim of universal correctness)._

- unit-test `src/lib/styles/font-fallbacks.gate.test.ts` — verifies (passed, current) · covers fallback-where-measured (partly), metrics-generated-not-tuned · claims: Each fallback face sits directly after its web font in every registered and app.css font stack. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/styles/font-fallbacks.gate.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/styles/font-fallbacks.gate.test.ts))
- unit-test `src/lib/server/store/blog/public-image-url.test.ts` — partially verifies (passed, current) · covers cdn-media-s-maxage (partly) · claims: Presigned blog-image URLs are byte-identical within a 15-minute window and differ in the next one. The presigned URL stays valid at least as long as max-age + s-maxage + stale-while-revalidate, and at most seven days. A key outside the blog/ prefix is refused. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/store/blog/public-image-url.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/store/blog/public-image-url.test.ts))
- unit-test `src/routes/api/blog/assets/[id]/image/public-image-redirect.test.ts` — partially verifies (passed, current) · covers cdn-media-s-maxage (partly) · claims: A rate-limited, missing or failed image response carries no Cache-Control from the handler. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/routes/api/blog/assets/[id]/image/public-image-redirect.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/routes/api/blog/assets/[id]/image/public-image-redirect.test.ts))

## Invariants

- `fallback-where-measured` [partially verified] A web font gets a fallback face only where measurement shows it reduces the shift at swap.
- `metrics-generated-not-tuned` [verified] Fallback metrics are generated from the installed font files, never hand-tuned.
- `fonts-not-preloaded` [not verified] Fonts are not preloaded by default; a preload is justified by a measurement.
- `cdn-media-s-maxage` [partially verified] A media response meant for the CDN carries s-maxage and sets no cookie.

## Emulation notes

- size-adjust = (web font average width / UPM) / (fallback average width / UPM); ascent, descent and line-gap overrides = web metric / UPM / size-adjust. The average width is the English-letter-frequency-weighted advance of a–z plus space.
- Lab CLS stayed ≈ 0 with and without fallbacks because the reflow lands below the first viewport — measure text-block geometry with the woff2 files blocked vs loaded instead. Shipped fallbacks cut that shift 34–62% across v10r's five typography sets.
- The serif display faces (Playfair, Fraunces) got no fallback: as bold headings, and Fraunces at a large optical size, their computed fallbacks made the shift worse. Isolate heading and body slots before shipping a fallback per family.
- Known gaps in v10r itself: blog body images carry no dimensions or lazy loading, and unhashed static files (/logo, /models/*.glb) revalidate on every visit.
- Optimized delivery representations (a lossless WebP beside the canonical PNG) are deterministic derived outputs; the original stays the canonical input that regenerates them. Evidence is bytes and pixel or quality equality, not an impression, and a runtime package carries neither when the CDN serves them.

## Relationships

**Applies (principles to review the work against)**

- [Design philosophy & three-tier theming](/docs/pattern-library/design-philosophy) — Visual design decisions and new tokens in these records follow its content-first, accessibility-driven principles and the three-tier token layering.

**Referenced by**

- [Data Movement Efficiency](/docs/pattern-library/data-movement-efficiency)
- [Cost-Efficient Design](/docs/pattern-library/cost-efficient-design)


---

_Machine-readable record: `asset-delivery-pipeline` in `pattern-library/registry.json`._
