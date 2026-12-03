# Ontology Atlas: research checkpoint

Status: **accepted 2026-12-02; superseded as a description of the app by [design.md](./design.md).** ApeDevil accepted the direction and asked for all five concepts as perspectives of one Atlas (Strata, Wheel, Plate, Constellation, Anatomy), so the force-directed concept this report advised against shipping was built after all, with the constraints section 3 of the design names. The counts below are a snapshot of that day; the app derives its own. The
prototypes are throwaway (project files, `ontology-atlas/prototype/`); they read the registry
through the canonical modules (`load.ts`, `graphOf`, `explorePatterns`) at registry digest
`92539222b57eeedf`.

## 1. What is being drawn

Measured from the registry through `PatternGraph`, not assumed:

| Fact | Value | What it means for the picture |
|---|---|---|
| Records | 172 (165 patterns, 4 workflows, 3 principles; 65 deep, 107 light) | Small enough that every record can be an individually focusable element |
| Taxonomy | 7 groups, 29 categories (1 to 25 records each) | A strong, uneven hierarchy that is navigation only |
| Relationships | 137: 77 `builds_on`, 38 `composes` (18 required, 8 conditional, 12 optional), 4 `specializes`, 18 `references` | Sparse: 0.8 edges per record |
| Free-standing records | 54 (31%) are in no relationship | A layout driven by edges alone leaves a third of the ontology as dust |
| Foundation depth | longest adoption path is 6; 100 records at depth 0, then 46, 13, 6, 4, 2, 1 | A real vertical order exists, and it is shallow and bottom-heavy |
| Composition | 14 wholes; the largest has 12 constituents; nesting depth 2; 3 shared constituents; one diamond (`derivation-key` is part of `asset-production-pipeline` directly and through `provenance-record`) | Nesting matters for a few records, not for the whole |
| Inherited relationships | 0 today (the 4 generalizations author no adoption edges) | The encoding must exist, the data will not exercise it yet |
| Maturity | 88 demonstrated, 82 implemented, 2 planned, 0 proven | A two-value signal today; the ladder must still show the empty rung |

Two consequences decided most of what follows. The graph is too sparse and too taxonomically
uneven for a force-directed picture to mean anything. And the two things a reader could confuse,
where a record is filed and what it depends on, must use different visual channels.

## 2. Approaches studied

| Approach | Known from | Strength | Why it does or does not fit this registry |
|---|---|---|---|
| Force-directed node-link | Obsidian graph, Neo4j Bloom, most "knowledge graph" viewers | Familiar, organic | Position carries no meaning; isolated nodes drift; unstable between loads. Kept only as the baseline |
| Hierarchical edge bundling | Holten 2006; D3's dependency wheel | Shows coupling between parts of a hierarchy with little clutter | Fits: taxonomy on the ring, relationships as chords. Weak on direction and on nesting |
| Layered (Sugiyama) DAG | Build graphs, ELK, `d3-dag` | Direction becomes position | Fits adoption order. A pure layering ignores the taxonomy and leaves 100 records in one row |
| Indented/nested containment | Treemaps, circle packing, compound graphs (ELK, Cytoscape compound nodes) | Hierarchy is unmistakable | Enclosure is exactly what composition needs. Spending it on taxonomy at the macro level invites the forbidden confusion |
| Semantic zoom | Maps; Bederson's Pad++; Munzner's "overview first, zoom and filter, details on demand" | Detail appears where attention is | Fits: labels and counts at distance, titles when close, the opened record at the end |
| Matrix views | Adjacency matrices, NodeTrix | No edge crossings | 172×172 with 137 marks is an empty field. Rejected |
| Ontology tools | WebVOWL, Protégé OntoGraf, Gene Ontology browsers | Notation per relation type | The lesson taken: a fixed, learnable notation per relationship type. Their layouts are the force-directed baseline |
| 3D (Threlte is in the stack) | 3D force graphs, "galaxy" views | Spectacle | Occlusion, no reading order, no accessible equivalent, and it pulls the 3D bundle onto a first-class route. Nothing in this data needs a third axis: depth already has one. Rejected for the Atlas |

## 3. Visual identity findings

Read from the running site, `src/app.css` and the style registries:

- The site has **8 palettes × 5 type sets × light/dark**, chosen by "roll a new look". Each palette
  is close to a duotone. A visualization that needs seven distinguishable hues breaks in most of
  them. So meaning is carried by **shape and line style first, colour second**, and every colour
  is one of four existing tokens (`--color-primary`, `--color-accent`, `--color-fg`,
  `--color-muted`).
- The home page's geometry is the **legend frame**: a one-pixel rectangle whose label interrupts the
  border, set in letter-spaced mono capitals. That frame is the natural container for a group, a
  category, and an opened record.
- The mascot is a **skeleton drawn in line**. The vocabulary that follows from it is
  palaeontological and drawn, not glowing: strata, bedrock, a specimen opened on a plate, hatching
  and stipple for ground. It gives the Atlas a character no generic graph viewer has, and it is
  cheap: SVG patterns and strokes.

Notation used in every prototype (borrowed where a convention already exists):

| Meaning | Mark |
|---|---|
| `builds_on` | solid line, primary, arrowhead **at the foundation** |
| `composes` required / conditional / optional | accent line, solid / dashed / dotted, a diamond **on the whole** (filled when required), as in UML composition |
| `specializes` | line in the text colour, hollow triangle at the general record, as in UML generalization |
| `references` | fine dotted line, muted, open arrowhead |
| pattern / principle / workflow | circle / hexagon / square |
| deep card / light row | filled / hollow |
| demonstrated | outer ring (proven will be a double ring; planned is a dashed outline) |
| free-standing | muted |

## 4. Concepts prototyped on the real registry

All five are in one interactive file (`ontology-atlas/prototype/atlas-concepts.html`, also published
as an artifact). A to D are four layouts of the **same** 172 marks and 137 paths: switching
projection moves every record to its new place.

### A · Strata

Taxonomy across (29 category columns under 7 group brackets), foundation depth up. Free-standing
records get their own hatched band under the bedrock. Screens: `strata-dark.png`,
`strata-selected.png`, `strata-light-ocean.png`.

- Both axes mean something, and they mean different things: across is where it is filed, up is
  what it stands on. Taxonomy is position, never enclosure.
- Direction needs no arrowhead: everything a record needs is below it.
- The shape of the ontology is visible at once: a broad base, and the AI column rising to
  `agentic-architecture` alone in stratum VI.
- Every record is present, including the 54 free-standing ones, which read as a deliberate layer.
- Weak: titles only fit for the upper strata at overview distance (the rest appear on hover, focus
  and zoom). Long horizontal relationships between distant columns cross a lot of the plate.

### B · Wheel

Hierarchical edge bundling: records on a ring in taxonomy order, relationships bundled through the
centre. Screens: `wheel-dark.png`, `wheel-selected-light.png`.

- The most immediately beautiful of the four, and the best at one question: which parts of the
  ontology lean on which others.
- Every record is named at overview distance.
- Weak: direction rests on arrowheads alone; depth and nesting are invisible; radial text is slow to
  read; it has no good phone form. Its paths are also the heaviest (37 KB gzip against 6 KB for
  Strata).

### C · Plate

Groups and categories as legend frames, every record a named row inside its category; relationships
stay faint until a record is hovered or selected. Screens: `plate-light.png`,
`plate-selected-dark.png`.

- The clearest index: all 172 titles readable at once, in the site's own geometry.
- It is the natural accessible and phone form: the same structure as a nested list.
- Weak: position says nothing semantic, and it uses enclosure for taxonomy, so composition must
  never also be drawn as enclosure here. Relationships are a tangle until filtered.

### D · Constellation (baseline)

Force-directed with group gravity. Screen: `constellation-dark.png`.

- Confirms the prediction: a knot around the AI hubs, a third of the records as unlabelled dust,
  positions that mean nothing and change with the seed. Not recommended in any role.

### E · Anatomy

One record opened: a legend frame containing its needs, invariants with their verification status
and the maturity ladder, then its constituents **nested inside it** in three bands (required solid,
conditional dashed with its condition, optional dotted). What it stands on is the ground beneath the
frame, what depends on it is above, what it is a kind of and what it references are beside it.
Screens: `anatomy-pipeline-light.png`, `anatomy-agentic-dark.png`.

- Enclosure is used for the one thing that is enclosure: composition. Recursion is literal nesting.
- A shared constituent keeps one identity: it is drawn once, says which other wholes it is part of,
  and a second path to it inside the same whole (the `derivation-key` diamond) is a pointer to the
  first, not a copy.
- It is plain DOM, so it is a real document: headings, lists, links to docs, showcases and code.

### Comparison

| | A Strata | B Wheel | C Plate | D Constellation | E Anatomy |
|---|---|---|---|---|---|
| Role | macro | macro | macro, index | macro | meso + micro |
| Beauty | strong, distinctive | strongest first impression | orderly | generic | strong, typographic |
| Understandable without a legend | high (down = needs) | medium | high for taxonomy, low for relations | low | high |
| Direction preserved | by position | arrowhead only | arrowhead only | arrowhead only | by place (below / above / inside) |
| Composition and nesting | diamond on the whole | diamond on the whole | diamond on the whole | diamond | real nesting |
| Taxonomy vs dependency kept apart | yes (axis vs axis) | yes (ring vs chord) | at risk (enclosure) | no | yes |
| Free-standing records | own band | on the ring | in their frames | dust | n/a |
| All titles visible at overview | no (zoom) | yes, small | yes | no | n/a |
| Phone | pannable, columns scroll | poor | good (becomes a list) | poor | good |
| Growth to ~500 records | good (columns widen, zoom) | labels fail near 300 | good with zoom | poor | unaffected |
| Deterministic, server-renderable | yes | yes | yes | no (simulation) | yes |
| Path data, gzip | 6.1 KB | 37.2 KB | 6.0 KB | 5.6 KB | none |

## 5. Recommendation

**An atlas in the literal sense: one ontology, a small set of projections, one opened specimen.**

1. **Strata is the Atlas's home projection.** It is the only macro view in which position itself is
   semantic, it keeps taxonomy and dependency on separate axes, it gives the free-standing third of
   the registry a dignified place, and its geological character belongs to Velociraptor.
2. **Wheel and Plate are the other two projections of the same stage**, not separate pages. Wheel
   answers "what leans on what across domains"; Plate is the index, the phone default and the basis
   of the accessible list. Switching projection moves each record to its new place, so identity
   survives the change of view. That movement is the Atlas's signature animation and it explains
   something: these are three readings of one set of records.
3. **Anatomy is the opened record** (meso and micro together), reached by selecting a record
   anywhere. On the stage, selection first lights the record's neighbourhood and its full foundation
   chain; opening it replaces the stage with the specimen.
4. **Constellation and 3D are rejected**, for the reasons in sections 2 and 4.

**Technology: server-rendered SVG, positioned by pure layout functions, with `d3-hierarchy`,
`d3-shape` and `d3-zoom`, all already dependencies. No new package.** At 172 records and about
1,350 SVG elements there is nothing for canvas or WebGL to win, and SVG keeps each record a
focusable link styled by the existing tokens. Layout is computed on the server from the canonical
graph, so the Atlas appears in the first paint, works before hydration, and is deterministic (one
registry digest, one picture). Motion is CSS transitions on transforms, off under
`prefers-reduced-motion`. `@xyflow/svelte`, `d3-force`, `d3-dag` and Threlte were considered and
are not needed.

**Interaction direction.** Hover or focus lights a neighbourhood; click pins it and fills the
record card with each relationship's authored `why`; Enter or a second click opens the specimen.
Zoom is semantic: group and band names at distance, category names and hub titles next, every title
when close. Search uses the existing `scorePatterns` ranking and dims everything that does not
match. Filters are the Explorer's (kind, maturity, group) plus relationship type. The URL is the
state, as in the Explorer.

**The Pattern Explorer becomes the Atlas's focused mode.** Its five perspectives (taxonomy,
composition, dependencies, evidence, adoption) are already the specimen's organs and come from the
same `explorerView`. Proposed: `/ontology` is the stage, `/ontology/<id>` is the opened record with
the perspectives as its sections, and `/docs/pattern-library/explorer` redirects there with its
query preserved. The MCP App Explorer view and the generated docs pages are untouched; both keep
reading the same projection.

## 6. Proposed implementation plan

| Step | What | Notes |
|---|---|---|
| 1 | **Graph questions the Atlas needs, asked of the graph.** Add foundation depth (and the free-standing test) to `PatternGraph`, with tests beside the existing ones | The prototype computed depth itself; the product must not, or it is a second walker. `pattern-graph.gate.test.ts` already enforces this |
| 2 | **Atlas projection** in `pattern-library/` (framework-free): records, typed relationships with authored/inherited provenance, depth, taxonomy, maturity. One function, consumed by every layout | The semantic half. No coordinates |
| 3 | **Layouts** in `src/lib/` as pure functions `projection → positions, paths, guides` for Strata, Wheel, Plate, with unit tests (every record placed exactly once, no relationship dropped, direction of every path) | The visual half. Kept apart from step 2 |
| 4 | **Stage component** in `#lib/components/viz/`: SVG, tokens only, keyboard reachable, semantic zoom, projection morph, reduced-motion path | Reuses `SvgGraphContainer`, `svg-markers.ts`, the theme bridge where they fit |
| 5 | **Specimen** at `/ontology/[id]` from `explorerView` and the perspectives, with nested composition and single-identity shared constituents; the Explorer route redirects | No second explorer |
| 6 | **Route and navigation**: `/ontology` after Home in `src/lib/nav/nav.ts`, i18n key, active-route and mobile navigation, sitemap, docs links | A new i18n key needs a dev-server restart |
| 7 | **Accessible and phone form**: the Plate structure as a real nested list with the same links; the stage is `role="img"` with that list as its equivalent | |
| 8 | **Verification**: semantic correspondence gate (stage marks = registry records and relationships, by type, direction and level), isolated records, shared constituents, a browser spec per projection in light and dark, performance ratchets, `bun run validate` and `validate:build` | Wheel paths load only when that projection is asked for |
| 9 | **Later, not in the first release**: an implementation perspective (records to code and showcases, only from declared `code` refs and evidence), relationship filters as saved views, the proven double ring when the first record earns it | |

Open decisions for ApeDevil are in the thread: the visual direction, and whether the Explorer route
redirects into the Atlas.

## 7. References

- D. Holten, "Hierarchical Edge Bundles", IEEE InfoVis 2006.
- B. Shneiderman, "The Eyes Have It", 1996 (overview first, zoom and filter, details on demand).
- T. Munzner, *Visualization Analysis and Design*, 2014 (channels, enclosure vs position).
- Katifori et al., "Ontology Visualization Methods: A Survey", ACM Computing Surveys 2007; Dudáš et al., "Ontology visualization methods and tools: a survey of the state of the art", Knowledge Engineering Review 2018, <https://maxapress.com/data/article/ker/preview/pdf/S0269888918000073.pdf>.
- Lohmann et al., "Visualizing ontologies with VOWL", Semantic Web Journal 2016, <https://www.semantic-web-journal.net/system/files/swj755.pdf>.
- Library comparisons consulted: <https://github.com/cytoscape/js-graph-lib-comparison/blob/master/README.md>, <https://cosmograph.app/docs-lib/comparison/>, <https://v4.sigmajs.org/>.
