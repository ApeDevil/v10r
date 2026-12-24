# Ontology Atlas: progressive introduction

Status: built 2026-12-08 on ApeDevil's choice ("guided reveal with the filters tucked away").
Code: `src/lib/ontology/atlas-pace.ts`, `atlasLandmarks` in
`src/lib/server/patterns/atlas/atlas-view.ts`, the stage's focus tiers in
`src/lib/components/viz/atlas/AtlasStage.svelte`, the pace control on the `/ontology` page.

## 1. The problem

On arrival the stage showed about 180 records, about 140 relationships, the band names, five perspective tabs, a
search, four filter rows, a key and a hint, all with the same weight. Each drawing was right, but
the page gave the eye no first place to land, and a reader could not go deeper at their own pace.

## 2. What the research says

| Finding | Source | Consequence |
|---|---|---|
| Working memory holds about 3 to 5 chunks, not 7 | Cowan 2001, *The magical number 4 in short-term memory* (Behavioral and Brain Sciences 24) | A first look emphasises 3 records; the fourth slot is the reader's own question |
| A highlight stands out only while the highlighted set is tiny; with more distinct items, search becomes slow and serial | Haroz & Whitney 2012, *How capacity limits of attention influence information visualization effectiveness* (IEEE InfoVis); Healey & Enns 2012, *Attention and visual memory in visualization and computer graphics* (IEEE TVCG) | 2 or 3 sharp records on a clearly quieter field; never many highlights at once |
| Show the few important things first and offer more on request. Designs with more than two levels of disclosure tend to have low usability | Nielsen, *Progressive disclosure* (NN/g) | Three paces only: landmarks, neighbourhood, everything |
| Choice overload is conditional: it is strongest when the chooser has no preference yet and the task is complex | Chernev, Böckenholt & Goodman 2015, meta-analysis (Journal of Consumer Psychology); Scheibehenne, Greifeneder & Todd 2010 (Journal of Consumer Research) | Guide the first-time reader; let the returning expert reach everything in one click |
| Degree of interest is a priori importance minus distance from the focus: the focus sharp, the near context dim, the far context faint | Furnas 1986, *Generalized fisheye views* (CHI) | Focus tiers by graph distance: sharp, previewed, faint |
| Large graphs: search, show context, expand on demand | van Ham & Perer 2009 (IEEE TVCG) | Start from a few points of interest, not the whole graph; expanding is the reader's move |
| Overview first, zoom and filter, then details on demand | Shneiderman 1996, *The eyes have it* | The faint rest stays visible as the overview; nothing is hidden |
| Martini glass: a short guided opening, then free exploration | Segel & Heer 2010, *Narrative visualization* (IEEE TVCG) | One guided first look, then no forced tour |

There is no universal right number. What all of these support is **about three sharp items on a
quiet field**, with a way past them that is always one click away.

## 3. Design as built

**Landmarks.** Derived, never hand-picked (`atlasLandmarks`): the best-connected record (all
relationship types, either direction) of each of the three best-connected groups. On the registry of
2026-12-08 they are Cost-Efficient Design, Rate limiting and Performance budget and ratchet. They are
the same records in every perspective, so the eye keeps its anchors when the stage travels. While the
pace leads, they carry a halo and a larger name.

**Focus tiers** (`focusTiers`). This is a degree of interest by graph distance over the relationships
drawn, counted in either direction:

| Tier | Which records | Drawn |
|---|---|---|
| sharp | the focus, and past the first pace its neighbours | full ink; named within the label's reach |
| previewed | one step further out | about half ink, named on hover or focus |
| faint | the rest | about a tenth of the ink (more on the Wheel and the Plate, which name every record): the overview |

A relationship takes the fainter tier of its two ends. Hovering or focusing any record still lights
its neighbourhood above the tiers.

**The pace** (`AtlasPace`) has three states, chosen with a three-button control above the stage. The
line next to it says how many records are in focus.

- `landmarks`: the 3 landmarks are sharp and their neighbours are previewed.
- `neighbourhood`: the neighbours become sharp and the next ring is previewed.
- `everything`: no tiers; the Atlas as it was before this change.

**A selection or a search is a focus of its own.** With a record selected, it, its neighbours and its
foundation chain are sharp, and two steps out is previewed. This replaces the earlier flat dimming of
the lit neighbourhood. With a search or filter the matches stand out as before. In both cases the
pace control steps aside.

**Fewer controls at once.** The filters (kind, maturity, group, relationships drawn) are folded under
**Refine**, which opens by itself when one of them is in use. The key and the hint are folded under
**Key and controls**. Both use native `<details>` and need no JavaScript.

**The tour** (`atlasTour` in `src/lib/ontology/atlas-tour.ts`). "New here? Start with the 1-minute
tour", on this page and on Home, walks a newcomer through five stops: the whole map, the three
landmarks, and the reader's turn. The stage moves to each landmark and lights its connections. The
landmarks stay derived: one that nobody has written words for is introduced by its connections.
On a phone the drawing comes before the controls that change it.

## 4. Constraints

- The tour is the address's fragment (`/ontology#tour`), so any page can link it, Back leaves it, and
  choosing a record or searching ends it. A fragment never reaches a server or a crawler, so the tour
  is answered by the page's file. Its card and words load only when a reader starts it.
- The pace is never in the URL, so `/ontology` stays one file and gains no crawlable or rendered
  address. It is kept per device in `localStorage` (`atlas-pace`), so a returning reader continues
  where they left off. The file shows the landmarks pace.
- Without JavaScript the pace cannot change, so a `<noscript>` style draws everything and hides the
  control.
- The tiers are a breadth-first search over relationships the stage already holds, inside the
  route's own chunk. No dependency was added and nothing joins the root bundle.
- Records are never removed. Every record stays a link in tab order, and the notation (line style,
  shape, ring) is unchanged.
