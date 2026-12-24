---
title: "Scroll-driven spatial transformation"
description: "The reader's scroll position, read as one rounded progress along a path of poses, continuously and reversibly drives the transformation, assembly, disassembly…"
category: "3D"
---

# Scroll-driven spatial transformation

> Generated from `pattern-library/registry.json` — do not edit by hand; change the registry and run `bun run patterns:build`.

**Kind:** pattern — build it in the target project

**Category:** 3D · **Tier:** deep · **Maturity (derived):** demonstrated (health: 1 stale · 1 unverified-showcase) · 0/14 invariants verified, 5 partial · **Risk:** low — frontend only, public and read-only; one prerendered page, three.js stays lazy

The reader's scroll position, read as one rounded progress along a path of poses, continuously and reversibly drives the transformation, assembly, disassembly and look of a spatial composition: each frame is a pure function of that progress, solids keep their identities across the path so the movement shows what changes, and the words with one still picture per chapter carry the whole of it without the moving picture.

**When to use:** Use when a text or explanation moves through a few distinct spatial states (a process, an assembly, a narrative) and the reader should see each state grow out of the last at their own pace, forwards and backwards, on a page that still reads without scripts or a GPU.

**Capabilities:** scroll progress as state · deterministic reversible interpolation · stable geometric identities · spatial assembly and disassembly · interludes for paint order · still-picture fallback · reduced motion by chapter · bounded scroll reading

[Explore its composition, dependencies, evidence and adoption plan](/ontology/scroll-driven-spatial-transformation)

## Avoid when

- The reader must steer the picture other than by reading (pick, branch, orbit): that is an interactive view whose state is not a reading place
- There is one picture or two unrelated ones: a still picture per section is cheaper and says the same
- The movement itself is the content to be timed (a demonstration that must run at a fixed speed): time-driven motion fits, scroll would let the reader stop it anywhere
- The page cannot be a file: the stills and the first frame belong in the prerendered response

## Alternatives

- **One still picture per section, no movement** — prefer when the states do not share solids, or the reader gains nothing from seeing one become the next
- **A step control (previous and next) driving the same poses** — prefer when the states are discrete choices rather than a reading order, as the parcel route on the 3D hub
- **A time-driven animation started by the reader** — prefer when the movement must run at its own pace, for example a working cycle
- **CSS scroll-driven animations (animation-timeline: scroll())** — prefer when the transformation is a few transforms of HTML or SVG elements and needs no shared pose, paint order or second backend

## Docs

- [docs/blueprint/3d/scroll-driven-spatial-transformation.md](/docs/blueprint/3d/scroll-driven-spatial-transformation) — The pattern: intent, applicability, progress as state, deterministic and reversible interpolation, stable identities, interludes, accessibility, static fallback, lazy WebGL and bounded work, invariants and their checks, demonstrated vs possible, adoption; the reference exhibit From Intention to Architecture ([GitHub](https://github.com/ApeDevil/v10r/blob/main/docs/blueprint/3d/scroll-driven-spatial-transformation.md) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/docs/blueprint/3d/scroll-driven-spatial-transformation.md))
- [docs/blueprint/3d/adaptive-spatial-rendering.md](/docs/blueprint/3d/adaptive-spatial-rendering) — The rendering architecture it specializes: the kernel, backends, transitions and fallback it relies on ([GitHub](https://github.com/ApeDevil/v10r/blob/main/docs/blueprint/3d/adaptive-spatial-rendering.md) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/docs/blueprint/3d/adaptive-spatial-rendering.md))

## Code

- `src/lib/glyphs/glyph-narrative.ts` — The framework-free core: narrative progress from chapter anchors and a reading line, and the pose at a progress along a path of stations ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/glyphs/glyph-narrative.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/glyphs/glyph-narrative.ts))
- `src/lib/components/3d/glyphs/GlyphNarrative.svelte` — The page-side component: reading the scroll near the viewport, pinning the picture, still pictures, reduced motion, handing each frame to the SVG or WebGL backend ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/components/3d/glyphs/GlyphNarrative.svelte) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/components/3d/glyphs/GlyphNarrative.svelte))
- `src/lib/showcases/3d/adaptive-spatial-rendering/intention-to-architecture-glyphs.ts` — The reference exhibit's path: From Intention to Architecture, seven chapters and their interludes as one path of poses ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/showcases/3d/adaptive-spatial-rendering/intention-to-architecture-glyphs.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/showcases/3d/adaptive-spatial-rendering/intention-to-architecture-glyphs.ts))
- `src/routes/[[locale=locale]]/(public)/showcases/3d/intention-to-architecture//` — The reference exhibit's page: prerendered, its words, stills and first frame resolved in the build for one locale ([GitHub](https://github.com/ApeDevil/v10r/tree/main/src/routes/[[locale=locale]]/(public)/showcases/3d/intention-to-architecture/) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/tree/main/src/routes/[[locale=locale]]/(public)/showcases/3d/intention-to-architecture/))

## Evidence

_What each check covers and its current result (generated ledger; proven = every declared invariant is verified by applicable, current evidence; not mathematical proof and not a claim of universal correctness)._

- unit-test `src/lib/glyphs/glyph-narrative.test.ts` — partially verifies (passed, current) · covers narrative-progress-is-state (partly) ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/glyphs/glyph-narrative.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/glyphs/glyph-narrative.test.ts))
- unit-test `src/lib/showcases/3d/adaptive-spatial-rendering/intention-to-architecture-glyphs.test.ts` — partially verifies (passed, current) · covers stable-geometric-identities (partly), paint-order-along-path (partly), bounded-scroll-work (partly) · claims: A seven-chapter narrative with eight interludes validates clean, keeps every station within the glyph transfer budget and its busiest frame within 64 solids and 2,500 triangles, drawn by the unchanged kernel. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/showcases/3d/adaptive-spatial-rendering/intention-to-architecture-glyphs.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/showcases/3d/adaptive-spatial-rendering/intention-to-architecture-glyphs.test.ts))
- browser-test `tests/browser/spatial-narrative.spec.ts` — stale · covers narrative-progress-is-state (partly), narrative-without-motion (partly), bounded-scroll-work (partly) · claims: In Chromium the narrative pins its picture beside the text on a wide screen and above it on a phone without taking the scroll, offers still pictures in place of the moving one; the 3D hub links it as a showcase card, and neither blueprint loads any of it. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/tests/browser/spatial-narrative.spec.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/tests/browser/spatial-narrative.spec.ts))
- unit-test `src/lib/components/3d/glyphs/glyph-narrative-scroll.gate.test.ts` — partially verifies (passed, current) · covers scroll-never-taken (partly) ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/components/3d/glyphs/glyph-narrative-scroll.gate.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/components/3d/glyphs/glyph-narrative-scroll.gate.test.ts))

## Proof

- [`/showcases/3d/intention-to-architecture`](/showcases/3d/intention-to-architecture) — The reference exhibit: From Intention to Architecture, seven chapters read by scroll

## Invariants

- `narrative-progress-is-state` [partially verified] In a spatial narrative the reading place is the only state: each frame is a pure function of narrative progress, so forward, back and a jump to the same place draw the same frame, and a chapter at rest is exactly its still picture.
- `stable-geometric-identities` [partially verified] Every station of the path is a pose of one glyph family, and a solid that persists keeps its feature and solid id in every station, so a move shows what changed instead of cross-fading.
- `paint-order-along-path` [partially verified] Sampled along the whole path, moves and interludes included, every frame has a full paint order; where a direct move would push solids through each other the path goes through an interlude instead.
- `narrative-without-motion` [not verified] The words and one still picture per chapter carry the whole narrative without the moving picture: in the response without scripts, under reduced motion, and when the reader chooses still pictures.
- `scroll-never-taken` [partially verified] The page scrolls as any page does: the picture follows the reading place and never captures, snaps or paces the scroll.
- `bounded-scroll-work` [partially verified] Out of view or in still pictures nothing listens to the scroll or draws; a frame is drawn only when the progress changes, the busiest frame of the path stays within its glyph level, and scrolling sends no request.

Inherited from [Adaptive spatial rendering](/docs/pattern-library/adaptive-spatial-rendering) (specializes); the status is this record's own verification:

- `one-canonical-model` [not verified] Every presentation is derived from one definition and one state through one pose and one face list; no render backend holds geometry, meaning or state of its own.
- `svg-baseline-first` [not verified] The SVG picture is complete in the server response before any script runs, and the page works with it alone.
- `capability-probed` [not verified] The enhanced backend is chosen by asking the browser for the capability, never by its name, and its code is loaded only after the probe succeeds.
- `same-picture-both-backends` [not verified] Both backends draw the same faces with the same whole-percent shading and opacity; WebGL differs only where it adds what a paint order cannot.
- `pure-shared-transitions` [not verified] A transition is a pure function of two states and t, computed once per frame for whichever backend draws; t 0 and 1 are exactly the rest states, shared solids travel and the others fade where they lie.
- `exact-order-at-rest` [not verified] At rest, solids that touch at most have an exact paint order in the fixed view; a frame without one is counted, never hidden.
- `fallback-keeps-state` [not verified] When the enhanced backend is unavailable or loses its context, the same state is drawn in SVG and interaction continues.
- `no-idle-rendering` [not verified] Nothing is drawn while nothing changes, and repeated navigation does not grow GPU buffers.

## Emulation notes

- For a scroll-driven narrative, keep narrative progress the only state and derive every frame from it; sample the whole path for paint order and add interludes where a direct move would push solids through each other.
- Write the path before the page: one definition per chapter in one family, persisting solids under the same ids, and a test that samples the whole path for paint order; fix a fault with an interlude, not by accepting it.
- Never accumulate scroll deltas: derive progress from chapter anchors and a reading line each time it is read, so a jump, a reload and scrolling back all land on the same frame.
- Render the first frame and every chapter's still on the server; a reader without scripts gets the stills and no pinned or interactive part.
- Storytelling is one application: the same mechanism explains an assembly, a process or a configuration; keep the chapter words beside the picture, never only in it.

## Relationships

**Specializes (its invariants hold here; it is never built twice)**

- [Adaptive spatial rendering](/docs/pattern-library/adaptive-spatial-rendering) — The reader's place in the text is the state that Adaptive Spatial Rendering draws: one canonical model, SVG first, WebGL by probe, the shared transition between poses and the SVG fallback all hold unchanged; this record adds how a scroll position becomes that state and what holds along a whole path of poses.

**References (context only, never a step)**

- [Static delivery](/docs/pattern-library/static-delivery) — The reference exhibit is a prerendered file: its words, every chapter's still picture and the first frame are in the response, and scrolling sends no request.

**Applies (principles to review the work against)**

- [Design philosophy & three-tier theming](/docs/pattern-library/design-philosophy) — Visual design decisions and new tokens in these records follow its content-first, accessibility-driven principles and the three-tier token layering.

**Assumes (platform conventions in scope)**

- [Component-first UI system](/docs/pattern-library/component-system) — UI records are built from the layered component system (component-first); they assume it rather than build it.


---

_Machine-readable record: `scroll-driven-spatial-transformation` in `pattern-library/registry.json`._
