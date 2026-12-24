---
draft: true
---

# Desk revalidation: the benchmark repeated after the follow-up fixes

AFS-15 (#393) of the Adaptive Feature Supply follow-up (#389). It repeats [benchmark.md](benchmark.md)
(#368) after #390 removed the delay on reopening and #392 repaired closing a panel on phones. The
protocol, its thresholds and the noise rule of [measurement.md](measurement.md) §8 are unchanged.
**This file holds the current result**; benchmark.md stays as the record of the first run.

Everything ran on local production builds in headless Chromium against a local server: no
deployment, no production traffic, no paid service.

## 1. Answer

**Eager supply stays the recommendation for the Desk as the playground builds it.**

- **Fixed:** reopening a panel or tool in the same page is as fast in adaptive as in eager.
- **New evidence:** closing and reopening on the phone viewport passes; the small extra idle work seen
  there in #368 did not appear again.
- **Still a regression:** the first opening of Notes on the simulated slow phone (M4), and the first
  opening after a reload or on a return visit (M5).

## 2. The runs

| Run | Build | Trials | Why |
|---|---|---|---|
| `0768a2b` | commit 0768a2b | 556 | #368, as published on 2026-12-23 |
| `0768a2b-again` | the same commit, built again | 160 | the old code on the machine of this run, so that a faster machine is not taken for an improvement |
| `d9d1f00` | commit d9d1f00, with #390 and #392 | 556 | the current code |

No trial of the two new runs hit a fault or failed a validity check. `0768a2b-again` has 8 trials per
cell instead of 15 and only the timing suite. The machine was faster this time (Xeon 2.30 GHz, before
2.10 GHz): eager opens the sheet in 21 ms where #368 read 38 ms, with the same code. Compare
milliseconds between the last two columns only.

Generated numbers: [`comparison.md`](../../scripts/afs/playground-benchmark/results/comparison.md)
(run against run) and one `report.md` per run beside it.

## 3. Criteria

| Id | #368 | Now | Evidence now |
|---|---|---|---|
| G1 state checks | pass | pass | 424 eager and 288 adaptive runs with the expected sheet and notes; saved state restored 12 of 12 per variant |
| G2 discoverability | pass | pass | equal catalogs; the tool shows before its code in 288 of 288 |
| G3 failure and retry | pass | pass | 12 of 12 |
| G4 no work after close | pass on desktop, phone not run | **pass on both viewports** | `openWork: 0` and no later work in 424 eager and 288 adaptive runs; no recorded callback from the closed panel in 16 of 16 per variant |
| G5 offline | pass | pass | 12 of 12 |
| M1 cold startup code | success | success | −15.3 KB gz (458.0 → 442.8) and 16 to 17 fewer requests |
| M2 session bytes | pass | pass | A/E 0.992 and 1.005 on the wire, 1.000 in compressed code (bound 1.10) |
| M3 shell ready | pass | pass | N0 −12 and −5 ms; N1 −317 and −337 ms, inside a noise floor of ±470 ms |
| M4 first-use penalty | regression, Notes on N1 | **regression, Notes on N1** | +334 ms phone, +331 ms desktop (bound 300). Sheet +258 / +244, tool +221 / +222; N0 +8 to +14 ms |
| M5 repeat use | regression in every timing | **regression after a reload or return visit only** | no code fetched again in 180 of 180. Reopening: equal within noise in 7 of 8 comparisons, see §4. First opening after a reload or on a return visit: +5 to +15 ms on N0, +19 to +30 ms on N1, all 24 beyond noise |
| M6 idle work | above noise on the phone by task time | pass | 30 s window: 33.8 → 33.5 ms phone, 33.3 → 32.0 ms desktop, inside ±1.7 ms; requests and timers equal |

The protocol recommends adaptive supply only when no M criterion regresses. M4 and M5 do.

## 4. Before and after

Adaptive minus eager, in ms, on the same machine. N0 is unthrottled and observed; N1 is a simulated
slow phone.

| Moment | Profile | Old code | Current code |
|---|---|---|---|
| Reopen the sheet (S9), desktop | N0 | +11.9 | **−0.1** |
| Reopen the tool (S9), desktop | N0 | +13.8 | **0.0** |
| Reopen the sheet (S9), desktop | N1 | +10.8 | **+1.1** |
| Reopen the tool (S9), desktop | N1 | +10.9 | **0.0** |
| Reopen sheet / tool, phone viewport | N0 | crashed | 0.0 / 0.0 |
| Reopen sheet / tool, phone viewport | N1 | crashed | −0.3 / −0.5 |
| Notes, first use, phone / desktop | N1 | +334 / +329 | +334 / +331 |
| Notes, first use, phone / desktop | N0 | +12.9 / +10.9 | +13.3 / +11.0 |
| Notes after a reload, phone / desktop | N0 | +13.9 / +11.4 | +14.1 / +12.0 |
| Notes after a reload, phone / desktop | N1 | +28.0 / +32.2 | +27.7 / +30.3 |

- **Reopening is solved.** The one comparison outside its floor is the sheet on N1, desktop: +1.1 ms
  against ±0.8. The second eager arm of the same run was itself 0.8 ms slower than the first, and
  reopening later in the same suite (after a reload, on a return visit) stays within the floor. By
  the letter it is beyond noise; it is not evidence of a remaining cost.
- **First use did not change**, as expected: #390 did not touch the download. Notes needs 7 requests
  for 4.6 KB gz, and that is what the slow connection charges for.
- **After a reload** the code comes from the browser's cache but has not run in this page. `import()`
  finishes after the click has been handled, and the browser draws the Loading state first (#390).
- **Rapid switching**: 20 switches gave 9 shown and 9 hidden events per panel, 2 mounts, no repeated
  code and no page error in 12 of 12 runs per variant. In 1 adaptive and 3 eager runs, 3 requests
  started while switching; the scenario does not record which. No script was fetched twice.
- **Closing before the code arrives** now also ran on the phone viewport: the panel never mounts, no
  work is left and it opens afterwards, 12 of 12.
- **Size.** Both pages grew by about 3.5 KB gz of shared code between the two commits; the saving did not
  move. The inspector adds 5 requests, 11.9 KB gz and about 1 MB of heap when open, and is kept out
  of every comparison.
- **Memory**: heap at the end of the task differs by 13 to 18 KB of 9 MB.

What a slow-phone visitor gains and pays: the page is ready about 320 ms earlier, and opening all
three units takes about 800 ms longer. The gain is inside the protocol's noise floor, which is 5 % of a
9.4 s start, but it has the same sign and size in all six comparisons of the three runs.

## 5. Kinds of evidence

| Kind | What |
|---|---|
| observed | requests, wire bytes, event counts, N0 times, idle counters, heap of the whole page |
| simulated | every N1 time, the phone viewport and its touch input, offline, the stale build |
| inferred | compressed sizes: the lab server sends files uncompressed |
| model | the waits and ratios of `adviseAdoption` and its calculator. They use these results as limits and never as measurements |
| unknown | see §7 |

## 6. What this changes in the rules

The adoption rules ([adoption.md](adoption.md)) keep every limit and every answer; the evidence behind
them is updated.

- `unmeasuredActivationOverhead` stays 0 to 23 ms. Its cause is now known (one frame per `import()`),
  and an implementation that hands loaded code back at once pays it on the first opening in a page only.
  The upper end is still the slowest reading of #368.
- The Desk case uses 0 to 15 ms per opening, the range measured here, instead of 8 to 23. Its advice
  stays "leave code supply unchanged".
- The six first-use penalties on the slow profile (221 to 334 ms) still lie inside the calculator's
  estimate. `adoption-evidence.test.ts` checks both against the generated report.

## 7. Limitations

- **Hardware.** No real phone, radio, battery or touch screen. The phone viewport is desktop Chromium
  with an emulated size, touch and a slowed CPU.
- **Delivery.** No CDN, Brotli, HTTP/2 or HTTP/3. Several small requests may cost less there, which
  affects M4 directly. By how much is unknown.
- **Browsers.** Chromium only. Whether others draw a frame before a cached `import()` settles is unknown.
- **Scale.** Three small units. Nothing here speaks about larger or rarer ones.
- **Repeated block.** The first block (N0, desktop, first visits and reloads) briefly overlapped with
  a leftover test process, so all 45 trials were discarded and run again at the end. The deviations
  listed in benchmark.md §6 apply here too, except the phone gap.
- **Later commits.** main moved to 01d78a7 during the run. That commit changes no file of the Desk, the
  playground or its log, but shared page code may differ.

## 8. Next decision

M5 as written counts the first opening after a reload. On-demand code has to be evaluated there, so it
fails for any unit unless the code is fetched or evaluated before the click, which the program
excludes as prediction. M4 could pass for Notes with fewer requests per unit; M5 would still fail.

1. **Recommended: keep the Desk eager and end tuning on this playground.** The remaining gap is one
   frame, and the possible gain is 15 KB of 458.
2. Judge adaptive supply next where units are large and rarely used. The separate pilot
   (ApeDevil/densho#194) is that case. Its result was not available for this report.
3. If one frame after a reload is acceptable, say so in a dated revision of the protocol before a run,
   never after one.

A reusable engine and predictive loading stay deferred.
