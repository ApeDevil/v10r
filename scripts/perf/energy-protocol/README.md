# Energy and heat: a protocol

Does a change make the browser do less, and does that save energy? This protocol fixes the workloads and
answers the first question on any machine. The second needs a sensor, so its part is a procedure to
follow and a slot for the reading.

**No joule, watt or temperature was measured here.** The machine these results come from has no energy
counter and no thermal zone. Every number below is work: a *proxy*.

| A value | Label | What it may claim |
|---|---|---|
| Processor time, wakeups, frames, draws, styles, layouts, uploads, requests | proxy | The browser does more or less. Never joules, percent of battery, or heat |
| `packageJoules` from Linux's `intel-rapl` counters | hardware | Energy of the whole processor. It leaves out display, radio and a separate graphics card, and the counter is itself [a model fed by processor counts](https://github.com/mozilla-firefox/firefox/blob/main/docs/performance/power_profiling_overview.md) |
| Power rails or battery counters of a phone | hardware | Energy of the whole device or rail, never of one page alone |
| Temperature, thermal status, a falling clock | hardware | Heat. Work that stays level over a minute says nothing about it |

A saving found in a proxy has to be confirmed by a power reading before anyone calls it an energy saving.
Mozilla's guide linked above asks for the same.

## Workloads

All in a 1280 × 900 window, a fresh browser each, after six seconds to settle.

| Name | Window | Input |
|---|--:|---|
| `idle-document` | 20 s | `/cost-efficiency` at rest |
| `idle-scene` | 20 s | the heat pump in the product browser, SVG, motion off, at rest |
| `interaction-unfold` | 24 s | the same scene, unfolded and collapsed four times, one click every 3 s |
| `sustained-ambient-svg` | 30 s | the same scene with its ambient motion |
| `sustained-scene-webgl` | 30 s | `/showcases/3d/animated-scene` |

- **The window is fixed, not the frame count.** Faster frames mean more of them, so a cost per frame can
  fall while the work rises. Compare totals per window and read `frames` beside them: less work with fewer
  frames is a worse picture, not a saving.
- **Nothing measures inside the window.** The page counts its own calls and is read at the ends, for
  sustained motion also at five points between. A probe that asks for frames would keep an idle page awake.
- **The main number is `browserCpuMs`**, processor time over all browser processes; at rest it is `wakeups`.
  The others explain them.

## Run it

```bash
bun run build
node --experimental-strip-types scripts/perf/serve-build-output.ts --port 4180 &
node --experimental-strip-types scripts/perf/energy-protocol-probe.ts --against http://localhost:4181 --out runs.json
```

The functions need the placeholder environment (`.env.placeholder`). Use an otherwise quiet machine and run
nothing beside it. The two sides alternate. Before trusting a comparison, repeat the three checks:

```bash
node --experimental-strip-types scripts/perf/energy-protocol-probe.ts --against http://localhost:4180 # one build against itself: no difference
node --experimental-strip-types scripts/perf/energy-protocol-probe.ts --only idle-scene --plant busy # 5 ms of work, ten times a second: found
node --experimental-strip-types scripts/perf/energy-protocol-probe.ts --only idle-scene --plant timer # an empty timer, 50 times a second: found
```

A difference counts only when no window of one side reaches the range of the other, with at least five
windows a side. If the sides were equal, that would happen in 2 of 252 orders (0.8 %) for one number. Over
thirteen numbers and five workloads a few will differ by chance, so decide on the main number and name any
other before the run.

## Validated (#524, 2026-12-25)

Production build of main 721d1d1, five windows a side, Chromium 159, four virtual cores. Every window is in
`results.json`.

**One build against itself.** None of the 65 comparisons called a difference. Median [lowest–highest] of one
side:

| Workload | Elapsed, ms | Processor time, ms | Wakeups | Frames |
|---|--:|--:|--:|--:|
| `idle-document` | 20,002 | 10 [0–30] | 141 [134–144] | 0 |
| `idle-scene` | 20,002 | 10 [10–30] | 130 [126–134] | 0 |
| `interaction-unfold` | 24,002 | 6,170 [5,880–6,550] ±4.6 % | 10,672 [10,462–10,736] | 284 |
| `sustained-ambient-svg` | 30,002 | 2,810 [2,670–3,030] ±5.2 % | 9,900 [9,223–10,122] | 334 |
| `sustained-scene-webgl` | 30,012 | 35,140 [34,890–35,260] ±0.4 % | 23,857 [23,382–25,404] | 1,058 |

± is the standard deviation. Changes under about 10 % in the unfold and ambient windows can hide in that
spread; take more windows for those.

**Known work, added to `idle-scene`.** Both were found, at the size they were planted:

| Planted in 20 s | Processor time, ms | Wakeups |
|---|--:|--:|
| 1,000 ms of busy script | 20 → 1,040 | 129 → 367 |
| 1,000 empty timers | 20 → 180 | 130 → 1,113 |

**What the runs taught**

- **Never slow the processor here.** The same script took about 3,000 ms of processor time unslowed and
  about 14,000 under DevTools' fourfold slowdown (three runs each). On Linux
  [the slowdown spins](https://github.com/chromium/chromium/blob/main/third_party/blink/renderer/platform/scheduler/common/thread_cpu_throttler.cc)
  between slices of the page's work. The slowed profiles of `spatial-frame.md` are for frame times only.
- **`mainThreadMs` is time occupied, not work.** In `sustained-scene-webgl` it reads 29,975 ms while the whole
  renderer used 4,120 ms: the thread waits for the drawing.
- **Processor time comes in steps of 10 ms**, so a page at rest sits at the floor. For the idle workloads
  read `wakeups` first.
- **Ambient motion comes in bursts**: its 5 s segments run from 0 to about 1,000 ms. Compare whole
  windows. The segments of the WebGL scene stay within 2 %.

## Decision

Use this protocol for any claim that a change makes the browser work less at rest, during an unfold or in
sustained motion. Make no energy or heat claim until one of the procedures below has been run on hardware.

## With a sensor

**A Linux laptop.** Run the probe with `--gpu`, which opens a real window on the real graphics driver, on
battery, at a fixed brightness. If `intel-rapl` may be read (usually root only), `packageJoules` fills in by
itself; `celsius` does where thermal zones exist. Check `conditions.drawnBy`: with SwiftShader there, the
joules belong to a software rasteriser and say nothing about a graphics chip. Measure a blank stretch first
and report it beside the result, because the counter includes everything else that runs.

**A phone.** The probe does not drive one. Open the same pages by hand, or from a script on the device, and
keep each window's start and end time.

1. Same charge range, brightness, refresh rate, network and room temperature every time. Aeroplane mode if
   the page is already loaded. No other app.
2. Not charging. Battery counters measure charge flowing in as well as out, so a plugged phone reads wrong;
   power rails are measured behind the battery and are not affected
   ([Perfetto](https://perfetto.dev/docs/data-sources/battery-counters)).
3. Record with Perfetto's `android.power` source: `collect_power_rails` where the phone has rails (Pixel 6
   and later), battery counters elsewhere. Both
   [measure the device, not an app](https://developer.android.com/studio/profile/power-profiler), so subtract
   a window with a blank page.
4. For heat, sustain motion for ten minutes (`--sustain 600` is the laptop's equivalent) from a cooled
   device, and record thermal status, clock and frame rate over time.
   [Android's levels](https://source.android.com/docs/core/power/thermal-mitigation) run from none to
   shutdown; the experience suffers from *severe* on. Thermal headroom may be asked for
   [once every ten seconds](https://developer.android.com/games/optimize/adpf/thermal) at most.
5. Five windows a side, alternating, with the device cooled to the same start each time.

Report energy per window in joules with device, browser, sensor and range. Without that, write "not
measured".

## Limits

- One virtual Linux machine with four cores, headless Chromium, WebGL drawn by software. The processor time
  of `sustained-scene-webgl` is mostly that rasteriser and does not stand for a graphics chip.
- Processor time counts a millisecond at full clock and one at low clock alike, and a virtual machine hides
  the clock. Two equal rows can cost different energy.
- `wakeups` are voluntary context switches of the browser's threads, read from `/proc`. They stand for
  sleeps ended, not for processor cores leaving an idle state.
- Closed threads and processes take their last counts with them, so a window with many short workers reads
  low.
- `--gpu` and the live sensor readings were not run: this machine has no display, graphics chip or sensor. The
  counter arithmetic is tested on prepared files only (`windows.test.ts`). The phone steps come from the
  documents linked there and were not rehearsed.
- Display, radio and memory power have no proxy here. Firefox, Safari and phones were not run.
