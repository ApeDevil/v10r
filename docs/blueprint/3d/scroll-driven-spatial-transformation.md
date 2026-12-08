# Scroll-Driven Spatial Transformation

The reader's scroll position continuously and reversibly drives the transformation, assembly,
disassembly and look of a spatial composition. The geometry itself carries the explanation: a
process, an assembly, an argument or a story. Storytelling is one application, not the limit.

**Status: a pattern record (`scroll-driven-spatial-transformation`) that specializes
[Adaptive Spatial Rendering](adaptive-spatial-rendering.md).** Adaptive Spatial Rendering is the
rendering architecture: one canonical model and state, SVG first, WebGL by probe, shared
transitions, SVG fallback. This pattern adds how a reading place becomes that state and what must
hold along a whole path of poses. Its reference exhibit is *From Intention to Architecture*
(`/showcases/3d/intention-to-architecture`); the exhibit keeps its own title, the pattern is what
it demonstrates.

> The scroll chooses a point on a path. Every frame is computed from that point, never authored.

## Contents

- [Intent](#intent) - what problem it solves
- [When to use it, and when not](#when-to-use-it-and-when-not)
- [Pattern and exhibit](#pattern-and-exhibit) - what is reusable, what is the story
- [Scroll progress is the state](#scroll-progress-is-the-state)
- [Deterministic, reversible interpolation](#deterministic-reversible-interpolation)
- [Stable geometric identities](#stable-geometric-identities)
- [Assembly, disassembly and interludes](#assembly-disassembly-and-interludes)
- [Accessibility and the static fallback](#accessibility-and-the-static-fallback)
- [Lazy WebGL and bounded work](#lazy-webgl-and-bounded-work)
- [Invariants](#invariants) - what holds, and which check holds it
- [Trade-offs and alternatives](#trade-offs-and-alternatives)
- [Demonstrated, and only possible](#demonstrated-and-only-possible)
- [Adopting it](#adopting-it)

## Intent

Some explanations are about how one arrangement becomes another: parts come together, a
structure grows, a system starts to work. A text can say it, a row of still pictures can show the
stations, but neither shows the becoming. A video shows it at its own pace and cannot be read.

Here the reader's place in the text is the only state. A path of poses (one per chapter, with
passages between them) is sampled at that place, and the picture beside the text shows exactly
that sample. Scroll on and the parts move on; scroll back and they move back, through the same
frames. The movement is read, not watched.

## When to use it, and when not

Use it when a text moves through a few distinct spatial states that share their parts, the reader
should see each state grow out of the last at their own pace, in both directions, and the page must
still read without scripts or a GPU.

Avoid it when:

- the reader must steer the picture other than by reading (pick a part, branch, orbit): that is an
  interactive view whose state is not a reading place;
- there is one picture, or the pictures share no parts: a still per section says the same for less;
- the movement must run at its own pace (a working cycle, a demonstration timed to the second): use
  time-driven motion, which the reader starts;
- the page cannot be a file: the stills and the first frame belong in the prerendered response.

## Pattern and exhibit

| Reusable (the pattern) | Where | The exhibit (*From Intention to Architecture*) | Where |
|---|---|---|---|
| Progress from chapter anchors and a reading line | `#lib/glyphs/glyph-narrative.ts` (`narrativeProgress`) | Seven chapters: Intention, Ontology, Pattern selection, Composition, Cost-efficient design, Verification, Realization | `messages/*.json` (`showcase_3d_narrative_*`) |
| The pose at a progress along a path of stations | `narrativePose`, `NARRATIVE_HOLD`, `NarrativeStation` | Fifteen stations: the chapters and eight interludes, one glyph family | `#lib/showcases/3d/adaptive-spatial-rendering/intention-to-architecture-glyphs.ts` |
| Reading the scroll near the viewport, pinning, stills, reduced motion, backend hand-off | `#lib/components/3d/glyphs/GlyphNarrative.svelte`, `glyph-narrative.css` | The arch, its keystone, the bound, the evidence marks | the same family file |
| Transitions, paint order, both backends, fallback | inherited from [Adaptive Spatial Rendering](adaptive-spatial-rendering.md) | The page: prerendered, words resolved in the build for one locale | `/showcases/3d/intention-to-architecture` (`narrative-props.ts`) |

The internal words keep their roles (`docs/naming.md`): a **spatial narrative** is one built with
this pattern, its state is **narrative progress**, its ordered poses are **narrative stations**,
each a **chapter** or an **interlude**.

## Scroll progress is the state

`narrativeProgress(anchors, line)` reads where a reading line falls between the chapters' middles:
0 before the first chapter, the last chapter's index past the end, the share of the way between two
middles anywhere else. The component rounds it to a thousandth. Beside the text the reading line is
the middle of the window; under a picture pinned above the text on a phone it sits at 40 % of the
space below the picture.

Nothing else is kept. No scroll deltas are summed, no direction is remembered, no timer runs. So a
jump by the chapter list, a reload and scrolling back to the same place all land on the same
progress, and so on the same frame.

## Deterministic, reversible interpolation

`narrativePose(path, progress)` is a pure function. Around each chapter's middle it holds the
chapter's own pose for a share of the way (`NARRATIVE_HOLD`, 0.4); in between it walks to the next
chapter, through any interludes, with the `blendPoses` every Adaptive Spatial Rendering exhibit
uses. Consequences:

- **Reversible.** Backwards is the same function read the other way; there is no separate reverse
  animation to keep in step.
- **Deterministic.** Sampling forward, backward or out of order gives the same pose; nearby
  progress gives nearby pictures, with no jump.
- **Exact at rest.** A chapter at rest is exactly its still picture, the one the server rendered.

## Stable geometric identities

Every station is one definition of the same glyph family. A solid that persists keeps its feature
and solid id from station to station, so `blendPoses` moves it, reshapes it or changes its look
instead of fading one solid out and another in. In the exhibit the seed's four stones and its
keystone are in every chapter: they become concepts, footings and the crown of the arch, and the
reader can follow each one. Identity is what makes the movement say what changed.

## Assembly, disassembly and interludes

A move can assemble (solids arrive, join, rise), disassemble (solids leave, spread, sink) or change
the look (relevance, opacity, tone) of what stays. Solids that exist in only one of two stations fade
where they lie; shared ones travel.

A direct blend between two chapters can push solids through each other, and then the SVG has no
exact paint order for that frame. The answer is an **interlude**: a pose the path moves through and
never rests at (`interlude: true`), routing the solids around each other. The family's test samples
the whole path every 1/400 of its progress and finds no frame without a full paint order.

## Accessibility and the static fallback

- **Words first.** Each chapter's text is in the document beside the picture, with a written
  description of the chapter's picture; the picture illustrates, it never carries meaning alone.
- **Without scripts** the server-rendered stills are the narrative: one still picture per chapter,
  nothing pinned, no controls.
- **Reduced motion** shows each chapter's still pose and switches at chapter boundaries; it never
  shows the moves between them.
- **Still pictures by choice.** The reader can replace the moving picture with the stills, and come
  back to it.
- **The scroll is never taken.** The page scrolls as any page does (passive listeners, no snapping,
  no pacing); the picture follows.
- **A chapter list** jumps to any chapter; the stage names its chapter and describes its picture to
  assistive technology.

## Lazy WebGL and bounded work

All of [Adaptive Spatial Rendering](adaptive-spatial-rendering.md)'s rules hold: the first frame is
SVG in the response, WebGL is loaded only after the capability probe and three.js never on the SVG
path, a lost context hands the same moment to SVG. On top of them:

- **Read only near the viewport.** An `IntersectionObserver` turns scroll reading on only while the
  narrative is near; out of view and in still pictures nothing listens or draws, and the canvas is
  released.
- **One read per frame.** Scroll and resize events only request an animation frame; the read
  happens once in it.
- **Draw only on change.** A frame is drawn when the progress changes, never while it holds.
- **Bounded geometry.** The busiest frame of the whole path stays a G3 glyph (64 solids, 2,500
  triangles), and every station fits the glyph transfer budget.
- **No requests.** The page is a prerendered file; scrolling sends nothing to the server.

## Invariants

The record's own; every invariant of Adaptive Spatial Rendering holds as well
([its list](adaptive-spatial-rendering.md#invariants)).

| Invariant | Held by |
|---|---|
| The reading place is the only state: each frame is a pure function of narrative progress; forward, back and a jump draw the same frame; a chapter at rest is its still | `glyph-narrative.test.ts`; browser spec (`spatial narrative`) |
| A persisting solid keeps its feature and solid id in every station | `intention-to-architecture-glyphs.test.ts` (partial: the seed's stones and keystone) |
| Every sampled frame of the path, moves and interludes included, has a full paint order | `intention-to-architecture-glyphs.test.ts` |
| Words and stills carry the narrative without the moving picture: no scripts, reduced motion, still pictures | browser spec (`spatial narrative`) |
| The page scrolls as any page does; the picture never captures, snaps or paces the scroll | by construction (passive listeners, no snap), not asserted by a test |
| Out of view or in stills nothing listens or draws; frames only on change; the busiest frame within its level; no request on scroll | browser spec (`spatial narrative`); `intention-to-architecture-glyphs.test.ts` |

## Trade-offs and alternatives

| Choice | Bought | Paid |
|---|---|---|
| Progress from anchors, not from time | reversible, reloadable, the reader's pace | no movement unless the reader scrolls |
| Holding each chapter for a share of the way | every chapter readable at rest, equal to its still | less of the scroll left for the moves |
| Interludes instead of a smarter sorter | the SVG stays exact on every frame | more poses to author and test |
| One page per narrative | no other page carries its weight | one more prerendered file |

Alternatives, and when to prefer them:

- **One still per section** when the states share no parts or the becoming adds nothing.
- **A step control** (previous and next) on the same poses when the states are choices, not a
  reading order: the parcel route on the 3D hub is that.
- **A time-driven animation the reader starts** when the movement has its own pace.
- **CSS scroll-driven animations** (`animation-timeline: scroll()`) when a few transforms of HTML or
  SVG elements suffice and no shared pose, paint order or second backend is needed.

## Demonstrated, and only possible

| Demonstrated in this repository | Possible, not built |
|---|---|
| A seven-chapter path with eight interludes, read by scroll (*From Intention to Architecture*) | A narrative whose chapters branch, or one steered other than by reading |
| Same frame forward, backward, by jump and by chapter list; chapter at rest equals its still (unit and browser tests) | More than one narrative on a page |
| No-script stills, reduced motion by chapter, still pictures by choice (browser spec, Chromium) | Horizontal or in-container scrolling as the reading place |
| SVG first, WebGL after the probe, context loss handed to SVG, frames only on change (SwiftShader) | Measurements on real phones and in Safari and Firefox |
| Full paint order sampled along the whole path | A family that explains a real product's assembly |

## Adopting it

Adopt [Adaptive Spatial Rendering](adaptive-spatial-rendering.md#adopting-it) first; then:

1. **Write the path before the page**: one definition per chapter in one family, persisting solids
   under the same ids, and a test that samples the whole path for paint order. Where it finds a
   fault, add an interlude rather than accept it.
2. **Keep progress the only state.** Read it from chapter anchors and a reading line, round it, and
   derive everything else; never accumulate scroll deltas.
3. **Render the stills and the first frame on the server** as the narrative for readers without
   scripts, and show nothing pinned or interactive to them.
4. **Listen only near the viewport**, read once per animation frame, draw only on change, and give
   reduced motion the chapter poses alone.
5. **Keep the words beside the picture**, each chapter with a written description of its picture.
6. **Give it a page of its own**, prerendered, with its words resolved in the build for the locale
   and its style a stylesheet of that page, so no other page carries its weight.
