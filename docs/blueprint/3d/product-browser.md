---
description: "Navigate a product hierarchy through small 3D pictures that say what each product class is."
---

# 3D Product Browser: Functional Glyphs

Navigating a product hierarchy through small 3D pictures that say what a product class *is*:
a heat pump, then a heat pump that takes its heat from air, then one whose refrigerant stays
outdoors. Each picture is a **glyph**: plain data, drawn identically as server-rendered SVG
and as WebGL, and able to unfold into the glyphs of its child classes.

**Status: finalized for integration; the look is Functional Glyph Visual Standard v1.0.** Built: the glyph kernel, a heat pump glyph family, the product
browser at `/showcases/3d/product-browser` (one address per class, unfolding and collapsing on
one stage) and the glyph laboratory at `/showcases/3d/product-browser/glyphs`. Phase 3 gave
the glyphs a visual language: what a feature is to its glyph (`relevance`) is stated apart
from how that looks (a **look**), technology is solid and its surroundings see-through, and
housings are no longer plain boxes. Phase 3.1 settled that direction and made it hold
together: a connection that crosses a wall or enters the ground is one continuous line, a
glyph's detail follows the size it is drawn at, parts that two glyphs share never shrink and
regrow during an unfold, and the context keeps its place on a dark surface. That look was
accepted on 2026-12-04 as **Functional Glyph Visual Standard v1.0**: the table under
[Relevance and the look](#relevance-and-the-look), the day and night context tones, and detail
by size. Its values change only when a check on a physical device shows a concrete problem.
The Phase 2 family and the comparison of four directions that led here were removed from the
code; they are in the history at `d9aa5f0` and in the review screenshots. Phase 5 added **technology explainers**: an information control on every glyph opens an
explanation of how that class works, with a picture of its workings, an operating sequence
and text that says on what each statement rests, loaded only when asked for. Not built: anything beyond class navigation and explanation (products,
comparison, search). The reusable part is the pattern [Adaptive Spatial Rendering](adaptive-spatial-rendering.md).

> The technology is the subject. The environment is its context.

## Contents

- [Why glyphs are data](#why-glyphs-are-data) - one definition, two pictures
- [Nine things kept apart](#nine-things-kept-apart) - classification is not specialisation
- [The glyph definition](#the-glyph-definition) - features, specialisation, members
- [Visual vocabulary](#visual-vocabulary) - what each solid means
- [Relevance and the look](#relevance-and-the-look) - what matters, and what that looks like
- [Transparency](#transparency) - three ways compared, the one kept
- [Crossing and entering](#crossing-and-entering) - a pipe through a wall is one pipe
- [Detail by size](#detail-by-size) - compact below 72 px, in both backends and without scripts
- [One view, one paint order](#one-view-one-paint-order) - why the SVG is exact
- [Two render backends](#two-render-backends) - SVG baseline, WebGL enhancement
- [Unfolding](#unfolding) - one pure function from one stage layout to the next
- [Motion](#motion) - what a feature does, stated once; when it is shown is a policy
- [The browser](#the-browser) - the address is the state, HTML controls over one stage
- [Technology explainers](#technology-explainers) - how it works, only for a reader who asks
- [Invariants](#invariants) - what holds, and which test holds it
- [Budgets and measurements](#budgets-and-measurements) - what was measured, where
- [The reference hierarchy and its open questions](#the-reference-hierarchy-and-its-open-questions)
- [Honest scope](#honest-scope)
- [Testing on a real device](#testing-on-a-real-device)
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

## Nine things kept apart

| Concern | Where | It does not know |
|---|---|---|
| Product classification: which class is under which | `#lib/showcases/3d/product-browser/heat-pump-taxonomy.ts` (`ProductClass`) | how anything is drawn, beyond one glyph id |
| Glyph identity: what a picture means | `GlyphDefinition.id`, `intent` | which classes use it |
| Glyph specialisation: which glyph refines which | `GlyphDefinition.from`, `features`, `without` | the class tree |
| Geometric composition: solids, and glyphs placed in glyphs | `GlyphFeature.solids`, `GlyphDefinition.members` | pixels |
| Relevance: what a feature is to the glyph that shows it | `GlyphFeature.relevance`, `detail` | how relevance is drawn |
| The look: what each relevance means on screen | `#lib/glyphs/glyph-look.ts` (`GlyphLook`) | which features exist, and what any of them is |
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
- Solids are boxes, cylinders and **prisms**, axis-aligned. A prism is a box with a shaped
  cross-section: a convex outline pushed straight along one axis (`prism(...)`, and
  `chamfered(...)` for a box with four edges cut off). It is the one solid Phase 3 added, and
  it covers a housing with cut edges, an arrow head, a fan blade and any wedge. Because it is
  convex and stays inside its stated `size`, paint order, validation and budgets treat it as
  the box around it; only `SOLID_FACES` knows its outline. Rounded boxes, rings and curved
  pipes were considered and left out: each would need its own rule in the paint order or many
  more faces, and none says something a prism or a cylinder does not.
- A new solid kind is one entry in `SOLID_FACES` (`glyph-faces.ts`) and one in the definition
  union. There is deliberately no CSG, no rotation and no free mesh: the repository already
  has a geometry engine for assets (`#lib/asset-production/`), and a glyph that needs one is
  not a glyph.
- A feature marked **`detail`** (a panel seam, a base, a display, a gauge) is a refinement
  the glyph still says the same thing without: one definition, two amounts of detail. Which
  one is drawn follows from the size the glyph is shown at
  ([Detail by size](#detail-by-size)). What tells a technology from its siblings is never
  marked `detail`.
- A solid may state that it lies **`inside`** a feature of the same glyph: the stretch of a
  pipe within the wall it crosses, or within the ground it enters
  ([Crossing and entering](#crossing-and-entering)).

Every glyph fits the same 1 × 1 × 1 cell and its picture fits the same square frame
(`GLYPH_FRAME`), so glyphs share one scale like the icons of one set.

## Visual vocabulary

Meaning is carried by shape and position first; tone only repeats it. The family gate fails
when two sibling classes differ by tone alone, and the sheet has a grayscale view for the eye.

| Meaning | Drawn as | Tone token |
|---|---|---|
| The appliance | a housing with its vertical edges cut off, on a dark base (a recessed plinth indoors, two rails outdoors), a dark control with a small display on its front | `--glyph-casing`, `--glyph-trim`, `--glyph-air` |
| Which appliance | its own front: a fan beside a panel seam and a service panel outdoors; a pressure gauge under the control and a seam across the door on the hydraulic indoor unit | `--glyph-trim` |
| Heating water, flow and return | two pipe stubs on the right face, flow above return, each leaving through a dark square collar | `--glyph-heating-flow`, `--glyph-heating-return` |
| Air as the source | a dark fan recess with a hub and four swept blades in the front; two flat arrows of air pointing into it (an indicator) | `--glyph-air`, `--glyph-trim` |
| Brine circuit (ground) | thin pipes leaving the left face, down through a ground slab, closed by a turn below it | `--glyph-brine`, `--glyph-ground` |
| Groundwater | the same risers ending in two pale well shafts that reach a water layer; two flat arrows in the water's own blue, one toward the extraction well and one away from the return well (an indicator). The brine circuit is a closed loop and has no arrows | `--glyph-groundwater`, `--glyph-wall` |
| An open source connection | the two source stubs, ending in the air | `--glyph-brine` |
| Refrigerant circuit, contained (monobloc) | a closed square ring marked flat on top of the one housing that contains it: an indicator, a sign and not a part | `--glyph-refrigerant` |
| Refrigerant circuit, shared (split) | a ring open toward the other unit on top of each of the two housings, and two thin lines joining the units through the wall | `--glyph-refrigerant` |
| Outdoors and indoors | a ground slab and a floor slab either side of a low wall | `--glyph-ground`, `--glyph-wall`, `--glyph-floor` |
| Air ducts | two box ducts from an indoor unit through the wall | `--glyph-air` |

Tones are theme-independent tokens in `src/app.css`: a glyph is a picture of a thing, and the
stage behind it changes with the theme instead.

**What Phase 3 added, and what it left out.** Each detail had to serve recognition (a base
says "appliance standing on something", not "box"), differentiation (rails and a fan panel
outdoors, a gauge indoors), function (a collar says where a pipe is connected; a triangular
head says which way a flow goes) or spatial reading (cut edges catch the light as a third
tone between two faces, so a housing reads as a volume at 48 px). Left out: fan guards (bars
over blades blur both at phone size), vents, screws, textures, anything a manufacturer would
recognise as theirs. The environment got smaller instead of richer: the ground and floor
slabs are half as thick and four tenths less deep, units in an arrangement are drawn 12 %
larger, and the wall is only as tall as the pipes crossing it need.

**Physical features and functional indicators.** A fan, a pipe or a wall is a thing that
exists; a stream of air or the direction groundwater moves is not. A feature marked
`indicator` (authoring helper `indicator(...)`) is drawn by the same solids, through the same
pose, faces and both backends, with one difference: its faces are not lit, so it reads as a
flat diagram mark lying in the picture instead of an object standing in it. There is no second
geometry engine and no overlay layer; an indicator is specialised, validated, budgeted and
unfolded like any other feature.

Smallest meaningful size, judged on the sheet (a judgement, not a measurement): G1 and G2
glyphs read at 48 px; the air ribbons and the refrigerant ring stop reading below about 72 px;
G3 arrangements need about 96 px, because their members are drawn at half scale.

## Relevance and the look

Phase 2 drew everything equally solid, so a brown ground slab was the loudest thing in a
picture about a heat pump. The fix is not a quieter brown. Five things about a feature change
independently, and each now has its own place:

| What | Where | Example |
|---|---|---|
| What it physically is | `GlyphFeature.id`, `role` | a wall stays a wall |
| What kind of colour it has | `GlyphSolid.tone` | `wall`, a neutral |
| Whether it is a thing or a sign | `GlyphFeature.indicator` | the airflow arrows |
| How much it matters **in this glyph** | `GlyphFeature.relevance` | `context` beside a heat pump |
| How that is drawn | `GlyphLook`, applied by the render backends | 32 % opaque, softly shaded |

`relevance` is one of four words, most important first:

- **`function`**: what tells this technology from its siblings (a refrigerant circuit, a
  water connection, a brine loop, a flow). An indicator is `function` without saying so.
- **`subject`**: the equipment itself. The default.
- **`support`**: what helps read the equipment (a base, a cable).
- **`context`**: where it stands (ground, groundwater, wall, floor).

It is a statement about one picture, never about a kind of object. A glyph that specialises
another restates a feature under the same id to say that it matters differently there, and
the unit test `ties receding to what a feature is in its glyph, never to its tone` holds a
wall solid when it is the subject. No colour, tone or solid kind decides importance.

A **look** (`glyph-look.ts`) says what each relevance means on screen with three numbers:
`opacity` (what is behind shows through), `wash` (the share of the colour replaced by the
surface the glyph stands on, which pales and desaturates at once) and `contrast` (how much of
the shading between faces is kept). Context may differ per tone (`contextTones`), because
water reads at a different opacity than a wall. `faceAppearance(face, look)` returns whole
percents, and both backends draw exactly those, so they cannot disagree.

| Relevance | Opacity | Wash | Shading contrast |
|---|---|---|---|
| `function` | 100 % | 0 | full |
| `subject` | 100 % | 0 | full |
| `support` | 100 % | 12 % | 80 % |
| `context`: groundwater | 45 % | 12 % | 60 % |
| `context`: floor | 35 % | 12 % | 60 % |
| `context`: ground | 35 % | 12 % | 60 % |
| `context`: wall | 32 % | 12 % | 60 % |

`GLYPH_LOOK` is that table and what the browser draws. `UNIFORM_LOOK` draws everything solid
and equally shaded: what the laboratory's transparency control set to `none` shows. Natural colours are
kept (earth stays earth, water stays blue); they are light, not grey. The laboratory exposes
every one of these values as a slider.

Phase 3 drew the context at 26 to 30 % with a 25 % wash and 45 % contrast, and it came out
too pale in places. Opacity, wash and contrast all make a face fainter, so they were varied
together on identical stages rather than raising opacity alone: the wash was the larger
cause (it replaced a quarter of an already see-through colour with the background), so it
was halved; the contrast went up so that a slab keeps a readable top and edge; and the
opacities went up by a few points to the values reviewed. The context is still clearly
second to the equipment, and soil, floor and water are each recognisable.

**Day and night.** A see-through colour takes on what is behind it, so soil at 35 % over a
near-black surface is nearly black. The four context tones therefore have two values,
`--glyph-ground-day` and `--glyph-ground-night` (and likewise groundwater, wall, floor): the
dark theme uses the lighter night values. Equipment and flow tones are the same in every
theme. The floor is a cool grey and the ground a warm brown, so indoors and outdoors differ
in hue, in lightness, and by the wall between them. On a fixed stage that is not the page's
own (the laboratory's light and dark stages) both backends take the matching values
(`surfaceToken`, `glyph-tone-tokens.ts`).

There is no new layer. The definition is still canonical; a look is a constant and an
optional prop of the two glyph components.

## Transparency

"Less present" can be drawn three ways. All three are one look away from each other
(`lookOf` in `look-settings.ts`), so they were compared on the real glyphs, in both backends,
in the laboratory (`?transparency=simulated|true|hybrid`).

| | A. Simulated | B. True | C. Hybrid |
|---|---|---|---|
| How | the face is mixed towards the surface behind and stays opaque (`wash`) | the face is drawn with its opacity | half of each |
| Technology behind a wall | **hidden**: the wall is pale but still in front | **visible** | visible, fainter |
| A brine loop under the ground slab | cut by the slab | continuous | continuous |
| SVG | nothing new | `fill-opacity` on the paths of context solids | both |
| WebGL | nothing new, one draw call | vertex alpha, a second draw call without depth writes | same as B |
| Order needed | none | back to front among see-through solids | same as B |
| Wrong on a surface that is not the page | yes, the mixed colour is baked in | no | partly |

**B is kept, with a little wash (so C in a small dose).** A fails the one requirement
transparency was introduced for: important technology and functional connections must stay
visible where context would hide them. It is also only right on the surface it was mixed
for. B costs less than expected because of what the kernel already guarantees:

- **SVG.** Paths were already emitted back to front by an exact paint order, and back faces
  were already dropped, so the faces of one solid never overlap. `fill-opacity` on a context
  solid's paths is therefore correct as it stands. No groups, masks or filters.
- **WebGL.** `glyphVertices` writes solid triangles first and see-through ones after them,
  ordered back to front by the same `paintOrder` (run over the see-through solids only, a
  handful). The canvas draws one geometry as two ranges with two materials: the first writes
  depth, the second only tests it. That is two draw calls with context on the stage and one
  without. Sorting is exact in the fixed view; in a turned view two see-through solids that
  overlap can blend in the other order, which changes a pale tint by a few percent and no
  silhouette. The turn is optional, small and springs back.
- **Both** composite in sRGB (CSS `fill-opacity`, and three's blending after its output
  conversion), so a see-through face over the same surface is the same colour in both. The
  browser spec holds the difference between the two backends under 1 % of pixels on stages
  with ground, water and walls, at rest, mid-transition and on the dark stage.
- **Transitions.** A solid whose relevance differs between two glyphs carries the relevance it
  is `leaving`, like a tone, and its opacity, wash and contrast are mixed. A solid that only
  one of two glyphs has **fades in or out where it lies** (`presence`), whatever its
  relevance; every solid the two share stays solid and travels.

Measured cost of B over the Phase 2 single draw call is in
[Budgets and measurements](#budgets-and-measurements).

## Crossing and entering

Solids of a glyph may touch but never share volume: that is what makes the paint order exact.
Phase 3 therefore drew a pipe through a wall as two pipes, one each side, and through the
see-through wall the wall-thick break between them showed. Turning the rule off was not an
option; an unintended intersection is still a mistake and must still fail.

The exception is stated, per solid: **`inside: '<feature id>'`**. It says this solid lies
within that feature on purpose. A connection that crosses something is authored as three
stretches, before, inside and after, so each has an exact place in the paint order:

- **Validation** allows an intersecting pair only when one of the two states `inside` the
  other's feature and lies wholly within one of its solids, flush faces included. A stretch
  that sticks out, or names a feature that is not there, is reported as `not-inside`, and
  every other intersection is still `solids-intersect`.
- **Paint order.** The contained solid is behind the faces of what holds it, so it is painted
  first. Through a see-through wall it shows, tinted by the wall; through a solid wall (the
  uniform look, or a glyph in which the wall is the subject) it is hidden, which is also
  right. WebGL needs nothing: the depth buffer already does this.
- **Identity.** The stretch belongs to the glyph that knows about the wall (a system's
  `wall-crossing` feature) or to the pipe itself (a source pipe's `entry` solid), under stable
  ids. It is `function`, like the connection it is part of.

**What the check is, exactly.** Containment is judged on axis-aligned bounds: the stretch's
bounding box must lie within the bounding box of one solid of the named feature. For a box
holder that is exact, and every holder in use (wall, ground) is a box. For a round or
prismatic holder it is generous: a small solid in the corner of a cylinder's bounds would be
accepted although it is outside the cylinder. That is a stated limit, not an oversight; exact
solid containment would cost a geometric kernel this vocabulary does not need. A family that
wants a round holder should first ask whether the stretch can be authored against a box.

**Invariants** (`glyph-validation.test.ts`, `heat-pump-glyphs.test.ts`):

- The reference names a feature of the same glyph. Inside a member it travels with the
  member (`<member id>/<feature id>`), so a composed system needs no restating.
- It does not reach across members: a wall in one member holds nothing of another. A system
  that needs a crossing states it itself, as the heat pump systems do with `wall-crossing`.
- It is inherited with its holder. A specialization that drops the holder (`without`) while
  keeping the stretch fails with `not-inside`.
- Any intersection not covered by a valid statement is still `solids-intersect`.
- A stretch is `function` and never `detail`: compact glyphs keep every crossing.

The heat pump family uses it for water pipes, refrigerant lines and air ducts through the
building wall and for source pipes entering the ground. `heat-pump-glyphs.test.ts` follows
each line from the unit outdoors through the wall and fails if there is a gap.

## Detail by size

`glyph-detail.ts`. A glyph is drawn `full` or `compact` (without its `detail` features), and
which one depends only on the side of the square it is drawn in, in CSS pixels: **compact
below 72 px**, full from there on. Not on the device, not on how deep the class is, and not
on the glyph's level: G1 to G3 say how much a glyph has to tell, detail says how finely it is
drawn, and the two are independent.

- **One resolved pose.** `atDetail(pose, detail)` filters the solids once; SVG and WebGL are
  then handed that same pose. `classStage(view, library, width, { pixels })` does this per
  glyph from the stage's measured width, so on one stage the small ancestors in the trail are
  compact and the classes below them are full, with no rule saying "the trail is compact".
- **No flicker at the threshold.** A glyph already on show keeps what it is drawn with until
  its size is 6 px past the threshold (`DETAIL_HOLD`), so resizing a window around 72 px does
  not switch detail on and off. This memory belongs to one view: after a navigation the same
  class stands elsewhere at another size, and its size alone decides.
- **Locked during a transition.** The stage width used for detail is the one the stage had
  when it was last at rest. A glyph gains or loses detail only as part of the transition
  itself (a class receding into the trail fades its detail out on the way), never because
  the window changed under it.
- **Without JavaScript** nothing but the stylesheet knows a glyph's size. Each glyph's SVG is
  whole in the document, its detail paths are marked `data-detail`, and a container query on
  the glyph's square hides them below the same 72 px. A unit test holds the stylesheet's
  number to the constant, and a browser spec holds the scripted and unscripted pages to the
  same paths.
- **Two levels, not three.** An intermediate level was looked at on the size ladder (48, 72,
  96, 128, 160 px) and not added: between 72 and 96 px every detail feature of this family is
  already legible, and below 72 px none is.

## One view, one paint order

Every glyph is seen from one fixed isometric view, the camera towards (1, 1, 1)
(`isometric-projection.ts`). With axis-aligned solids that do not pass through each other,
solid A is behind solid B exactly when A ends before B begins on some axis, and the faces of
one convex solid never overlap once back faces are dropped. So the SVG needs an order of
solids only, and that order is exact, not a heuristic. (Sorting faces by depth, the usual
shortcut and what three's `SVGRenderer` does, is wrong for a small solid on a large face: the
Phase 0 prototype lost a fan behind its own housing.)

The cost is the rule itself: solids may touch but never intersect, which
`validateGlyphs` enforces at rest, with one stated exception
([Crossing and entering](#crossing-and-entering)). During a transition some pairs intersect for a few frames;
`paintOrder` counts them (`unordered`) and the sheet shows the count live.

## Two render backends

| | SVG (`GlyphSvg.svelte`) | WebGL (`GlyphCanvas.svelte`) |
|---|---|---|
| Role | the baseline: in the server response, visible before any script runs | the enhancement, when a WebGL 2 context is available |
| Loaded | with the page | lazily, only after `webglAvailable()` succeeds |
| Geometry | `facesOf(pose)` → `svgPaths` | `facesOf(pose)` → `glyphVertices` |
| Shading | `color-mix(in srgb, var(--glyph-<tone>) N%, var(--glyph-shade))`, then washed towards `var(--glyph-wash)`; `svgFill` states it once for the component and for the code that measures its output | the same mixes, computed per face into RGBA vertex colours |
| Transparency | `fill-opacity` on a context solid's paths | vertex alpha; see-through triangles in a second range, back to front |
| Cost | one `<path>` per visible face and brightness; a stage has one `<g>` per glyph, so a glyph that only travels changes one `transform`, and one at rest changes nothing | one buffer, two `MeshBasicMaterial`s, two draw calls at most (one when nothing is see-through), a frame only on change |

The route sits under the 3D layout, which turns SSR off for its Threlte pages; the sheet turns
it back on for itself (`export const ssr = true` in its `+page.ts`), so the SVG is in the
document.

WebGL adds what a paint order cannot: correct intersections while solids move, and a view
that can turn.

**Lifecycle of the canvas** (`GlyphCanvas.svelte`):

- **One geometry, reused buffers.** `glyphVertices(pose, palette, look, reuse)` writes into the
  arrays it is handed. The canvas keeps one pair, marks them `DynamicDrawUsage`, and keeps the
  geometry's own pair as a mirror of what the GPU buffers hold. Only when a pose outgrows them
  does it dispose the geometry and hand over a pair one and a half times larger.
  `renderer.info.memory.geometries` stays at 1 over 100 navigation cycles (browser spec).
- **Only changed ranges are uploaded.** Each frame `addUploadRanges` (`#lib/glyphs/upload-ranges.ts`)
  compares the new arrays with the geometry's own over the range the frame draws, copies what
  changed and marks those ranges, merged across gaps under 1,024 values, with three's
  `addUpdateRange`, so `bufferSubData` sends only them; a frame where nothing changed asks for no
  upload. A turn, a resize or a theme redraw uploads nothing; one glyph in motion uploads its own
  share. Measured with `scripts/perf/glyph-upload-probe.ts` (#235, SwiftShader, bytes passed to
  the API, not GPU time or bus traffic): ambient motion 311 → about 48 KB per picture in about
  3.4 calls, a turn or resize 535 → 0 KB, a transition 523 → about 37 KB; no picture's buffers
  differ from their source arrays, and the pictures at rest are identical. The comparison costs
  about 0.15 ms per frame for the heat-pump stage on the build host, and renderer script time per
  picture did not change measurably. Uploading every changed run on its own would be thousands of
  calls per picture, which is why ranges merge; a cap on the number of ranges bought nothing.
- **Frames only on change.** A frame is drawn when the pose, the picture box, the turn, the
  size or the theme changes. At rest nothing renders; the canvas counts its frames in
  `data-frames` and the spec holds that number still for two seconds.
- **Adaptive resolution.** The pixel ratio is the smallest of the device's, the owner's cap
  (1.5 on a coarse pointer, 2 otherwise) and what keeps the backing store under 2.4 million
  pixels. A 1100 px wide stage on a 2x display is drawn at 1.67x.
- **Context loss.** `webglcontextlost` is cancelled so the browser may restore; the owner is
  told, shows the SVG of the same class, and navigation carries on in SVG. On
  `webglcontextrestored` the renderer is rebuilt from the current pose. No navigation state
  lives in the canvas, so none can be lost with it.
- **Disposal.** One effect owns renderer, geometry, material and listeners, and disposes them
  when the component goes or the context is rebuilt.
- **Not loaded for SVG visitors.** three is imported only after the preference and the probe
  both say 3D. A visitor on SVG never requests it (browser spec: `window.__THREE__` absent).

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

A stage is a **layout**: glyph poses in slots (`GlyphLayout` of `LayoutItem`s, each with a key,
a pose and a `StageSlot`). A transition is one pure function between two layouts,
`layoutFrame(from, to, t)`: every moment can be asked for directly, in any order. Nothing is
authored per pair of glyphs, and nothing has to be remembered between frames.

What happens to an item follows from the two layouts alone:

- **In both layouts:** it travels from its old slot to its new one. This is how a class that is
  being unfolded recedes: it is the same item, keyed by its class id, whose slot in the new
  layout is its place in the ancestor trail. It arrives there exactly, because the trail is
  drawn on the same stage; there is no handover between two pictures.
- **New, and `emerges` from an item of the old layout:** it **unfolds** out of that item in
  three overlapping stages (`UNFOLD_STAGES`), so the motion never visibly stops:
  1. **Branch** (0 to 0.4): one copy of the parent per child starts to separate.
  2. **Distribute** (0.1 to 0.8): the copies travel to their slots.
  3. **Specialise** (0.45 to 1): each copy becomes its child. `blendPoses` reshapes solids both
     glyphs share (same feature id and solid id), and fades in or out, where they lie, the
     ones only one of them has. Nothing grows from a point or shrinks into one: a display
     growing on a housing that is itself travelling read as assembly, not as refinement.
     A child that places units as members continues the parent in the member that is a kind
     of it; if none is, in the first member that shares an ancestor with it
     (`glyphCorrespondence`), so an outdoor unit turns into the indoor unit it becomes
     instead of dissolving beside it.
- **The other way round** is a **collapse**: the same unfold sampled backwards
  (`layoutFrame(to, from, 1 - t)`), so reversing mid-flight continues from the very picture on
  screen.
- **Anything else** (siblings that are not chosen, a jump between unrelated addresses) is
  concealed into nothing or revealed from nothing.

When the child is an arrangement that places the parent's kind as a member (a unit unfolding
into the system that contains it, or the reverse), `glyphCorrespondence` maps solid keys
across the member prefix, so the unit travels into its place instead of fading.

**Emphasis is part of the motion.** A solid that appears fades in where it lies; one whose
relevance changes has its opacity and shading mixed. Technology that parent and child share
is solid from the first frame to the last. See
[Transparency](#transparency).

**Tones blend.** A solid whose tone differs between the two glyphs carries the tone it is
`leaving` and that tone's remaining share. The SVG backend nests one `color-mix` inside the
other, the WebGL backend mixes the two colours per vertex; neither switches colour at a
threshold.

**Overlapping copies.** Copies that separate sideways at one depth pass through each other,
which no paint order can draw. While copies still overlap, `layoutFrame` stands each one
`LAYER_STEP` nearer the camera than the one before, and the item they unfold from one step
behind them. The view has no perspective, so the step is invisible; it only makes "this copy
is in front of that one" true, in both backends alike. The layers are let go once every copy
is in its slot. SVG paints each glyph of a stage whole (`glyphsBackToFront`), by layer; two on one
layer that pass through each other for a few frames stand as most of their solids do, where
WebGL lets their parts reach through each other. Measured over 101 sampled moments per parent class of the heat pump family,
on the browser's own wide stage (the family gate keeps the comparison):

| | Worst frame, pairs without an order | Frames with any such pair |
|---|---|---|
| All three stages at once, no layers (Phase 1) | 72 to 216 | 91 to 99 |
| Three stages, no layers (Phase 1) | 42 to 198 | 82 to 95 |
| Three stages, layered copies (Phase 1) | 6 to 31 | 50 |

What remains is inside one copy while it specialises (a revealed pipe growing through a
housing that is still reshaping). It lasts for the specialise stage, involves small solids of
the same glyph, and is drawn correctly by WebGL.

**The depth layers must never be seen.** They are invisible only in the fixed view. The
browser therefore holds the view fixed for the whole of a transition (a turn in progress is
dropped, a new one is not accepted), and the laboratory's turn control is disabled while its
progress is between the ends.

## Motion

Motion says what a thing does. It never asks for attention on its own account, and a stage at
rest still draws nothing.

Three kinds are kept apart, in the code as in the picture:

| Kind | What it says | Where it is stated | Module |
|---|---|---|---|
| **Semantic** | a class becomes its kinds (the unfold) | two layouts | `glyph-transition.ts` |
| **Functional** | what a feature does at work | on the feature: `GlyphFeature.motion` | `glyph-motion.ts` |
| **Ambient** | this is a thing in space | nowhere: any glyph can turn | `glyph-motion.ts` (`oscillated`) |

### Four operations

A motion is a pure function of a pose and a **phase**. A phase counts cycles, and **every whole
phase is the rest pose**, the pose the definition states. That one rule is why a motion can
start from a still picture, stop on one, be asked for at any moment in any order, run backwards,
and hand over to an unfold without a jump.

| Operation | Stated as | What moves |
|---|---|---|
| `rotate` | `{ kind: 'rotate', axis, about, period, fold? }` | the feature's solids turn about an axis through `about`; `fold` is how often per turn the picture repeats (4 for a four-blade fan), so a rest pose is never far |
| `flow` | `{ kind: 'flow', along, travel, period }` | the solids are shared among the headings in order; each share in turn travels `travel` along its heading, fades, and reappears behind |
| `pulse` | `{ kind: 'pulse', depth, period }` | the feature dims by `depth` and comes back |
| `oscillate` | a policy's `amplitude`, on a `LayoutItem.yaw` | the whole glyph turns a few degrees about its vertical axis and returns |

There is no fifth. An operation enters this table when a glyph needs it, not before.

A moved solid is still an axis-aligned solid of the same shape under the same key. A turning
prism has its outline turned, a turning cylinder on the axis moves its centre only. That keeps
the SVG paint order exact and lets a pose in motion go wherever a pose goes: both backends draw
it as they draw any pose, and neither has motion code of its own. The ambient turn is the one
exception to axis alignment, so it is not a pose operation: the layout marks the item's solids
with a `yaw`, and `facesOf` turns their points. The light stays with the glyph, so its shading
does not flicker as it turns.

### Stated once, inherited like everything else

`motion` sits on a feature, so it follows the rules features already follow: a specialisation
inherits it, replaces the feature to override it, or lists the feature in `without` to remove
it; a member brings its motions with it, placed and scaled (`GlyphPose.motions`). The fan of
the outdoor unit is stated once and turns in every air-source glyph.

`validateGlyphs` rejects a motion that cannot be drawn (`invalid-motion`): a period of zero, a
rotation of a box or of a solid that does not lie along the axis, flow headings that do not
divide the feature's solids evenly, a pulse depth outside 0 to 1.

### Direction without motion

Direction must be readable in a still picture: with motion off, with reduced motion, without
scripts, and in grayscale. So direction is geometry, not movement and not colour. Heating flow
and return carry dark **direction marks** (flat arrow heads, `relevance: 'support'`,
`detail: true`): out on the flow pipe, in on the return. The brine loop carries three, one per
leg. The ducts of an indoor unit carry them too. Air and groundwater are arrows already. Motion
then moves what is drawn; it adds no information that a still glyph lacks.

### What the heat pump family does, and what it does not

| Feature | Motion | Basis |
|---|---|---|
| Fan (air source) | `rotate` about the fan's axis, housing and hub still | the fan is the visible working part of an air-source unit |
| Air through the outdoor unit, air in the ducts of an indoor unit | `flow` in the drawn direction | air is drawn in and blown out |
| Heating flow and return, hydraulic connections | the direction marks `flow` along their pipe: out on the flow, in on the return | direction is fixed by function; the pipe itself stays a solid pipe |
| Brine loop | `flow` once round the closed loop | a closed circuit that circulates |
| Groundwater | `flow`: up the supply well, down the return well | extraction and return are separate wells |
| Refrigerant circuit | `pulse`, **no direction** | the direction reverses between heating and defrost or cooling, and the glyph does not say which mode it is in |
| Control display | `pulse`, shallow | the unit is on |
| Housing, wall, ground, pipes, storage tank | none | they do nothing a reader can see |

Classes whose depiction is `provisional` or `unresolved` keep that status. A glyph without a
functional motion of its own is not given one to keep it busy.

### Policy: behaviour is not presentation

What a feature does is the definition's. Whether, when and how fast it is shown is a **motion
policy** (`MotionPolicy`, `motion-schedule.ts`), and a policy never changes a definition.

`beatsAt(policy, keys, seconds)` is pure: it answers which glyphs are in motion at a moment (a
**beat** each) and, when none is, how long until the next one. Three timings:

- `continuous`: everything on show moves all the time. A yardstick for measuring, not a default.
- `intermittent`: the stage alternates between a **round**, in which the next `most` glyphs move
  for `active` seconds, one starting after the other, and a **lull** in which nothing moves.
- `attention`: a glyph moves only while it has the reader's pointer or keyboard focus.

The standard, `MOTION_POLICY`, is intermittent, ambient and functional together: at most 2
glyphs at once, 3.6 s each, at least 9 s between two beats of one glyph, at least 8 s of
standstill between rounds, 30 pictures a second, a turn of 8 degrees to one side and back. A
beat runs a whole number of cycles eased in and out, so it begins and ends at rest. A glyph
under the pointer or with keyboard focus shows what it does at once and does not turn.

Order of precedence on the stage: an unfold, then the reader turning the 3D view, then
functional motion, then ambient. When a class is chosen while a glyph moves, the glyph comes
to rest in 140 ms (to the nearest rest pose, so a fan turns at most an eighth of a turn) and
the unfold starts from the still picture; the address, history and focus change at once, as
before. Motion starts again when the unfold has settled.

### One clock, asleep most of the time

`MotionClock` (`motion-clock.state.svelte.ts`) owns the stage's only timer and only frame request.
While a beat runs it publishes the beats at the policy's rate and no faster: 30 pictures a
second is 30 redraws, not 60 with every other one repeated. Between rounds it holds one
timeout to the next beat and requests no frame. It holds nothing at all while the page is
hidden, the stage is off screen (`IntersectionObserver`), motion is off, or nothing eligible
is on show.

Only classes on show and drawn in `full` detail move. A trail glyph and a compact glyph stand
still: at that size motion is noise, and the detail rule already stops a glyph near the
threshold from changing its mind.

### The reader's switch

Motion is on unless the reader's system asks for reduced motion. A two-state switch under the
stage turns it off or on, is remembered (`localStorage`, `product-browser-motion`), and wins
over the system setting in both directions. Off means off: no timer, no frame, a still
picture that still shows every direction. This is the page's answer to WCAG 2.2.2 (pause,
stop, hide), which applies to motion that starts by itself and runs alongside other content.

### In the laboratory

The laboratory's **Motion** section runs the same operations, schedule and clock on the real
glyphs, SVG beside WebGL. A reviewer chooses one of five variants (A static, B ambient,
C functional, D both and continuous, E the standard), the timing, amplitude, speeds, beat and
rest lengths, glyphs at once and rate; reverses the flows to check that a direction reads as
one; pauses and scrubs to any moment; and copies a link that reproduces settings and moment
(`?motion=d&fan=150&moment=1.2#motion-title`). The variants are settings of one architecture,
not five implementations. Diagnostics show glyphs in motion, pictures per second, the cost of
the last picture, pictures and sleeps in total, and the WebGL frame, triangle, draw call and
buffer counts.

## The browser

`/showcases/3d/product-browser/[...class]`: the rest of the path is a class id, and the class
id is the whole navigation state.

| Address | Stage |
|---|---|
| `/product-browser` | the root class alone |
| a class with kinds | the class in the trail, its kinds as the choices |
| a class without kinds | the class alone and larger, its ancestors in the trail |
| anything else | 404 |

- **`classView(classes, id)`** derives what an address shows (trail, shown classes, whether
  they are choices). **`classStage(view, library, width, size?)`** places it: a band of small
  ancestors on top, rows of shown classes below, and for each a percent rectangle for its HTML
  control. Both are pure and tested without a browser.
- **Only the slice is loaded.** The server load returns the classes of that one view and
  `glyphsNeeded(...)`: the definitions those glyphs inherit from or are made of. The entry
  address transfers 0.8 KB of page data, the largest view 3.6 KB (gzip).
- **Controls are HTML.** Every class is an `<a href>` laid over its glyph from the stage's
  rectangles: the trail is a `<nav>` with an ordered list, the choices a labelled list. The
  picture itself is `aria-hidden` in SVG and one labelled image in WebGL; the links carry the
  names. Without JavaScript the links are ordinary page loads and everything still works.
- **Room by meaning.** On a wide stage an arrangement (G3) is drawn 1.5 times the size of a
  single unit and takes that much of a row; a class shown alone is drawn larger still. A
  narrow screen has two columns and an arrangement takes one of them like any other glyph, so
  two arrangements stand side by side and can be compared (Phase 2 stood one per row, and a
  phone scrolled past each to see the next). Rows wrap and the page scrolls down. Below
  300 px, narrower than any current phone, two arrangements side by side would be under
  125 px each, so there each takes the row (`slim`). A trail longer than the stage is wide
  closes up instead of running off its edge.
- **Detail follows size.** A glyph in the trail is drawn at three tenths of its size, which
  on every real stage is under 72 px, so it is compact; the classes below are full. When a
  class recedes into the trail its detail fades out on the way, and fades back in when it is
  collapsed.
- **Each glyph once in the document.** The server cannot know the screen. Phase 2 therefore
  rendered the whole stage twice, narrow and wide, and a media query showed one. Now each
  glyph is in the HTML once, as its own small SVG in its own square, and carries its place for
  each width as custom properties; the stylesheet picks the set that applies (the slim set is
  stated only where it differs). The links do
  the same. Without JavaScript that is the page, and it follows the width when the window is
  resized. After hydration the page swaps the per-glyph pictures for the one stage picture
  that transitions need. This works because both widths pose a glyph identically
  (`class-stage.test.ts` holds that).
- **Transitions follow the address.** Each arrival is compared with the view on screen and
  played as `layoutFrame` over 560 ms. Going back to where a running transition started swaps
  its ends and continues from `1 - t`. Any other arrival mid-flight finishes the current
  transition four times faster and then plays to the latest address; arrivals in between are
  dropped. Reduced motion, a hidden tab and the first render jump straight to the end.
- **Focus and keys.** In-stage navigation keeps scroll and focus (`data-sveltekit-reset="false"`).
  After it, focus goes to the class just left if it is on the stage (so Escape then Enter is a
  round trip), else to the first choice, else to the class shown alone. Arrow keys, Home and
  End move among the choices; Escape goes one class up. A polite live region says where the
  visitor is.
- **Rendering preference.** Auto, 3D or SVG, kept in `localStorage`. Auto asks the browser for
  a hardware WebGL 2 context and stays on SVG without one; 3D also accepts a software
  renderer; SVG never loads three. The SVG stays in the document until the canvas reports that
  it is drawing, and returns when the context is lost.
- **Optional turn.** With a mouse, dragging sideways on the 3D stage turns the view up to about
  28 degrees; it springs back on release. It is never needed, never available during a
  transition and not offered to touch, where the same gesture scrolls.
- **Showcase, not laboratory.** The browser page has no counters, sliders, diagnostics or
  second stage. Those live on the laboratory page, which stays the place to develop glyphs.

## Technology explainers

> Complexity follows curiosity.

A glyph says what a class *is* and stays as small as that takes. How the technology works is a
second level a reader asks for: a **technology explainer**, opened from a small information
control on any glyph on the stage, shown in a dialog over the class the reader is on. A reader
who never asks pays for none of it.

### Three levels, three costs

| Level | What the reader gets | What it costs a reader who does not ask |
|---|---|---|
| 1 Recognition | the glyph (unchanged by this phase) | the page as before, plus one link per glyph |
| 2 Understanding | summary, the elements of the picture, sections that say on what they rest | nothing: sent with `?explain=` only |
| 3 Operation | the operating sequence, step by step, in up to four modes, with the parts picked in the picture | nothing: the same request, the same lazily loaded component |

### An explainer is data about a picture

`TechnologyExplainer` (`#lib/explainers/technology-explainer.ts`) is plain data: a **subject**
(the product class id), a title and summary, a **picture** (a glyph id and, where it has one,
the feature that is its **enclosure**), **elements** (`ExplainerElement`: a label, a
description and the glyph features it names), an **operating sequence** of **operating steps**
(`OperatingStep`: a title, a text, the elements it is about and the features that move in
it), **sections** each carrying a **basis**, an optional **qualification**, and references.
`explainerProblems(explainer, library)` is the authoring gate: every feature an element or a
step names must exist in the picture, ids are unique, a step names elements that exist, and a
text is not empty.

A basis (`ExplanationBasis`) says what a statement rests on, and the dialog prints it beside
every section so that a simplification is never read as a specification:

| Basis | Meaning |
|---|---|
| `principle` | a physical or technical principle found in the cited references |
| `simplification` | drawn or told more simply than it is, on purpose |
| `common` | a common configuration, not the only one |
| `varies` | differs between manufacturers or products |
| `unresolved` | the class's intended meaning is not established; nothing is asserted |

### No second geometry engine

The explainer's picture is a glyph. The kernel got one more **level**, `G4` (4,000 triangles,
120 solids), for **workings**: glyphs that show what is inside a housing
(`heat-pump-workings.ts`). They are built from the same solids, features, relevance, look,
motion and validation as every other glyph, are drawn by the same two render backends, and
obey the same paint-order and intersection rules. There are six: the refrigerant circuit with
no source implied, with an air, brine or groundwater source, divided between an outdoor and an
indoor unit, and indoors with its air ducted through the wall (the indoor monobloc). They are
manufacturer-neutral by construction and functional, not photographic: a plate heat exchanger
is five plates with the channels between them, a finned coil a pair of sheets with fins and
return bends, a compressor a hermetic can on a mount with a motor, shaft and compression stage
inside, a fan a motor and blades inside its housing, an expansion valve a body, needle and
head, and every pipe meets its component through a fitting.

A solid may carry a **tint** (`GlyphTint`: an existing tone and a share): a tone mixed in for
good, so that one tone can say more than one thing without a new token. The refrigerant lines
use it for the **temperature convention** below.

What the kernel did not have is two small pose transforms (`glyph-emphasis.ts`), both pure:

- `heldBack(pose, shareOf)` multiplies the presence of solids, so what a step is not about
  recedes without changing tone or geometry;
- `movedApart(pose, offsetOf)` translates solids, so a picture can be taken apart.

`explainerPose(explainer, pose, shown)` composes them with `poseInMotion`: the features of the
current step move, an element's solids move apart by its stated `apart` vector times the
spread, and everything out of focus is held back to 30 %. Three **explainer modes** are
settings of that one function, not three renderers:

| Mode | The enclosure | The elements |
|---|---|---|
| `assembled` (Closed) | solid; what is inside it is not drawn | in place |
| `revealed` (See-through, the default) | 14 % present | in place |
| `sectioned` (Section) | 14 % present | the elements the picture names in its `cut` shown cut through |
| `exploded` | 14 % present | moved apart |

**Sections are authored, not computed.** An element that can be shown in section has a second
representation in the workings glyph: a feature `<id>-section` (`sectionOf`) whose solids lie
`inside` the element itself: its back half, and what a cut through it shows (the plates and
the fluid in a plate exchanger's channels, the motor, shaft and compression stage in a
compressor). A picture names such elements in its `cut`; until the sectioned mode the section
is held back to nothing, and in it the element is set aside and the section shown in its
place. No clipping, no new solid kind, no paint-order proof beyond the existing one: `inside`
is transitive (`liesInside`), so a section inside a compressor inside a housing is inside the
housing too. A picture without a `cut` does not offer the mode, and a still picture pays
nothing for it. A general clipping or geometry engine was not introduced.

A step is the functional view, and picking an element is component focus.

**Picking.** A press or tap on the picture picks the element under it, both ways linked with
the list beside it: hovering either names the element in the other, choosing either focuses
it, and a second press clears it. `featureAt(pose, point, turn)` (`glyph-picking.ts`) answers
from the same faces both render backends draw, through the same isometric view turned by the
3D yaw, so SVG and WebGL need no picking pass of their own; a face held back below 25 %
(`PICKABLE_PRESENCE`, a see-through housing) does not catch a tap meant for what is behind it.

**The camera** stays a yaw about the vertical with a zoom, not an orbit: the picture is fitted
to the bounds of what is on show at the current turn, and pulls towards a focused element only
when one is focused. A free orbit would bring views the paint order of an isometric glyph was
never proven for.

### The operating sequence

Each of the thirteen circuit explainers tells heating mode in four steps: evaporation,
compression, condensation, expansion. The order, what changes state where, and which side is
hot were checked against the references under [Sources](#sources) before any text or motion
was written; the direction marks on the four refrigerant lines follow that order. Cooling by a
reversing valve is mentioned as a variation and not drawn.

Each step states the **medium condition** it starts from and ends in (`OperatingStep.medium`:
pressure low or high, temperature cold, cool, warm or hot, phase mixture, vapour or liquid),
which the dialog prints beside the step, and `explainerProblems` checks that one step ends
where the next begins. These are relative and textbook-level, never a figure of a product.

Two things in the picture are **conventions** (`ExplainerConvention`), stated beside it with
basis `simplification` so they are never read as engineering facts: the refrigerant lines are
tinted by relative temperature (hot gas, warm liquid, cold mixture, cool vapour, using the
heating-flow and heating-return tones), and the moving channels, mechanism and valve show
*where* something happens, not how fast or how much. The established facts are the order of
the four stages, which side is at high pressure, and where the refrigerant changes phase.

Playback is a pure state (`explainer-playback.ts`: `advanced`, `atStep`, `stepped`,
`restarted`; 8 s a step, speeds 0.5, 1 and 2) on one clock (`PlaybackClock`). The clock
publishes at most 30 pictures a second and holds no frame request while the sequence is
paused, the page is hidden or the picture is off screen. Text and picture cannot drift apart
because both are derived from the same `Playback`: the step in the text is the step whose
features move. The reader can play and pause, restart, step back and forward, pick any step,
choose a speed, and let the sequence advance by itself. It starts by itself except for a
reader who asked the system for reduced motion or who arrived by a link that says paused.

### The address is the state, again

`?explain=<class id with dots>` asks for an explainer; `mode`, `step`, `element` and `paused`
say what is on show (`explainer-address.ts`). The first is read by the server load, the rest
are shallow URL state. So a link reproduces a view, Back closes the dialog, Forward opens it
again, and a reload lands on the same picture.

- **The information control** is an `<a href>` in the upper right corner of every glyph on
  the stage, the trail and a class shown alone included: a reader never has to leave a class
  to have it, or one of its ancestors, explained. It is a second control beside the class
  link, visible without hover, answering to a finger over 44 px (the smaller one in the
  trail likewise), and it overlaps no other control at 320 px.
- **The dialog** opens at once on the press, before anything has arrived, and says it is
  loading. It is the existing `Dialog` primitive (modal, labelled by the class name, focus
  held inside, Escape closes) at full screen below 48 rem. Closing it returns to the class it
  was opened on and puts the focus back on the control it was opened from.
- **Without scripts**, and before hydration, the same explanation is a section of the page
  with its still picture, every step and every element in the HTML.
- **Other languages** get the explanation itself in their language, without a second
  definition: `translatedExplainer(explainer, catalog)` (`explainer-translation.ts`) replaces
  each text by its entry in a catalog keyed by the English text (gettext style), so a changed
  English sentence falls back to English instead of showing a stale translation. The catalogs
  are `heat-pump-explainers.de.json` and `.ru.json`; a test keeps each one exactly the set of
  texts the explainers have. Class titles (the navigation labels) and references stay as
  published. A note says the text is translated; the translations wait for a native review.
- **Persistent controls on a phone.** Below 48 rem the picture with its mode choice, view
  controls and playback bar stays at the top while the text scrolls under it, and the close
  control stays in the corner.

### Loading follows the question

| Moment | What is transferred or running |
|---|---|
| Any browser address, no explanation asked for | one link per glyph; no explainer text, no workings glyph, none of the explanation's code |
| The press | the dialog shell, already in the page |
| The answer | the class's explainer in the reader's language and only the glyph definitions its picture needs (at most 3 KB of English text, 3.5 KB German, 4.25 KB Russian, under 2.5 KB of definitions, gzip), and the chunk of the component that shows it (`Explanation.svelte`) |
| Then | the still SVG; then, where the reader's rendering preference and a WebGL probe allow, the 3D render backend the page may already have |
| While open | the stage gives up its canvas and its motion rests: one canvas at a time |
| On close | the component is destroyed, its clock halted, its canvas released; the stage takes 3D back |

A reader who prefers SVG, or a browser without WebGL, never fetches three.js for an
explanation either.

### In the laboratory

The glyph laboratory's **Technology explainers** section
(`/showcases/3d/product-browser/glyphs#explainers-title`) lists every explainer with its
picture, elements, steps, triangles, transfer size and authoring findings. With
`?explain=<class>` it shows that one and a link for every mode at every step, held still. The
dialog itself carries no counters or diagnostics. It is a section and not a page of its own
because every route adds to the client's route table, which every other route downloads: a
page of its own put the heaviest route 0.2 KB over its ceiling.

### What is explained, and what is held back

All 19 classes have an explainer. Thirteen show workings (the root, the three sources, the
flexible heat source with no source drawn, the outdoor monobloc and its outdoor unit, the split
system, its two units and their combination, the indoor monobloc and its indoor unit); the
other six show the class's own glyph with text only, because what they would show is hydraulic
or a reading only (the outdoor monobloc's indoor unit, its combination, the appliance
interface), or because their meaning is not established (the indoor monobloc's outdoor unit
and combination, the indoor installation). No missing taxonomy definition was invented to give
them a picture. A class whose
depiction is `provisional` or `unresolved` carries that as a qualification at the top of its
explanation, and a section with basis `unresolved` instead of an invented account. Nothing
states a capacity, an efficiency, a refrigerant, a temperature or any figure of a product.

## Invariants

| Invariant | Held by |
|---|---|
| Glyph ids are unique kebab-case; feature, solid and member ids are unique in their scope | `validateGlyphs` (`invalid-id`, `duplicate-id`), `glyph-validation.test.ts` |
| Every `from`, `without` and member reference resolves; no specialisation or membership cycle | `missing-reference`, `cyclic-reference` |
| Dimensions are positive and finite | `invalid-dimension` |
| A glyph stays inside its cell and its picture inside the frame | `outside-cell`, `outside-frame` |
| Solids of a glyph at rest touch at most, unless one states it lies `inside` the other's feature and does | `solids-intersect`, `not-inside`, `glyph-validation.test.ts` |
| A solid inside another is painted before it | `isometric-projection.test.ts` |
| A connection that crosses the wall or enters the ground has no gap | `heat-pump-glyphs.test.ts`, browser spec |
| Detail depends on the drawn size alone, holds near the threshold, and is one pose for both backends | `glyph-detail.test.ts`, `class-stage.test.ts`, browser spec |
| A glyph stays inside its level's solid and triangle budget | `over-budget` |
| Resolution is deterministic: the same definitions give the same pose in any listing order | `glyph-pose.test.ts` |
| Every face winds counter-clockwise around an outward normal | `glyph-faces.test.ts` |
| Both backends shade a face with the same whole percentage | `faceLight`, used by `svgPaths` and `glyphVertices` |
| `layoutFrame` is pure; `t` 0 is exactly the old layout, `t` 1 exactly the new one; a collapse is the unfold backwards; no solid jumps in the picture | `glyph-transition.test.ts` |
| A changing tone is mixed, never switched; an indicator's faces are unlit | `glyph-transition.test.ts`, `glyph-vertices.test.ts` |
| A prism's outline is convex, counter-clockwise and inside its size; its faces wind outwards on every axis | `invalid-dimension`, `glyph-faces.test.ts` |
| Receding follows relevance, never tone; technology is solid in the standard look; an indicator is never shaded | `glyph-look.test.ts` |
| A compact pose leaves out `detail` features and nothing else, in a glyph and in its members | `glyph-detail.test.ts` |
| Solid triangles come before see-through ones, which are ordered back to front | `glyph-vertices.test.ts` |
| What only one of two poses has fades where it lies; what both have stays solid; a prism reshapes, outline included | `glyph-transition.test.ts`, browser spec |
| Every width poses every glyph identically, and every glyph has a square of its own on the stage; the stylesheet's widths and detail threshold are the code's | `class-stage.test.ts` |
| A laboratory link reproduces its look by stating what differs from the standard; the standard settings are the look the browser draws | `look-settings.test.ts` |
| A solid shares volume only with a solid of the feature it states `inside` and lies within; the reference holds inside a member and through specialization, never across members; a specialization that drops the holder fails | `glyph-validation.test.ts` |
| Compact detail never leaves out a functional solid or a crossing | `heat-pump-glyphs.test.ts` |
| Every class has a view; every view's controls lie inside the stage and overlap no other; every solid lies inside the stated picture box; the unfolded class is the same item in both layouts | `class-view.test.ts`, `class-stage.test.ts` |
| A slice of definitions draws its glyphs exactly as the whole library does | `glyph-pose.test.ts` |
| A motion is a pure function of pose and phase; every whole phase is the rest pose; a negative phase runs it backwards; a moved solid keeps its key and shape | `glyph-motion.test.ts` |
| A motion is stated on a feature and inherited, overridden, removed and composed like one; one that cannot be drawn fails validation | `glyph-motion.test.ts`, `glyph-validation.ts` (`invalid-motion`) |
| The schedule is pure; under the standard policy at most `most` glyphs move, each rests `rest` seconds, the stage stands still `lull` seconds between rounds, and every beat starts and ends at rest | `motion-schedule.test.ts` |
| Nothing is drawn between beats, off screen, in a hidden page, with motion off or with reduced motion; direction is in the still picture and without scripts | browser spec (`motion`) |
| An unfold out of a glyph in motion, a reversal and a context loss all land on the still picture; both backends draw the same moment of a motion | browser spec (`motion`, `glyph laboratory`) |
| Every class has exactly one explainer; every feature an element or a step names exists in its picture; a text is never empty | `explainerProblems`, `heat-pump-explainers.test.ts` |
| A class that is not `settled` carries its qualification, and an `unresolved` one a section that says what is not established | `heat-pump-explainers.test.ts`, browser spec (`technology explainers`) |
| Workings validate clean within `G4`, and have a full paint order at rest and at work (a turning fan's own blades excepted) | `heat-pump-explainers.test.ts` |
| `heldBack` and `movedApart` are pure, keep keys and shapes, and return the pose itself when nothing changes | `glyph-emphasis.test.ts` |
| A mode, a step and an element are one pure pose; closed hides what is inside the enclosure; what a step is not about recedes and never moves | `explainer-pose.test.ts` |
| Playback is pure: a step lasts `STEP_SECONDS`, advancing wraps, a restart is time zero, speed scales time only | `explainer-playback.test.ts` |
| An explainer's content, definitions and still SVG stay inside their transfer budgets (3,072, 2,560 and 6,144 B gzip) | `heat-pump-explainers.test.ts` |
| The information control never navigates the class; the dialog is modal and named, holds the focus, closes on Escape and Back, and returns the focus | browser spec (`technology explainers`) |
| Nothing of an explanation is sent before one is asked for; the SVG preference never evaluates three.js; one canvas exists at a time; a paused sequence draws no frame; reduced motion starts paused | browser spec (`technology explainers`) |
| A link reproduces mode, step and pause exactly; without scripts the explanation is in the page | browser spec (`technology explainers`) |
| Addresses, history, interruption, keyboard, fallbacks, context loss, idle rendering and memory behave as stated above | `tests/browser/product-browser.spec.ts` |
| The heat pump family validates clean, fits its transfer budgets, and has a full paint order at rest and at the end of every unfold | `heat-pump-glyphs.test.ts` |
| Sibling classes are told apart by geometry, never by tone alone | `heat-pump-glyphs.test.ts` |
| Every class has a unique path id, an existing parent and an existing glyph; a depiction that is not `settled` says why | `heat-pump-glyphs.test.ts` |

## Budgets and measurements

Provisional gates (`glyph-budget.ts`): per glyph 4,096 B of SVG and 1,536 B of definition,
both gzip; the level budgets above.

All numbers below are **measured** on a cloud build machine on 2026-12-03 (Phases 1 and 2)
and 2026-12-04 (Phases 3 and 3.1) unless marked.
None of them is a phone benchmark: the WebGL numbers ran on a software rasteriser
(SwiftShader), which says the code works, not how fast a device draws it.

### Glyphs

| Glyph | Level | Solids | Triangles | SVG paths | Definition, gzip | SVG, gzip | Compact: solids / triangles / SVG gzip |
|---|---|---|---|---|---|---|---|
| `heat-pump` | G1 | 8 | 208 | 34 | 525 B | 905 B | 6 / 184 / 738 B |
| `air-source` | G2 | 20 | 440 | 71 | 866 B | 1,728 B | 16 / 392 / 1,466 B |
| `ground-source` | G2 | 18 | 712 | 108 | 755 B | 2,094 B | 16 / 688 / 1,946 B |
| `groundwater-source` | G2 | 22 | 752 | 112 | 905 B | 2,337 B | 20 / 728 / 2,190 B |
| `flexible-source` | G2 | 12 | 352 | 54 | 330 B | 1,277 B | 10 / 328 / 1,113 B |
| `monobloc-outdoor-unit` | G2 | 24 | 488 | 75 | 298 B | 1,869 B | 20 / 440 / 1,608 B |
| `split-outdoor-unit` | G2 | 21 | 356 | 60 | 378 B | 1,586 B | 17 / 308 / 1,319 B |
| `hydraulic-indoor-unit` | G2 | 15 | 484 | 72 | 692 B | 1,623 B | 10 / 328 / 1,057 B |
| `split-indoor-unit` | G2 | 16 | 400 | 61 | 376 B | 1,498 B | 11 / 244 / 923 B |
| `indoor-monobloc-unit` | G2 | 15 | 292 | 47 | 733 B | 1,217 B | 12 / 256 / 1,004 B |
| `appliance-interface` | G1 | 4 | 64 | 13 | 369 B | 452 B | 3 / 52 / 391 B |
| `building-section` | G1 | 3 | 36 | 9 | 287 B | 373 B | 3 / 36 / 373 B |
| `outdoor-monobloc` | G3 | 33 | 788 | 118 | 461 B | 2,739 B | 29 / 740 / 2,508 B |
| `monobloc-with-indoor-unit` | G3 | 44 | 1,128 | 170 | 231 B | 3,712 B | 35 / 924 / 2,981 B |
| `split-system` | G3 | 42 | 816 | 136 | 354 B | 3,091 B | 33 / 612 / 2,347 B |
| `indoor-monobloc` | G3 | 22 | 376 | 68 | 378 B | 1,689 B | 19 / 340 / 1,492 B |
| `indoor-installation` | G3 | 11 | 244 | 43 | 212 B | 1,135 B | 9 / 220 / 978 B |

All 17 definitions together: 25.7 KB of JSON, 3.4 KB gzip (Phase 3: 23.8 KB, 3.3 KB; Phase 2:
16.5 KB, 2.5 KB). Every glyph is inside its level budget and its transfer budget; the largest
SVG is 3,712 B of 4,096. Phase 3.1 added the crossings and entries (two to four solids in five
glyphs) and still made every SVG smaller, because outlines are now written as relative steps:
`monobloc-with-indoor-unit` was 3,937 B with 42 solids and is 3,712 B with 44.
Cylinders are 16-sided, 60 triangles each, which is still where most triangles go. A
chamfered housing is 28 triangles against a box's 12; a prism arrow head is 8. Pipe collars
are square plates, not cylinders: round collars put `monobloc-with-indoor-unit` at 4,535 B of
SVG, over the budget, for a difference nobody would see at glyph size.

Phase 2, for comparison (measured before that family was removed):
`heat-pump` 4 solids / 144 triangles / 703 B SVG; `air-source` 16 / 384 / 1,540 B;
`monobloc-with-indoor-unit` 29 / 732 / 2,773 B; `split-system` 31 / 564 / 2,350 B.

### Kernel cost (Bun, one core, Phase 1 glyphs)

| Step | `heat-pump` | `air-source` | `split-system` |
|---|---|---|---|
| Definition → pose | 8 µs | 4 µs | 17 µs |
| Pose → faces | 20 µs | 44 µs | 47 µs |
| Pose → SVG paths | 89 µs | 146 µs | 296 µs |
| Pose → vertex buffers | 58 µs | 85 µs | 156 µs |

Posing and projecting all 16 glyphs to SVG paths takes 3.2 ms.

### Production build, Phase 1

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

### Production build, Phase 2 (the browser)

| | Value | Against |
|---|---|---|
| Total client JS, gzip | 2,607.6 KB (+7.8 KB over Phase 1) | 7.6 KB over the ceiling of 2,600 it was built against; ApeDevil raised the ceiling to 2,690 on 2026-12-04 (the usual 3 % headroom; the reasoning is in `budgets.json`) |
| `route_js_kb`, `baseline_js_kb`, `median_route_js_kb` | 529.9, 98.8, 244.4 | ceilings 530, 99, 245: inside |
| Where the 7.8 KB is | the browser page 6.7 KB, growth of the kernel chunk shared with the laboratory 2.0 KB (layout transition, tone blending, vertex reuse), the new route in the generated preload list 0.2 KB, less 1.3 KB the laboratory page lost | |
| JS one visitor of a browser address downloads | 206.5 KB gzip: 66.5 baseline, 127.1 the site's four layouts, 12.8 this page (page 6.7, kernel 4.2, small shared pieces 1.9) | the median route is 244.4 |
| JS the same visitor downloads for 3D | plus 176.2 KB three (shared with the other 3D routes) and 1.3 KB canvas, only when the preference and the probe say 3D | |
| Laboratory route, for comparison | 225.0 KB gzip | |

Total client JS counts every chunk of the app once; no visitor downloads it. What a visitor
of this page downloads is the 206.5 KB line, 38 KB under the median route, and of that only
12.8 KB exists because of this page. Looked for and not found: a chunk duplicated between the
browser and the laboratory (the kernel is one shared chunk), an import that pulls a component
the page does not render (the page uses `PageHeader`, `Button`, `Badge`), and preloads of the
lazy 3D chunks (they are not in the page's preload list).

### Production build and runtime, Phase 5 (technology explainers)

Measured on 2026-12-05 with Bun 1.4.5, `main` at `7782000` against the branch, both production
builds served on the same machine by the same script. Headless Chromium. Rows marked
*simulated* ran with the CPU slowed four times and the network shaped to 150 ms and 1.6 Mbit/s;
WebGL ran on a software rasteriser throughout. None of it is a phone, and nothing here measures
energy, battery or heat.

| Ratchet | `main` | Phase 5 | Ceiling |
|---|---|---|---|
| `route_js_kb` (the Desk) | 529.990 | 530.000 to 530.003 | 546 (was 530) |
| `baseline_js_kb` | 98.901 | 98.911 | 99 |
| `median_route_js_kb` | 244.556 | 244.565 | 245 |
| `total_client_js_kb` | 2,622.039 | 2,635.555 | 2,690 |
| `doc_html_kb` | 3.876 | 3.877 | 5 |

The route ceiling was raised to 546 with ApeDevil's approval (2026-12-05, reason in
`budgets.json`): the lazily loaded explanation adds one chunk name to the route table every route
downloads, 12 bytes against 10 of headroom. A browser address is 254.1 KB by the ratchet's count
(251.1 on `main`), the laboratory 283.6 (279.2).

| Ordinary navigation | `main` | Phase 5 |
|---|---|---|
| Heat Pump document, gzip | 16.1 KB | 16.4 KB |
| Air-to-Water document, gzip | 19.0 KB | 19.3 KB |
| Page data, Heat Pump / Air-to-Water, gzip | 4.5 / 6.1 KB | 4.5 / 6.1 KB |
| Script on a cold load, SVG / 3D | 274.6 / 460.0 KB | 278.5 / 463.9 KB |
| Navigation, median of 20, SVG / 3D | 651 / 685 ms | 650 / 682 ms |
| Navigation, median of 8, simulated, SVG / 3D | 1,007 / 1,037 ms | 982 / 1,001 ms |
| Script fetched during navigation | 0 | 0 |

| Opening and closing Air-to-Water's explanation | SVG | 3D | SVG, simulated | 3D, simulated |
|---|---|---|---|---|
| Dialog on screen, cold | 155 ms | 197 ms | 1,013 ms | 1,147 ms |
| Still picture, cold | 161 ms | 422 ms | 1,024 ms | 1,456 ms |
| 3D drawing, cold | | 425 ms | | 1,464 ms |
| Dialog on screen, warm | 111 ms | 134 ms | 550 ms | 926 ms |
| Closing | 12 ms | 212 ms | 60 ms | 297 ms |
| Transferred, cold | 21.3 KB: 11.4 KB data, 9.9 KB script in two chunks | same | same | same |
| Transferred, warm | 0 (data from the client cache) | 0 | 11.4 KB data | 11.4 KB data |

Opening it never fetches three.js: a stage that draws in 3D already has it, and one that draws
SVG never gets it. With an explanation in the address the Heat Pump document is 24.8 KB gzip
(16.4 without) and its page data 9.0 KB (4.5).

| Forty open and close cycles over four classes, after four to warm up | SVG | 3D |
|---|---|---|
| Garbage-collected heap, before / after | 7.94 / 8.90 MB | 10.14 / 11.38 MB |
| DOM nodes, before / after | 1,937 / 1,937 | 1,498 / 1,498 |
| Event listeners, before / after | 130 / 130 | 151 / 151 |
| Canvases on the page afterwards | 0 | 1 (the stage's) |

| An explanation open for 30 s | Main-thread time | WebGL frames | Sequence advanced |
|---|---|---|---|
| SVG, playing | 3.51 s | | 22.6 s |
| SVG, paused | 0.03 s | | 0 |
| 3D, playing | 7.90 s | 641 | 23.4 s |
| 3D, paused | 0.03 s | 0 | 0 |

Each workings picture is two draw calls and one geometry in WebGL, at a pixel ratio of 1 here.
Playing, the software rasteriser drew 203 to 219 frames in ten seconds (the clock asks for 30
a second). GPU memory in bytes, frame time on a real GPU, and anything on a phone are
unverified.

### Production build and runtime, Phase 4 (motion)

Measured on 2026-12-04 with Bun 1.4.5 against `main` at `f69c33e`. Runtime figures are from
headless Chromium with WebGL on a software rasteriser: comparisons between policies, not a
phone, and not an energy measurement.

| Ratchet | `main` | Phase 4 | Ceiling |
|---|---|---|---|
| `route_js_kb` | 529.990 | 529.990 | 530 |
| `baseline_js_kb` | 98.901 | 98.901 | 99 |
| `median_route_js_kb` | 244.556 | 244.556 | 245 |
| `total_client_js_kb` | 2,613.296 | 2,622.039 | 2,690 |
| `doc_html_kb` | 3.876 | 3.876 | 5 |

A browser address is 251.1 KB by the ratchet's count (247.5 before), the laboratory 279.2 KB
(271.0). All 17 definitions together grew from 3,443 to 3,907 B gzip; the largest SVG is
3,886 B of 4,096 and the largest definition 1,033 B of 1,536.

| One minute, both backends drawing in the laboratory | Pictures | Main-thread time | Draw calls | Geometries |
|---|---|---|---|---|
| A static | 0 | 0.27 s | 2 | 1 |
| D combined, continuous, 30 a second | 1,826 | 42.56 s | 2 | 1 |
| D at 24 a second | 1,461 | 34.06 s | 2 | 1 |
| E scheduled, the standard | 729 | 14.8 s | 2 | 1 |
| Attention only, nothing attended | 0 | 0.28 s | 2 | 1 |

On the browser page the standard policy has something moving 40 % of the time:
737 redraws a minute and 5.53 s of main-thread time in SVG (0.33 s with motion off),
738 and 8.77 s in WebGL. A lower rate is fewer pictures, not repeated ones. After
3,239 frames of continuous motion the garbage-collected heap was 18.7 MB (18.8 MB before)
and one geometry was alive. Battery, heat and frame time on a real GPU are unverified.

### Production build, final (Visual Standard v1.0, comparison code removed)

Measured on 2026-12-04 with Bun 1.4.5, to the byte, against the reviewed Phase 3.1 commit
`d9aa5f0` built the same way. `route_js_kb` counts a route's scripts and the stylesheets
they carry, baseline included.

| Ratchet | `d9aa5f0` | Final | Ceiling |
|---|---|---|---|
| `route_js_kb` | 529.973 | 529.996 | 530 |
| `baseline_js_kb` | 98.884 | 98.907 | 99 |
| `median_route_js_kb` | 244.538 | 244.562 | 245 |
| `total_client_js_kb` | 2,613.351 | 2,612.195 | 2,690 |
| `doc_html_kb` | 3.878 | 3.877 | 5 |

- **The heaviest route is `/showcases/desk`**, not this showcase. Then `/showcases/3d/compose`
  (513.2 KB) and `/showcases/3d/mcp` (505.0 KB). The laboratory is 271.0 KB and a browser
  address 247.5 KB by the same count.
- **What the removal saved.** The laboratory's page script went from 13,442 to 12,239 B
  (1,203 B: the direction comparison and variant controls). Its page data lost the Phase 2
  definitions (2.5 KB gzip when measured in Phase 2). Shared chunks did not change by a byte:
  the Phase 2 family was server data and never client code, so deleting it freed nothing for
  any other route.
- **What grew.** The root layout's chunk grew by 23 B: one shell rule, the scroll clearance
  for floating controls. That is the whole movement of `baseline_js_kb` and of the heaviest
  route, which now has 4 B of headroom.
- **Headroom.** There is none worth the name on `route_js_kb`. This showcase cannot give any
  back: nothing of it is in the Desk showcase's graph except the root layout. The localized
  opportunities are in that route's own chunks (425.5 KB of shared and lazy code), which is planned
  to be rebuilt; it was left alone here.

| | Raw | Gzip |
|---|---|---|
| Browser document, entry | 41.7 KB | 8.4 KB |
| Browser document, `heat-pump` (four kinds) | 111.9 KB | 15.3 KB |
| Browser document, `air-to-water` (four arrangements) | 136.6 KB | 18.1 KB |
| Browser document, deepest class | 113.8 KB | 15.2 KB |
| Browser page data, entry / `heat-pump` / `air-to-water` / deepest | 2.4 / 12.1 / 17.4 / 12.0 KB | 1.2 / 3.8 / 5.3 / 4.0 KB |
| Laboratory document | 590.1 KB | 44.6 KB |
| Laboratory page data | 34.7 KB | 9.5 KB |
| Largest SVG (`monobloc-with-indoor-unit`) | | 3,712 B of 4,096 |
| Scripts a visitor of `air-to-water` receives, SVG | | 219.8 KB in 113 files |
| The same with 3D on | | 398.6 KB in 117 files |

The optional 3D runtime therefore costs 178.8 KB gzip in four files, requested only when 3D
is in effect. The two script totals are what the browser received, recompressed at gzip 9.

### Production build, Phase 3.1 (consolidation)

| | Phase 3 | Phase 3.1 | Ceiling |
|---|---|---|---|
| `route_js_kb` (largest route) | 529.9 | 530.0 | 530 |
| `baseline_js_kb` | 98.8 | 98.9 | 99 |
| `median_route_js_kb` | 244.5 | 244.5 | 245 |
| `total_client_js_kb` | 2,612.6 | 2,613.4 | 2,690 |
| `doc_html_kb` | 3.9 | 3.9 | 5 |
| JS per visitor of a browser address, gzip | 207.4 KB | 208.0 KB | |
| JS per visitor of the laboratory, gzip | | 230.8 KB | |
| Document, four kinds (`heat-pump`), gzip | 16.4 KB | 15.3 KB | |
| Document, four arrangements (`air-to-water`), gzip | 18.7 KB | 18.1 KB | |
| Document, a leaf class, gzip | | 15.1 KB | |
| `__data.json`, `heat-pump` / `air-to-water`, gzip | | 3.8 KB / 5.2 KB | |

No ceiling was raised. `route_js_kb` has no slack left: the largest route is not this page,
but the next change that grows it needs something removed first. three is still never
loaded for an SVG visitor.

Kernel, per frame of the largest transition (163 solids, Bun, one core): layout 0.14 ms,
vertices 1.77 ms, SVG paths 2.99 ms.

In the browser (headless Chromium, software WebGL, production build): 2 draw calls with
context on the stage, 1 without, one geometry buffer; over 30 unfold and collapse cycles the
JS heap went from 8.0 MB to 9.7 MB and no frame was drawn at rest. The laboratory's frame
interval over 20 transitions was a median of 16.7 ms and a p95 of 33.3 ms in both the Phase 2
look and the standard look, heap 14.9 MB to 16.1 MB. The SVG glyphs were visible 560 to 810 ms
after navigation and WebGL drew 670 to 880 ms after it, on the build machine itself. GPU
memory cannot be read from a software rasteriser and was not measured.

Slow network, simulated (1.6 Mbit/s down, 150 ms latency, CPU slowed four times, cold cache):
glyphs visible after 1.2 s, the page interactive after 5.1 s. This is throttling inside
Chromium, not a phone on a mobile network.

### Production build, Phase 3 (visual language)

| | Value | Against |
|---|---|---|
| Total client JS, gzip | 2,612.6 KB (+5.0 KB over Phase 2) | ceiling 2,690: inside, 77.4 KB of slack |
| `route_js_kb`, `baseline_js_kb`, `median_route_js_kb`, `doc_html_kb` | 529.9, 98.8, 244.5, 3.9 | ceilings 530, 99, 245, 5: inside, none raised |
| JS one visitor of a browser address downloads | 207.4 KB gzip (+0.9 KB): the page 6.8, the kernel chunk 4.9 (+0.7: the look, the prism, ordering of see-through triangles) | the median route is 244.5 |
| Laboratory route | 230.4 KB gzip (+5.4 KB: look controls, four directions) | |
| New dependencies | none | |
| three for an SVG visitor | still never requested | browser spec |

### Documents, Phase 3 (production server)

| Address | Document, raw | Document, gzip | Phase 2, gzip | SVG paths in the document |
|---|---|---|---|---|
| entry | 41.9 KB | 8.5 KB | 8.1 KB | 34 |
| `heat-pump` (four kinds) | 106.8 KB | 16.4 KB | 22.8 KB | 337 |
| `heat-pump/air-to-water` (four arrangements) | 132.6 KB | 18.7 KB | 25.7 KB | 454 |
| `heat-pump/air-to-water/split` | 128.9 KB | 18.1 KB | 25.7 KB | 467 |
| a class shown alone | 106.4 KB | 15.3 KB | 21.7 KB | 334 |

The glyphs carry roughly half again as many paths as in Phase 2 and the documents are still
about 28 % smaller, because each glyph is in the HTML once instead of once per width. The
entry grew by 0.4 KB: one glyph, drawn once before and once now, with more detail.

### Transparency and frame cost, Phase 3

| | Uniform look (Phase 2 picture) | Standard look (see-through context) | Kind |
|---|---|---|---|
| Draw calls, stage with context on it | 1 | 2 | measured (browser spec) |
| Draw calls, stage without context (the entry) | 1 | 1 | measured (browser spec) |
| Kernel, one transition frame to vertex arrays, heat pump to Air-to-Water, 124 to 172 solids | 1.73 ms | 1.94 ms | measured (Bun, one core) |
| Kernel, the same frame to SVG path data | 4.69 ms | 3.87 ms | measured (Bun, one core) |
| Frame interval over 20 unfolds and collapses in the laboratory, both backends drawing | median 16.7 ms, p95 33.3 ms | median 16.7 ms, p95 33.4 ms | measured (headless Chromium, software WebGL) |
| JS heap after those, garbage collected | 14.9 to 16.1 MB (refined family) | 14.9 to 16.1 MB | measured |
| WebGL geometries alive | 1 | 1 | measured |
| Frames drawn in two seconds at rest | 0 | 0 | measured |
| Triangles on the Air-to-Water stage at rest | 2,632, all solid | 2,632, of which 144 see-through | measured |
| A real GPU, a real phone | | | unverified |

The second draw call could not be told apart from noise here: the frame interval is the
display's, with the same tail in both looks. That is a software rasteriser on a build
machine, so it shows the cost is not large, not what it is on a phone. Ordering the
see-through solids costs 0.2 ms of script per frame. Simulated transparency would save the
second call and the ordering and was rejected for what it hides, not for what it costs.

### Documents and page data, Phase 2 (production server)

| Address | Document, raw | Document, gzip | Page data on in-app navigation, gzip |
|---|---|---|---|
| entry | 43.7 KB | 8.1 KB | 0.8 KB |
| `heat-pump` (four kinds) | 149.4 KB | 22.8 KB | 2.8 KB |
| `heat-pump/air-to-water` (four arrangements) | 182.9 KB | 25.7 KB | 3.6 KB |
| `heat-pump/air-to-water/split` | 184.6 KB | 25.7 KB | 2.8 KB |
| a class shown alone | 149.7 KB | 21.7 KB | 2.8 KB |

A document carries the stage twice (narrow and wide arrangement) plus the page data; that is
the price of a correct first paint at any width without a script. Pages are rendered per
request, so `doc_html_kb` (prerendered pages only) does not score them.

### In the browser, Phase 2 (headless Chromium, software WebGL, production build)

| | Result | Kind |
|---|---|---|
| 100 unfold and collapse cycles in 3D, JS heap after garbage collection | 8.5 MB before, 9.2 MB after | measured |
| WebGL geometries alive after those cycles | 1 | measured |
| Frames drawn in two seconds at rest | 0 | measured |
| Canvas backing store, 1100 px stage on a 2x display | 1696 x 1414 at ratio 1.67 (cap 2.4 million pixels) | measured |
| SVG and WebGL of one stage, pixels differing by more than 96 in summed channels | under 1 % (the committed threshold) | measured |
| 1.6 Mbit/s, 150 ms latency, 4x slower CPU: glyphs in the document | 1.2 s | simulated |
| Same profile: page interactive (hydrated) | 5.1 s | simulated |
| A real phone, a real GPU, touch, screen readers, Safari, Firefox | | unverified |

### The sheet's document, Phase 1 (production server, uncompressed and gzip)

| | Raw | Gzip |
|---|---|---|
| Whole document | 416 KB | 36.8 KB |
| The 32 glyph pictures in it (1,672 paths) | 305 KB | 19.1 KB |
| Page data and bootstrap scripts | 27 KB | 5.3 KB |
| One stage with a family of four children (231 paths) | 43 KB | 5.5 KB |

The sheet is the worst case by design: it draws every glyph at least twice. The last row is
what a browser page for one family would carry. `doc_html_kb` (ceiling 5) scores prerendered
pages only; this page is rendered per request and is not in that number. The browser is
rendered per request as well: its address space is the class tree, and its documents are
five to six times the prerender ceiling.

### In the browser, Phase 1 (headless Chromium, software WebGL, production build)

| | Measured |
|---|---|
| First contentful paint, local server | 224 ms, glyphs included (they are in the document) |
| DOM of the sheet | 2,513 elements, 1,486 of them paths |
| Unfold and collapse, both backends drawing every frame (45 to 250 paths, 300 to 2,208 triangles) | median 16.7 ms a frame, 95th percentile 16.7 ms, worst 33.3 ms |
| JS heap after 40 unfolds and collapses, garbage collected | 10.3 MB → 11.5 MB |
| Draw calls a frame | 1 |
| WebGL buffers | Phase 1 rebuilt them on each changed frame; since Phase 2 they are reused (see the canvas lifecycle) |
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

| Class | Status | Working reading (ApeDevil, 2026-12-03) and what stays open |
|---|---|---|
| Flexible Heat Source | provisional | A heat pump that supports alternative source configurations. Drawn as an open source connection with no source. Not asserted: which sources, or whether a module is needed. |
| Indoor Installation (under Air-to-Water) | provisional | A general indoor installation concept. Drawn as the generic heat pump standing indoors, with no refrigerant ring, no ducts and no outdoor part, so that no refrigerant architecture is asserted. |
| Appliance Interface (under Outdoor Monobloc) | provisional | A generic control or communication interface. Drawn as a small wall-mounted control. |
| Outdoor Monobloc / Indoor Unit | provisional | A hydraulic indoor module without an internal refrigerant circuit. What it contains beyond that is not stated. |
| Outdoor Monobloc / Outdoor Unit & Indoor Unit | provisional | Read as the two together. |
| Split / Indoor Unit & Outdoor Unit | provisional | A combined system or product package. Drawn as the split system; what distinguishes the package from its parent is not stated. |
| Indoor Monobloc / Outdoor Unit, and / Indoor Unit & Outdoor Unit | unresolved | What stands outdoors when the whole refrigerant circuit is indoors? Drawn as the parent, and marked on the page. |

No manufacturer-specific specification was invented to close any of these. The browser shows
a class's status and note under the stage when it is not settled; navigation does not depend
on any of them.

Same-named classes ("Indoor Unit" three times, "Outdoor Unit" three times) are separate
classes with separate ids and, where their meaning differs, separate glyphs: a split indoor
unit has refrigerant lines, a monobloc's hydraulic indoor unit has none.

## Honest scope

- The glyphs depict mechanisms in a schematic way. They are not installation drawings and say
  nothing about any real product. The class tree is illustrative.
- Device performance is unmeasured: every WebGL number here ran on a software rasteriser.
  Screen readers beyond roles and names, real touch, Safari and Firefox are unverified.
- "Auto" trusts the browser's answer to `failIfMajorPerformanceCaveat`. A browser that grants
  a context on a software renderer anyway gets 3D on Auto; the SVG choice is one tap away.
- A transition between two unrelated glyphs (no shared feature ids), and the siblings that are
  not chosen, is a reveal or a conceal: correct, but not expressive. Expressiveness comes from
  shared ids.
- During the specialise stage the SVG backend can paint a few small solids of one glyph in the
  wrong order for some frames (see the table under Unfolding). WebGL does not.
- Each glyph is in the document once (Phase 3), but as its own SVG, so a document has one
  `<svg>` per glyph until the page hydrates and replaces them with one.
- In a turned 3D view two overlapping see-through solids can blend in the other order than in
  the fixed view. Only pale tints are affected, by a few percent; no silhouette changes. SVG
  has no turn.
- Where an SVG path of a see-through solid meets its neighbour, antialiasing can show a hair
  line at some zoom levels. It is the same seam Phase 2 had between opaque faces, now over a
  paler fill.
- In grayscale, ground and floor are close in lightness once see-through; indoors and
  outdoors are then told apart by the wall between them and by what stands on each.
- A unit that appears beside the one a system grew out of (the indoor unit of a split) has
  nothing to continue, so it fades in where it stands.
- The look's values were chosen by eye on a build machine's screenshots. Whether the wall at
  32 % still reads on a phone in daylight is for the real-device run.
- Containment (`inside`) is judged on bounds, which is exact only while holders are boxes.
- The laboratory renders every glyph several times, so its document is far heavier than a
  browser page. It is a development tool.

- An explainer's picture is a schematic of a principle. Proportions, positions, colours and
  speeds are chosen to be read; nothing is to scale and no product looks like it.
- The 3D explainer view turns about the vertical axis only, and the SVG view does not turn.
  Elements are picked from a list beside the picture, not by pressing them in it.
- See-through stands in for a cutaway; no solid is clipped.
- Explanation text is English only. German and Russian readers get the interface in their
  language and a note saying so.
- Opening and closing an explanation reruns the page's server load (one small request each
  way). The focus on opening lands on the dialog's first control, not on its heading.
- Cooling, defrosting, hot water preparation and controls are not drawn. Half the classes are
  explained in text with their navigation glyph, see
  [What is explained](#what-is-explained-and-what-is-held-back).

## Testing on a real device

Not run in the cloud; needed before final acceptance. Thirty minutes per device, on one
Android phone (Chrome) and one iPhone (Safari), against a production build of the candidate:
the branch served from the development machine and opened over the local network, or the
deployed site once integration is authorized. Steps 1 to 11 are behaviour, 12 to 22 the
visual standard (do those once indoors and once in daylight), 23 and 24 the app shell on a
phone, 25 to 34 motion (about ten more minutes), 35 to 44 technology explainers (about ten more). Nothing in this repository's test results stands in for this run: software
WebGL and browser emulation are not a device.

1. Open `/showcases/3d/product-browser` on mobile data. The heat pump must be visible before
   the page reacts to touch. Note whether Rendering shows 3D in effect (turn the phone: a 3D
   stage redraws crisply at once).
2. Tap the heat pump, then Air-to-Water, then Split. Each unfold should take about half a
   second without a stutter, labels appear when the glyphs arrive, and the page must not jump.
3. Tap the highlighted last entry of the trail to collapse; tap the first entry to go to the
   top. Then use the browser's back and forward gestures through the same steps.
4. Tap a class and, while it unfolds, go back at once. The picture must run backwards from
   where it was, never flash or end on the wrong class.
5. Scroll the page with a finger that starts on a glyph. It must scroll, not navigate or turn.
6. Switch Rendering to SVG, repeat step 2, switch to 3D, repeat it. Both must look the same
   apart from edge smoothness.
7. Put the browser in the background for a minute during 3D, come back, navigate once. The
   stage must still draw (context loss falls back to SVG and recovers).
8. Rotate the device on Air-to-Water. The rows rearrange; nothing overflows sideways.
9. Turn on Reduce Motion in the system settings and repeat step 2: the picture changes at once.
10. With VoiceOver or TalkBack, swipe through the stage: trail entries and classes are read as
    links by name, and after activating one, "Heat Pump: 4 kinds" (or the class) is announced.
11. Navigate back and forth 30 times in 3D. The device must not warm noticeably or slow down.

12. On Heat Pump, look at Brine-to-Water and Water-to-Water. The ground and the water must
    read as pale and see-through, the loop and the wells as solid, and the loop must be
    visible through the ground. If the ground cannot be seen at all, note it: the opacity is
    too low for this screen.
13. On Air-to-Water, each arrangement must show a wall you can see the pipes or lines through.
    Two arrangements stand side by side on a phone: say whether Split and Outdoor Monobloc
    can be told apart at arm's length without reading the names.
14. Switch Rendering between SVG and 3D on Air-to-Water. The see-through parts must have the
    same strength in both. On 3D with a mouse, drag sideways: nothing see-through may flicker
    or jump in front of equipment.
15. Unfold Heat Pump several times and watch one kind: the equipment stays solid for the whole
    motion and the ground fades in at the end. Nothing see-through should flash solid, and no
    part should shrink to a point or grow from one.
16. Switch the site to its dark theme and repeat steps 12 and 13.
17. Turn on the system's grayscale filter (Accessibility) and look at Heat Pump and
    Air-to-Water once more: the four kinds and the four arrangements must still be told apart.
18. Open `/showcases/3d/product-browser/glyphs`, move the Wall and Ground sliders until they
    look right on this device, and copy the address of "Link to these settings" into the
    record. That address reproduces what you saw.

19. On Air-to-Water, follow one pipe or line of each arrangement with your eye from the unit
    outdoors to the unit indoors. It must be one unbroken line, visible inside the wall.
20. Compare the small glyphs in the trail with the large ones below. The small ones must be
    recognisable at once and free of specks; say if any small glyph looks unfinished, or if a
    large one is missing something the small one has.
21. Rotate the phone slowly on Air-to-Water and on a leaf class. The layout may change once
    per orientation; no glyph may flicker between two amounts of detail.
22. In the dark theme, on Heat Pump: the ground under Brine-to-Water must read as soil and
    the water under Water-to-Water as water, not as dark slabs.

23. On Air-to-Water, scroll until the last row is at the bottom of the screen. The round menu
    button may lie over it while you scroll; one more small scroll must clear every name and
    every class. With an external keyboard or a screen reader, move through the classes: the
    one in focus must never stay under the button.
24. Open the deepest class (Air-to-Water, Split, Indoor Unit and Outdoor Unit). All three
    trail entries must fit the width, be easy to hit, and no name may break into more than
    two lines.
25. Motion, on Heat Pump, hands off for a minute. One or two glyphs at a time must turn a
    little and show what they do, then everything must stand still for several seconds. It
    must read as calm. Note anything that pulls the eye while you read a name.
26. Name, without reading the labels, which way the air goes, which pipe leaves and which
    returns, and that the brine loop goes round. Then switch Motion off and name them again
    from the still picture.
27. Watch the fan through one beat: it must start and stop without a jerk, and the housing
    must not move. Watch a turning glyph: its name and tap area must stay where they are.
28. Tap a class while its glyph is moving, and one while a neighbour is moving. The unfold
    must start at once and from a still picture, with no jump. Go back mid-unfold.
29. Scroll the stage off the screen for half a minute, and switch to another app for half a
    minute. On return the stage must be at rest and start again by itself. The phone must
    not have warmed.
30. Leave Heat Pump open for five minutes with Motion on, then five with Motion off. Compare
    warmth and, where the system shows it, battery use. This is the only energy observation
    there is: nothing in the cloud measures energy.
31. Turn on Reduce Motion (iOS) or Remove animations (Android) and reload: nothing may move,
    the switch must show Off, and On must still start it. Reload: the choice must hold.
32. In Low Power Mode (iOS) or Battery Saver (Android): motion may be coarser but must not
    stutter into single steps, and navigation must stay immediate.
33. Repeat steps 25 and 28 with Rendering on 3D, and once in the dark theme.
34. In the laboratory's Motion section, compare variants B, C, D and E, and try 24 and 30
    pictures a second. Record which variant and rate you would ship, with the link.

35. Explainers, on Air-to-Water. Each glyph, the trail included, has a small information mark
    at its upper right. Tap one with a thumb: the explanation must open, and the class must
    not change. Tap a class name next to a mark: it must navigate, not explain.
36. The explanation must fill the screen, show its title and a loading line at once, then the
    picture. Note how long the picture takes on mobile data, cold.
37. Scroll the text with a finger that starts on the picture: it must scroll. Drag sideways
    on the picture (3D only): it must turn. Pinch: it must zoom, and the page must not.
38. Watch the sequence for one full cycle without touching. Say, without reading, where the
    refrigerant is cold and where hot, and which way it goes. Then read the four steps and
    say whether text and picture agreed.
39. Pause. Nothing may move. Step forward and back, pick step 3 directly, change the speed,
    restart. Each must answer at once.
40. Closed, See-through, Exploded: each must be a different picture of the same thing, and
    going back to See-through must restore it. Pick an element in the list: it must stand out.
41. Close with the X, with the system back gesture, and (with a keyboard) with Escape. Each
    must return to Air-to-Water exactly as it was, with 3D drawing again if it was before.
42. Open and close explanations twenty times in 3D, different classes. The phone must not
    warm or slow down, and the stage must still draw.
43. Share an address from an open explanation with a step picked to another device. It must
    open on the same class, explanation, mode and step.
44. With VoiceOver or TalkBack: the mark is read as "Explain" and the class name; the dialog
    is announced with its title; the current step is read when it changes; closing returns
    to the mark. With Reduce Motion on, the sequence must wait for Play.

Record device, OS, browser, lighting, and for each step pass or what was seen. A step that
fails on the visual standard is recorded with the laboratory link from step 18; that link is
the proposed correction.

## Sources

Consulted 2026-12-03. Manufacturer pages are cited for the meaning of terms only.

- Monobloc and split, indoor monobloc with air ducts: [Wolf, monoblock or split](https://www.wolf.eu/en-de/advisor/heat-pump-monoblock-or-split); [Dimplex, monobloc and split systems](https://www.dimplex.co.uk/en-gb/news/difference-between-monobloc-and-split-system-air-source-heat-pumps)
- Brine-to-water collectors and water-to-water wells: [Wolf, types of heat pumps](https://wolf.eu/en-de/advisor/types-of-heat-pumps)
- "Appliance interface" as a control component: [Vaillant, heat pump appliance interface, installation instructions](https://professional.vaillant.co.uk/downloads/aproducts/renewables-1/arotherm-plus/heat-pump-appliance-interface-2652460.pdf)
- "Flexible" heat source: [Vaillant flexoTHERM](https://vaillant.co.uk/product-systems/heat-pumps/flexotherm)
- Regulation (EU) No 813/2013 distinguishes air, water and ground sources and defines none of monobloc, split or brine.
- three.js manual: `SVGRenderer` sorts by depth per face; a page can hold only a limited number of WebGL contexts, hence one canvas for a whole stage.
- WCAG 2.2, 2.5.8 Target Size (Minimum): 24 CSS px, the floor for an interactive glyph.
- Motion, consulted 2026-12-04. [WCAG 2.2, 2.2.2 Pause, Stop, Hide](https://www.w3.org/WAI/WCAG22/Understanding/pause-stop-hide): motion that starts automatically, lasts more than five seconds and runs beside other content needs a way to pause, stop or hide it. [WebKit, how web content can affect power usage](https://webkit.org/blog/8970/how-web-content-can-affect-power-usage/): keep timers few, bring the processor to zero when idle, stop animation off screen. [three.js manual, how to update things](https://threejs.org/manual/en/how-to-update-things): a buffer is not resized, it is rewritten and its draw range set. [Chrome, hardware-accelerated animations](https://developer.chrome.com/blog/hardware-accelerated-animations): only transform, opacity and filter animate off the main thread, so rewriting path data is main-thread work in either design.

- Technology explainers, consulted 2026-12-05. The vapour-compression cycle in four steps, what changes state where and the reversing valve: [IEA Heat Pumping Technologies, how does a heat pump work](https://heatpumpingtechnologies.org/articles/heat-pump-work/); [BCcampus, the refrigeration cycle](https://opentextbc.ca/plumbing3g/chapter/the-refrigeration-cycle/). What crosses the wall in a monobloc and in a split system: [Vaillant, monobloc and split heat pumps](https://www.vaillant.com/en/advice/understand-technology/heat-pumps/mono-vs-split/); Dimplex and Wolf as above. Dialog behaviour: [W3C APG, modal dialog pattern](https://www.w3.org/WAI/ARIA/apg/patterns/dialogmodal/). Each explainer lists its own references in the dialog; `heat-pump-explainers.ts` is the authority for the exact addresses.

## Emulating it

1. Write the definition type first: features with stable ids, specialisation by id, members.
   Keep solids to the few kinds one fixed view can order exactly.
2. Resolve to a flat pose, and derive faces once. Give both backends that one face list and
   one shading function.
3. State what a feature is to its picture (its relevance) in the definition, and what that
   looks like in a separate look. Never let a colour or an object kind decide importance.
   Keep a uniform look so any change of visual language can be compared with what it replaces.
4. If context is see-through, order only the see-through solids, draw them after the solid
   ones, and let SVG use the paint order it already has.
5. Validate at authoring time: references, cycles, bounds, intersections, budgets. Make the
   family's cleanliness a test.
6. Render SVG on the server as the baseline; probe WebGL and load its backend lazily.
7. Make a transition a pure function of two stage layouts and `t`, keyed so the same item in
   both layouts travels. Layer overlapping copies in depth, and never let the view turn then.
8. Keep classification in its own dataset that names glyph ids, and record how sure each
   depiction is.
9. Make the address the navigation state: derive the view from it, send only that view's
   slice, and lay real links over the glyphs from the same geometry that places them.
