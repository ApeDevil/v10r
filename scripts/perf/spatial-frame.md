# Spatial frames against 16.7 ms

How long does one frame of an adaptive spatial scene keep the main thread on a weak device, and does
memory stay bounded there? `spatial-frame-probe.ts` plays the same motion on two builds in turn: four
unfolds and collapses of the heat pump in the product browser, and one scroll through From Intention to
Architecture. It does so on fixed device profiles, with and without reduced motion.

```bash
bun run build
node --experimental-strip-types scripts/perf/serve-build-output.ts --port 4180 &
node --experimental-strip-types scripts/perf/spatial-frame-probe.ts --against http://localhost:4181 --runs 3
node --experimental-strip-types scripts/perf/spatial-frame-probe.ts --profiles low-phone --only unfold-svg
```

The functions need the placeholder environment (`.env.placeholder`) to answer rendered pages. The whole
matrix takes about 20 minutes; `--profiles` and `--only` cut it into slices of a minute or less.

*Busy* is the time from a frame's first callback until the page can run its next task: script, style,
layout and the main thread's part of painting. *Missed* is a frame that came more than 25 ms after the
one before.

## Simulated devices, not real ones

| Profile | Screen | CPU slowed | Heap |
|---|---|--:|---|
| desktop | 1280 × 900, 1x | none | browser default |
| mid-phone | 412 × 915, 2.625x | 4 times | browser default |
| low-phone | 360 × 800, 2x | 6 times | browser default |
| low-phone-small-heap | as low-phone | 6 times | 48 MB, 1 MB for young objects |

All of them are one Linux machine with four cores and headless Chromium. The slowdown acts on the
page's main thread. It does
not stand for a phone's GPU, memory speed, heat or display:
[Chrome's own account](https://developer.chrome.com/blog/devtools-grounded-real-world) says the throttle
leaves the GPU process alone and advises testing on a real phone. The factors here are fixed for
comparison, not calibrated to a device. WebGL runs on a software rasteriser, so its
rows overstate what a phone with a GPU pays. **No real phone was measured.** Read the tables as
before against after, never as a phone's frame time.

## Result (#413, 2026-12-25)

Production builds of main 6997053 (before) and this change (after), three runs a side, alternating
order. Milliseconds, before → after; in brackets the range of the three runs' medians after the change.

**Unfold, SVG (the drawing for devices without WebGL)**

| Profile | Busy, median | Busy, 95th percentile | Frames over 16.7 | Missed |
|---|--:|--:|--:|--:|
| desktop | 22.5 → 15.7 (15.2–16.1) | 37.7 → 25.7 | 80 → 39 % | 44 → 11 % |
| mid-phone | 92.8 → 64.5 (60.2–66.5) | 167 → 115 | 100 → 99.5 % | 84 → 86 % |
| low-phone | 148.5 → 119.6 (111.7–125.9) | 225 → 181 | 100 → 100 % | 79 → 82 % |
| low-phone-small-heap | 151.8 → 125.6 (118.8–129.3) | 271 → 221 | 100 → 100 % | 78 → 81 % |

**Unfold, WebGL on a software rasteriser**

| Profile | Busy, median | Busy, 95th percentile | Frames over 16.7 | Missed |
|---|--:|--:|--:|--:|
| desktop | 40.9 → 38.2 (34.7–40.8) | 59 → 54 | 100 → 99.5 % | 91 → 88 % |
| mid-phone | 51.4 → 32.3 (28.1–38.4) | 71 → 50 | 100 → 100 % | 90 → 78 % |
| low-phone | 71.1 → 39.3 (37.9–40.8) | 99 → 55 | 100 → 99.7 % | 87 → 88 % |
| low-phone-small-heap | 83.9 → 56.7 (50.7–62.3) | 127 → 80 | 100 → 100 % | 85 → 88 % |

A transition lasts 560 ms however slow the frames are, so faster frames mean more of them: the share
missed can stay level while 1.1 to 1.7 times as many frames are shown.

**Scrolled narrative, SVG.** No clear change: the medians before → after are 7.2 → 6.8 on desktop,
15.6 → 16.7 on mid-phone and 9.6 → 9.8 on low-phone, inside the spread of the runs. The 95th percentile
moved from 41.8 to 37.4 on low-phone. About half of the frames there are still over 16.7 ms.

**Reduced motion.** Nothing travels: the unfold swaps one picture for the other. Its 95th percentile fell
from 57 to 33 ms on low-phone and from 40 to 24 on mid-phone. The narrative with reduced motion keeps
94 to 97 % of its frames under 16.7 ms on the phone profiles, before and after.

**Memory under pressure.** About thirty more unfolds and collapses in the 48 MB heap, then a critical
memory-pressure signal, then four more. Live heap after forced collection: SVG 6.4 → 6.8 → 6.8 MB, WebGL
7.9 → 8.4 → 8.4 MB (first, last, after the signal), the same on both builds. DOM nodes, listeners, paths
and vertex buffers end exactly where they began, and no error was thrown. Here `rememberPageData` answers
repeated page data from its first answer, because the server allows 60 renders a minute.

## What changed

- **The kernel does less per frame**: faces turned away are dropped before their corners are placed, light is
  computed once per face, the paint order allocates nothing per pair, and colours are converted per face, not
  per vertex. Node, milliseconds for one unfold frame of 177 solids and 577 paths: faces 1.65 → 0.89, paint
  order 0.70 → 0.33, SVG paths 6.3 → 2.2, vertices 5.0 → 1.8.
- **`fill` is an attribute, not an inline style.** An inline `fill: color-mix(… var(…))` is computed again
  whenever the path's `d` changes. In a page with 462 paths, slowed six times and changing only `d`, style
  took 72–83 ms a frame inline, about 10 as an attribute and 8–10 as a class. The attribute needs no rule
  per colour. It is a [presentation attribute](https://www.w3.org/TR/SVG/styling), so any author rule would
  win over it; no rule in the app reaches these paths.
- **Each path is keyed by the solid it belongs to**, not by its place. When the paint order shifts, a path
  keeps its element and its colour; by place, 75 to 420 fills changed in such a frame.

The picture is the same. 1,437 poses gave identical paths, order, faces and vertex buffers, and still pages
of both builds have the same computed fills and the same pixels in light and dark.

## Decision

Keep both drawings and the automatic choice between them. **The median SVG frame of an unfold now fits
16.7 ms on the desktop profile; on the phone profiles no unfold fits it with either drawing.** What is left
in SVG is the DOM: an unfold adds and removes 100 to 375 paths at a time, and creating them and setting
their attributes now costs more than computing them. Going further means a third drawing on a 2D canvas or
showing less during motion. The first is a new backend with its own hit targets and text alternatives, the
second changes what the picture says, so neither belongs to this change. A measurement on a real low-end
phone should come first.
