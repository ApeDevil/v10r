# Adaptive Spatial Rendering

One canonical spatial model and one state, drawn by several derived presentations: SVG that is
complete in the server response, WebGL added where the browser shows it can run it, and the
same transitions, look and meaning in both. When the enhancement is missing or fails, the SVG
draws the same state and the reader carries on.

**Status: a pattern record (`adaptive-spatial-rendering`) with three exhibits.** The 3D Product
Browser (`/showcases/3d/product-browser`) is the first and the reference implementation; a
parcel's route through a sorting hall on the 3D hub (`/showcases/3d`) is the second, there to
show that nothing in the kernel is about products; *From Intention to Architecture*
(`/showcases/3d/intention-to-architecture`), a scroll-driven narrative, is the third, where the reader's place in the
text is the state. The design, the visual standard and every
measurement of the kernel are in [product-browser.md](product-browser.md); this page says what
of it is the reusable pattern, how far it reaches, and how another project adopts it.

> The model is the original. Every picture is derived from it.

## Contents

- [Intent](#intent) - what problem it solves
- [When to use it, and when not](#when-to-use-it-and-when-not)
- [What is the pattern, and what is the product browser](#what-is-the-pattern-and-what-is-the-product-browser)
- [The pipeline](#the-pipeline) - definition to pose to faces to pictures
- [Choosing a backend](#choosing-a-backend) - progressive enhancement by capability
- [Transitions](#transitions) - one pure function, drawn by either backend
- [Scroll-driven spatial narrative](#scroll-driven-spatial-narrative) - the reading place as the state
- [Fallback and bounded work](#fallback-and-bounded-work)
- [Invariants](#invariants) - what holds, and which check holds it
- [Trade-offs and alternatives](#trade-offs-and-alternatives)
- [Limitations](#limitations) - fixed projection, occlusion, material, devices
- [Demonstrated, and only possible](#demonstrated-and-only-possible)
- [The exhibits](#the-exhibits)
- [Adopting it](#adopting-it)

## Intent

A small spatial picture (a mechanism, an arrangement, a step of a process) has to be readable
everywhere: before scripts run, on a phone without a GPU, inside an AI host that refuses WebGL,
in a link preview, and on a desktop where turning it in 3D actually helps. The usual answer is
two assets (an SVG someone drew, a model someone built) that drift apart and cannot move into
each other.

Here the picture is **data**: a definition of a few named solids, resolved to a **pose**, from
which one list of faces is derived. Each **render backend** turns that face list into its own
output with the same shading arithmetic. So the pictures cannot disagree, a transition between
two states is computed instead of authored, and adding a presentation (a static PNG, a glTF
file, an MCP App view) is one more derivation, not one more asset.

## When to use it, and when not

Use it when a picture stands for a state the reader moves through (a class, a step, a
configuration), it must be readable with no scripts and no GPU, and moving between states should
show what changes.

Avoid it when:

- the subject needs free meshes, curved surfaces, textures or real lighting: that is a scene
  (`threlte-integration`) or an asset (`asset-production-pipeline`), and a picture that needs
  them is not a glyph;
- the view must turn freely or the reader must walk around the subject: the SVG baseline is a
  fixed isometric view and cannot follow;
- the pictures are decorative and never change state: a plain SVG file is cheaper;
- the solids pass through each other at rest: the exact paint order holds only for solids that
  touch at most (one stated exception, below).

## What is the pattern, and what is the product browser

| Reusable (the pattern) | Where | Product-specific (the first exhibit) | Where |
|---|---|---|---|
| Definition: features of solids, specialisation, members, levels | `#lib/glyphs/glyph-definition.ts` | The heat pump glyph family and its visual vocabulary | `#lib/showcases/3d/product-browser/heat-pump-glyphs.ts` |
| Pose: definition to placed solids | `glyph-pose.ts` | The product classification and depiction status | `heat-pump-taxonomy.ts` |
| Faces and the one shading rule | `glyph-faces.ts`, `glyph-shading.ts` | Class views, the trail, the stage layout | `class-view.ts`, `class-stage.ts` |
| Relevance and the look | `glyph-look.ts` | The browser page, its addresses, its controls | `/showcases/3d/product-browser/[...class]` |
| Fixed view and exact paint order | `isometric-projection.ts` | Technology explainers | `#lib/explainers/` |
| SVG backend; WebGL vertex buffers | `svg-backend.ts`, `glyph-vertices.ts` | Motion policy and its settings | `motion-schedule.ts` (kernel), `motion-settings.ts` (browser) |
| Transitions between poses and layouts | `glyph-transition.ts` | | |
| Narrative progress: a reading place to a pose along a path | `glyph-narrative.ts` | | |
| Validation and budgets | `glyph-validation.ts`, `glyph-budget.ts` | | |
| The Svelte backends and the capability probe | `#lib/components/3d/glyphs/` | | |

The kernel imports nothing from the product browser. Two couplings remain in it and are stated
here rather than hidden: the **tone** vocabulary (`GLYPH_TONES`: `refrigerant`, `brine`,
`heating-flow`, …) was written for heat pumps, and the day and night context tones (ground, wall,
floor) assume a building section. A second family borrows those tones (the parcel route uses
`heating-flow` as its accent); a project that adopts the pattern replaces the list with its own
roles, which is one type and one token table.

## The pipeline

```text
definition (data, a few hundred bytes)        state (an address, a step, a reading place)
        │                                              │
        └──── poseOf ──── pose (placed solids) ◄────────┘
                              │
     blendPoses / layoutFrame / narrativePose (transitions, pure in t or progress)
                              │
                        facesOf (one face list, one light)
              ┌───────────────┼──────────────────────────┐
         svgPaths        glyphVertices              (build time)
     server SVG, first   WebGL buffers, lazy     static PNG/SVG plate, glTF (GLB),
        paint            when the probe says     MCP App view (SVG), experience package
```

Every step is a pure function of what it is given; none touches the DOM or three.js. The two
interactive backends are Svelte components (`GlyphSvg`, `GlyphCanvas`); the build-time
presentations reuse the same functions (`#lib/experiences/glyph-picture.ts`, `glyph-models.ts`).

## Choosing a backend

1. **SVG is the baseline.** The page renders the SVG on the server; the picture is complete
   before any script runs and works with scripts off.
2. **The enhancement is earned by capability.** `webglAvailable()` asks the browser for a WebGL 2
   context with `failIfMajorPerformanceCaveat`, releases it at once, and never looks at the
   browser's name. A software rasteriser counts as no in the product browser's Auto setting; a
   page whose point is to compare backends may accept it (the glyph laboratory and the hub's
   demonstration do, and say so).
3. **Only then is three.js loaded.** The canvas component is a dynamic import behind the probe,
   so a visitor on SVG never requests the 3D engine.
4. **The reader may override.** The product browser offers Auto / 3D / SVG and remembers the
   choice; 3D on a device without WebGL stays on SVG and says so.

## Transitions

A move between two states is `blendPoses(from, to, t)` for one picture, or
`layoutFrame(before, after, t)` for a stage of several. Solids are matched by key (feature id and
solid id): a solid both states share travels and reshapes, a solid only one has fades where it
stands, and nothing grows from a point. `t` 0 is exactly the old state and `t` 1 exactly the new
one, so a reversal mid-flight continues from the picture on screen. The frame is computed once
and handed to whichever backend is drawing: the two backends cannot animate differently.

This is the property the second exhibit exists for. The parcel keeps its key in every step, so
choosing another step moves it through the hall; nothing about that motion is authored.

## Scroll-driven spatial narrative

The third exhibit, `/showcases/3d/intention-to-architecture`, turns the state into the reader's
place in a text. Seven chapters (Intention,
Ontology, Pattern selection, Composition, Cost-Efficient Design, Verification, Realization) each
have a pose; one picture, pinned beside the text on a wide screen and above it on a phone, is
drawn from where the reader is.

- **Narrative progress is the state.** `narrativeProgress(anchors, line)` reads where a reading
  line falls between the chapters' middles: a number from 0 to the last chapter, rounded to a
  thousandth. Nothing else is kept, so scrolling back, a jump by the chapter list and a reload at
  the same place give the same frame.
- **One pure function draws it.** `narrativePose(path, progress)` holds each chapter's own pose for
  a share of the way around its middle (`NARRATIVE_HOLD`), then walks to the next with
  `blendPoses`. A chapter at rest is exactly its still picture.
- **Interludes keep the paint order.** Where a direct blend would push solids through each other,
  the path carries intermediate poses that are not chapters (`interlude: true`); the move goes
  through them. The family's test samples the whole path every 1/400 and finds no frame without
  a full paint order.
- **SVG in the document, the rest earned.** The page is a prerendered file: the server renders
  the first frame and one still picture per chapter into it; without scripts the stills are the
  narrative and nothing pinned or interactive is shown. The words are resolved in the build for
  one locale and travel as page data. WebGL loads only after the probe, three.js never on SVG.
- **Bounded work.** No scroll listener runs while the narrative is out of view; reading is
  coalesced to one frame per animation frame; the canvas draws only when the progress changes
  and is released offscreen. Scrolling sends no request.
- **Reduced motion** shows each chapter's still pose and switches at chapter boundaries; the
  reader can also choose still pictures in place of the moving one.
- **No scroll hijacking.** The page scrolls as any page does; the picture follows, it never
  takes the scroll.

Files: `#lib/glyphs/glyph-narrative.ts` (kernel), the family in
`#lib/showcases/3d/adaptive-spatial-rendering/intention-to-architecture-glyphs.ts`, the component
`GlyphNarrative.svelte` with `glyph-narrative.css`, and the showcase route
`/showcases/3d/intention-to-architecture`, whose `narrative-props.ts` resolves the words and the
picture box in the build.

## Fallback and bounded work

- **Context loss.** The canvas cancels `webglcontextlost`, tells its owner, and the owner draws
  the same state in SVG; the interaction carries on, and on restore the canvas rebuilds from the
  current pose. No state lives in a backend, so none is lost with it.
- **Frames only on change.** A frame is drawn when the pose, the size, the turn or the theme
  changes; at rest nothing renders (the browser spec holds the frame count still).
- **Reused buffers, capped resolution.** One pair of vertex arrays is rewritten per frame; the
  pixel ratio is capped (1.5 on a coarse pointer, 2 otherwise) and the backing store stays under
  2.4 million pixels.
- **Budgets at authoring time.** Each glyph has a level with a solid and triangle budget, and a
  transfer budget (4,096 B of SVG and 1,536 B of definition, gzip); validation fails a family
  that exceeds them.
- **Loaded when needed.** The product browser sends only the definitions a view needs; the hub's
  demonstration is imported once its section scrolls into view, and its canvas only after the
  probe (the hub's model cards load three.js on their own).
- **Reduced motion** changes the picture at once instead of moving it.

## Invariants

| Invariant | Held by |
|---|---|
| Every presentation derives from one definition and state through one pose and one face list; no backend holds geometry or state of its own | `glyph-vertices.test.ts`, `parcel-route-glyphs.test.ts`, `product-browser-publication.test.ts` |
| The SVG picture is in the server response and works without scripts | browser spec (`render backends`) |
| The enhanced backend is chosen by a capability probe and its code loads only after it; the SVG path never evaluates three.js | browser specs (`render backends`, the hub demonstration) |
| Both backends draw the same faces with the same whole-percent shading and opacity | `glyph-vertices.test.ts`; browser spec (`SVG and WebGL draw the same picture`, pixel difference under 1 %) |
| A transition is a pure function of two states and `t`; 0 and 1 are exactly the rest states; shared solids travel, others fade where they lie | `glyph-transition.test.ts`, `parcel-route-glyphs.test.ts` |
| At rest, solids that touch at most have an exact paint order; a frame without one is counted, never hidden | `isometric-projection.test.ts`, `glyph-validation.test.ts` |
| A failed or lost enhancement leaves the same state drawn in SVG, and interaction continues | browser specs (context loss, no WebGL) |
| Nothing is drawn while nothing changes; buffers do not grow over repeated navigation | browser spec (`nothing is rendered`, `100 navigation cycles`) |
| A narrative frame is a pure function of the reading place: forward, back and jumps give the same frame, and a chapter at rest is its still picture | `glyph-narrative.test.ts`; browser spec (`spatial narrative`) |
| A narrative path has a full paint order at every sampled progress, and every station fits the transfer budget | `intention-to-architecture-glyphs.test.ts` |
| Out of view or in still pictures the narrative neither listens nor draws, and the blueprint loads none of it | browser spec (`spatial narrative`) |

The full list for the product browser, sixty-odd rows, is under
[Invariants in product-browser.md](product-browser.md#invariants).

## Trade-offs and alternatives

| Choice | Bought | Paid |
|---|---|---|
| Fixed isometric view for SVG | an exact paint order without a depth buffer; tiny documents | no perspective, no free camera in the baseline |
| Axis-aligned boxes, cylinders and convex prisms | validation, budgets and ordering stay simple and exact | no curves, no CSG, no free meshes |
| Shading baked per face | identical pictures in both backends and in glTF (unlit material) | no real lights, reflections or materials |
| Plain three for the canvas | one buffer, one effect, frames exactly on change | the one stated exception to Threlte for scenes (`3d-integration.md`) |

Alternatives, and when to prefer them:

- **A Threlte scene with glTF assets** (`threlte-integration`) when the subject needs real models,
  lights and free orbiting, and a missing GPU may simply mean no picture.
- **Hand-drawn SVG icons** when pictures never change state and never need 3D.
- **three's `SVGRenderer`** was measured against and rejected: it sorts by face depth, which fails
  for a small solid on a large face (the Phase 0 prototype lost a fan behind its own housing).
- **Server-rendered raster images** when the reader only needs a still picture (the static
  publication does exactly that, derived from the same kernel).

## Limitations

- **Fixed projection.** The SVG has one view. The WebGL view turns only about the vertical axis,
  and only at rest: a transition uses depth layers that a turned view would show.
- **Overlap and occlusion.** The paint order is exact for solids that touch at most. Mid-transition
  some pairs intersect for a few frames; the SVG then paints a few small solids in the wrong
  order, WebGL does not. The count is measured per family (`paintOrder(...).unordered`). Solids
  stated `inside` another (a pipe through a wall) are the one exception, judged on bounds.
- **Material fidelity.** Flat, per-face shading from one fixed light; see-through solids stand in
  for cutaways; a turned view can blend two overlapping see-through solids in the other order.
- **Device support.** Every WebGL measurement so far ran on a software rasteriser (SwiftShader).
  Real phones, Safari and Firefox, screen readers beyond roles and names, and real touch are
  unverified; the real-device procedure is in product-browser.md.
- **Scale.** Glyphs are small by design (G1 to G4: up to 64 solids and 2,500 triangles). This is
  not a general 3D renderer and makes no claim to draw arbitrary geometry in SVG.

## Demonstrated, and only possible

| Demonstrated in this repository | Possible, not built |
|---|---|
| A product hierarchy (product browser) and a process (parcel route) drawn by the unchanged kernel | Tones named by a project's own roles instead of the heat pump list |
| SVG first, WebGL by probe, context-loss fallback, frames only on change (browser specs) | A narrative whose chapters branch, or that a reader steers other than by reading |
| A scroll-driven narrative whose reading place is the state (*From Intention to Architecture*) | |
| Transitions between product classes (unfold, collapse) and between process steps (travel) | A kernel extracted into a package shared across repositories |
| Build-time presentations: static PNG and SVG, glyph plate, glTF models, an MCP App view | More solid kinds (rings, curved pipes): each needs its own paint-order rule |
| Motion stated on features, scheduled by a policy | Picking solids in the picture itself (explainers pick from a list) |

## The exhibits

- **3D Product Browser**: `/showcases/3d/product-browser`, the reference implementation: one
  address per class, unfold and collapse on one stage, Auto / 3D / SVG, motion, technology
  explainers, a static publication and an MCP App. [product-browser.md](product-browser.md).
- **Glyph laboratory**: `/showcases/3d/product-browser/glyphs`, where SVG and WebGL stand side
  by side on any frame of an unfold, with the look's numbers open to change.
- **Parcel route**: the section *Adaptive Spatial Rendering, beyond products* on `/showcases/3d`.
  Three process steps (arrives, scanned, stored) of one hall, `PARCEL_ROUTE_GLYPHS` in
  `#lib/showcases/3d/adaptive-spatial-rendering/parcel-route-glyphs.ts`; the step is the state,
  both pictures follow it, and the parcel travels between steps by `blendPoses`. Its tests show
  it validates clean, fits the glyph budgets and has a full paint order at every step.
- **From Intention to Architecture**: `/showcases/3d/intention-to-architecture`, a scroll-driven
  narrative of seven chapters from a single intention to a finished arch. See
  [Scroll-driven spatial narrative](#scroll-driven-spatial-narrative).

## Adopting it

1. **Copy the kernel, not the browser.** `#lib/glyphs/` and `#lib/components/3d/glyphs/` are
   framework-free and Svelte-thin respectively; the product browser's files are an example.
2. **Name your tones.** Replace `GLYPH_TONES` and the token table with the roles your pictures
   need, and give each a design token in light and dark.
3. **Write definitions as data**, with stable feature and solid ids across every state you want
   to move between. Shared ids are what make a transition expressive.
4. **Make validation a test** of your family: references, bounds, intersections, budgets, and a
   full paint order at rest.
5. **Render SVG on the server**; put the state in the address if readers should link to it
   (`url-search-state`).
6. **Probe, then load** the WebGL backend; keep the canvas out of the shared bundle
   (`heavy-dependency-quarantine`).
7. **Hand every frame to whichever backend draws**; keep no state in a backend, so a context
   loss is a switch to SVG and nothing more.
8. **Derive any other presentation** (a static image, glTF, an AI host's view) from the same
   pose and faces, never from a screenshot.

For a scroll-driven narrative, also:

1. **Write the path first**: one definition per chapter, all sharing feature and solid ids, and
   a test that samples the whole path for paint order. Where it finds a fault, add an interlude
   rather than accept it.
2. **Keep progress the only state.** Read it from chapter anchors and a reading line, round it,
   and derive everything else; never accumulate scroll deltas.
3. **Render the stills on the server** as the narrative for readers without scripts, and show
   nothing pinned or interactive to them.
4. **Listen only near the viewport**, draw only on change, and give reduced motion the chapter
   poses alone.
5. **Give it a page of its own**, prerendered, with its words resolved in the build for the
   locale and its style a stylesheet of that page, so no other page carries its weight.
