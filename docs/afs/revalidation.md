---
draft: true
---

# Desk revalidation: Notes split into an editor and a preview

EE-42 (#440). It repeats the protocol of [measurement.md](measurement.md) §8 after changing how Notes is
supplied. **This file holds the current result.** [benchmark.md](benchmark.md) (#368) is the record of
the first run; the second run (#393) lives on as the report `d9d1f00`.

Everything ran on local production builds in headless Chromium against a local server: no
deployment, no production traffic, no paid service.

## 1. Answer

**The slow first opening of Notes is beaten, and eager supply still stays the recommendation for the
Desk as the playground builds it.**

- **Fixed:** on the simulated slow phone the Notes editor can be used 37 to 80 ms sooner than in eager,
  and its preview follows 188 to 230 ms after eager's. The target is 300 ms. Before, the same machine
  read 316 to 339 ms.
- **Cause:** the number of files, not their size. Notes needed 8, and the browser fetches six at a time
  over HTTP/1.1, so two of them waited for a second round trip.
- **Price:** the page starts with 2.0 KB more. The startup saving falls from 15.5 to 13.6 KB of 426.
- **Still a regression:** the first opening after a reload or on a return visit (M5). Every unit that
  loads on use has it, so the protocol does not recommend adaptive supply.
- The split stays in the playground's adaptive page as the better adaptive version. The production Desk
  is unchanged.

## 2. What was compared

| Version | Notes first use | Startup, gz | Slow phone, added by first use |
|---|---|---|---|
| Eager | nothing to fetch | 426.2 KB | the reference |
| Deferred as it was (787cb74) | 8 files in one step | 410.5 KB | +316 / +339 ms |
| Alternative 1: the text field moves to startup | 6 files | +0.9 KB | +161 ms in a probe of a few trials; the whole panel still waits |
| **Alternative 2: the editor moves to startup, the preview loads on use (3c2388c)** | 5 files, for the preview only | +2.0 KB | editor −37 / −80 ms, preview +230 / +188 ms |

Desktop first, phone viewport second. Alternative 1 is the simpler change and would also meet the bound.
Alternative 2 was chosen because the draft can be read and edited at once, and because a failed or slow
download then costs the preview and never the editor. The probe that picked it ran before the
protocol was extended for split units; the benchmark ran after ([measurement.md](measurement.md),
revision of 2026-12-24). No threshold changed.

**Why files count.** Chrome's own documentation says that requests queue when six connections to the
origin are already open, and that this applies to HTTP/1.0 and 1.1 only
([Chrome DevTools, network reference](https://developer.chrome.com/docs/devtools/network/reference)).
The lab server speaks HTTP/1.1. The same builds behind a local HTTP/2 proxy show how much of the
regression belonged to that ([`transport.md`](../../scripts/afs/playground-benchmark/results/transport.md),
15 trials per cell, desktop, Notes opened first):

| Added by first use | HTTP/1.1 | HTTP/2 |
|---|---|---|
| Deferred as it was | +290 ms | **+187 ms** |
| Split, editor | −85 ms | −57 ms |
| Split, with its preview | +131 ms | +176 ms |

So the old version already met the bound over HTTP/2. There the split does not bring the preview
sooner; its gain is the editor. Which protocol visitors of the live site use was not measured.

## 3. The runs

| Run | Build | Trials | Why |
|---|---|---|---|
| `787cb74` | main before the change | 160 | the comparison on the same machine; timing suite only, 8 per cell |
| `3c2388c` | the split | 556 | the full protocol, 15 per cell |
| `d9d1f00-again` | the code of #393 | 25 | tells a slower machine from slower code; slow profile, desktop, 5 per cell |

Environment: Xeon 2.60 GHz × 4, Chromium 159, seed 368, one suite at a time. No trial hit a fault or
failed a validity check. Numbers: one `report.md` per run and
[`comparison.md`](../../scripts/afs/playground-benchmark/results/comparison.md). Commands:
[the benchmark's README](../../scripts/afs/playground-benchmark/README.md).

**This machine was slower than the one of #393**, despite its higher clock. The code of #393 opens Notes
after a reload on the slow profile in 51 ms (eager) and 155 ms (adaptive) here, and in 21 and 51 ms
there. Compare milliseconds within one machine only.

## 4. Criteria

| Id | Result | Evidence |
|---|---|---|
| G1 state checks | pass | 424 eager and 288 adaptive runs with the expected sheet and notes; saved state restored 12 of 12 per variant |
| G2 discoverability | pass | equal catalogs; the tool shows before its code in 288 of 288 |
| G3 failure and retry | pass | 12 of 12: the error shows in the preview's place, the editor stays usable, Retry opens the preview, no reload |
| G4 no work after close | pass | `openWork: 0` in every run on both viewports; no recorded callback from the closed panel in 16 of 16 per variant |
| G5 offline | pass | 12 of 12; without its code the preview shows the error state |
| M1 cold startup code | success | −13.6 KB gz (426.2 → 412.5) and 13 fewer requests |
| M2 session bytes | pass | A/E 1.000 on the wire and in compressed code (bound 1.10) |
| M3 shell ready | pass | N0 +1 and −6 ms, N1 −275 and −216 ms, all inside the noise floor |
| M4 first-use penalty | **pass** | N1: editor −80 / −37 ms, with its preview +188 / +230 ms, sheet +224 / +239, tool +248 / +240 (bound 300). N0: at most +18 ms (bound 100) |
| M5 repeat use | **regression** | no code fetched again in 180 of 180. First opening after a reload or return: see §5 |
| M6 idle work | pass | 30 s window: 61.5 → 62.6 ms phone, 64.4 → 61.6 ms desktop, inside ±3.2 ms; requests and timers equal. The first 10 s window on the phone read 1.1 → 1.2 ms, beyond its ±0.1 ms floor |

The protocol recommends adaptive supply only when no M criterion regresses. M5 does.

## 5. Before and after

Adaptive minus eager in ms, both columns from this machine. N0 is unthrottled and observed; N1 is a
simulated slow phone.

| Moment | Profile | Before (787cb74) | Split (3c2388c) |
|---|---|---|---|
| Notes, first use, desktop / phone | N1 | +316 / +339 | editor **−37 / −80**, with preview **+230 / +188** |
| Notes, first use, desktop / phone | N0 | +16 / +15 | editor −8 / −10, with preview +10 / +13 |
| Notes after a reload, desktop / phone | N1 | +123 / +98 | editor +21 / +16, with preview +92 / +88 |
| Notes after a reload, desktop / phone | N0 | +14 / +16 | editor +5 / +4, with preview +17 / +14 |
| Notes on a return visit, desktop / phone | N1 | +90 / +99 | editor −24 / −17, with preview +115 / +120 |
| Notes on a return visit, desktop / phone | N0 | +21 / +18 | editor −2 / −6, with preview +15 / +11 |
| Reopen the sheet (S9), desktop / phone | N0 | +1.2 / +0.2 | +1.0 / −0.5 |
| Reopen the sheet (S9), desktop / phone | N1 | −1.7 / −1.7 | +14.3 / −6.7 |
| Reopen the tool (S9), desktop / phone | N1 | −7.2 / −0.9 | +4.0 / +3.0 |

- **After a reload** the code comes from the browser's cache but has to be read and run after the click.
  The sheet, its tool and the preview stay 11 to 20 ms slower on N0 and 68 to 144 ms on N1. The editor
  after a reload is 4 to 21 ms slower too, although its code is in the page: its panel fetches the
  preview in the same moment. That is the likely reason; it was not isolated.
- **Reopening** (S9) fetched nothing and stays within about 1 ms on N0. On N1 the readings scatter in both
  directions, and 4 of the 8 comparisons are slower beyond their floor by the letter. The split does not
  touch the sheet or its tool, and #393's code read +1.3 ms here, so this is read as scatter, not as a
  cost of the split. It is not proof of equality.
- **Drafts** survive hiding, closing, a reload and a relaunch; the browser specs also cover typing while
  the preview is still loading, and a failed preview.
- **Rapid switching** and **closing before the code arrives** passed 12 of 12 each, with no repeated
  script and no page error.
- **Memory**: heap at the end of the task differs by 10 to 12 KB of 8.2 MB.

## 6. Kinds of evidence

| Kind | What |
|---|---|
| observed | requests, wire bytes, event counts, N0 times, idle counters, heap of the whole page |
| simulated | every N1 time, the phone viewport and its touch input, the HTTP/2 proxy, offline, the stale build |
| inferred | compressed sizes: the lab server sends files uncompressed |
| model | the waits and ratios of `adviseAdoption` and its calculator. They use these results as limits and never as measurements |
| unknown | see §8 |

## 7. What this changes in the rules

- [adoption.md](adoption.md) keeps every rule and every answer. `unmeasuredActivationOverhead` widens from
  0–23 to 0–36 ms, the slowest reading here (144 ms at 4x CPU). The Desk case uses the sizes and
  overheads of this run and lists M5 as its only regression.
- For a unit that has to load on use: count its files first, and see whether a small usable part can come
  with the page while the rest follows.

## 8. Limitations

- **Hardware.** No real phone, radio, battery or touch screen. The phone viewport is desktop Chromium
  with an emulated size, touch and a slowed CPU.
- **Delivery.** No CDN and no Brotli. HTTP/2 only in the check of §2, through a local proxy with emulated
  latency; HTTP/3 not at all.
- **Browsers.** Chromium only.
- **Scale.** Three small units, and one of them split.
- **Runner change.** The app no longer saves an edit that changes nothing, which stopped the old runner
  after a reload. The runner now expects no save there; both builds of this machine's main runs used it.
- **Unequal runs.** 787cb74 has 8 trials per cell and no scenarios; its gates were not run again.
- **Later commits.** main moved during the runs. None of those commits changes the playground, its log or
  the benchmark, but shared page code may differ.

## 9. Next decision

1. **Recommended: keep the Desk eager and stop tuning this playground.** What remains is M5, which every unit
   loaded on use fails unless its code is fetched before the click, and that is excluded as
   prediction. The possible gain is 13.6 KB of 426.
2. Judge adaptive supply next where units are large and rarely used, as in the separate pilot
   (ApeDevil/densho#194).

A reusable engine and predictive loading stay deferred.
