# Page, worker or graphics path?

#520 found that an unfold of the product browser is held up by the page's own thread. This asks where that work
belongs (#523, extending [compute-location](../compute-location/README.md)): the same solids, the same 34 moments
and the same light, with the work placed in ten ways beside the drawing the product ships. No product code was changed.
The shipped SVG is the one of #522, which moves a travelling glyph as one group and keeps the paths of solids that did not change.

**Answer.** Moving the whole drawing into a worker frees the page: its thread is busy for 34 of the 560 ms of an
unfold on low-phone, instead of 542 for the shipped SVG. It does not make the motion itself clearly smoother than a page
that lets the vertex shader do the geometry, and it shows the first picture later. Sending finished vertices or paths back
to the page leaves the page about as busy as the shipped SVG and adds delay. Not doing work twice (#522) nearly
doubled the pictures of the shipped SVG on low-phone, from 11 to 20 of 34, without a worker, a shader or a download. At full
size `gl-gpu-faces` and `gl-worker` show 24 there.

**Decision.** Keep the shipped SVG and WebGL drawings. Nothing here was measured on a GPU or a phone, and the winner on
phones depends on what filling pixels costs there. If a real phone (#525) misses frames, try in this order:

1. `gl-gpu-faces`: one thread, no extra download, the smallest delay from question to picture.
2. `gl-worker`, only where the page has other work to do during the motion, such as scrolling or typing.

Do not build `gl-worker-vertices` or `svg-worker-paths`.

## When the simpler approach wins

- **On a desktop.** The shipped SVG shows all 34 pictures, 5 ms after each is asked for. No worker can add to that.
- **When the drawing can keep what it already has.** That is what the shipped SVG does since #522, on the page's own thread.
- **For one picture**, such as at rest or with reduced motion. A worker brings 12.9 KB more (gzip) and its first picture comes
  about 20 to 70 ms later on the phones than from the same drawing on the page.
- **When a reader turns back half way.** The page has nothing to cancel. A worker needs no cancellation either,
  as long as it keeps only the newest question. Ending and restarting it costs 213 to 260 ms on the phones.
- **When the page is otherwise idle.** What a worker buys is a free page, not more pictures.

## The placements

| Name | Who works out the picture | Who draws it |
|---|---|---|
| `svg`, `webgl` | page | the library's `GlyphSvg`, given the stage glyph by glyph as the product does, and `GlyphCanvas` (three.js) |
| `svg-one-pose` | page | the same `GlyphSvg`, given the whole stage as one pose, as before #522 |
| `svg-worker-paths` | worker, sends path data | page, as SVG elements |
| `gl-page` | page | page, plain WebGL 2 |
| `gl-gpu-faces` | page states the pose, the vertex shader makes faces, light and colour | page, plain WebGL 2 |
| `gl-worker-vertices` | worker, hands its vertices over | page, plain WebGL 2 |
| `gl-worker` | worker | worker, WebGL 2 on an `OffscreenCanvas` |
| `canvas-page`, `canvas-worker` | page or worker | the same thread, on a 2D canvas |
| `nothing` | nobody | nobody: what the page of the trial costs by itself |

```bash
P="node --experimental-strip-types scripts/perf/spatial-placement-probe.ts"
$P --only motion,first,transfer,change --profiles low-phone --runs 8
$P --only motion,first,transfer,change --profiles desktop --runs 5
$P --only memory,pictures
bunx vitest run scripts/perf/spatial-placement
```

It builds and serves its own page. `--write` keeps the rows in [results.json](./results.json), `CHROMIUM_PATH` names another
browser. The whole matrix takes about 80 minutes; run nothing else beside it.

**On a machine with a graphics processor** add `--gpu`. The probe then refuses to run if WebGL is drawn by software, and
its rows go under `gpu`, never beside these. That part of `results.json` does not exist yet.

## Software rendering

Everything below: revision 43c422e, 2026-12-25, one four-core Linux machine, headless Chromium 159, WebGL by SwiftShader.
Eight runs on phones, five on desktop; medians, with the range of the runs in brackets. Profiles are those of #413
(mid-phone slowed 4 times, low-phone 6 times).

*Page busy* is the main thread's work during one 560 ms unfold. *Pictures* counts those handed over, of 34.
*Delay* is from asking for a picture to handing it over. *One pixel* shrinks the canvas so that software has next to nothing to fill: a
lower bound for what a fast GPU would leave, **not a forecast**.

### Low-phone

| Placement | Page busy, ms | Pictures | Delay p50 / p95, ms |
|---|--:|--:|--:|
| nothing | 40 (29–52) | 34 | – |
| `svg`, as shipped | 542 (516–558) | 19.8 (18.3–20.7) | 17 / 53 |
| `svg-one-pose` | 590 (573–608) | 11.2 (10.5–11.8) | 48 / 86 |
| `svg-worker-paths` | 620 (594–625) | 14.3 (13.3–15.3) | 62 / 108 |
| `webgl`, as shipped | 497 (468–501) | 18.2 (17–19.2) | 26 / 35 |
| `gl-page` | 439 (425–456) | 23.3 (20.5–24.5) | 18 / 25 |
| `gl-gpu-faces` | 438 (419–449) | 24.3 (20.8–28.7) | 16 / 23 |
| `gl-worker-vertices` | 465 (389–496) | 33.7 (33.2–34) | 28 / 35 |
| `gl-worker` | **34 (29–41)** | 23.8 (21–25.7) | 17 / 25 |
| `canvas-page` | 504 (497–512) | 16.3 (13.8–18.3) | 29 / 47 |
| `canvas-worker` | **34 (22–40)** | 23.8 (22–27.2) | 16 / 23 |
| `gl-page`, one pixel | 370 (317–396) | 33.0 (31.7–34) | 10 / 16 |
| `gl-gpu-faces`, one pixel | 288 (269–316) | 34 (33.7–34) | **7 / 11** |
| `gl-worker-vertices`, one pixel | 141 (126–164) | 33.8 (33.3–34) | 20 / 23 |
| `gl-worker`, one pixel | **33 (27–44)** | 33.3 (33.2–33.7) | 11 / 15 |

- **The worker does not make the work go away.** It spends about 8 ms on each picture of `gl-worker`. The page is free because
  the work is elsewhere, and only as long as a core is.
- **The vertex shader** saves about a fifth of the page's time at one pixel (370 → 288) and nothing clear at full
  size. Its shader runs on the processor here, so this says little about a GPU.
- **Vertices from a worker** give the most pictures at full size, because two threads work on two pictures at once. The
  price is 10 ms more delay than `gl-page` and a page as busy as before. With cheap pixels the pictures are level and
  the delay is twice as long.
- **Paths from a worker** do not help: the document's own work, not the path data, is what keeps the page busy. They do worse
  than the shipped SVG, which leaves most of the document alone.
- **The shipped SVG has long waits left.** Its middle delay is level with the WebGL placements, its p95 is about twice theirs.

### Mid-phone and desktop

| Placement | mid-phone: busy | Pictures | Delay p50 | desktop: busy | Pictures | Delay p50 |
|---|--:|--:|--:|--:|--:|--:|
| `svg`, as shipped | 500 | 25.3 | 15 | 179 | **34** | **5.2** |
| `svg-one-pose` | 582 | 16.3 | 31 | 278 | 34 | 7.0 |
| `svg-worker-paths` | 597 | 19.7 | 42 | 246 | 34 | 20 |
| `webgl`, as shipped | 472 | 20.0 | 23 | 542 | 16.3 | 32 |
| `gl-page` | 428 | 23.8 | 17 | 505 | 16.7 | 29 |
| `gl-gpu-faces` | 439 | 29.2 | 15 | 502 | 16.8 | 28 |
| `gl-worker-vertices` | 430 | 34 | 28 | 598 | 21.3 | 41 |
| `gl-worker` | 25 | 26.5 | 15 | 16 | 14.0 | 32 |
| `canvas-page` | 447 | 21.8 | 19 | 302 | 34 | 8.5 |
| `canvas-worker` | 26 | 32.5 | 12 | 24 | 34 | 8.6 |
| `gl-page`, one pixel | 289 | 34 | 7.3 | 117 | 34 | 3.2 |
| `gl-gpu-faces`, one pixel | 228 | 34 | 6.0 | 110 | 34 | 2.9 |
| `gl-worker`, one pixel | 27 | 34 | 7.9 | 21 | 34 | 3.5 |

On the desktop every full-size WebGL row is held up by software filling 1100 pixels of width, wherever it runs.

### Warmup

Milliseconds to the first picture on an empty page, and to the first picture of a second drawing on the same page.

| Placement | low-phone | again | mid-phone | again | desktop | again |
|---|--:|--:|--:|--:|--:|--:|
| `svg` | 138 (130–267) | 109 | 92 | 71 | 23 | 16 |
| `svg-one-pose` | 174 (151–279) | 136 | 109 | 71 | 28 | 11 |
| `webgl` | 434 (401–514) | 66 | 339 | 47 | 152 | 10 |
| `gl-page` | 185 (177–208) | 51 | 149 | 33 | 91 | 10 |
| `gl-gpu-faces` | 195 (173–212) | 37 | 161 | 28 | 111 | 6 |
| `gl-worker-vertices` | 237 (214–273) | 72 | 193 | 53 | 107 | 16 |
| `gl-worker` | 253 (246–320) | 69 | 199 | 46 | 97 | 12 |
| `canvas-page` | 80 (70–114) | 58 | 60 | 32 | 16 | 8 |
| `canvas-worker` | 113 (91–121) | 54 | 81 | 31 | 26 | 8 |

Files come from the same machine, so no download is in these numbers. The worker's 12.9 KB (gzip) exist because the stage's
layout cannot be posted to it: `emerges.continues` is a function (`DataCloneError`). It carries the kernel and the glyph
definitions itself and is told only the moment.

### Transfer

Page time to send one picture's data to a worker and take it back.

| What crosses | Size | low-phone, ms | mid-phone, ms | desktop, ms |
|---|--:|--:|--:|--:|
| the moment | 8 B | 0.22 | 0.14 | 0.03 |
| the pose, as objects | 56 KB as JSON | 2.8 | 2.2 | 0.68 |
| SVG path data | 116 KB | 3.9 | 2.9 | 0.79 |
| vertices, copied | 301 KB | 1.4 | 1.1 | 0.37 |
| vertices, transferred | 301 KB | 0.38 | 0.27 | 0.06 |

The form matters more than the size: byte for byte, objects cost about ten times as much as one copied buffer. Handing vertices over is
nearly free, so transfer is not why `gl-worker-vertices` loses.

### Changing direction half way

Milliseconds until the first picture of the new direction (one pixel for WebGL), and old pictures shown after the turn.

| Placement and rule | low-phone p50 / p95 | mid-phone | desktop | Old pictures |
|---|--:|--:|--:|--:|
| `svg` | 25 / 47 | 18 | 3.5 | 0 |
| `svg-one-pose` | 32 / 63 | 23 | 4.5 | 0 |
| `gl-page` | 8.8 / 12 | 6.5 | 2.8 | 0 |
| `gl-gpu-faces` | 7.4 / 12 | 5.3 | 2.5 | 0 |
| `gl-worker`, only the newest question waits | 8.4 / 12 | 6.6 | 2.8 | 0 |
| `gl-worker`, every question is answered | 8.4 / 11 | 6.3 | 2.8 | 0 |
| `gl-worker`, ended and started again | **260 / 311** | 213 | 108 | 0 |
| `gl-worker-vertices`, only the newest | 20 / 22 | 19 | 18 | 1 |
| `gl-worker-vertices`, ended and started again | 106 / 137 | 86 | 35 | 1 |
| `svg-worker-paths`, only the newest | 43 / 71 | 37 | 19 | 1 |

One picture takes less than a frame here, so questions never pile up and the first two rules are level. Restarting is so
dear for `gl-worker` because a canvas can be handed to a worker only once: a new worker needs a new canvas, a new context
and new shaders.

### Memory

KB on low-phone after five unfolds at full size, above the empty page; three runs, which agree within 3 % while open, except `webgl` (18,235–19,821).

| Placement | Page | Worker | Vertex buffers | Left after closing |
|---|--:|--:|--:|--:|
| `svg` | 1,669 | – | – | 796 |
| `svg-one-pose` | 1,638 | – | – | 752 |
| `svg-worker-paths` | 1,237 | 1,035 | – | 421 |
| `webgl` | 19,814 | – | not counted | 1,193 |
| `gl-page` | 15,302 | – | 536 | 536 |
| `gl-gpu-faces` | 15,072 | – | 221 | 611 |
| `gl-worker-vertices` | 15,000 | 976 | 536 | 264 |
| `gl-worker` | 102 | 1,670 | 536 | 123 |
| `canvas-page` | 2,018 | – | – | 450 |
| `canvas-worker` | 104 | 1,039 | – | 122 |

**Do not read a saving of 15 MB into this.** The browser counts the pixels of a canvas on the page and leaves out those of
a canvas handed to a worker, which exist all the same. What can be compared: a worker costs 1.0 to 1.7 MB of its
own, and the vertex shader needs 41 % of the vertex bytes. What is left after closing is mostly loaded code; it was read
once per run, not over many cycles, so it proves no leak and excludes none.

## Is it the same picture?

Twenty-four moments, light and dark, at full size, on all three profiles.

| Compared | Pixels off by more than 32 of 255 |
|---|---|
| vertices made in the worker against those made on the page | none: the same bytes at 35 moments, the same pixels |
| `gl-worker` against `gl-page` | 0; largest difference 27 |
| `gl-gpu-faces` against `gl-page` | at most 8 of 2.7 million drawn |
| `canvas-worker` against `canvas-page`, `svg-worker-paths` against `svg-one-pose` | none, no pixel differs |
| `webgl` against `gl-page` | at most 0.4 % of drawn pixels, all but 4 of them on edges |
| `svg` against `svg-one-pose` | at most 0.2 % of drawn pixels, all but 31 of 6.0 million on edges |
| `svg-one-pose` against `canvas-page` | at most 4.3 % on the phones, nearly all on edges; off edges at most 5,694 of 6.0 million |

The geometry is identical everywhere; edges are smoothed differently by each way of drawing.

## Limits

- **No GPU and no phone.** Profiles are simulated and pixels are filled by the processor. These are lab numbers, not field data.
- **The slowdown is uneven.** The browser slows only the page: a fixed loop takes 68 ms there and 11 ms in a worker. The trial's
  worker therefore stretches its own drawing work by the same factor. Loading and starting the worker is not stretched, so warmup
  on a real phone will be worse for workers than shown, and pixels are unslowed for everyone.
- **Handed over is not on screen.** The browser may show a picture later than the moment measured, and for a worker the
  trial waits for the software to finish filling before it counts.
- **Only the shipped SVG keeps what did not change.** Every other placement works out the whole picture each time. The same idea
  could cheapen them too; that was not built, so the gap between them and the SVG is not the last word.
- **Four free cores.** A phone that is busy or hot has fewer to give to a worker.
- The trial's own drawings have no hit targets, text alternative, server rendering or theme change. Adding them costs page time
  again, for a worker most of all: picking needs the pose on the page.
- The stage grows during the unfold. A canvas drawn by a worker can be one frame behind the size of its frame on the page.
- One scene, one browser, one machine.
