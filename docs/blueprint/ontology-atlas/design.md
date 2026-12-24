# Ontology Atlas: design

One ontology. Five perspectives. `/ontology` draws every record of the pattern registry and every
relationship between them; `/ontology/<id>` opens one record. This file explains why it is built
the way it is. What it draws is decided elsewhere and only read here: the registry
(`pattern-library/registry.json`), the relationship graph (`pattern-graph.ts`), the Explorer
(`pattern-explorer.ts`) and the verification projection.

## 1. The five perspectives

An **Atlas perspective** is one way of drawing the whole ontology. None is the correct one; each
answers a question the others answer badly.

| Perspective | Question | How it places a record | What position means |
|---|---|---|---|
| **Strata** | What rests on what? | Across by filing (group, category), up by foundation depth | Vertical only: whatever a record builds on or may be made of lies below it. Below is not the same as mandatory: a dashed or dotted line is a part taken on a condition or by choice, and the caption says so. Free-standing records have their own hatched band, bedrock is stippled |
| **Wheel** | Which parts of the ontology lean on which? | Around a ring in filing order, relationships bundled through the centre | Angle is filing; a thick bundle between two arcs is many relationships between two groups. The ring sits left of centre so a selected record's card opens beside it, and a cartouche counts the relationships by type |
| **Plate** | Where is everything? | A treemap of category frames, every record named | Filing only; relationships are drawn faintly until a record is lit |
| **Constellation** | What clusters, and around which hubs? | Connected figures by a seeded force simulation, free-standing records on a horizon | Nothing but adjacency. The caption says so on the drawing: only the lines are relationships |
| **Anatomy** | What is one record made of, what does it stand on, what has been shown about it? | One record as a body: dependents above, constituents nested inside, the ground beneath, kin and references beside | Containment is composition; depth below is adoption hops |

Constellation is the first perspective on every screen (`OPENING_PERSPECTIVE`): dots and lines need
no explanation, so a newcomer sees a map before a method. On a phone the Plate is a real list. A reader's own choice of stage perspective is remembered (section 6).

Constellation is the perspective the research advised against, built on ApeDevil's decision with
three constraints that keep it honest: it is deterministic (a seeded start, a fixed number of
ticks, so the same registry gives the same sky on every request); it never lets proximity pose as
meaning (figures are connected components, the largest in the middle, the minor ones at anchored
positions around it, and the 54 free-standing records on an ellipse in filing order rather than as
dust between figures); and records never overlap (a collision radius and a test). Hub labels are
placed greedily, the largest hub first, on whichever side of its mark collides least with other
marks and labels. Lighting a record keeps the rest of its figure half-lit, so a neighbourhood is
read inside its cluster rather than against an empty sky.

## 2. One projection

All five read one value, the **Atlas projection** (`atlasOf` in
`pattern-library/atlas-projection.ts`): every record once (filing, kind, tier, derived maturity,
foundation depth, relationship counts, free-standing or not) and every relationship once (type,
direction, level, condition, rationale, and the generalization it is inherited from, when it is).
It asks `PatternGraph` for all of it. The one thing the graph could not answer before,
**foundation depth**, became a graph method (`foundationDepth`) rather than a walk in the Atlas,
because `pattern-graph.gate.test.ts` allows one walker.

A projection holds meaning and no geometry. An **Atlas layout** holds geometry and no meaning: a
place and a label for every record, one path per relationship in the projection's order, and the
guides a perspective needs to be read (bands, frames, arcs, captions). Because a layout is
index-aligned with the projection, the stage cannot draw a relationship the projection does not
hold, and `atlas-layouts.test.ts` checks that every layout places every record exactly once and
draws every relationship in its authored direction.

No count is written anywhere. The header's numbers, the band captions and the tests all derive
from the registry in hand.

## 3. Notation

The site has eight palettes, five type sets and two themes, several of them nearly duotone, so
meaning is carried by shape and line style first and by colour second. Only design tokens are used.

| Meaning | Mark |
|---|---|
| builds on | Solid line, arrowhead at the foundation |
| composes, required | Line with a filled diamond on the whole |
| composes, conditional | Dashed line, hollow diamond on the whole |
| composes, optional | Dotted line, hollow diamond on the whole |
| specializes | Line with a hollow triangle at the general record |
| references | Fine dotted line, open arrowhead: context, never a step |
| inherited from a generalization | The same line, drawn lighter |
| pattern, principle, workflow | Circle, hexagon, square |
| deep card, light row | Filled, hollow |
| demonstrated, proven | One outer ring, two |
| planned | Dashed outline |
| free-standing | Drawn in the muted token |
| more arrivals | A larger mark (`recordRadius`) |

Filing is never drawn as a line, so it cannot be mistaken for a dependency. The key under the
stage uses the stage's own markers.

## 4. The URL is the state

| Parameter | Meaning |
|---|---|
| `perspective` | The Atlas perspective. Absent: the remembered one, else Constellation |
| `id` | The selected record: its relationships and the chain of records its adoption builds stay lit |
| `q`, `kind`, `maturity`, `group` | The Explorer's own finder (`explorerView`): the same ranking and filters, here dimming what they exclude |
| `rel` (repeated) | The relationship types drawn; absent means all |

On `/ontology/<id>`: `from` is the stage perspective to return to, `view` and `cond` are the
Explorer's reading state, and the finder's parameters ride along so the way back loses nothing.
`atlasHref` and `anatomyHref` (`src/lib/ontology/atlas-address.ts`) are the only code that spells
these.

**Atlas perspective and Explorer perspective are different things** and never share a parameter.
An Atlas perspective (`perspective=`) is how the whole ontology is drawn. An Explorer perspective
(`view=`: taxonomy, composition, dependencies, evidence, adoption) is how one record is read.
Changing either changes nothing else.

Every record on the stage is a link, so selection, switching perspective, filtering and opening a
record work without JavaScript and from the keyboard. Hover and focus only light a neighbourhood.

A search or filter dims what it excludes, and the line above the stage says how many records
match and links the best match, so a result is found without hunting for the undimmed marks.

## 5. Travel

The four stage perspectives are one SVG. Records are keyed by id and positioned by a CSS transform,
so when the perspective changes each record moves from its old place to its new one, group by group
with a short stagger; the selection, the lit neighbourhood and the dimming of filtered records are
classes on the same elements and stay through the move. Guides, relationship lines and labels
belong to one perspective, so they are replaced and fade in once the records have nearly arrived.
With `prefers-reduced-motion` nothing travels and nothing fades: the new drawing is simply there.

The server computes only the layout asked for and remembers it against the projection, so the force
simulation runs once per registry, not once per request, and d3 never reaches the client. The
libraries are the ones already in the repository (`d3-hierarchy`, `d3-force`); nothing was added.

Zoom is semantic: labels have a reach (always, mid, near) and keep a readable size as the reader
zooms. A plain wheel scrolls the page; zooming takes Ctrl or ⌘, a pinch, the buttons above the
frame (in, out, reset), or the keyboard while the stage has focus: `+` and `-` zoom, `0` rests the
drawing, the arrow keys pan once zoomed. The buttons sit outside the frame so they never cover a
record.

The stage sends a relationship's type, ends, level and provenance to the browser and keeps its
rationale on the server until a record is opened: the drawing never shows it, and it was the
largest part of the page's data.

## 5a. A first look, then the reader's pace

A first look does not show everything at the same weight. It starts from three derived landmarks
drawn sharp, with their neighbours previewed and the rest faint, and the reader goes deeper (landmarks,
neighbourhood, everything) when ready. A selection centres the same focus tiers on the chosen record.
The research, the rules and the code: [progressive-introduction.md](./progressive-introduction.md).

## 6. What is remembered

The reader's pace is kept per device in `localStorage` (`atlas-pace`), never in the URL
([progressive-introduction.md](./progressive-introduction.md)).

A reader's choice of stage perspective is kept in the `atlas-perspective` cookie, set by the server
when a URL names one, or by the page when that URL was answered by a file. Each perspective is a
file (`RequestState.files` in `#lib/server/http/static-delivery.ts`; Constellation is the page's own file): a link, a shared
address or a remembered perspective opens without a render, and works without JavaScript like the
default stage. It is per device, like the sidebar width, because a drawing suits a screen;
there is no account-level copy (that would need a schema change, which this work does not make).
Following a link with an explicit `perspective` always wins over the cookie.

## 7. Anatomy and the Pattern Explorer

There is one human explorer. Anatomy is both the fifth perspective and where a record opens from
any other; its lower half is the Pattern Explorer's five perspectives, moved from
`/docs/pattern-library/explorer` with their markup intact.

The specimen is arranged as a body with a hierarchy the eye can follow: the record is a heavy
frame carrying its own label (filing, identity, maturity ladder) and its constituents nested
inside; what rests on it lies above, what it stands on below, kin and references beside. A region
with nothing in it is not drawn; one line under the specimen names what the record lacks. The
Explorer's readings are closed until one is chosen (`view=`), because the specimen already shows
the record's structure and an open reading would repeat it.

- `anatomyPage` (`src/lib/server/patterns/atlas/anatomy-view.ts`) arranges what `explorePatterns`
  already returns. It follows no relationship itself.
- Composition is nested, whole inside whole. A record that is part of the whole by more than one
  path keeps **one identity**: it is nested once, at its nearest whole, and every further path is a
  pointer that says so. A constituent other wholes also contain is marked shared and names them.
  `atlas-view.test.ts` holds every record's anatomy to the graph's effective composition.
- Choosing Anatomy with no record selected (`/ontology?perspective=anatomy`) shows the finder and
  the filed list; with a record selected it redirects to that record.
- The way back ("Back to Wheel") returns to the stage perspective the reader came from with the
  record still selected and the finder unchanged.

`/docs/pattern-library/explorer` stays as a permanent redirect (308): with `id` to
`/ontology/<id>` keeping `view`, `cond` and the finder; without, to `/ontology` keeping the finder.
It exists for links already in the world. Everything the repository generates (pattern pages,
agent skills, the catalog's rows, "patterns shown here") prints the canonical address through
`anatomyHref`. The MCP App View (`ui://v10r/pattern-explorer.html`) is untouched: it
talks to the `explore_patterns` tool, not to this route.

## 8. A phone, a keyboard, a screen reader

- The filed list under the stage ("Every record, as filed") holds the same records as links. It is
  the stage's accessible equivalent, and on a phone it replaces the Plate's drawing.
- On a screen taller than the drawing the stage rests at full height, centred on the selected
  record, and pans sideways; a vertical swipe still scrolls the page until the reader zooms in.
- Every record is focusable in registry order, with its title, kind and maturity as its name; the
  selected one carries `aria-current`. Selected, hovered and focused are three distinct states: a
  selected record is filled with the primary token, a hovered one takes a primary outline, and
  keyboard focus draws a solid ring around the mark's reach.

## 8a. What the page says first

The page opens with what the ontology is and how to read it. The registry digest and the derived
counts are in a colophon at the foot of the page: available for inspection, not the introduction.

## 9. Where it lives

| Part | Path |
|---|---|
| Atlas projection, foundation depth | `pattern-library/atlas-projection.ts`, `pattern-graph.ts` |
| Perspective vocabulary, layout shape, addresses (client-safe) | `src/lib/ontology/` |
| Layouts and view models (server) | `src/lib/server/patterns/atlas/` |
| Stage, marks, key, perspective selector, filed list | `src/lib/components/viz/atlas/` |
| Routes | `src/routes/[[locale=locale]]/(public)/ontology/` |
| Browser checks | `tests/browser/ontology-atlas.spec.ts`, `tests/browser/pattern-explorer.spec.ts` |

## 10. Accepted limitations and what is left open

Accepted by ApeDevil for the initial release (2026-12-02); none of them is a defect to fix in
passing:

- Interface copy is English, as the Explorer's was; only the navigation label is translated.
- On Strata and Constellation the selected record's card covers the right edge of the drawing
  until it is closed. Only the Wheel was moved clear of it.
- The remembered perspective is per device (section 6).
- Opening a record is an ordinary page navigation into Anatomy, not a travel on the stage.
- The performance ceilings are unchanged and the headroom is what it was: the heaviest route is
  the Desk showcase, within about 0.6 KB of `route_js_kb`. The Atlas routes sit near the public
  median. Making room is the Desk's own, separate work.

The registry's `pattern-index` record declares what the browser checks establish: `explorer-browser`
(the redirect and the Explorer's readings on a record's anatomy) and `atlas-browser` (the stage
perspectives, selection, filters, keyboard, reduced motion). Both are capability claims; neither
covers an invariant, so neither raises a maturity.

The Atlas is not a record of its own, and no record gained a relationship to it. It was considered
as a second application of **Node graphs** and left out: that record's code is the graph components
in `src/lib/components/viz/graph`, which the Atlas does not use (its layouts are computed on the
server and drawn by its own stage). A relationship there would state something nothing demonstrates.
