# What does a moving glyph stage draw again for nothing?

#520 found that an unfold on a slow phone is main-thread work with no single stage to remove, and #521 that fewer
cylinder sides save about 12 %. This looks for work whose result was already on screen, removes it, and measures
the product's own SVG drawing before and after (#522, for `adaptive-spatial-rendering`).

**Answer.** Most of it. Of the 434 outlines written per picture of an unfold, 326 belonged to solids that only
travelled with their glyph; in ambient motion most solids stood still and were computed all the same. A stage is now
drawn glyph by glyph: a glyph that travels moves as one group, and a solid that did not change keeps its paths.

```bash
git worktree add ../before c0650ae && ln -s "$PWD/node_modules" ../before/node_modules
node --experimental-strip-types scripts/perf/motion-work-probe.ts --against ../before --runs 8 --profiles low-phone
node --experimental-strip-types scripts/perf/motion-work-probe.ts --against ../before --only allocations,pictures
```

Each tree draws the same list of moments with its own component, in alternating order, in a page the probe builds.
Eight runs a side, headless Chromium on one four-core Linux machine, 2026-12-25. Profiles are those of
`spatial-frame.md`; frame time comes from a Chrome trace, as in `frame-bottleneck/`.

## Main-thread milliseconds a picture, before → after

In brackets the range of the runs' medians after the change.

| Motion | Profile | p50 | p95 | Over 16.7 | Refreshes missed |
|---|---|--:|--:|--:|--:|
| unfold | desktop | 5.6 → 4.2 (4.0–4.4) | 8.9 → 6.3 | 2 → 0 % | 0 → 0 % |
| | mid-phone | 25.2 → 19.3 (17.3–24.0) | 36.5 → 29.7 | 94 → 56 % | 36 → 18 % |
| | low-phone | 45.6 → 32.8 (28.5–39.9) | 64.9 → 48.6 | 100 → 68 % | 64 → 46 % |
| ambient | desktop | 2.8 → 2.1 (2.0–2.3) | 4.8 → 3.4 | 0 → 0 % | 0 → 0 % |
| | mid-phone | 13.1 → 9.3 (7.8–16.3) | 25.4 → 18.9 | 27 → 10 % | 6 → 3 % |
| | low-phone | 23.2 → 18.2 (13.9–25.3) | 49.9 → 34.9 | 95 → 59 % | 36 → 20 % |
| narrative | desktop | 1.5 → 1.4 (1.3–1.5) | 2.5 → 2.3 | 0 → 0 % | 0 → 0 % |
| | mid-phone | 6.4 → 6.1 (5.4–6.9) | 11.2 → 11.0 | 0 → 0 % | 0 → 0 % |
| | low-phone | 10.5 → 9.5 (9.1–10.6) | 19.2 → 18.9 | 12 → 9 % | 1 → 0 % |

The narrative is one glyph that reshapes, so nothing in it only travels: no clear change. The ranges of the phone runs
overlap in part; every profile moves the same way.

## Work a picture

| | Unfold | Ambient | Narrative |
|---|--:|--:|--:|
| script allocations, KB | 1714 → 1097 | 1115 → 466 | 136 → 66 |
| `d` written | 434 → 108 | 118 → 118 | 4.5 → 4.5 |
| elements added or removed | 58 → 42 | 5.3 → 5.3 | 4.7 → 4.7 |
| `transform` written | 0 → 4.2 | 0 → 0 | 0 → 0 |
| live heap after five more passes, KB | 3126 → 3196 | 3054 → 3095 | 2314 → 2389 |

What is left in an unfold is change: about 144 opacities a picture fade, and the solids that differ between
parent and child reshape. That second half is where the frames over 16.7 ms are.

## In the application

The built product browser on low-phone, SVG unless said, three runs a side in turn, with `frame-bottleneck-probe.ts --part scenes`.
Runs' medians, before → after:

| | Before | After |
|---|---|---|
| at rest: pictures a second | 0, 0, 0 | 0, 0, 0 |
| at rest: main-thread ms a second | 1.8, 2.1, 2.0 | 1.5, 1.9, 1.9 |
| ambient motion, 30 pictures a second: main-thread ms a second | 746, 712, 829 | 531, 565, 675 |
| unfold: p50 a frame | 48.1, 40.1, 50.9 | 24.8, 30.0, 40.8 |
| unfold: p95 a frame | 74.1, 69.2, 74.4 | 67.0, 68.2, 99.6 |
| reduced motion, one swap: p95 | 109, 124, 117 | 94, 104, 110 |
| unfold, software WebGL: p50 | 23.6, 28.0, 27.9 | 22.7, 24.6, 37.4 |

At rest nothing was drawn before either. The slowest frames of an unfold did not clearly get shorter in the application:
they hold the first picture, which creates the copies, and the page around the stage. WebGL draws the same pose as before
and shows no change that can be told from noise.

## The same picture

- **One pose is unchanged.** 9,090 poses of every class transition at three widths, both ways, and of ambient motion
  give identical path data, and 1,188 of them identical WebGL vertices. Everything but the SVG stage draws from these:
  WebGL, published pictures, hit testing (`featureAt`).
- **Placed as a group**, an outline is rounded in its glyph's own space. Of 26 pictures a profile, light and dark, up to
  0.2 % of drawn pixels differ by more than 32 of 255, all but 13 of 6.5 million along edges.
- **Paint order.** Each glyph is painted whole. In 57 of 6,101 overlapping pairs of glyphs two on one layer pass through
  each other for a few frames; their parts used to reach through each other, now the one that is mostly in front covers.

## Decision

Keep it. From #520, the 2D canvas still waits for a real phone. From #521, held cylinder sides are not taken: they change
the shading, need the picture's size on screen, and would now act only on the outlines that are still written.

## Limits

Simulated profiles: the slowdown acts on the page's main thread only. No GPU and no phone was measured, and nothing here
is energy. The page holds the stage alone, so its frames are shorter than the application's.
