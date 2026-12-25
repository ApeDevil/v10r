# AFS measurement protocol: eager versus adaptive Desk

AFS-03 (#364) of the Adaptive Feature Supply program (#361). This file fixes, before any
implementation exists, how the eager and the adaptive Desk playground are compared: the tasks,
the cache conditions, the trials, what each metric means, how the numbers are reported, and
which results count as success, regression or inconclusive. AFS-07 (#368) runs it; AFS-04 (#365)
and AFS-06 (#367) build what it needs. Changing a threshold after results exist is not allowed;
a criterion that proves unworkable is reported as such and changed in a separate, dated revision
of this file before the next run.

Evidence labels used throughout, as #361 asks:

| Label | Meaning |
|---|---|
| **observed** | read from a run of the real build in this protocol, or from a committed artifact |
| **inferred** | computed from observed data by a stated rule (for example gzip size of an observed body) |
| **simulated** | produced under an emulated condition (network or CPU throttling, offline, a blocked request) |
| **unknown** | cannot be observed with the tools here; reported as unknown, never estimated silently |

## 1. Starting point

What is true of the production Desk today, which the eager variant reproduces:

- **observed** The Desk page imports seven of its eight panel components statically: Chat, Editor,
  Explorer, I/O Log, Markdown, Preview and Spreadsheet, at the top of
  [`+page.svelte`](<../../src/routes/[[locale=locale]]/(public)/showcases/desk/+page.svelte>). Their code
  is part of the route's startup download, opened or not. The panel catalog is plain data in
  [`src/lib/desk/panels.ts`](../../src/lib/desk/panels.ts), so it costs nothing to list a panel.
- **observed** The eighth, the Record panel, is already supplied on first use: an `{#await import(…)}`
  block in the same file's `panelContent` snippet. It is the one precedent for adaptive supply in the
  Desk. It has no pending, error or retry branch: a failed chunk request leaves the panel empty.
  Gate G3 (§8) exists because of that gap.
- **observed** `/showcases/desk` is the heaviest route of the site: 536.9 KB gzipped JS for the
  baseline, its layouts and the page, against a 546 KB ratchet (lab snapshot at 98a10e6,
  2026-12-18, [`snapshot.json`](../../src/lib/server/perf/snapshot.json) `route_js_kb`, ceiling in
  [`budgets.json`](../../src/lib/server/perf/budgets.json)). How much of it is panel code that a
  first visit never runs is **unknown** until AFS-04 builds the split; this protocol measures it.
- **observed** The page renders only in the browser (`ssr = false`,
  [`+layout.ts`](<../../src/routes/[[locale=locale]]/(public)/showcases/desk/+layout.ts>)) and its server
  load requires a signed-in user and reads workspaces, theme and grants from the database
  ([`+layout.server.ts`](<../../src/routes/[[locale=locale]]/(public)/showcases/desk/+layout.server.ts>)).
  The production Desk cannot be benchmarked without an account and a database, so it is not the
  subject: the comparison runs on the isolated AFS playground with local fixtures (§2).

## 2. Subjects

Two builds of one playground (built by AFS-04), from **one commit**, differing only in how
supply-unit code is supplied:

| Variant | Supply |
|---|---|
| **E** eager | every panel and nested tool module is a static import of the playground page, as the Desk does today |
| **A** adaptive | the shell and the catalog are static; each panel and each nested tool loads on its first use, as the AFS-01 (#362) lifecycle contract defines |

Requirements on the playground that this protocol depends on (AFS-04 owns them):

1. Same fixtures, same markup and accessible names for every supply unit, same persistence of
   edits, in both variants. Only the loading strategy differs.
2. No account, no database, no third-party request. The page and its fixtures are files of the
   build. A request to any origin other than the probe's server fails the run (§7, check X1).
3. Both variants reachable on the same served build (two routes, or one route with an explicit
   variant switch in its URL, decided by AFS-04), so a run never compares two different builds.
4. The supply log of the AFS-01 contract ([architecture.md](architecture.md) §3.4–3.5), emitted
   in **both** variants. In E the loader is a no-op that still emits `requested` and `mounted`,
   so the same events bound the same windows. This protocol reads these moments from it:

   | Moment | Supply log event | Unit |
   |---|---|---|
   | shell ready | `mounted` | `catalog` (the dock and catalog are interactive) |
   | requested(X) | `requested`, `trigger: user` | the panel or tool X |
   | ready(X) | `shown` after `mounted` | the panel or tool X |
   | closed(X) | `closed`, then `disposed` with `openWork` | the panel or tool X |

   The runner reads the log's `at` values (`performance.now()` milliseconds) through the sink's
   snapshot after a step, never during it. The producer's `bytes` and `cache` details are kept
   in the results as a cross-check against the probe's own network record (§5.1); where they
   disagree, the probe's record is reported and the disagreement listed.
5. The inspector (AFS-05/06) can be switched off by URL, so headline runs exclude it (§6).

Supply units under test, named by role so AFS-04 can choose the panels:

| Id | Role |
|---|---|
| **P1** | a representative heavy panel (for example the spreadsheet, which carries the formula engine) |
| **P2** | a second, different panel (for example the markdown document) |
| **T1** | a nested tool reached inside P1 (for example a formula or find tool) |

## 3. Environment

Lab only, on one machine, against the local production build. No production traffic, no
deployment, no paid service.

```bash
NODE_ENV=production bun run build
node --experimental-strip-types scripts/perf/serve-build-output.ts --port 4180 &
# the AFS runner (written in AFS-07, alongside scripts/perf/activation-probe.ts) drives Chromium
# through Playwright with CHROMIUM_PATH=/opt/pw-browsers/chromium in the cloud
```

- [`serve-build-output.ts`](../../scripts/perf/serve-build-output.ts) serves `.vercel/output` the
  way the routing table says. It does **not** compress responses, so transfer measured against it
  is uncompressed (§5.1 handles this).
- Headless Chromium renders with SwiftShader (CPU only) and no device throttling by default:
  milliseconds rank the variants against each other; they are not a phone's milliseconds.
- Every run records, in its result file: git SHA, `NODE_ENV`, Chromium and Playwright versions,
  OS, CPU model and core count, the load average at start and end, viewport, network and CPU
  profile, cache condition, variant, trial number and run order. A run whose load average at
  start exceeds half the core count is discarded and repeated.
- The first navigation after the server starts is discarded (cold server, not cold browser).

### Profiles

| Profile | Network | CPU | Label |
|---|---|---|---|
| **N0** | none (loopback) | 1× | observed |
| **N1** | 150 ms RTT, 1.6 Mbit/s down, 0.75 Mbit/s up (`Network.emulateNetworkConditions`) | 4× (`Emulation.setCPUThrottlingRate`) | simulated |

Bytes are measured under N0 only: throttling changes time, not bytes. Times are reported for N0
and N1 separately and never mixed.

### Viewports

Desktop 1440×900 and phone 390×844 with touch and mobile user agent, because the Desk renders
a different chrome on phones (a projection over the same state, see the
[Desk blueprint](../blueprint/desk/README.md)). Every task runs on both.

## 4. Cache conditions

Isolation comes from fresh browser contexts and throwaway profile directories, never from
clearing storage: the protocol clears nothing, so it cannot clear unrelated site storage.

| Id | Condition | How it is produced | What it answers |
|---|---|---|---|
| **C0** | cold | new incognito context: empty HTTP cache, no storage, no service worker | the first visit |
| **C1** | warm, same session | in the C0 context, after the full task script has run once: reload and run it again | a reload in the same browser session |
| **C2** | warm, new session | `launchPersistentContext` on a fresh temporary profile directory; run the task script, close the browser, relaunch on the same directory, run again; delete the directory afterwards | a return visit on another day (disk cache) |
| **C3** | offline after warm | in C2's relaunched browser, `context.setOffline(true)` before the task script | what works with no network (**simulated**) |
| **C4** | stale build | C2's profile, then the server restarted on a rebuilt output with changed chunk hashes | version skew after a deploy (**simulated**); runs only if AFS-06 implements a response to it, otherwise reported as not run |

Every response's `cache-control`, status and whether it came from memory or disk cache
(`fromDiskCache`, `fromServiceWorker`, `Network.requestServedFromCache`) is recorded, so a
revalidation (304) is told apart from a cache hit and from a full download.

## 5. Tasks and metrics

### Task script

One script, identical for E and A. Every step waits for its ready moment (§2 item 4; in E the
no-op loader emits the same events) and then two animation frames.

| Step | Action | Checks |
|---|---|---|
| S0 | navigate to the playground | shell ready |
| S1 | idle 10 s | idle work at startup (§5.5) |
| S2 | list the catalog | discoverability (§5.6) |
| S3 | activate P1 by keyboard from the catalog | first activation of P1 |
| S4 | edit fixture value 1 in P1 | state recorded |
| S5 | open T1 inside P1 and apply it | first activation of T1; result recorded |
| S6 | activate P2 by pointer; edit fixture value 2 | first activation of P2 |
| S7 | switch back to P1 | edits 1 and T1's result still shown |
| S8 | close P1; idle 10 s | closing stops P1's work (§5.5) |
| S9 | reopen P1, then T1 | repeat activation; edits survive close |
| S10 | idle 30 s | idle work with everything loaded |

Failure task F, run separately in C0 for both variants: abort the first request for P2's code
(`page.route(...).abort()` once), activate P2, expect the error state, activate P2 again, expect
P2 to open without a page reload, with P1's edits intact. In E there is no P2 request to abort;
E's result for F is "not applicable", recorded as such.

### 5.1 Transferred bytes

Per request, from the Chrome DevTools Protocol network domain, the way
[`activation-probe.ts`](../../scripts/perf/activation-probe.ts) reads it:

- **wire bytes (observed)**: `Network.loadingFinished.encodedDataLength`, headers included.
  Against the local server this is uncompressed.
- **body bytes (observed)**: the decoded response body length.
- **compressed estimate (inferred)**: gzip and brotli size of each observed body, computed with
  the same `node:zlib` calls as [`snapshot.ts`](../../scripts/perf/snapshot.ts). This is the
  figure comparable with `route_js_kb`; it is an estimate of what a compressing CDN sends.
- **cache disposition (observed)**: network, memory cache, disk cache, revalidated (304).

Grouped by kind (document, script, style, data, font, image, other) and by window:

| Window | From → to |
|---|---|
| startup | navigation → shell ready + 2 s |
| first use of X | requested(X) → ready(X) |
| session | navigation → end of S10 |

A request still in flight at the end of a window is counted in the window it started in.

### 5.2 Startup

- Shell ready (§2 item 4) after navigation start.
- First contentful paint (`paint` entries).
- Main-thread long tasks (> 50 ms) and their summed excess over 50 ms before shell ready.
- Script and task time before shell ready (`Performance.getMetrics` `ScriptDuration`,
  `TaskDuration` deltas).

### 5.3 First activation

For each of P1, P2, T1 on first use: requested → ready latency, bytes in the window, long tasks in
the window. In E, the same events measure the mount of already loaded code; the difference A − E
is the **first-use penalty**.

### 5.4 Repeat activation

The same measures for S9 (same session after close), and for S3/S5 under C1 and C2. Expected:
zero code bytes from the network in A once a supply unit has loaded in the session or is in the
disk cache. Any code request on repeat use is reported per URL.

### 5.5 Idle work

Over each idle window (S1, S8, S10), with an injected recorder like the activation probe's:

- requests started, by kind
- timers and intervals created, animation-frame callbacks run
- `TaskDuration` and `ScriptDuration` deltas
- after S8 specifically: any timer, interval, frame callback, observer callback or request whose
  stack or initiator belongs to P1's modules. A closed supply unit doing work is a failure
  (§8, G4).

### 5.6 Discoverability

From the accessibility tree (`page.accessibility.snapshot()` scoped to the catalog), before any
activation:

- the set of (supply unit id, role, accessible name, nesting depth) for every panel and nested tool
- whether each is reachable by Tab/arrow keys and by the catalog search, if the playground has one
- the number of input steps from shell ready to T1

Discoverability is a parity check, not a score: A must expose exactly what E exposes, with T1
visible before its code loads.

### 5.7 State checks

A fixed digest of the fixture state (edit 1, T1's result, edit 2) read from the visible UI after
S7, S9, after F's retry, and after the C1 reload when the playground persists edits. The digest
must equal the expected value in every case and in both variants.

### 5.8 Metrics that are not supported

Reported as **unknown**, never estimated:

- CPU time on a real phone, energy and battery: SwiftShader on a server CPU cannot stand for them.
- Per-unit memory. `JSHeapUsedSize` after a forced collection (`HeapProfiler.collectGarbage`)
  is recorded as **observed, indicative** for the whole page only; it is not a success criterion.
- Memory returned after closing a supply unit. A loaded ES module stays in the module map for the
  page's lifetime; "unloaded code" is not a state a browser offers. The playground reports
  modules as *retained* (loaded, no active work) versus *active*, and the protocol checks only
  that retained modules do no work (§5.5).
- GPU work, and anything a real CDN or the platform's router does beyond what
  `serve-build-output.ts` reproduces (compression choice, edge caching, HTTP/3 multiplexing).
- Field behaviour: no real-user telemetry is added for this program.

## 6. Inspector overhead

The inspector (AFS-05/06) and the probe both cost something, and neither may hide inside a result.

| Run | Inspector | Recorder | Use |
|---|---|---|---|
| **R-head** | off | network domain only | headline bytes and times |
| **R-idle** | off | full recorder | idle work and activation breakdown |
| **R-insp** | on | network domain only | inspector overhead = R-insp − R-head |

Inspector overhead is reported per metric (bytes it adds to startup, time it adds to shell ready
and to activation, idle work it adds). If the recorder's own overhead (R-idle − R-head on the
same metric) exceeds 5 % of a time metric, that time metric is reported from R-head only and the
breakdown is labelled indicative.

## 7. Trials and statistics

- **Bytes**: 3 trials per variant × condition × viewport. They must be identical; any variation is
  investigated and explained (a timestamped request, a race) before results are reported.
- **Times**: 15 trials per variant × condition × profile × viewport, E and A interleaved in an
  order shuffled with a recorded seed (E, A, A, E, …), each trial in a fresh context.
- **Noise floor**: an A/A run, E against E, 15 trials each, per profile and viewport. The noise
  floor of a time metric is the larger of the absolute difference of the two E medians and 5 % of
  the E median.
- **Reporting**: median, minimum–maximum and interquartile range per cell. A 95th percentile only
  with n stated and n ≥ 20. No mean of times.
- **Validity checks**, any failure voids the trial and it is repeated (and reported as repeated):
  X1 no request leaves the probe's origin; X2 every expected supply log event present and valid against the contract; X3 load average within
  the bound in §3; X4 no console error other than the one F provokes.

## 8. Success and regression criteria

Fixed now, before any implementation. "Beyond noise" means a difference larger than the noise
floor of §7.

### Gates: any failure is a regression, whatever the bytes

| Id | Criterion |
|---|---|
| **G1** | every state check (§5.7) passes in A under C0, C1, C2 and after F |
| **G2** | discoverability parity: A's catalog set equals E's, T1 visible and reachable before its code loads |
| **G3** | F: A shows an error state on the failed activation, opens P2 on retry without a page reload, and keeps P1's edits |
| **G4** | after S8, no work attributable to P1 in either variant (§5.5), and P1's `disposed` event reports `openWork: 0` |
| **G5** | C3: every supply unit that loaded before going offline still opens in A; one that never loaded shows the error state of F, not a broken panel |

### Targets: the program's claim

| Id | Criterion | Success | Regression |
|---|---|---|---|
| **M1** | cold startup JS + CSS, compressed estimate (C0, startup window) | A lower than E by ≥ 5 KB gz **and** ≥ 80 % of the *deferrable set*, the gzipped code of P2, T1 and every panel the task never opens | A not lower than E |
| **M2** | total session bytes, C0 | A ≤ E × 1.10 (loader and split overhead bounded) | A > E × 1.10 |
| **M3** | shell ready, C0, each profile | A ≤ E, or difference within noise | A slower beyond noise |
| **M4** | first-use penalty per supply unit, C0 | A − E median ≤ 100 ms at N0 and ≤ 300 ms at N1 | above either bound |
| **M5** | repeat activation, S9 and C1/C2 | zero code bytes from the network; latency within noise of E | any code refetch, or slower beyond noise |
| **M6** | idle work S1 and S10 | A ≤ E in requests, timers and task time, or within noise | A above E beyond noise |

A difference smaller than 5 KB gz in M1, or inside the noise floor in a time metric, is reported
as **inconclusive**, not as a win. M1 below 80 % of the deferrable set is reported with the
achieved fraction and the modules that stayed in startup, as a partial result.

### Adoption recommendation

AFS-07 may recommend adaptive supply for Desk only if G1–G5 all pass, M1 succeeds and none of
M2–M6 is a regression. Any other outcome is reported as it is, with the eager variant named as
the preferable choice for the cases it wins.

## 9. Results template

AFS-07 commits a results file in this shape. The numbers below are **illustrative placeholders,
not measurements**.

```markdown
## Run <date> · <git sha> · Chromium <version> · <cpu> × <cores> · seed <n>

### Bytes (N0, compressed estimate, KB gz; wire bytes in the raw file)

| Condition | Viewport | Window | E | A | A − E | Label |
|---|---|---|---|---|---|---|
| C0 | 1440×900 | startup | 000.0 | 000.0 | −00.0 | observed + inferred |
| C0 | 1440×900 | session | 000.0 | 000.0 | +0.0 | observed + inferred |
| C1 | 1440×900 | startup | 0.0 | 0.0 | 0.0 | observed |

Deferrable set: 000.0 KB gz · achieved: 00 %

### Times (median [min–max] ms, n = 15, noise floor ±00 ms)

| Metric | Profile | Viewport | E | A | A − E | Verdict |
|---|---|---|---|---|---|---|
| shell ready | N0 | 390×844 | 000 [000–000] | 000 [000–000] | −00 | within noise |
| first activation P1 | N1 | 390×844 | 000 [000–000] | 000 [000–000] | +000 | M4 pass |

### Gates

| Gate | E | A | Evidence |
|---|---|---|---|
| G1 state | pass | pass | raw file, digests |
| G3 failure and retry | n/a | pass | trace id |

### Inspector overhead · Unknowns · Repeated trials · Deviations from the protocol
```

Raw results go beside it as JSON, one object per trial:

```json
{
  "variant": "A",
  "condition": "C0",
  "profile": "N0",
  "viewport": "1440x900",
  "trial": 1,
  "order": 7,
  "environment": { "sha": "…", "chromium": "…", "loadStart": 0.4, "loadEnd": 0.5 },
  "moments": { "shellReady": 0, "requested:P1": 0, "ready:P1": 0 },
  "requests": [{ "url": "…", "kind": "script", "window": "startup", "wireBytes": 0, "bodyBytes": 0, "gzipBytes": 0, "brotliBytes": 0, "disposition": "network", "cacheControl": "…" }],
  "idle": { "S1": { "requests": 0, "timers": 0, "frames": 0, "taskMs": 0 } },
  "catalog": [{ "id": "T1", "role": "menuitem", "name": "…", "depth": 2, "keyboard": true }],
  "stateDigests": { "S7": "…", "S9": "…" },
  "valid": true
}
```

## Revision of 2026-12-24 (#440), written before its run

#440 tests a unit that is split: the Notes editor arrives with the page and its preview on first
use. The protocol assumed that a unit arrives whole. No threshold changes. For a split unit:

- **ready(P2)** stays `shown` after `mounted`: the editor can be used. That alone would hide the wait
  for the preview, so a second reading, **P2 with its preview**, ends when the preview is mounted
  (`acquired` of `code:notes-preview`). M4 and M5 judge **both** readings by the same bounds. For a unit
  that arrives whole, both readings are equal.
- **F and G5** refer to the part that has not arrived. The error state and Retry must appear in the
  preview's place, and the editor must stay usable.
- **Close before arrival** closes the panel while the preview is on its way.
- **Stale build**: the second build must differ in the part that loads on use.

## 10. Open points for the dependent pieces

- AFS-01 (#362) fixed the event contract; if AFS-04 changes it, §2 item 4 changes in the same pull request.
- AFS-04 (#365) chooses P1, P2 and T1, the variant switch, and computes the deferrable set from its
  build manifest.
- AFS-06 (#367) defined C4's behaviour: after a failed retry the failure state offers Reload page, and saved edits survive it ([scenarios.md](scenarios.md) §5).
- AFS-07 (#368) ran the protocol with the runner in `scripts/afs/playground-benchmark/` and reported against §8 unchanged: [benchmark.md](benchmark.md).
- AFS-15 (#393) repeated it after #390 and #392, with S8 and S9 on both viewports. EE-42 (#440) repeated it with Notes split: [revalidation.md](revalidation.md).
