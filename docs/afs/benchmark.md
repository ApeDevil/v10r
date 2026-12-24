---
draft: true
---

# AFS playground benchmark: eager against adaptive Desk

> The first run, kept as a record. The current result is [revalidation.md](revalidation.md) (#440): reopening
> is now as fast as eager and the phone gap is closed; the recommendation is the same.

AFS-07 (#368) of the Adaptive Feature Supply program (#361). It runs the protocol of
[measurement.md](measurement.md) on the playground of [playground.md](playground.md) and reports
against §8 of the protocol, unchanged. The numbers are generated:
[`scripts/afs/playground-benchmark/results/0768a2b/report.md`](../../scripts/afs/playground-benchmark/results/0768a2b/report.md).
This file reads them, lists where the run departed from the protocol, states what stays unknown and
gives the recommendation the protocol allows.

Everything was measured on a local production build in headless Chromium against a local server.
No request left the machine, nothing was deployed and no production traffic was involved.

## 1. Evidence labels

| Label | Here |
|---|---|
| **observed** | read from the browser or the lab server in the run: requests, wire bytes, counts, times at profile N0, supply-log events |
| **simulated** | measured under DevTools emulation: profile N1 (150 ms latency, 1.6 Mbit/s down, 0.75 up, 4× CPU) |
| **inferred** | computed from observed data: the compressed size of each body (gzip at zlib's default level 6; the lab server sends files uncompressed), the candidate causes in §4 |
| **unknown** | not observable here: §7 |

Requests seen by the lab server are **observed requests**. They are not server work and not a cost:
every file the playground needs is a static file, the run counted 0 function invocations, and what
a file request costs on a CDN was not measured and is not estimated here.

## 2. Run

| | |
|---|---|
| Build | commit 0768a2b, production build, served by `scripts/perf/serve-build-output.ts` |
| Browser | Chromium 159.0.8154.112, headless, driven through Playwright 1.56.1 and the DevTools protocol |
| Machine | cloud container, 4 cores (Xeon 2.10 GHz), Linux 6.18; one trial at a time, started only below a load average of 2 |
| Trials | 556, none stopped by a fault, none voided by a validity check (X1–X4) |
| Timing suite | 15 trials per arm, profile and viewport; arms E, E2 (second eager arm for the noise floor) and A in one seeded shuffled order; cold load (C0) and reload (C1) in one session, return visit (C2) on a persistent profile after a relaunch |
| Idle suite | 8 trials per arm and viewport with the protocol's idle windows (10 s, 10 s, 30 s); plain, recorder and inspector arms of both variants in one shuffled order |
| Scenarios | 3 trials per variant, profile and viewport: failure and retry, rapid switching, close before arrival, restored state, offline, stale build |
| Viewports | 1440×900, and 390×844 with touch and a mobile user agent |

## 3. Result against the protocol's criteria

| Id | Outcome | Evidence |
|---|---|---|
| G1 state checks | pass | sheet digest and notes text equal the result derived from the fixture and the task's edits in every run of both variants (424 E, 288 A), and after the failure task; saved state is restored before any new edit after a reload and after a relaunch (12 of 12 per variant) |
| G2 discoverability | pass | catalogs equal; the tool command was visible before its code was requested in 288 of 288 adaptive runs |
| G3 failure and retry | pass | 12 of 12: error state shown, opened on Retry without a reload, sheet edit kept, one mount |
| G4 no work after close | pass on desktop, **not run on the phone viewport** (§6) | `openWork: 0` and no work started after `disposed` in every desktop run; no recorded callback from the closed panel's files |
| G5 offline | pass | units loaded before going offline open; the never-loaded panel shows the error state with `online: false`, 12 of 12 |
| M1 cold startup code | **success** | A lower by 15.2 KB gz (454.5 → 439.2), 16 fewer requests; 173 % of the deferrable set (8.8 KB gz) |
| M2 session bytes | pass | A/E 1.006 on the wire, 1.001 in compressed code (bound 1.10) |
| M3 shell ready | pass | N0: −7 ms phone (within noise), −21 ms desktop (faster beyond noise). N1: −288 and −322 ms, inside a noise floor of ±470 ms |
| M4 first-use penalty | **regression on N1 for the Notes panel** | N0: +12 to +14 ms per unit (bound 100). N1: sheet +265 / +230 ms, tool +234 / +231 ms, Notes **+318 / +328 ms** (bound 300; phone / desktop) |
| M5 repeat use | **regression in latency**; no refetch | 0 of 150 adaptive runs fetched code again (reopen on desktop, reload, return visit; reopen was not run on the phone viewport). Activation with code already loaded is slower beyond noise in all 28 comparisons: +8 to +17 ms on N0, +26 to +92 ms on N1 |
| M6 idle work | pass on desktop, **above noise on the phone viewport by task time only** | requests 0 and timers equal in both variants everywhere. Task time, phone: 1.0 → 1.2 ms in the first 10 s window (floor ±0.1) and 29.6 → 33.8 ms in the 30 s window (floor ±1.5); desktop 59.2 → 55.4 ms (A lower) |

**Adoption recommendation.** The protocol allows a recommendation only when G1–G5 pass, M1 succeeds
and none of M2–M6 is a regression. M4 and M5 are regressions, so this piece **does not recommend
adaptive supply for the Desk as the playground builds it**. The thresholds were fixed before the
run and were not changed.

Where each variant wins, as measured:

- **Adaptive** wins cold startup code (−15.2 KB gz, 3.3 % of the page's code, and 16 requests) and
  never loses shell-ready time. It keeps task state, discoverability, failure handling and offline
  behaviour equal to eager.
- **Eager** wins every activation: the first one (by 12–14 ms on loopback, by 230–330 ms on the
  simulated slow phone) and every later one (by about 10 ms on loopback).
- Session bytes, requests answered by the server, idle requests, idle timers and heap (+14 KB of
  8.9 MB) do not separate them.

## 4. Reading the numbers by decision

The program asks for five independent decisions. The benchmark varies only one of them (supply)
between the variants; the others are the same code in both pages. What the run says about each:

| Decision | What it decides | What was measured | Reading |
|---|---|---|---|
| **Discovery** | what the visitor can see and reach before code is there | catalog and commands equal in both variants in every run; the tool command is shown before its code | declaring everything up front costs nothing measurable here and is not what loads slowly. Keep discovery complete and static whatever supply does |
| **Supply** | when a unit's code is fetched | startup −15.2 KB gz and −16 requests; first use then needs 5 (sheet), 4 (tool) and 7 (Notes) requests for 6.7, 4.3 and 4.5 KB gz | the three units are small and each first use pays several round trips. On the slow profile that is 230–330 ms per unit against a startup difference that stays inside the noise |
| **Initialization** | what happens between "code is here" and "panel is usable" | with code already in memory, cache or service worker, the adaptive path is still about 10 ms slower per activation (26–92 ms at 4× CPU) | a fixed cost of the adaptive activation path, independent of the network. It alone fails M5 and it lifts the Notes panel over the M4 bound |
| **Suspension** | what a hidden panel does | 20 rapid switches: 9 shown and 9 hidden events per panel, 2 mounts, no duplicate script, no repeated network fetch, no page error in either variant; idle windows show no timer or request from hidden panels | identical in both variants; the comparison gives no reason to change it |
| **Retention** | what stays after close, reload and return | after close `openWork: 0` and no work in either variant; code is kept in memory (reopen fetched nothing); reload and return visit took no code from the network; a stale build ends in the error state with Reload page, and the reload keeps the saved edit | retention already works and makes repeat use free in bytes. The stale-build case is the one place where adaptive shows an error where eager keeps working until the next reload |

The cause of the fixed activation cost was not isolated. The eager loader resolves an already
imported component; the adaptive one calls `import()` and passes through the producer's Resource
Timing attribution on every activation. Both are candidates (**inferred**), neither was measured
separately.

## 5. Comparison with the synthetic break-even benchmark

[AFS-09 (#372)](../../scripts/afs/break-even/README.md) measured generated fixtures, not the Desk.
Its model puts the break-even for on-demand loading at about 28 KB of unused compressed code per
extra request on the critical path on N1. That figure is synthetic and is not a Desk result.

Read side by side, the two agree in direction. The playground defers 15.2 KB gz in total, in units
of 4–7 KB gz that each need 4–7 requests on first use, far below the synthetic break-even per
request. The synthetic model would expect eager to win the time a visitor waits on a slow link, and
the Desk measurement shows that: three first uses cost about 780–820 ms more on N1, while the
startup difference (about 300 ms in adaptive's favour) is inside the noise floor. The synthetic
finding that first-use wait always favours eager holds here as well. The synthetic idle advantage
of on-demand loading does not appear, because both playground variants suspend and dispose alike.

## 6. Deviations from the protocol

| Protocol | Run | Effect |
|---|---|---|
| every trial uses the full idle windows | the 15-trial timing suite uses 0.5 s, 1 s, 1 s; the full windows are measured in a separate 8-trial suite | the report prints both for the timed metrics; activation times agree within a few ms |
| S8 close and S9 reopen on both viewports | not run at 390×844 | the only close action on the phone bar opens a menu that crashes the page in both variants (§8). G4, repeat activation at S9 and close-before-arrival are desktop only |
| inspector run through its own URL | switched on by the page's own session flag before load | same code path |
| G1 under C1 and C2 reads the restored state | the task script applies its edits again under C1 and C2 before reading; restoration is checked by a separate restored-state scenario that reads the sheet and the notes on opening | 24 trials instead of every C1 and C2 run |
| F refuses one request | every code request of the first attempt is refused until the error state shows | refusing one let a parallel request complete the load |
| C3 offline | server stopped and browser offline after a relaunch, with sheet and tool loaded and Notes never loaded | the browser's offline switch alone does not stop the service worker's own fetches. An offline page navigation shows the offline page in both variants |
| C2 priming | the priming visit runs unthrottled | only the measured visit is throttled |
| discard a trial on a loaded machine | the runner waits for a calm machine before each trial | no trial discarded |
| N1 throttling of all traffic | fetches made by the service worker are not throttled | affects only pages the worker controls, which read from caches |
| one full-idle pass | the first pass overlapped with another process and was discarded; the suite was run again alone | the reported idle and overhead figures come from the clean pass only |

Startup metrics are read up to one polling interval late, and shell-ready medians differ between
suites run at different times of day (for example 381 against 297 ms on the phone viewport), so
variants are compared only inside one interleaved suite.

## 7. Uncertainties and unknowns

- **Real devices.** N1 is emulation on a server CPU. Phone CPUs, radios, energy and memory pressure
  are unknown.
- **Compression and transport.** The lab server sends files uncompressed over HTTP/1.1 on loopback.
  Compressed sizes are inferred; production serves Brotli over HTTP/2 or HTTP/3 from a CDN, which
  changes both the 9 s cold start on N1 and the cost of several small requests on first use. The
  size of that change is unknown.
- **Shell ready on N1.** The noise floor is ±470 ms, so a real difference of up to that size in
  either direction would not show.
- **M6 on the phone viewport.** The difference is 4 ms of task time in 30 s with eight trials and
  one eager outlier at 559 ms; requests, timers and script time are equal. It is reported by the
  letter of §8 and is not evidence of extra work.
- **The fixed activation cost.** Its cause is not isolated (§4), so whether it can be removed is
  unknown.
- **Recorder and inspector.** The recorder changes no byte count and moves times by less than the
  spread between trials. The inspector adds 3 requests, 9.1 KB gz, about 0.8 MB of heap and 5–20 ms
  of task time in the 30 s window, in both variants; it is kept out of every comparison.
- **Producer figures.** The playground's own `code-settled` sizes are 218–392 bytes above the
  probe's wire bytes per unit (1–3 %). The report uses the probe's figures.
- **Scale.** Three small units. A Desk with larger or more panels moves the supply decision; this
  run says nothing about where.
- **Fonts.** The site picks a font set per visit, so total wire bytes vary between trials; code
  bytes do not.

## 8. Defect found outside the playground

On the phone layout, "More panel actions" in `DockMobileBar.svelte` crashes the page with
`Context "Menu.Group | Menu.RadioGroup" not found`, in both variants. It is the Desk's own
component, not playground code, so it was left unchanged here and is the reason for the phone gap in
§6. #392 fixed it: the menu's heading sat outside the group it needs.
`tests/browser/desk-mobile-bar.spec.ts` holds the close, G4 and S9's reopen at an emulated 390×844 in
both variants. It checks behaviour, not time, so the figures in this file are unchanged, and no
hardware phone was used.

## 9. What would change the recommendation

- Remove or explain the fixed activation cost, then repeat M5.
- Fetch a unit's code in fewer requests, or supply only units large enough to pay for their round
  trips, then repeat M4 on N1.
- Time S8 and S9 at 390×844, which the phone close action (§8) no longer blocks.

None of this is done here. Predictive loading and a reusable engine stay deferred, as the program
decided.
