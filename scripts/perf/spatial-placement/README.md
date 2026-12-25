# Page, worker or graphics path?

#520 found that an unfold of the product browser is held up by the page's own thread. This asks where that work
belongs (#523, extending [compute-location](../compute-location/README.md)): the same solids, the same 34 moments
and the same light, with the work placed in ten ways. No product code was changed.

**Answer.** Moving the whole drawing into a worker frees the page: its thread is busy for 35 of the 560 ms of an
unfold on low-phone, instead of 595 for the shipped SVG. It does not make the motion itself clearly
smoother than a page that lets the vertex shader do the geometry, and it shows the first picture later. Sending finished
vertices or paths back to the page leaves the page as busy as before and adds delay.

**Decision.** Keep the shipped SVG and WebGL drawings. Nothing here was measured on a GPU or a phone, and the winner on
phones depends on what filling pixels costs there. If a real phone (#525) misses frames, try in this order:

1. `gl-gpu-faces`: one thread, no extra download, the smallest delay from question to picture.
2. `gl-worker`, only where the page has other work to do during the motion, such as scrolling or typing.

Do not build `gl-worker-vertices` or `svg-worker-paths`.

## When the simpler approach wins

- **On a desktop.** The shipped SVG shows all 34 pictures, 6 ms after each is asked for. No worker can add to that.
- **For one picture**, such as at rest or with reduced motion. A worker brings 13.0 KB more (gzip) and its first picture comes
  about 30 to 60 ms later on the phones than from the same drawing on the page.
- **When a reader turns back half way.** The page has nothing to cancel. A worker needs no cancellation either,
  as long as it keeps only the newest question. Ending and restarting it costs 195 to 277 ms on the phones.
- **When the page is otherwise idle.** What a worker buys is a free page, not more pictures.

## The placements

| Name | Who works out the picture | Who draws it |
|---|---|---|
| `svg`, `webgl` | page | the library's `GlyphSvg` and `GlyphCanvas` (three.js) |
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
browser. The whole matrix takes about 70 minutes; run nothing else beside it.

**On a machine with a graphics processor** add `--gpu`. The probe then refuses to run if WebGL is drawn by software, and
its rows go under `gpu`, never beside these. That part of `results.json` does not exist yet.

## Software rendering

Everything below: revision 442de79, 2026-12-25, one four-core Linux machine, headless Chromium 159, WebGL by SwiftShader.
Eight runs on phones, five on desktop; medians, with the range of the runs in brackets. Profiles are those of #413
(mid-phone slowed 4 times, low-phone 6 times).

*Page busy* is the main thread's work during one 560 ms unfold. *Pictures* counts those handed over, of 34.
*Delay* is from asking for a picture to handing it over. *One pixel* shrinks the canvas so that software has next to nothing to fill: a
lower bound for what a fast GPU would leave, **not a forecast**.

### Low-phone

| Placement | Page busy, ms | Pictures | Delay p50 / p95, ms |
|---|--:|--:|--:|
| nothing | 56 (35–64) | 34 | – |
| `svg`, as shipped | 595 (568–611) | 10.7 (7.2–12) | 51 / 101 |
| `svg-worker-paths` | 616 (602–626) | 14.8 (11.7–16) | 61 / 97 |
| `webgl`, as shipped | 499 (479–514) | 17.3 (15.5–19.7) | 27 / 37 |
| `gl-page` | 454 (435–468) | 20.8 (19.2–25.2) | 20 / 28 |
| `gl-gpu-faces` | 437 (409–445) | 22.0 (20.2–27.8) | 17 / 24 |
| `gl-worker-vertices` | 476 (413–536) | 33.7 (33–34) | 29 / 36 |
| `gl-worker` | **35 (26–40)** | 22.0 (21.3–24.2) | 19 / 26 |
| `canvas-page` | 505 (495–518) | 16.5 (14.7–17.5) | 29 / 47 |
| `canvas-worker` | **39 (31–41)** | 21.2 (19.8–23.8) | 18 / 25 |
| `gl-page`, one pixel | 393 (322–406) | 32.0 (30.3–34) | 10 / 17 |
| `gl-gpu-faces`, one pixel | 312 (277–365) | 34 (33.5–34) | **8 / 12** |
| `gl-worker-vertices`, one pixel | 147 (135–165) | 33.8 (33.5–34) | 20 / 23 |
| `gl-worker`, one pixel | **35 (31–47)** | 33.0 (32.7–33.8) | 12 / 16 |

- **The worker does not make the work go away.** It spends about 9 ms on each picture of `gl-worker`. The page is free because
  the work is elsewhere, and only as long as a core is.
- **The vertex shader** saves about a fifth of the page's time at one pixel (393 → 312, ranges overlap) and nothing clear at full
  size. Its shader runs on the processor here, so this says little about a GPU.
- **Vertices from a worker** give the most pictures at full size, because two threads work on two pictures at once. The
  price is 9 ms more delay than `gl-page` and a page as busy as before. With cheap pixels the pictures are level and
  the delay is twice as long.
- **Paths from a worker** do not help: the document's own work, not the path data, is what keeps the page busy.

### Mid-phone and desktop

| Placement | mid-phone: busy | Pictures | Delay p50 | desktop: busy | Pictures | Delay p50 |
|---|--:|--:|--:|--:|--:|--:|
| `svg`, as shipped | 577 | 17.8 | 30 | 237 | **34** | **6.3** |
| `svg-worker-paths` | 608 | 20.5 | 41 | 203 | 34 | 20 |
| `webgl`, as shipped | 479 | 19.3 | 23 | 542 | 17.5 | 28 |
| `gl-page` | 437 | 23.0 | 17 | 492 | 17.8 | 26 |
| `gl-gpu-faces` | 418 | 25.8 | 15 | 495 | 17.8 | 27 |
| `gl-worker-vertices` | 448 | 34 | 28 | 603 | 22.2 | 39 |
| `gl-worker` | 28 | 28.2 | 14 | 16 | 14.3 | 31 |
| `canvas-page` | 451 | 22.3 | 19 | 294 | 34 | 8.4 |
| `canvas-worker` | 29 | 32.5 | 12 | 25 | 34 | 8.5 |
| `gl-page`, one pixel | 303 | 34 | 7.6 | 104 | 34 | 2.9 |
| `gl-gpu-faces`, one pixel | 232 | 34 | 6.0 | 104 | 34 | 2.8 |
| `gl-worker`, one pixel | 28 | 34 | 8.1 | 23 | 34 | 3.5 |

On the desktop every full-size WebGL row is held up by software filling 1100 pixels of width, wherever it runs.

### Warmup

Milliseconds to the first picture on an empty page, and to the first picture of a second drawing on the same page.

| Placement | low-phone | again | mid-phone | again | desktop | again |
|---|--:|--:|--:|--:|--:|--:|
| `svg` | 223 (178–281) | 153 | 135 | 94 | 28 | 19 |
| `webgl` | 503 (423–578) | 90 | 357 | 38 | 159 | 11 |
| `gl-page` | 248 (178–258) | 68 | 161 | 33 | 106 | 10 |
| `gl-gpu-faces` | 252 (184–271) | 65 | 188 | 27 | 107 | 5 |
| `gl-worker-vertices` | 291 (249–314) | 90 | 209 | 58 | 106 | 16 |
| `gl-worker` | 307 (278–334) | 84 | 210 | 52 | 102 | 11 |
| `canvas-page` | 96 (71–115) | 82 | 56 | 39 | 22 | 9 |
| `canvas-worker` | 136 (113–143) | 68 | 87 | 46 | 27 | 10 |

Files come from the same machine, so no download is in these numbers. The worker's 13.0 KB (gzip) exist because the stage's
layout cannot be posted to it: `emerges.continues` is a function (`DataCloneError`). It carries the kernel and the glyph
definitions itself and is told only the moment.

### Transfer

Page time to send one picture's data to a worker and take it back.

| What crosses | Size | low-phone, ms | mid-phone, ms | desktop, ms |
|---|--:|--:|--:|--:|
| the moment | 8 B | 0.22 | 0.18 | 0.03 |
| the pose, as objects | 56 KB as JSON | 3.6 | 2.3 | 0.68 |
| SVG path data | 116 KB | 4.9 | 3.0 | 0.86 |
| vertices, copied | 301 KB | 1.9 | 1.3 | 0.38 |
| vertices, transferred | 301 KB | 0.40 | 0.26 | 0.05 |

The form matters more than the size: byte for byte, objects cost about ten times as much as one copied buffer. Handing vertices over is
nearly free, so transfer is not why `gl-worker-vertices` loses.

### Changing direction half way

Milliseconds until the first picture of the new direction (one pixel for WebGL), and old pictures shown after the turn.

| Placement and rule | low-phone p50 / p95 | mid-phone | desktop | Old pictures |
|---|--:|--:|--:|--:|
| `svg` | 38 / 58 | 20 | 5.2 | 0 |
| `gl-page` | 9.6 / 16 | 6.4 | 2.8 | 0 |
| `gl-gpu-faces` | 7.8 / 12 | 5.1 | 2.8 | 0 |
| `gl-worker`, only the newest question waits | 9.7 / 11 | 6.6 | 3.3 | 0 |
| `gl-worker`, every question is answered | 10 / 13 | 6.7 | 3.6 | 0 |
| `gl-worker`, ended and started again | **277 / 326** | 195 | 114 | 0 |
| `gl-worker-vertices`, only the newest | 21 / 23 | 19 | 18 | 1 |
| `gl-worker-vertices`, ended and started again | 121 / 140 | 71 | 35 | 1 |
| `svg-worker-paths`, only the newest | 54 / 93 | 30 | 19 | 1 |

One picture takes less than a frame here, so questions never pile up and the first two rules are level. Restarting is so
dear for `gl-worker` because a canvas can be handed to a worker only once: a new worker needs a new canvas, a new context
and new shaders.

### Memory

KB on low-phone after five unfolds at full size, above the empty page; three runs, which agree within 2 %, except `webgl` (18,243–19,836).

| Placement | Page | Worker | Vertex buffers | Left after closing |
|---|--:|--:|--:|--:|
| `svg` | 1,619 | – | – | 749 |
| `svg-worker-paths` | 1,225 | 1,031 | – | 414 |
| `webgl` | 19,823 | – | not counted | 1,207 |
| `gl-page` | 15,305 | – | 536 | 551 |
| `gl-gpu-faces` | 15,094 | – | 221 | 638 |
| `gl-worker-vertices` | 14,993 | 958 | 536 | 261 |
| `gl-worker` | 99 | 1,655 | 536 | 124 |
| `canvas-page` | 2,020 | – | – | 462 |
| `canvas-worker` | 93 | 1,012 | – | 118 |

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
| `canvas-worker` against `canvas-page`, `svg-worker-paths` against `svg` | none, no pixel differs |
| `webgl` against `gl-page` | at most 0.4 % of drawn pixels, all but 3 of them on edges |
| `svg` against `canvas-page` | at most 4.3 % on the phones, nearly all on edges; off edges at most 5,694 of 6.0 million |

The geometry is identical everywhere; edges are smoothed differently by each way of drawing.

## Limits

- **No GPU and no phone.** Profiles are simulated and pixels are filled by the processor. These are lab numbers, not field data.
- **The slowdown is uneven.** The browser slows only the page: a fixed loop takes 68 ms there and 11 ms in a worker. The trial's
  worker therefore stretches its own drawing work by the same factor. Loading and starting the worker is not stretched, so warmup
  on a real phone will be worse for workers than shown, and pixels are unslowed for everyone.
- **Handed over is not on screen.** The browser may show a picture later than the moment measured, and for a worker the
  trial waits for the software to finish filling before it counts.
- **Four free cores.** A phone that is busy or hot has fewer to give to a worker.
- The trial's own drawings have no hit targets, text alternative, server rendering or theme change. Adding them costs page time
  again, for a worker most of all: picking needs the pose on the page.
- The stage grows during the unfold. A canvas drawn by a worker can be one frame behind the size of its frame on the page.
- One scene, one browser, one machine.
