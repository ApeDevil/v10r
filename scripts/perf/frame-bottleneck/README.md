# What keeps a phone frame above 16.7 ms?

`spatial-frame.md` (#413) left the unfold of the product browser far above 16.7 ms on its simulated phones. This
splits such a frame into its stages, and draws the same pictures with less work to see what would help
(#520, for `adaptive-spatial-rendering`). No renderer was changed.

**Answer.** The page's own thread, not pixels and not transfer. On low-phone the median SVG frame of an unfold
takes 54 ms of it: about 10 ms of script work out the picture, about 19 more create and update its elements,
12 are style, 10 paint and layout. Raster workers take 2 to 3 ms on other threads, handing the picture over less than 1.

**Decision.** Keep the drawings as they are. No single stage can be removed to reach 16.7 ms. A canvas needs less
than half of the page's time once something else fills the pixels, but whether a phone's GPU does that in
time is what this machine cannot show, and on low-phone working out the picture already takes 76 % of the budget.
Measure `canvas-2d` on a real phone before building it, and move or cut the pose work with it.

```bash
bun run build
node --experimental-strip-types scripts/perf/serve-build-output.ts --port 4180 &
node --experimental-strip-types scripts/perf/frame-bottleneck-probe.ts --part scenes --profiles low-phone --only unfold-svg
node --experimental-strip-types scripts/perf/frame-bottleneck-probe.ts --part drawings --profiles low-phone --runs 8 --only no-drawing,svg,canvas-2d,canvas-2d-one-pixel
node --experimental-strip-types scripts/perf/frame-bottleneck-probe.ts --part pictures
```

The server needs `.env.placeholder` in its environment with `VERCEL=1` and `VERCEL_ENV=production`. Only `scenes`
needs it. Run one slice at a time: two at once share four cores and slow each other. `--write` keeps rows in `results.json`.

## How it was measured

Production build of main 721d1d1, 2026-12-25, one four-core Linux machine, headless Chromium. Scenes and profiles are
those of #413 (mid-phone slowed 4 times, low-phone 6 times), restated here so that the two probes stay independent.
Three runs a row; eight for the four drawings compared on phones, in alternating order.

*Frame time* is the main thread's work from one frame to the next, from a Chrome trace; each moment counts once, for
its innermost stage. *Missed* is the share of 60 Hz refreshes that passed without a new frame. The trace
itself costs time, so these numbers are not to be set beside those of #413.

**Simulated, not real.** The slowdown acts on the page's main thread only. Raster, display and WebGL run
unslowed on the same CPU, and WebGL and canvas pixels are filled by software. **There was no GPU, so GPU time is
not measured**, and no phone was.

## Scenes, traced in the application

Milliseconds of main-thread time a frame.

| Scene | Profile | p50 | p95 | Over 16.7 | Missed |
|---|---|--:|--:|--:|--:|
| unfold, SVG | desktop | 10.4 | 18.7 | 8 % | 1 % |
| | mid-phone | 43.0 | 70.9 | 98 % | 62 % |
| | low-phone | 63.1 | 144 | 100 % | 76 % |
| unfold, software WebGL | desktop | 31.8 | 44.8 | 100 % | 50 % |
| | mid-phone | 30.1 | 45.0 | 100 % | 50 % |
| | low-phone | 47.3 | 70.9 | 100 % | 66 % |
| scrolled narrative, SVG | desktop | 3.2 | 5.1 | 0 % | 0 % |
| | mid-phone | 11.2 | 21.0 | 14 % | 2 % |
| | low-phone | 20.1 | 62.5 | 62 % | 39 % |
| scrolled narrative, software WebGL | mid-phone | 19.6 | 36.2 | 51 % | 29 % |
| | low-phone | 26.3 | 52.3 | 61 % | 42 % |
| unfold, reduced motion | mid-phone | 8.9 | 98.5 | 30 % | 35 % |
| | low-phone | 12.5 | 155 | 40 % | 46 % |
| at rest, SVG | low-phone | 4.4 | 7.2 | 0 % | 0 % |
| at rest, software WebGL | low-phone | 4.0 | 6.4 | 0 % | 0 % |

- **At rest nothing is drawn**: 0 pictures and 2 to 3 ms of main-thread time a second on phones. The frames at rest in the
  table exist only because the probe asks for them.
- **Ambient motion is not rest.** While a glyph turns, the stage draws 28 to 30 pictures a second and the phones' main
  thread is busy for 720 to 880 ms of each second (desktop 190).
- **Reduced motion** replaces the unfold by one swap. The 95th percentile is that swap with the page around it:
  one long frame instead of a series of them.

## Where a frame goes

Median per stage in milliseconds (medians of stages do not add up to the median frame).

| Unfold | Script | Style | Layout | Paint | Hand-over | Other | Raster workers | Display | GPU process |
|---|--:|--:|--:|--:|--:|--:|--:|--:|--:|
| SVG, mid-phone | 20.3 | 10.5 | 1.5 | 6.2 | 0.8 | 2.2 | 2.0 | 1.4 | – |
| SVG, low-phone | 29.7 | 17.5 | 2.2 | 9.4 | 1.2 | 4.4 | 2.1 | 1.9 | – |
| software WebGL, mid-phone | 9.9 | 0.9 | 0 | 2.3 | 14.0 | 2.0 | 0.2 | 2.0 | 7.1 |
| software WebGL, low-phone | 17.5 | 1.6 | 0.1 | 4.8 | 15.6 | 4.8 | 0.3 | 3.1 | 6.7 |

The last three columns are means on other threads. With WebGL the hand-over is the page waiting for the software
rasteriser and copying its picture: a phone with a GPU should not pay it like this. Garbage collection is 0 in the
median and up to 13 ms in the 95th percentile.

## The same pictures, drawn with less work

A page of its own plays 34 fixed pictures of the unfold, up and back, so every drawing gets the same work.
Main-thread milliseconds; in brackets the range of the runs' medians.

| Drawing | mid-phone p50 | p95 | Missed | low-phone p50 | p95 | Missed |
|---|--:|--:|--:|--:|--:|--:|
| nothing drawn, only computed | 8.9 (7.4–10.1) | 14.5 | 0 % | 12.6 (10.8–16.8) | 22.4 | 2 % |
| SVG, as shipped | 33.3 (31.7–37.2) | 47.0 | 51 % | 54.4 (49.3–67.6) | 101 | 72 % |
| SVG, elements kept by hand (three runs) | 28.3 (27.4–29.7) | 39.6 | 44 % | 46.6 (45.1–48.1) | 74.1 | 65 % |
| canvas, pixels filled by software | 35.2 (34.1–37.4) | 46.4 | 53 % | 40.9 (38.1–64.7) | 76.5 | 62 % |
| canvas, one pixel to fill | 15.4 (14.0–19.7) | 28.7 | 9 % | 22.9 (20.6–37.3) | 43.9 | 32 % |

- **Not the framework.** The same elements changed without Svelte save 11 % on low-phone and 22 % on mid-phone against SVG in the
  same three runs (52.2 and 36.2 ms). The rest of the gap to 16.7 ms stays.
- **The document.** A canvas has no style, layout or paint per shape. Without its pixels it takes 15 to 23 ms,
  42 to 46 % of the SVG frame.
- **Software pixels eat the gain** here: with them the canvas is level with SVG on mid-phone and about a quarter
  cheaper on low-phone. The one-pixel row is a lower bound, not a forecast.
- **From faces, not from path data.** Filling the canvas from the SVG's path data costs 53 instead of 40 ms on low-phone.
- **Reduced motion** (one swap, no pictures between): SVG 47.7, canvas 33.7, one pixel 16.9 ms on low-phone. No
  drawing shows anything in between.

**Matched pictures.** Twelve moments, light and dark, on all profiles, SVG against canvas. Outside of edges at most 82 of
3 million drawn pixels differ by more than 32 of 255. Along edges up to 3.8 % do on the phone profiles and
0.014 % on desktop: software Chromium smooths them differently there. The shapes, order and colours are the same.

## Limits

- A container restart moved this work to a machine 1.5 to 3 times slower for these pages. Everything above was measured
  again after it, on one machine. Compare rows only within one run of the matrix.
- Three runs were not enough to compare two drawings: the canvas on low-phone gave 40 and then 57 ms. Hence eight.
- #413 names its narrative rows SVG, but it leaves the narrative on Auto, and with this browser's software
  WebGL flag Auto draws WebGL. Here both are chosen explicitly.
- `canvas-2d` is a measurement. It has no hit targets, no text alternative, no server rendering and no theme change.
