# Adaptive geometry under a fixed tolerance

Can a glyph scene be drawn with less geometry without anyone seeing it? The trial (#521) draws the scenes of
[spatial-frame.md](../spatial-frame.md) twice: with the product's 16-sided cylinders, and with only as many
sides as each cylinder's size in the picture needs. Boxes and prisms are already minimal, so cylinders are
the only thing there is to adapt. The product's code is only read, never changed.

```bash
node --experimental-strip-types scripts/perf/adaptive-geometry/picture-report.ts --views low-phone
node --experimental-strip-types scripts/perf/adaptive-geometry-probe.ts --views low-phone --scenes unfold --backends svg
```

The report is exact and repeats on any machine. The probe builds its own page around the product's
`GlyphSvg` and `GlyphCanvas`. `--views`, `--scenes`, `--backends` and `--arms` cut it into slices; the whole
matrix takes about 25 minutes. Its numbers are in [results.json](./results.json).

## The rule

**No outline may move more than 0.5 CSS pixels**, fixed before anything was measured. A regular polygon with
*n* corners on a circle of radius *r* lies at most *r* · (1 − cos(π / *n*)) inside it, so the rule picks the
first of 4, 6, 8, 12 and 16 sides that stays under the limit. It never drops a solid, never draws more than
the product does, and never uses more sides than 16.

| Arm | What it draws |
|---|---|
| `full` | the product's pose |
| `full-as-prisms` | 16 sides through the trial's code: the control for what the trial itself costs |
| `eight-sides` | eight sides everywhere, whatever the size |
| `adaptive` | the rule, asked anew each frame |
| `adaptive-held` | the rule, but a cylinder never loses sides during one motion |

## Result: the picture (exact)

Every cylinder in every frame, straight on and turned as far as a reader can drag (0.5 rad); picks through the
product's `featureAt` on a 7-pixel grid.

| Unfold | desktop, 1100 px | mid-phone, 380 px | low-phone, 328 px |
|---|--:|--:|--:|
| Triangles a frame, full → held | 3647 → 2885 | 3647 → 2604 | 3647 → 2604 |
| SVG paths a frame, full → held | 578 → 502 | 578 → 484 | 578 → 484 |
| Vertex bytes a frame, full → held | 306 → 242 KB | 306 → 219 KB | 306 → 219 KB |
| Furthest an outline moves, adaptive | 0.50 px | 0.50 px | 0.50 px |
| Furthest an outline moves, eight sides | **2.94 px** | **1.56 px** | **1.35 px** |
| Picks that differ, adaptive | 2 of 57,148 | 2 of 16,200 | 6 of 12,220 |
| Side changes in one unfold, adaptive → held | 69 → 8 | 50 → 0 | 52 → 0 |

- **Selection.** Each differing pick lies within 0.31 px of a cylinder's outline. The middle of every cylinder
  picks the same feature. The thinnest pipes do lose up to a third of their area as four-sided bars, so their
  own target is smaller by less than half a pixel on each side.
- **Meaning and accessibility.** The same features are drawn at every moment tested. The label belongs to the
  component and does not depend on the geometry.
- **Fallback.** The rule rewrites the pose before either backend sees it, so SVG and WebGL get the same solids.
- **Pixels.** In the unfold, 1.1 to 1.8 % of the drawn SVG pixels and 0.5 to 1.2 % of the WebGL ones change by
  more than 16 of 255. Most follow outlines, but shading changes too: fewer sides mean fewer, wider bands of
  light. **The tolerance limits outlines, not shading.** `full-as-prisms` changes no pixel.
- **Narrative.** Two cylinders in some chapters and none in the others: 264 → 246 triangles, 59 → 56 paths.

The product's own 16 sides are up to 0.83 px from a true circle at the desktop size, more than the tolerance.
The trial compares with the product, so it leaves that as it is.

## Result: cost (simulated)

The profiles are those of [spatial-frame.md](../spatial-frame.md): one Linux machine, a slowed main thread and
WebGL on a software rasteriser. **No real phone and no GPU was measured.** Main-thread milliseconds per frame,
in brackets the range of the runs' medians.

**SVG unfold, eight runs an arm, arms in alternating order**

| Profile | | full | full-as-prisms | adaptive-held |
|---|---|--:|--:|--:|
| mid-phone | median | 34.6 (32.0–42.7) | 34.8 (32.6–40.4) | 30.3 (28.2–33.1) |
| | 95th percentile | 53.6 | 54.3 | 46.2 |
| | over 16.7 ms | 98 % | 99 % | 97 % |
| low-phone | median | 54.0 (49.3–62.7) | 53.3 (48.9–59.3) | 47.6 (43.1–55.3) |
| | 95th percentile | 85.7 | 85.3 | 76.6 |
| | over 16.7 ms | 100 % | 100 % | 100 % |

This is a second measurement. The first, with three runs an arm, contradicted itself: 57 → 44 ms on low-phone
but 35 → 45 on mid-phone. Three runs are too few here; both sets are in `results.json`.

- **WebGL, software:** no clear change. Low-phone 38.4 → 35.7 ms, mid-phone 36.4 → 35.8, desktop 34.3 → 32.8,
  three runs each.
- **Desktop SVG and the narrative:** no clear change on any profile.
- **Reduced motion**, where one still picture replaces the other: SVG medians 27.7 → 24.8 on mid-phone and
  45.2 → 42.1 on low-phone, with wide overlap between runs.
- **Memory**, low-phone unfold at rest: SVG live heap 3.70 → 3.51 MB and DOM nodes 415 → 300. WebGL heap is
  level. After five more passes nodes are unchanged on every arm, and heap grew by 0.1 MB (SVG) and 0.3 MB
  (WebGL) on all arms alike.
- **Allocations**: no saving. The control allocates a third more than the product, because a prism's sides are
  computed each frame while a cylinder's are kept in a table; fewer sides only win that back.

## Decision

**Keep the product's geometry.** The rule holds its tolerance and saves about 12 % of an SVG unfold's median
frame on the simulated phones, but nearly every frame still misses 16.7 ms and the other scenes gain nothing
that can be told from noise. In return the glyph kernel would have to know its size on screen, which the
server does not know when it draws the first picture.

If #522 finds that the number of SVG paths is what limits the frame, `adaptive-held` is the variant to take: it
does not switch sides during an unfold on the phone sizes. It should read ready-made side tables for 4, 6, 8 and
12 sides, as the product does for 16, instead of making prisms. Eight sides everywhere saves about as much and
is ruled out: a fan becomes a visible octagon.

## Not covered

- Page zoom and pinch: the tolerance is in CSS pixels, and a magnified picture magnifies the error. Half a CSS
  pixel is already more than one device pixel on both phone profiles.
- Ambient motion and the explainers' larger drawings.
- The picture widths are the fixture's own, chosen to match the profiles, not read from the live page.
- What a person notices. The tolerance is a number, not a study.
