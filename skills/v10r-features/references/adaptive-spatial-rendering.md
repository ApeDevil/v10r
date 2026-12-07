# Adaptive spatial rendering

> Generated from `pattern-library/registry.json` by `scripts/agent-skills/build.ts` — do not edit; change the registry and run `bun run skills:build`.

**Kind:** pattern — build it in the target project

**Category:** 3D · **Tier:** deep · **Maturity (derived):** demonstrated (health: 1 not-run · 1 unverified-showcase) · 0/9 invariants verified, 9 partial · **Risk:** low — frontend only, public and read-only; three.js stays lazy

One canonical spatial model (small solids as plain data) and one state are drawn by derived render backends: SVG complete in the server response, WebGL added only where a capability probe succeeds, both from one pose and one face list with the same shading, so transitions are pure functions drawn by either backend and a failed or lost GPU context falls back to the same picture in SVG.

**When to use:** Use when a small spatial picture stands for a state the reader moves through (a class, a step, a configuration), must be readable without scripts or a GPU and inside hosts that refuse WebGL, and moving between states should show what changes.

**Capabilities:** one canonical spatial model · svg baseline · webgl enhancement by capability probe · shared transitions · context-loss fallback · bounded rendering · derived static presentations · scroll-driven spatial narrative

[Explore its composition, dependencies, evidence and adoption plan](https://www.v10r.dev/ontology/adaptive-spatial-rendering)

## Avoid when

- The subject needs free meshes, curved surfaces, textures or real lighting: that is a scene with assets, not a picture of a few solids
- The reader must orbit or walk around the subject: the SVG baseline is one fixed isometric view
- The pictures never change state and never need 3D: a plain SVG file is cheaper
- Solids pass through each other at rest: the exact paint order holds only for solids that touch at most

## Alternatives

- **A Threlte scene with glTF assets** — prefer when the subject needs real models, lights and a free camera, and no picture without a GPU is acceptable
- **Hand-drawn SVG icons** — prefer when the pictures are static and never transition or turn
- **Server-rendered raster pictures derived from the same model** — prefer when readers only need a still picture, such as a link preview or a chat attachment

## Docs

- `docs/blueprint/3d/adaptive-spatial-rendering.md` — The pattern: reusable kernel vs product-specific parts, pipeline, backend choice, transitions, the scroll-driven spatial narrative, fallback, invariants, trade-offs, limitations, demonstrated vs possible, adoption ([GitHub](https://github.com/ApeDevil/v10r/blob/main/docs/blueprint/3d/adaptive-spatial-rendering.md) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/docs/blueprint/3d/adaptive-spatial-rendering.md))
- `docs/blueprint/3d/product-browser.md` — The reference implementation: design decisions, visual standard, full invariant list, measurements ([GitHub](https://github.com/ApeDevil/v10r/blob/main/docs/blueprint/3d/product-browser.md) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/docs/blueprint/3d/product-browser.md))

## Code

- `src/lib/glyphs//` — The framework-free kernel: definition, pose, faces, shading, look, projection and paint order, SVG and WebGL geometry, transitions, validation, budgets ([GitHub](https://github.com/ApeDevil/v10r/tree/main/src/lib/glyphs/) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/tree/main/src/lib/glyphs/))
- `src/lib/components/3d/glyphs//` — The two render backends (GlyphSvg, GlyphCanvas) and the capability probe ([GitHub](https://github.com/ApeDevil/v10r/tree/main/src/lib/components/3d/glyphs/) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/tree/main/src/lib/components/3d/glyphs/))
- `src/lib/showcases/3d/adaptive-spatial-rendering/parcel-route-glyphs.ts` — The second exhibit: a process, not a product hierarchy, drawn by the unchanged kernel ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/showcases/3d/adaptive-spatial-rendering/parcel-route-glyphs.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/showcases/3d/adaptive-spatial-rendering/parcel-route-glyphs.ts))
- `src/lib/showcases/3d/adaptive-spatial-rendering/intention-to-architecture-glyphs.ts` — The third exhibit: From Intention to Architecture, seven chapters and their interludes as one path of poses, read by scroll ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/showcases/3d/adaptive-spatial-rendering/intention-to-architecture-glyphs.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/showcases/3d/adaptive-spatial-rendering/intention-to-architecture-glyphs.ts))
- `src/routes/[[locale=locale]]/(public)/showcases/3d/intention-to-architecture//` — The third exhibit's showcase page: prerendered, its words and picture box resolved in the build for one locale ([GitHub](https://github.com/ApeDevil/v10r/tree/main/src/routes/[[locale=locale]]/(public)/showcases/3d/intention-to-architecture/) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/tree/main/src/routes/[[locale=locale]]/(public)/showcases/3d/intention-to-architecture/))

## Evidence

_What each check covers and its current result (generated ledger; proven = every declared invariant is verified by applicable, current evidence; not mathematical proof and not a claim of universal correctness)._

- unit-test `src/lib/glyphs/glyph-transition.test.ts` — partially verifies (passed, current) · covers pure-shared-transitions (partly) ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/glyphs/glyph-transition.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/glyphs/glyph-transition.test.ts))
- unit-test `src/lib/glyphs/glyph-vertices.test.ts` — partially verifies (passed, current) · covers same-picture-both-backends (partly) ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/glyphs/glyph-vertices.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/glyphs/glyph-vertices.test.ts))
- unit-test `src/lib/glyphs/isometric-projection.test.ts` — partially verifies (passed, current) · covers exact-order-at-rest (partly) ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/glyphs/isometric-projection.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/glyphs/isometric-projection.test.ts))
- unit-test `src/lib/showcases/3d/adaptive-spatial-rendering/parcel-route-glyphs.test.ts` — partially verifies (passed, current) · covers one-canonical-model (partly), pure-shared-transitions (partly), exact-order-at-rest (partly) · claims: A process that is not a product hierarchy validates clean, fits the glyph transfer budgets and is drawn by the kernel without a change to it. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/showcases/3d/adaptive-spatial-rendering/parcel-route-glyphs.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/showcases/3d/adaptive-spatial-rendering/parcel-route-glyphs.test.ts))
- browser-test `tests/browser/product-browser.spec.ts` — not executed · covers svg-baseline-first (partly), capability-probed (partly), same-picture-both-backends (partly), fallback-keeps-state (partly), no-idle-rendering (partly) ([GitHub](https://github.com/ApeDevil/v10r/blob/main/tests/browser/product-browser.spec.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/tests/browser/product-browser.spec.ts))
- browser-test `tests/browser/adaptive-spatial-rendering.spec.ts` — partially verifies (passed, current) · covers capability-probed (partly), fallback-keeps-state (partly), no-idle-rendering (partly) · claims: In Chromium the 3D hub links the pattern beside the product browser and imports the parcel route demonstration only once its section is in view; a process step drives both pictures and returning to a step lands on exactly its first picture. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/tests/browser/adaptive-spatial-rendering.spec.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/tests/browser/adaptive-spatial-rendering.spec.ts))
- unit-test `src/lib/glyphs/glyph-narrative.test.ts` — partially verifies (passed, current) · covers narrative-progress-is-state (partly), pure-shared-transitions (partly) ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/glyphs/glyph-narrative.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/glyphs/glyph-narrative.test.ts))
- unit-test `src/lib/showcases/3d/adaptive-spatial-rendering/intention-to-architecture-glyphs.test.ts` — partially verifies (passed, current) · covers one-canonical-model (partly), exact-order-at-rest (partly) · claims: A seven-chapter narrative with eight interludes validates clean, keeps every station within the glyph transfer budget and its busiest frame within 64 solids and 2,500 triangles, drawn by the unchanged kernel. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/showcases/3d/adaptive-spatial-rendering/intention-to-architecture-glyphs.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/showcases/3d/adaptive-spatial-rendering/intention-to-architecture-glyphs.test.ts))
- browser-test `tests/browser/spatial-narrative.spec.ts` — partially verifies (passed, current) · covers svg-baseline-first (partly), capability-probed (partly), fallback-keeps-state (partly), no-idle-rendering (partly), narrative-progress-is-state (partly) · claims: In Chromium the narrative pins its picture beside the text on a wide screen and above it on a phone without taking the scroll, offers still pictures in place of the moving one; the 3D hub links it as a showcase card, its blueprint loads none of it. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/tests/browser/spatial-narrative.spec.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/tests/browser/spatial-narrative.spec.ts))

## Proof

- [`/showcases/3d/product-browser`](https://www.v10r.dev/showcases/3d/product-browser) — The first exhibit and reference implementation
- [`/showcases/3d`](https://www.v10r.dev/showcases/3d) — The second exhibit: the parcel route, in the section Adaptive Spatial Rendering, beyond products
- [`/showcases/3d/intention-to-architecture`](https://www.v10r.dev/showcases/3d/intention-to-architecture) — The third exhibit: the scroll-driven narrative From Intention to Architecture

## Invariants

- `one-canonical-model` [partially verified] Every presentation is derived from one definition and one state through one pose and one face list; no render backend holds geometry, meaning or state of its own.
- `svg-baseline-first` [partially verified] The SVG picture is complete in the server response before any script runs, and the page works with it alone.
- `capability-probed` [partially verified] The enhanced backend is chosen by asking the browser for the capability, never by its name, and its code is loaded only after the probe succeeds.
- `same-picture-both-backends` [partially verified] Both backends draw the same faces with the same whole-percent shading and opacity; WebGL differs only where it adds what a paint order cannot.
- `pure-shared-transitions` [partially verified] A transition is a pure function of two states and t, computed once per frame for whichever backend draws; t 0 and 1 are exactly the rest states, shared solids travel and the others fade where they lie.
- `exact-order-at-rest` [partially verified] At rest, solids that touch at most have an exact paint order in the fixed view; a frame without one is counted, never hidden.
- `fallback-keeps-state` [partially verified] When the enhanced backend is unavailable or loses its context, the same state is drawn in SVG and interaction continues.
- `no-idle-rendering` [partially verified] Nothing is drawn while nothing changes, and repeated navigation does not grow GPU buffers.
- `narrative-progress-is-state` [partially verified] In a spatial narrative the reading place is the only state: each frame is a pure function of narrative progress, so forward, back and a jump to the same place draw the same frame, and a chapter at rest is exactly its still picture.

## Emulation notes

- Copy the kernel, not the product browser: the definitions, taxonomy and pages are an example. Replace the tone list (written for heat pumps) with your own roles and tokens.
- Keep feature and solid ids stable across every state you want to move between; shared ids are what make a transition show what changed instead of cross-fading.
- Make the family's validation a test (references, bounds, intersections, budgets, full paint order at rest), and measure unordered pairs during transitions instead of hiding them.
- Device performance needs a real device: SwiftShader proves the code runs, not how fast a phone draws it.
- For a scroll-driven narrative, keep narrative progress the only state and derive every frame from it; sample the whole path for paint order and add interludes where a direct move would push solids through each other.

## Relationships

**Composes (constituents of its solution)**

- [Heavy dependency quarantine](https://github.com/ApeDevil/v10r/blob/main/docs/pattern-library/heavy-dependency-quarantine.md) — required: The WebGL backend and three.js are a dynamic import behind the capability probe, so the 3D engine never enters the shared baseline and an SVG visitor never requests it.

**References (context only, never a step)**

- [Threlte integration](https://github.com/ApeDevil/v10r/blob/main/docs/pattern-library/threlte-integration.md) — The rule for 3D scenes in this app; the glyph canvas is its one stated exception because it draws one buffer from a pure function with nothing for a scene graph to manage.
- [Portable interactive experience](https://github.com/ApeDevil/v10r/blob/main/docs/pattern-library/portable-experience.md) — The product browser is one of its experiences: the MCP App View, the static pictures and the glTF models are further presentations derived from this pattern's poses and faces, and its fallback-same-picture invariant is this pattern's fallback.
- [URL state](https://github.com/ApeDevil/v10r/blob/main/docs/pattern-library/url-search-state.md) — Where readers should link to a state, the address carries it and every picture is derived from the address; the product browser does this, the parcel route keeps its step in the page.

**Applies (principles to review the work against)**

- [Design philosophy & three-tier theming](https://github.com/ApeDevil/v10r/blob/main/docs/pattern-library/design-philosophy.md) — Visual design decisions and new tokens in these records follow its content-first, accessibility-driven principles and the three-tier token layering.

**Assumes (platform conventions in scope)**

- [Component-first UI system](https://github.com/ApeDevil/v10r/blob/main/docs/pattern-library/component-system.md) — UI records are built from the layered component system (component-first); they assume it rather than build it.


---

_Machine-readable record: `adaptive-spatial-rendering` in `pattern-library/registry.json`._
