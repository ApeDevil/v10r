# AFS playground benchmark (AFS-07)

AFS-07 (#368) of the Adaptive Feature Supply program (#361). It runs the measurement protocol of
[docs/afs/measurement.md](../../../docs/afs/measurement.md) on the two playground pages of
[docs/afs/playground.md](../../../docs/afs/playground.md): `/showcases/supply/desk/eager` (E) and
`/showcases/supply/desk/adaptive` (A). The reading of the results, the deviations, the unknowns and
the recommendation are in [docs/afs/benchmark.md](../../../docs/afs/benchmark.md).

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
| [`report.ts`](report.ts) | compacts raw trials into `results/raw/*.jsonl.gz` and generates `results/report.md` |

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

bun run afs:playground:report -- --from /tmp/afs/raw
```

`--origin` (default `http://localhost:4180`), `--viewports`, `--seed` (default 368) and `--sha` are
optional. `--new-build` is a second build output whose Notes fixture differs, for the stale-build
scenario; the offline and stale-build scenarios serve their builds themselves on port 4182 so they
can stop the server. Running a suite again with the same `--out` fills in trials a fault stopped or a validity check voided.

Run one suite at a time on an otherwise idle machine: a second process on the same cores moves
every time metric. The run of 2026-12-23 took about five hours on four cloud cores.

## Results

[`results/report.md`](results/report.md) is generated from `results/raw/` and is not edited by hand.
Raw files keep every trial's metrics; full request lists are kept for the first three trials of
each arm.
