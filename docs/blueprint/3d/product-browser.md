# 3D Product Browser: Functional Glyphs

Navigating a product hierarchy through small 3D pictures that say what a product class *is*:
a heat pump, then a heat pump that takes its heat from air, then one whose refrigerant stays
outdoors. Each picture is a **glyph**: plain data, drawn identically as server-rendered SVG
and as WebGL, and able to unfold into the glyphs of its child classes.

**Status: Phase 1 of 4.** Built: the glyph kernel, a heat pump glyph family, and the specimen
sheet at `/showcases/3d/product-browser/glyphs`. Not built: the browser itself (navigation,
routing per class, focus and keyboard model). Nothing here is a pattern record yet.

## Contents

- [Why glyphs are data](#why-glyphs-are-data) - one definition, two pictures
- [Seven things kept apart](#seven-things-kept-apart) - classification is not specialisation
- [The glyph definition](#the-glyph-definition) - features, specialisation, members
- [Visual vocabulary](#visual-vocabulary) - what each solid means
- [One view, one paint order](#one-view-one-paint-order) - why the SVG is exact
- [Two render backends](#two-render-backends) - SVG baseline, WebGL enhancement
- [Unfolding](#unfolding) - three overlapping stages, one pure function
- [Invariants](#invariants) - what holds, and which test holds it
- [Budgets and measurements](#budgets-and-measurements) - what was measured, where
- [The reference hierarchy and its open questions](#the-reference-hierarchy-and-its-open-questions)
- [Honest scope](#honest-scope)
- [Sources](#sources)
- [Emulating it](#emulating-it)

## Why glyphs are data

A product icon is usually an asset: an SVG someone drew, or a glTF someone modelled. Two
assets for one product drift apart, and neither can turn into its neighbour. Here a glyph is a
**semantic definition**: named features made of a few boxes and cylinders. Neither picture is
the original. The SVG and the WebGL frame are both derived from the same definition through
the same faces and the same shading arithmetic, so they cannot disagree, and a transition is
computed from two definitions instead of being authored.

That decides the rest: the definition has to stay small (a few hundred bytes), the geometry
has to be simple enough to paint without a depth buffer, and everything a renderer needs has
to be a pure function of the definition.

## Seven things kept apart

| Concern | Where | It does not know |
|---|---|---|
| Product classification: which class is under which | `#lib/showcases/3d/product-browser/heat-pump-taxonomy.ts` (`ProductClass`) | how anything is drawn, beyond one glyph id |
| Glyph identity: what a picture means | `GlyphDefinition.id`, `intent` | which classes use it |
| Glyph specialisation: which glyph refines which | `GlyphDefinition.from`, `features`, `without` | the class tree |
| Geometric composition: solids, and glyphs placed in glyphs | `GlyphFeature.solids`, `GlyphDefinition.members` | pixels |
| Resolved pose: the flat list of placed solids | `#lib/glyphs/glyph-pose.ts` (`GlyphPose`) | where it came from |
| Transformation: a pose between two poses | `#lib/glyphs/glyph-transition.ts` | time, easing curves of a UI, the DOM |
| Render backend: SVG or WebGL | `#lib/glyphs/svg-backend.ts`, `#lib/components/3d/glyphs/` | meaning |

The first row and the third are different trees on purpose. A class hierarchy is a catalogue's
way of filing products; specialisation is "this picture is that picture plus a fan". They
often agree (`air-source` specialises `heat-pump`, and Air-to-Water is under Heat Pump) and
often do not: the class "Outdoor Unit" under Outdoor Monobloc is drawn by
`monobloc-outdoor-unit`, which specialises `air-source`, not anything named after its parent
class; and the Split class is drawn by an arrangement of two other glyphs. Two classes may
share a glyph. Two classes with the same label under different parents stay two classes, with
two ids, whatever they are drawn as.

## The glyph definition

```ts
const airSource: GlyphDefinition = {
  id: 'air-source',
  level: 'G2',
  from: 'heat-pump',                 // specialises: inherits every feature
  intent: 'Ambient air is the source: a fan in the housing front and a stream of air in front of it.',
  features: [
    feature('housing', 'housing', [box('shell', [0.56, 0.4, 0.3], [0, 0, 0], 'casing')]),  // same id: reshapes
    feature('fan', 'fan', [cylinder('ring', 'z', 0.26, 0.03, [-0.08, 0, 0.165], 'trim')]), // new id: revealed
  ],
};
```

- A **feature** has an id that is stable down a lineage. Stating a feature under an inherited
  id replaces it in place; `without` removes one. Stable ids are what lets a transition
  reshape the parent's housing into the child's instead of cross-fading two pictures.
- A **member** places another glyph, scaled, inside this one. A G3 glyph such as
  `split-system` is a building section plus two unit glyphs plus the lines between them.
- **Levels** are detail budgets, not sizes: G1 (the class root, 12 solids / 400 triangles),
  G2 (one distinguishing mechanism, 28 / 1,000), G3 (an arrangement, 64 / 2,500).
- Solids are boxes and cylinders, axis-aligned. A new solid kind is one entry in
  `SOLID_FACES` (`glyph-faces.ts`) and one in the definition union; nothing downstream
  changes. There is deliberately no CSG, no rotation and no free mesh: the repository already
  has a geometry engine for assets (`#lib/asset-production/`), and a glyph that needs one is
  not a glyph.

Every glyph fits the same 1 × 1 × 1 cell and its picture fits the same square frame
(`GLYPH_FRAME`), so glyphs share one scale like the icons of one set.

## Visual vocabulary

Meaning is carried by shape and position first; tone only repeats it. The family gate fails
when two sibling classes differ by tone alone, and the sheet has a grayscale view for the eye.

| Meaning | Drawn as | Tone token |
|---|---|---|
| The appliance | a box housing with a dark control on its front | `--glyph-casing`, `--glyph-trim` |
| Heating water, flow and return | two pipe stubs on the right face, flow above return | `--glyph-heating-flow`, `--glyph-heating-return` |
| Air as the source | a fan ring and hub in the front, three flat ribbons of air in front of it | `--glyph-air` |
| Brine circuit (ground) | thin pipes leaving the left face, down through a ground slab, closed by a turn below it | `--glyph-brine`, `--glyph-ground` |
| Groundwater | the same risers ending in two wells that reach a water layer | `--glyph-groundwater` |
| An open source connection | the two source stubs, ending in the air | `--glyph-brine` |
| Refrigerant circuit, contained | a closed square ring on top of the housing that contains it | `--glyph-refrigerant` |
| Refrigerant connection | two thin lines leaving a unit; in a split system they join the two units through the wall | `--glyph-refrigerant` |
| Outdoors and indoors | a ground slab and a floor slab either side of a low wall | `--glyph-ground`, `--glyph-wall`, `--glyph-floor` |
| Air ducts | two box ducts from an indoor unit through the wall | `--glyph-air` |

Tones are theme-independent tokens in `src/app.css`: a glyph is a picture of a thing, and the
stage behind it changes with the theme instead.

Smallest meaningful size, judged on the sheet (a judgement, not a measurement): G1 and G2
glyphs read at 48 px; the air ribbons and the refrigerant ring stop reading below about 72 px;
G3 arrangements need about 96 px, because their members are drawn at half scale.

## One view, one paint order

Every glyph is seen from one fixed isometric view, the camera towards (1, 1, 1)
(`isometric-projection.ts`). With axis-aligned solids that do not pass through each other,
solid A is behind solid B exactly when A ends before B begins on some axis, and the faces of
one convex solid never overlap once back faces are dropped. So the SVG needs an order of
solids only, and that order is exact, not a heuristic. (Sorting faces by depth, the usual
shortcut and what three's `SVGRenderer` does, is wrong for a small solid on a large face: the
Phase 0 prototype lost a fan behind its own housing.)

The cost is the rule itself: solids may touch but never intersect, which
`validateGlyphs` enforces at rest. During a transition some pairs intersect for a few frames;
`paintOrder` counts them (`unordered`) and the sheet shows the count live.

## Two render backends

| | SVG (`GlyphSvg.svelte`) | WebGL (`GlyphCanvas.svelte`) |
|---|---|---|
| Role | the baseline: in the server response, visible before any script runs | the enhancement, when a WebGL 2 context is available |
| Loaded | with the page | lazily, only after `webglAvailable()` succeeds |
| Geometry | `facesOf(pose)` → `svgPaths` | `facesOf(pose)` → `glyphVertices` |
| Shading | `color-mix(in srgb, var(--glyph-<tone>) N%, var(--glyph-shade))` | the same mix, computed per face into vertex colours |
| Cost | one `<path>` per visible face | one buffer, one `MeshBasicMaterial`, one draw call, a frame only on change |

The route sits under the 3D layout, which turns SSR off for its Threlte pages; the sheet turns
it back on for itself (`export const ssr = true` in its `+page.ts`), so the SVG is in the
document.

WebGL adds what a paint order cannot: correct intersections while solids move, and a view
that can turn. Context loss is handled (`webglcontextlost` is cancelled so the browser may
restore; the owner is told and keeps showing the SVG).

**Plain three here, Threlte everywhere else.** `3d-integration.md` makes Threlte the single
approach for scenes. The glyph canvas is not a scene: it is one buffer drawn by one call from
a pure function, with no lights, no loaders, no controls and no per-frame task. Both variants
were built and measured in production builds:

| | Plain three (`GlyphCanvas.svelte`) | Threlte (`<Canvas>` + `<T>` scene) |
|---|---|---|
| Lazy JS the sheet loads for WebGL, gzip | 178.1 KB in 4 chunks | 185.6 KB in 5 chunks |
| Of that, used by no other route | 1.3 KB | 1.5 KB |
| Total client JS of the app, gzip | 2,602.7 KB (before the trim below) | 2,603.4 KB |
| Source | 1 file, about 150 lines | 2 files, about 125 lines |
| Lifecycle | one `$effect` owns renderer, buffer and listeners and disposes them; context loss rebuilds through one counter | Threlte owns renderer, size and disposal; context loss still needs own listeners on `renderer.domElement` |
| Frames | drawn exactly when an input changes | on-demand mode, plus an `invalidate()` after every buffer write |
| Consistency with the other 3D pages | the exception | the rule |

Almost all of the lazy weight is three itself in a chunk the other 3D routes already load, so
the choice costs or saves little either way: Threlte pulls about 7.5 KB more onto this page and
0.7 KB more into the app. Plain three is kept because the canvas has nothing for a scene
graph to manage, because the 0.7 KB matters against a ceiling with 0.2 KB of slack, and
because the kernel hands over finished buffers, which `<T>` components would only wrap. The
rule in `3d-integration.md` stands for scenes; this is its one stated exception. If Phase 2
needs pointer picking, camera controls or more than one object, that is a scene, and the
canvas should move to Threlte then.

## Unfolding

A class unfolds into its children as one pure function, `unfoldFrame(plan, t)`: every moment
of the transition can be asked for directly, in any order, which makes it interruptible and
reversible for free (a collapse is the same plan sampled from 1 to 0, and a drag can scrub
it). Nothing is authored per pair of glyphs.

Three stages overlap on `t` so the motion never visibly stops (`UNFOLD_STAGES`):

1. **Branch** (0 to 0.4): one copy of the parent per child starts to separate.
2. **Distribute** (0.1 to 0.8): the copies travel to their slots; with `recede`, a copy of the
   parent shrinks back to where an ancestor trail can hold it.
3. **Specialise** (0.45 to 1): each copy becomes its child. `blendPoses` reshapes solids both
   glyphs share (same feature id and solid id), reveals new ones from nothing and conceals
   removed ones.

When the child is an arrangement that places the parent's kind as a member (a unit unfolding
into the system that contains it, or the reverse), `glyphCorrespondence` maps solid keys
across the member prefix, so the unit travels into its place instead of fading.

**Overlapping copies.** Copies that separate sideways at one depth pass through each other,
which no paint order can draw. While copies still overlap, `unfoldFrame` stands each one
`LAYER_STEP` nearer the camera than the one before. The view has no perspective, so the step
is invisible; it only makes "this copy is in front of that one" true, in both backends alike.
The layers are let go once every copy is in its slot. Measured over 101 sampled moments per
parent class of the heat pump family (the family gate keeps the comparison):

| | Worst frame, pairs without an order | Frames with any such pair |
|---|---|---|
| All three stages at once, no layers | 72 to 216 | 91 to 99 |
| Three stages, no layers | 42 to 198 | 82 to 95 |
| Three stages, layered copies | 6 to 31 | 50 |

What remains is inside one copy while it specialises (a revealed pipe growing through a
housing that is still reshaping). It lasts for the specialise stage, involves small solids of
the same glyph, and is drawn correctly by WebGL.

## Invariants

| Invariant | Held by |
|---|---|
| Glyph ids are unique kebab-case; feature, solid and member ids are unique in their scope | `validateGlyphs` (`invalid-id`, `duplicate-id`), `glyph-validation.test.ts` |
| Every `from`, `without` and member reference resolves; no specialisation or membership cycle | `missing-reference`, `cyclic-reference` |
| Dimensions are positive and finite | `invalid-dimension` |
| A glyph stays inside its cell and its picture inside the frame | `outside-cell`, `outside-frame` |
| Solids of a glyph at rest touch at most | `solids-intersect` |
| A glyph stays inside its level's solid and triangle budget | `over-budget` |
| Resolution is deterministic: the same definitions give the same pose in any listing order | `glyph-pose.test.ts` |
| Every face winds counter-clockwise around an outward normal | `glyph-faces.test.ts` |
| Both backends shade a face with the same whole percentage | `faceLight`, used by `svgPaths` and `glyphVertices` |
| `unfoldFrame` is pure; `t` 0 is the parent alone, `t` 1 exactly the children; no solid jumps in the picture | `glyph-transition.test.ts` |
| The heat pump family validates clean, fits its transfer budgets, and has a full paint order at rest and at the end of every unfold | `heat-pump-glyphs.test.ts` |
| Sibling classes are told apart by geometry, never by tone alone | `heat-pump-glyphs.test.ts` |
| Every class has a unique path id, an existing parent and an existing glyph; a depiction that is not `settled` says why | `heat-pump-glyphs.test.ts` |

## Budgets and measurements

Provisional gates (`glyph-budget.ts`): per glyph 4,096 B of SVG and 1,536 B of definition,
both gzip; the level budgets above.

All numbers below are **measured** on a cloud build machine on 2026-12-03 unless marked.
None of them is a phone benchmark: the WebGL numbers ran on a software rasteriser
(SwiftShader), which says the code works, not how fast a device draws it.

### Glyphs

| Glyph | Level | Solids | Triangles | SVG paths | Definition, gzip | SVG, gzip |
|---|---|---|---|---|---|---|
| `heat-pump` | G1 | 4 | 144 | 20 | 324 B | 703 B |
| `air-source` | G2 | 9 | 300 | 45 | 439 B | 1,245 B |
| `ground-source` | G2 | 12 | 528 | 76 | 520 B | 1,941 B |
| `groundwater-source` | G2 | 12 | 528 | 76 | 539 B | 1,954 B |
| `flexible-source` | G2 | 6 | 264 | 34 | 271 B | 1,094 B |
| `monobloc-outdoor-unit` | G2 | 13 | 348 | 57 | 274 B | 1,453 B |
| `split-outdoor-unit` | G2 | 9 | 204 | 37 | 260 B | 987 B |
| `hydraulic-indoor-unit` | G2 | 6 | 264 | 34 | 399 B | 1,087 B |
| `split-indoor-unit` | G2 | 6 | 168 | 26 | 270 B | 831 B |
| `indoor-monobloc-unit` | G2 | 10 | 216 | 38 | 499 B | 1,023 B |
| `appliance-interface` | G1 | 3 | 36 | 9 | 266 B | 333 B |
| `building-section` | G1 | 3 | 36 | 9 | 269 B | 337 B |
| `outdoor-monobloc` | G3 | 18 | 504 | 80 | 317 B | 1,979 B |
| `monobloc-with-indoor-unit` | G3 | 22 | 648 | 100 | 225 B | 2,485 B |
| `split-system` | G3 | 18 | 408 | 72 | 219 B | 1,787 B |
| `indoor-monobloc` | G3 | 15 | 276 | 53 | 298 B | 1,293 B |

All 16 definitions together: 13.8 KB of JSON, 2.2 KB gzip. Cylinders are 16-sided; a
cylinder is 60 triangles, which is where most of a glyph's triangles go.

### Kernel cost (Bun, one core)

| Step | `heat-pump` | `air-source` | `split-system` |
|---|---|---|---|
| Definition → pose | 8 µs | 4 µs | 17 µs |
| Pose → faces | 20 µs | 44 µs | 47 µs |
| Pose → SVG paths | 89 µs | 146 µs | 296 µs |
| Pose → vertex buffers | 58 µs | 85 µs | 156 µs |

Posing and projecting all 16 glyphs to SVG paths takes 3.2 ms.

### Production build

| | Value | Against |
|---|---|---|
| Total client JS, gzip, before this work | 2,585.8 KB | ceiling 2,600 |
| Total client JS, gzip, with it | 2,599.8 KB (+14.0 KB) | ceiling 2,600: inside by 0.2 KB, no ceiling raised |
| Static JS only the sheet loads | 11.5 KB gzip (page 9.3 KB, kernel chunk 2.2 KB) | |
| Lazy WebGL backend, not used by any other route | 1.3 KB gzip | |
| three, loaded lazily after the probe | 176.2 KB gzip, a chunk the other 3D routes share | |
| `route_js_kb`, `baseline_js_kb`, `median_route_js_kb` | 529.7, 98.6, 244.3 | ceilings 530, 99, 245 |

The first build of this work was 2.7 KB over the total ceiling. It came back under by sending
the glyph definitions and the class list as page data instead of compiling them into the
page's script, which is also where they belong: they are content.

### The sheet's document (production server, uncompressed and gzip)

| | Raw | Gzip |
|---|---|---|
| Whole document | 416 KB | 36.8 KB |
| The 32 glyph pictures in it (1,672 paths) | 305 KB | 19.1 KB |
| Page data and bootstrap scripts | 27 KB | 5.3 KB |
| One stage with a family of four children (231 paths) | 43 KB | 5.5 KB |

The sheet is the worst case by design: it draws every glyph at least twice. The last row is
what a browser page for one family would carry. `doc_html_kb` (ceiling 5) scores prerendered
pages only; this page is rendered per request and is not in that number. A prerendered browser page
would have to meet it, and one family stage alone already exceeds it, so Phase 2 has to
decide between rendering per request, drawing the stage after the document, and asking for a
different ceiling.

### In the browser (headless Chromium, software WebGL, production build)

| | Measured |
|---|---|
| First contentful paint, local server | 224 ms, glyphs included (they are in the document) |
| DOM of the sheet | 2,513 elements, 1,486 of them paths |
| Unfold and collapse, both backends drawing every frame (45 to 250 paths, 300 to 2,208 triangles) | median 16.7 ms a frame, 95th percentile 16.7 ms, worst 33.3 ms |
| JS heap after 40 unfolds and collapses, garbage collected | 10.3 MB → 11.5 MB |
| Draw calls a frame | 1 |
| WebGL buffers | rebuilt whole on each changed frame (two `Float32Array`s, 9 floats a vertex); none at rest |
| SVG and WebGL of one stage, pixels differing by more than 24/255 | 0.24 % (antialiasing at edges) |
| Context lost, then restored | status `context-lost`, then `drawing` again |
| WebGL disabled | SVG shown, the WebGL backend never requested |
| JavaScript disabled | all 16 specimens and the stage are in the HTML |

**Unverified:** any real phone or tablet, any real GPU, touch, screen readers, Safari and
Firefox.

## The reference hierarchy and its open questions

The class tree is an illustrative, manufacturer-neutral transcription of a reference supplied
for the showcase. It is not an industry classification, it is incomplete on purpose, and no
descendant was invented. Each class carries a `DepictionStatus`:

- **settled**: a public technical reference supports what is drawn.
- **provisional**: a plausible reading, drawn so that it claims little.
- **unresolved**: the meaning is unclear; the class borrows a glyph and says so on the sheet.

| Class | Status | The question |
|---|---|---|
| Flexible Heat Source | provisional | One manufacturer uses the phrase for a unit that takes ground, water or air through a separate module. Is it a fourth source kind, or a property of a product range? Drawn as an open source connection with no source. |
| Indoor Installation (under Air-to-Water) | unresolved | How does it differ from Indoor Monobloc? A monobloc installed indoors with air ducts *is* the sibling. Drawn as its parent. |
| Appliance Interface (under Outdoor Monobloc) | provisional | One manufacturer's name for a wall-mounted control component. A product class, or an accessory filed among units? |
| Outdoor Monobloc / Indoor Unit | provisional | A monobloc has no refrigerant indoors, so this is read as a hydraulic unit. The reference does not say what it contains. |
| Outdoor Monobloc / Outdoor Unit & Indoor Unit | provisional | Read as a bundle of the two. |
| Split / Indoor Unit & Outdoor Unit | provisional | Drawn exactly as Split itself: what distinguishes a split system from its two units together is not stated. |
| Indoor Monobloc / Outdoor Unit, and / Indoor Unit & Outdoor Unit | unresolved | What stands outdoors when the whole refrigerant circuit is indoors? Drawn as the parent. |

Same-named classes ("Indoor Unit" three times, "Outdoor Unit" three times) are separate
classes with separate ids and, where their meaning differs, separate glyphs: a split indoor
unit has refrigerant lines, a monobloc's hydraulic indoor unit has none.

## Honest scope

- The specimen sheet is a review tool, not the browser. It renders every glyph several times,
  so its document is far heavier than a browser page showing one family would be.
- The glyphs depict mechanisms in a schematic way. They are not installation drawings and say
  nothing about any real product.
- Device performance is unmeasured. So are screen readers beyond the accessible name, and
  touch.
- A transition between two unrelated glyphs (no shared feature ids) is a reveal over a
  conceal: correct, but not expressive. Expressiveness comes from shared ids.
- While a turned WebGL view is mid-unfold, the invisible depth layers become visible as depth.
  The turn is a sheet feature for inspecting the 3D form, not part of the browser.

## Sources

Consulted 2026-12-03. Manufacturer pages are cited for the meaning of terms only.

- Monobloc and split, indoor monobloc with air ducts: [Wolf, monoblock or split](https://www.wolf.eu/en-de/advisor/heat-pump-monoblock-or-split); [Dimplex, monobloc and split systems](https://www.dimplex.co.uk/en-gb/news/difference-between-monobloc-and-split-system-air-source-heat-pumps)
- Brine-to-water collectors and water-to-water wells: [Wolf, types of heat pumps](https://wolf.eu/en-de/advisor/types-of-heat-pumps)
- "Appliance interface" as a control component: [Vaillant, heat pump appliance interface, installation instructions](https://professional.vaillant.co.uk/downloads/aproducts/renewables-1/arotherm-plus/heat-pump-appliance-interface-2652460.pdf)
- "Flexible" heat source: [Vaillant flexoTHERM](https://vaillant.co.uk/product-systems/heat-pumps/flexotherm)
- Regulation (EU) No 813/2013 distinguishes air, water and ground sources and defines none of monobloc, split or brine.
- three.js manual: `SVGRenderer` sorts by depth per face; a page can hold only a limited number of WebGL contexts, hence one canvas for a whole stage.
- WCAG 2.2, 2.5.8 Target Size (Minimum): 24 CSS px, the floor for an interactive glyph.

## Emulating it

1. Write the definition type first: features with stable ids, specialisation by id, members.
   Keep solids to the few kinds one fixed view can order exactly.
2. Resolve to a flat pose, and derive faces once. Give both backends that one face list and
   one shading function.
3. Validate at authoring time: references, cycles, bounds, intersections, budgets. Make the
   family's cleanliness a test.
4. Render SVG on the server as the baseline; probe WebGL and load its backend lazily.
5. Make a transition a pure function of two poses and `t`. Layer overlapping copies in depth.
6. Keep classification in its own dataset that names glyph ids, and record how sure each
   depiction is.
