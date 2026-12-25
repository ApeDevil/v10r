# Acceptance on a real phone

Does a phone play the spatial scenes of [spatial-frame.md](../spatial-frame.md) within 16.7 ms a frame, and
does the page stay usable where it does not? This folder holds the procedure, the record it fills and the
rule that reads it. One device is one JSON file.

## Devices measured

| Slot | Device | Verdict |
|---|---|---|
| Low-end Android phone (4 GB of memory or less) | none | **not measured** |
| Mid-range Android phone with a 90 or 120 Hz display | none | **not measured** |
| iPhone, Safari | none | **not measured**, and `capture.ts` cannot reach it (see [Limits](#limits)) |

The files in `rehearsal/` come from headless Chromium on a Linux machine. They show that the procedure
runs from start to end. They say nothing about a phone, and `judge` answers `rehearsal` for them whatever
their numbers are.

## What decides

`judge` in `device-record.ts` answers one of four words.

| Verdict | When |
|---|---|
| `rehearsal` | The browser was simulated |
| `incomplete` | A fact, scene or check is missing, or two of them contradict each other; each is named |
| `not accepted` | The record is complete and a scene, the fallback or a check failed |
| `accepted` | The record is complete and nothing failed |

A scene passes when the 95th percentile of its main-thread time is at most 16.7 ms **and** at most 5 % of
its frames come more than 25 ms after the one before. The second half catches a phone whose main thread is
idle while its GPU is late. The 16.7 and 25 ms are those of the spatial frame probe; the 5 % is this
procedure's proposal, the same share the percentile leaves out.

Judged are the unfold in the drawing the page chooses on that phone, the narrative, and both scenes with
reduced motion. On a phone that draws with WebGL the SVG unfold is measured and reported, but does not
decide. There the fallback has to work, not to be fast.

## Before the run

1. Build and serve the revision under test on the computer. Nothing is deployed.

   ```bash
   bun run build
   set -a; . ./.env.placeholder; set +a
   node --experimental-strip-types scripts/perf/serve-build-output.ts --port 4180
   ```

2. Copy `record.template.json` to a file named after the device, outside the repository until it is done.
   Write down no serial number, account or phone number.
3. On the phone, turn on USB debugging and accept the computer
   ([Chrome's instructions](https://developer.chrome.com/docs/devtools/remote-debugging)). To run on battery, use
   [wireless debugging](https://developer.android.com/tools/adb) instead of a cable: a cable charges the phone, and
   `dumpsys battery unplug` only pretends it does not.
4. Make both ends meet. The second line lets the phone open the computer's server as `localhost`;
   [port forwarding in `chrome://inspect`](https://developer.chrome.com/docs/devtools/remote-debugging/local-server)
   does the same without a command.

   ```bash
   adb forward tcp:9222 localabstract:chrome_devtools_remote
   adb reverse tcp:4180 tcp:4180
   ```

5. Close other apps, set the brightness, keep the screen on, take the phone out of its case and let it rest for
   ten minutes. Do not mirror the screen: a screencast costs frames.
6. Fill `stated`:

| Field | Where it comes from |
|---|---|
| `device`, `operatingSystem` | The phone's About page |
| `revision` | `git rev-parse HEAD` of the build |
| `refreshRateSettingHz` | Display settings; the highest rate the setting allows |
| `powerSource`, `powerSaver` | `battery` or `charging`; whether Battery Saver is on. Accept with it off, then repeat with it on in a second file |
| `thermalStatusBefore`, `thermalStatusAfter` | The status in `adb shell dumpsys thermalservice` before and after. Where the phone gives none, write what the hand feels and say so |
| `brightnessPercent` | Display settings |

## The run

1. Open `http://localhost:4180/showcases/3d/product-browser/heat-pump` in exactly one tab of Chrome on the
   phone. `capture.ts` drives that tab only and refuses to choose between two.
2. With the system's animations on, run

   ```bash
   node --experimental-strip-types scripts/perf/device-acceptance/capture.ts --record phone.json
   ```

   It takes about four minutes: the scenes three times each, the lost WebGL context, and one more unfold with
   a trace. It reads model, browser, display rate, battery and renderer from the phone itself and writes the
   record after every step.
3. Turn on Remove animations in the phone's accessibility settings and run the same command again. It
   notices the setting and fills the two reduced-motion scenes.
4. Do the checks by hand and write `pass` or `fail` under `checks`.
5. Fill `thermalStatusAfter`, then read the verdict:

   ```bash
   node --experimental-strip-types scripts/perf/device-acceptance/judge.ts phone.json
   ```

`--only unfold-svg,fallback` repeats single parts. A record refuses a second phone, browser or build.

## The checks by hand

| Check | Passes when |
|---|---|
| `screen-reader-names-links` | With TalkBack, every class and every entry of the trail is read as a link with its name |
| `screen-reader-announces-arrival` | After opening a class with TalkBack, the class reached is announced |
| `text-at-200-percent` | With the largest text size, no name is cut off and the page does not scroll sideways |
| `scroll-from-a-glyph` | A finger that starts on a glyph scrolls the page; it neither navigates nor turns the picture |
| `readable-in-daylight` | Outdoors, see-through parts and the pipes behind them can be told apart |
| `readable-in-grayscale` | With the system's grayscale filter, the four kinds of heat pump can be told apart |
| `returns-from-background` | After a minute in the background, the picture is there and the next tap navigates |
| `rotation` | Turning the phone rearranges the rows; nothing overflows and the place is kept |

The longer list of behaviours and looks is in
[product-browser.md](../../../docs/blueprint/3d/product-browser.md#testing-on-a-real-device).

## A phone without WebGL

`unfold-webgl` and `fallback` then read `unavailable`, and the SVG unfold decides. The slot for a low-end
phone needs this drawing measured even where WebGL works, because it is what the phone shows after it loses
the WebGL context.

## The trace

The record names the trace's file, its SHA-256, the scene, the time, the browser and whether that browser was
simulated. Keep the `.trace.json.gz` beside the record wherever the record goes; DevTools and
[Perfetto](https://ui.perfetto.dev) open it. It is recorded in a run of its own, because recording costs time:
its counts explain a result and never decide it. `gpuBusyMs` is `null` where the browser reports no GPU work,
which is not zero. A trace holds the addresses of the page, so record nothing but this page.

## Rehearsal (#525, 2026-12-25)

Production build of main 721d1d13 on one Linux machine with four cores, headless Chromium 159, 360 × 800 at 2x,
main thread slowed six times, three runs a scene. Milliseconds.

| Scene | Main thread, median (per run) | 95th percentile | Frames over 16.7 | Missed |
|---|--:|--:|--:|--:|
| Unfold, SVG | 49.4 (48.7–51.2) | 86.1 | 100 % | 86 % |
| Unfold, WebGL on a software rasteriser | 32.2 (31.1–34.3) | 43.5 | 100 % | 80 % |
| Narrative | 9.3 (8.8–9.7) | 34.1 | 48 % | 31 % |
| Unfold, SVG, reduced motion | 2.9 (2.7–3.3) | 20.7 | 9 % | 10 % |
| Narrative, reduced motion | 4.8 (4.6–5.2) | 13.6 | 4 % | 2 % |
| Unfold, SVG, browser without WebGL | 61.1 (52.1–72.1) | 122 | 100 % | 88 % |

After the WebGL context was taken away, the stage drew in SVG, kept its class and went on navigating. With
WebGL switched off, the page chose SVG and the record said `unavailable`. `judge` answers `rehearsal` for both
files and lists what a person would still have to fill in.

The SVG unfold took 119.6 ms at the median in #413 on its low-phone profile. That was another day, another
session and another way to start Chromium, so the two are not a before and after. A difference this large
between two simulations of the same phone is one more reason not to read either as a phone's frame time.

```bash
node --experimental-strip-types scripts/perf/device-acceptance/capture.ts --rehearse low-phone --record rehearsal.json
node --experimental-strip-types scripts/perf/device-acceptance/capture.ts --rehearse low-phone --reduced-motion --record rehearsal.json
node --experimental-strip-types scripts/perf/device-acceptance/capture.ts --rehearse low-phone --without-webgl --record no-webgl.json --only unfold-svg,unfold-webgl,fallback,trace
```

## Limits

- **The part between computer and phone has not been run.** The rehearsal speaks the same protocol to a local
  Chromium; `adb`, the phone's Chrome and its accessibility setting were not available. Expect the first real run
  to test the procedure as well as the phone.
- **Safari on an iPhone offers no such connection.** Do the checks by hand there and keep the frame slot
  "not measured" until there is a way to measure it.
- **Main-thread time and frame distance are what a page can see.** Work on the GPU shows only as late frames and
  as counts in the trace.
- **Heat over a long session and energy are not judged.** The thermal status before and after tells whether a run
  was disturbed, not what the scene costs.
- The computer stays connected during the run, and the connection itself costs the phone a little.

## Decision

Use this procedure for the first phone, and keep every claim about real devices at "not measured" until a file
from one is judged. Nothing in the scenes changes here.
