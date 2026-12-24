# AFS playground benchmark (AFS-07)

AFS-07 (#368) of the Adaptive Feature Supply program (#361), repeated by AFS-15 (#393) and EE-42 (#440). It runs the measurement protocol of
[docs/afs/measurement.md](../../../docs/afs/measurement.md) on the two playground pages of
[docs/afs/playground.md](../../../docs/afs/playground.md): `/showcases/supply/desk/eager` (E) and
`/showcases/supply/desk/adaptive` (A). The reading of the results, the deviations, the unknowns and
the recommendation are in [docs/afs/revalidation.md](../../../docs/afs/revalidation.md); the first run is read in
[docs/afs/benchmark.md](../../../docs/afs/benchmark.md).

It is a lab tool. Nothing here is imported by the app or served by a build. It drives headless
Chromium against a local server and refuses any origin that is not local; no request leaves the
machine. The synthetic counterpart is [`../break-even`](../break-even/README.md) (AFS-09), whose
thresholds are not Desk results.

## Files

| File | Owns |
|---|---|
| [`run.ts`](run.ts) | the runner: suites, arms, seeded trial order, browser contexts per cache condition, throttling, validity checks, resume of an interrupted run |
| [`task-script.ts`](task-script.ts) | the task script S0–S10 and the scenarios: failure and retry, rapid switching, close before arrival, restored state, offline, stale build; the expected sheet state, derived from the fixture |
| [`idle-recorder.ts`](idle-recorder.ts) | the injected recorder of timers, animation frames and observer callbacks, used only in the recorder arm |
| [`trial-line.ts`](trial-line.ts) | the shape of one recorded trial and the reader of raw files |
| [`report.ts`](report.ts) | compacts raw trials into `results/<run>/raw/*.jsonl.gz` and generates `results/<run>/report.md` |
| [`compare.ts`](compare.ts) | generates `results/comparison.md` from the reports of several runs |
| [`transport.ts`](transport.ts) | opens Notes over HTTP/1.1 and HTTP/2 through the same local proxy and generates `results/transport.md` |

## Suites

| Suite | What it runs |
|---|---|
| `head` | arms E, E2 and A in one shuffled order: cold load (C0) and reload (C1) in one session, then E and A as a return visit (C2) on a persistent profile. Short idle windows |
| `full` | plain, recorder and inspector arms of both variants plus E2 in one shuffled order, cold load only, with the protocol's idle windows (10 s, 10 s, 30 s) |
| `scenarios` | per variant: `failure`, `rapid-switch`, `close-before-arrival`, `restored-state`, and with `--build` `offline`, with `--new-build` `stale-build` |

Profiles: `N0` loopback, `N1` simulated slow phone (150 ms latency, 1.6 Mbit/s down, 4× CPU).
Viewports: `1440x900`, and `390x844` with touch and a mobile user agent.

## Running it

```bash
bun install
set -a; . ./.env.placeholder; set +a
BOT_DETECTION_MODE=live NODE_ENV=production bun run build

mkdir -p /tmp/afs/b1 && cp -r .vercel /tmp/afs/b1/
(cd /tmp/afs/b1 && VERCEL=1 VERCEL_ENV=production \
  node --experimental-strip-types "$OLDPWD/scripts/perf/serve-build-output.ts" --port 4180 &)

bun run afs:playground -- --suite head --trials 15 --profiles N0 --out /tmp/afs/raw/head-n0.jsonl
bun run afs:playground -- --suite head --trials 15 --profiles N1 --out /tmp/afs/raw/head-n1.jsonl
bun run afs:playground -- --suite full --trials 8 --profiles N0 --out /tmp/afs/raw/full.jsonl
bun run afs:playground -- --suite scenarios --trials 3 --profiles N0,N1 \
  --build /tmp/afs/b1 --new-build /tmp/afs/b2 --out /tmp/afs/raw/scenarios.jsonl

bun run afs:playground:report -- --run <name> --from /tmp/afs/raw
bun run afs:playground:compare -- <older run> <newer run>
bun run afs:playground:transport -- --builds <name>=http://localhost:4180,<name>=http://localhost:4181 --trials 15
```

`--origin` (default `http://localhost:4180`), `--viewports`, `--seed` (default 368) and `--sha` are
optional. `--new-build` is a second build output whose Notes fixture differs, for the stale-build
scenario; the offline and stale-build scenarios serve their builds themselves on port 4182 so they
can stop the server. Running a suite again with the same `--out` fills in trials a fault stopped or a validity check voided.

Run one suite at a time on an otherwise idle machine: a second process on the same cores moves
every time metric. The run of 2026-12-23 took about five hours on four cloud cores.

## Results

Each run has its directory, named after the measured commit: [`0768a2b`](results/0768a2b/report.md) (#368),
[`0768a2b-again`](results/0768a2b-again/report.md) (the same code on the machine of #393),
[`d9d1f00`](results/d9d1f00/report.md) (#393), [`787cb74`](results/787cb74/report.md) and
[`3c2388c`](results/3c2388c/report.md) (#440, before and after), and
[`d9d1f00-again`](results/d9d1f00-again/report.md) (the code of #393 on the machine of #440). Reports and [`comparison.md`](results/comparison.md) are generated and
not edited by hand. The machine differs between runs, so measure the older build again before
reading milliseconds across runs.
Raw files keep every trial's metrics; full request lists are kept for the first three trials of
each arm.
