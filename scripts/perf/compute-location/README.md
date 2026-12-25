# Where should a browser workload run?

The same picture, filtered to the same bytes, by plain JavaScript, by WebAssembly and by the browser's
own canvas filters, on the page and in a worker: EE-44 (#442) of Engineering Extremes (#397), for the
record `wasm-compute-kernel`.

**Decision.** Take the first step that meets the budget:

1. **Remove work before moving it.** Running sums in plain JavaScript blur a 1024 × 1024 picture at
   radius 7 in 22 ms. The vendored WebAssembly kernel, which adds up all 225 neighbours, needs 753 ms.
2. **Stay on the page while the work fits.** Here that is up to about 512 × 512 (1 MB): 1 to 10 ms.
   No setup, no copy, nothing left in memory.
3. **From about 1024 × 1024 (4 MB), use a worker and transfer the picture.** The page is then busy for
   less than 1 ms at every size measured, instead of 6 to 30 ms at 4 MB. Starting the worker costs about 10 ms once.
4. **Use WebAssembly, in that worker, only if the best algorithm is still too slow.** With the same
   algorithm it saved about half of the blur's time and almost nothing of the grayscale's, and it
   kept 9 MB for a 4 MB picture.

The vendored kernel stays as it is: it exists to compare two languages on one algorithm. No
page outside the showcases uses it.

## Crossover

Milliseconds from a picture the page keeps to a new picture on the page, median of 27 (some slow
cells 9). *Page busy* is the main thread's task time. Sides are pixels; 1024 is 4 MB of RGBA.

**Blur, radius 3**

| Arm | 64 | 256 | 512 | 1024 | 2048 | Page busy at 1024 |
|---|--:|--:|--:|--:|--:|--:|
| page, JavaScript, every neighbour | 0.86 | 10.6 | 51.6 | 214 | 917 | 215 |
| page, vendored WebAssembly, every neighbour | 0.63 | 9.5 | 45.3 | 170 | 779 | 171 |
| page, JavaScript, running sums | 0.20 | 2.8 | 7.2 | 29.0 | 97.5 | 29.5 |
| page, WebAssembly, running sums | 0.10 | 1.0 | 3.3 | 16.6 | 54.4 | 16.9 |
| page, the same with SIMD | 0.09 | 0.8 | 2.8 | 15.3 | 52.0 | 15.6 |
| worker, JavaScript, running sums, copied in | 0.46 | 3.0 | 7.6 | 29.7 | 98.7 | 2.1 |
| worker, JavaScript, running sums, transferred | 0.38 | 1.9 | 6.3 | 23.5 | 83.0 | **0.55** |
| worker, SIMD WebAssembly, transferred | 0.27 | 1.1 | 3.6 | 13.2 | 52.6 | **0.56** |

**Grayscale, one cheap step per pixel**

| Arm | 64 | 256 | 512 | 1024 | 2048 | Page busy at 1024 |
|---|--:|--:|--:|--:|--:|--:|
| page, JavaScript | 0.06 | 0.34 | 1.3 | 5.6 | 25.2 | 5.7 |
| page, vendored WebAssembly | 0.07 | 0.27 | 1.1 | 5.8 | 23.6 | 6.1 |
| page, SIMD WebAssembly | 0.06 | 0.27 | 1.1 | 5.3 | 22.2 | 5.6 |
| worker, JavaScript, copied in | 0.41 | 0.92 | 2.7 | 9.4 | 37.2 | 2.2 |
| worker, JavaScript, transferred | 0.33 | 0.63 | 1.7 | 6.3 | 24.2 | **0.45** |

What the two tables and the other radii say:

- **Algorithm.** At 1024 × 1024 the running sums in JavaScript beat the vendored WebAssembly by
  1.7 times at radius 1, 6 at radius 3 and 35 at radius 7. At radius 1 and up to 512 × 512 the two are level.
- **Language, same algorithm.** Every neighbour: WebAssembly is 1.1 to 1.6 times faster. Running sums:
  1.5 to 3.1 times from 512 × 512 up, up to 4.1 below, where JavaScript is not fully optimized
  yet. Grayscale: the ranges overlap at every size from 512 up. SIMD adds little here: the ranges with and without it overlap.
- **Place.** A worker never makes one job finish clearly sooner. It adds about 0.3 ms to a tiny job.
  At 64 × 64 the page is as busy sending the picture as filtering it, so the worker gains nothing.
- **Copy or transfer.** A copied 16 MB picture keeps the page busy for 7 to 10 ms, a transferred one
  for less than 1 ms. A caller that still needs the picture must copy it first and pays that itself.
- Times vary: the slowest sample is often 1.5 to 2 times the median. `results.json` has every range.

The size at which the page is too slow depends on the device. A phone several times slower meets it at
a picture several times smaller. Measure there; the order of the steps does not depend on it.

## First use

Radius 3, a fresh browser profile each time, nine of each. The files come from the same machine, so
**download time is not in it**; the bytes are gzip.

| Arm | 64: first, second | 512: first, second | 1024: first, second | Extra files |
|---|--:|--:|--:|--:|
| page, JavaScript, running sums | 1.6, 0.3 | 8.9, 5.8 | 32.2, 21.2 | none |
| page, vendored WebAssembly | 9.3, 0.7 | 80.9, 31.6 | 342, 154 | 2, 10.2 KB |
| page, SIMD WebAssembly | 4.0, 0.1 | 9.9, 3.1 | 27.1, 12.9 | 1, 1.7 KB |
| worker, JavaScript, running sums | 10.1, 1.2 | 19.5, 7.3 | 41.0, 30.8 | 1, 2.0 KB |
| worker, SIMD WebAssembly | 11.5, 0.4 | 20.0, 3.9 | 36.9, 17.2 | 2, 3.6 KB |

Against JavaScript on the page, the small WebAssembly file has paid for itself by the second picture
at 512 × 512 and after about a dozen at 64 × 64, plus whatever its download takes.

## Replacing a running job

A job starts; 10 ms later it is no longer wanted and another takes its place, as when a slider moves.
Radius 7. *Noticed* is when the page could react, *answered* when the new picture was there.

| Way | 1024: noticed, answered | 4096: noticed, answered |
|---|--:|--:|
| page, every neighbour, JavaScript | 806, 1,634 | |
| page, running sums, JavaScript | 14, 32 | 385, 897 |
| page, running sums in bands | 10, 30 | 16, 291 |
| worker, old job runs to its end | 0.2, 56 | 14, 844 |
| worker, terminated and started again | 0.2, 38 | 15, 476 |
| worker, running sums in bands | 0.2, 32 | 14, 389 |
| worker, SIMD WebAssembly, old job runs to its end | 0.2, 20 | 14, 514 |
| worker, SIMD WebAssembly, terminated and started again | 0.2, 42 | 14, 296 |

- `terminate()` [aborts the running script](https://html.spec.whatwg.org/multipage/workers.html), so it
  is the only one of these ways that stops a WebAssembly call. It throws away the loaded module: with a 13 ms job,
  waiting was faster (20 ms against 42).
- Working in bands and looking for a newer job between them needs no restart. It suits plain JavaScript.
- At 4096 the 14 ms of the worker rows are the copy of the 64 MB picture on the page.

## What stays in memory

After five 1024 × 1024 pictures (4,096 KB each), all pictures released, garbage collected; median of three.

| Arm | Page KB | Worker KB | WebAssembly KB | WebAssembly KB after the worker stops |
|---|--:|--:|--:|--:|
| page, JavaScript, running sums | 69 | 0 | 0 | |
| page, vendored WebAssembly | 71 | 0 | 9,408 | 9,408, no worker to stop |
| worker, JavaScript, running sums | 50 | 323 | 0 | 0 |
| worker, vendored WebAssembly | 50 | 321 | 9,408 | 0 |
| worker, SIMD WebAssembly | 42 | 294 | 9,344 | 0 |

WebAssembly memory grows and never shrinks. In a worker, stopping the worker gives it back; on the page
it stays as long as the module does. The
[browser's own measurement](https://developer.mozilla.org/en-US/docs/Web/API/Performance/measureUserAgentSpecificMemory)
showed none of it in this Chromium, so the probe adds the length of each memory.

## Equal output

Each arm's picture is compared with the vendored JavaScript twin byte by byte, in every cell, and every
replacement job as well (at 4096 against the running sums). All are identical except the browser's filters:

| Canvas filter | Largest difference per byte | 1024, ms | Verdict |
|---|--:|--:|---|
| `grayscale(1)` | 32 | 17 | other weights; not the same picture |
| `feConvolveMatrix`, radius 3 | 1 | 351 | rounds differently, slower than every other arm |

They ran on a software rasteriser. With a GPU they may be fast, and are worth a try where the exact
bytes do not matter. `compute-location.test.ts` repeats the comparison on noise, on shapes
smaller than the radius and on radius 0, without a browser.

## Limits

- One Linux machine (4 shared cores), headless Chromium 159, revision c4e3d79. No phone, no Firefox or
  Safari, no field data. [Yan et al., 2021](https://weihang-wang.github.io/papers/imc21.pdf) found the
  gap between the two languages to depend on browser and input size, and more memory for WebAssembly.
- WebGPU and WebGL were not measured: there is no GPU here, and a software one would mislead.
- Two filters over pixels. Text, object graphs and work that reads the DOM are different problems.
- The fixture's WebAssembly was built with rustc 1.100.1 and a bump allocator that never frees; the vendored
  kernel is the committed artifact. The two share no build, so compare languages within one algorithm only.

## Run

```bash
node --experimental-strip-types scripts/perf/compute-location-probe.ts --write              # all, about 20 minutes, on a quiet machine
node --experimental-strip-types scripts/perf/compute-location-probe.ts --only memory,cold   # a part, printed
scripts/perf/compute-location/build.sh                                                      # after a change to kernels.rs
```
