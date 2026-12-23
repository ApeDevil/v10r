# Feature-loading break-even benchmark (AFS-09)

AFS-09 (#372) of the Adaptive Feature Supply program (#361). It answers one question with
synthetic, repeatable measurements: **when does loading features on demand beat loading them all
up front, and when does it lose?** It compares four loading strategies on identical work, across
the number of features, their size, how many are used, how often the user switches, shared code,
initialization cost, cache state, device, network and session length.

It is a laboratory, not the Desk. Nothing here is imported by the app, served by a build, or
deployed. The fixtures are generated in memory at run time and served from a local HTTP/2 server
on `localhost`; no request leaves the machine. Real Desk evidence belongs to AFS-07 (#368), which
runs the protocol in [docs/afs/measurement.md](../../../docs/afs/measurement.md) on the playground
of AFS-04 (#365). This benchmark borrows that protocol's method (fresh contexts, cache conditions
made rather than cleared, A/A noise floor, medians with quartiles, unknowns stated) and adapts it
to a synthetic subject.

## Evidence labels

| Label | Here |
|---|---|
| **observed (synthetic)** | measured in headless Chromium against the generated fixtures: bytes, times, counts |
| **simulated** | measured under emulated network and CPU (profiles N1, N2) |
| **inferred (model)** | computed by [`transfer-model.ts`](transfer-model.ts) from coefficients fitted to the observed runs; used for points too slow to measure and for the closed-form break-even |
| **unknown** | not observable here: real-phone CPU and energy, per-feature memory, CDN behaviour, field data |

No figure from this benchmark is Desk evidence. A Desk decision needs AFS-07's measurements.

## The four strategies

All four run the same page runtime ([`page-runtime.ts`](page-runtime.ts)) over the same generated
features ([`fixture-world.ts`](fixture-world.ts)); only what is fetched when differs.

| Strategy | Code at startup | On first use of a feature | After use |
|---|---|---|---|
| **eager** | one bundle with every feature and every shared dependency, as a bundler emits when everything is a static import | create the instance | instance stays |
| **lazy** | runtime with the chunk manifest only | `import()` the feature's chunk, which imports its context's shared dependency | instance stays |
| **adaptive** | same as lazy | same as lazy, then prefetch the rest of the feature's context in the background | instances unused for more than 4 steps, and all but the latest after 1 s idle, are disposed (code stays retained, as browsers cannot unload modules); reuse re-creates them |
| **hybrid** | a bundle with the common features (10 % of the catalog, at least 1, at most all) and static imports of their shared dependencies | lazy for the rest | instance stays |

Every feature does the same deterministic work in every strategy; a digest over all results
checks **task parity** in every trial. An active instance runs a 250 ms heartbeat (idle work);
disposing it stops the heartbeat.

## Fixtures

- A feature is generated JavaScript of the requested size (functions with random constants, gzip
  ratio about 0.25, against 0.28 for minified three.js), so it is parsed and compiled like code,
  not skipped like a string.
- Features are grouped in **contexts** of five. A share of each feature's size (default 20 %) lives
  in one dependency shared by its context.
- Initialization cost is a fixed number of hash-loop iterations, so CPU throttling scales it.
- Files are content-hashed and immutable; the HTML is `no-cache` with an ETag. A **partial deploy**
  changes the stated share of features: their chunks get new names, and so does every bundle that
  contains one of them (the eager bundle always, the hybrid bundle only when a common feature
  changed) and every runtime manifest.
- The server compresses with gzip level 6 and speaks HTTP/2 over TLS with a throwaway self-signed
  certificate that Chromium is told to trust by its public-key hash, so the HTTP cache works as it
  would on a real origin.

## Conditions

| Profile | Network | CPU | Label |
|---|---|---|---|
| N0 | loopback | 1× | observed |
| N1 | 150 ms latency, 1.6 Mbit/s down (slow phone) | 4× | simulated |
| N2 | 40 ms latency, 20 Mbit/s down (desktop broadband) | 1× | simulated |

| Cache | How it is made |
|---|---|
| cold | a new browser context: empty cache |
| warm | in a new context, the same session runs once unthrottled, the page closes, the measured page opens |
| partial-10, partial-50 | as warm, then the server switches to a deploy where 10 % or 50 % of features changed |

Nothing is cleared: every trial gets its own context, which is discarded.

## Metrics

Per trial ([`trial-record.ts`](trial-record.ts)):

| Metric | Definition |
|---|---|
| initial bytes | browser transfer size (Resource Timing, headers included, 0 when served from cache) of every response that started before the runtime was ready |
| total bytes | the same for the whole session including idle |
| startup | navigation start to the runtime ready (startup code fetched and evaluated) |
| first-use wait | per used feature, the time from request to result on its first use, including fetch, evaluation and creation; reported as a sum |
| repeat use | median time of every later use |
| session wait | startup plus the sum of all step times: the time a user spends waiting for code in the session |
| idle work | heartbeat callbacks and main-thread task time (DevTools `TaskDuration`) during a 1.5 s idle window after the task (4 s in the session series) |
| cleanup | instances still active at the end, modules retained, instances disposed and re-created |
| cache reuse | responses served from cache (transfer 0) |
| loader overhead | runtime module size (manifest included) and the bookkeeping time the loader spends after each use |
| heap | JS heap after a forced collection: indicative, whole page only |

The server's own count of body bytes is kept beside the browser's figures as a cross-check.

## Matrix

[`matrix.ts`](matrix.ts) defines bounded, representative points; each series varies one thing
around a default (10 features of 50 KB, 2 or 3 used, 20 % shared, interleaved switching, 20 ms
think time between steps).

| Series | Varies |
|---|---|
| counts | available/used 2/1, 10/2, 50/3, 100/5, 100/100 at 10 KB and 100 KB per feature, N0 N1 N2 |
| available | 2 to 100 available with the same 2 used and the same 10 steps |
| size | 1 KB to 5 MB per feature, 10 available, 2 used |
| utilization | 1 to 20 used of 20 |
| switching | blocked, interleaved, random order of 5 used features, with a high initialization cost |
| sharing | 0 %, 50 %, 90 % of code in shared dependencies |
| init | initialization cost 0, 3 M and 30 M loop iterations |
| cache | cold, warm, partial-10, partial-50 with 50 features |
| session | 10, 60, 300 steps |
| locality | 5 used features in one context, or one in each of five contexts |
| noise | A/A: eager against eager |

Points whose eager download would take more than 45 s under the profile are not measured; the
model predicts them. After the base run, [`refinement.ts`](refinement.ts) adds midpoints where the
best strategy for startup or session wait changes between two neighbouring points of the size,
utilization and available series.

Trials: 5 per strategy and point, strategies interleaved in a seeded order, each in a fresh context,
after one discarded warm-up trial per point. A trial with a page error, a console error, a failed
response or a foreign origin is invalid and repeated once.

## Running it

```bash
bun install                                   # fresh container
CHROMIUM_PATH=/opt/pw-browsers/chromium bun run afs:break-even -- --series all \
  --out scripts/afs/break-even/results/raw/base.jsonl
CHROMIUM_PATH=/opt/pw-browsers/chromium bun run afs:break-even -- --series refine \
  --from scripts/afs/break-even/results/raw/base.jsonl --out scripts/afs/break-even/results/raw/refine.jsonl
bun run afs:break-even:report -- scripts/afs/break-even/results/raw/base.jsonl.gz \
  scripts/afs/break-even/results/raw/refine.jsonl.gz
```

`--series` takes a comma list of series names, `--trials` overrides the trial count and `--seed`
the order. The runner writes JSON lines, one object per trial; the committed raw files are those,
gzipped (`gzip -9`), and the report reads both forms. On four cloud cores the base run took about
two hours and the refinement half an hour; keep the machine otherwise idle while it runs.

## Results

[`results/report.md`](results/report.md) is generated: every point, every metric, every verdict,
the noise floor, the model check and the model-only predictions. Run of 2026-12-22 with this
harness on top of commit 975f31b (the report names that base commit; later edits to the harness
were formatting and labels only): 126 points (110 base, 16 refinement midpoints), 2,580 trials, none invalid, task parity
held in every trial, one point (5 MB features on N1) left to the model. A/A noise floor of a time
metric: 16.8 % on N0, 8.6 % on N1, 1.4 % on N2.

What follows reads those numbers. Every statement is **observed (synthetic)** unless it says
**simulated** (N1, N2) or **model**, and none of it is Desk evidence.

### Where each strategy wins, loses or is inconclusive

| Measure | eager | lazy | adaptive | hybrid |
|---|---|---|---|---|
| Initial bytes and startup | loses every cold point; ties only in the warm cache (0.3 KB for all) and, for startup time, with tiny catalogs (10 features of 1 KB) | best or tied in every point | best or tied in every point | loses: it ships its common set and pays one more round trip at startup |
| First-use wait | wins or ties in every point | loses in every point but one | loses: prefetch helps later uses in a context, hurts when it competes with the next fetch | ties eager when its common set holds the used features, loses otherwise |
| Session wait (startup plus every wait) | wins when little code is unused or most features are used | rarely best alone; ties often | best on fast links with clustered use; loses on slow links when prefetch competes, and with scattered use | best on slow links when the used features are the common ones and few |
| Total bytes | wins only when every feature is used (one bundle, fewer headers: 2,139 against 2,209 KB at 100/100) | best or tied in most points | loses: it downloads what it prefetches | ties lazy unless the common set holds unused features |
| Idle work and cleanup | loses: every used instance keeps working | loses, same | wins in 113 of 126 points: suspension leaves one instance | loses, same |
| Partial deploy (cache) | loses: any change re-sends the whole bundle (553 KB of 553 KB after a 10 % change) | best: re-sends only changed chunks that are used (2.7 KB, 13.7 KB after 50 %) | ties lazy on startup, pays its prefetch | re-sends its bundle when a common feature changed (56 KB after 50 %) |

Inconclusive results are real here: on N0 the noise floor is 16.8 %, so most N0 session-wait
differences under about 10 ms are ties.

### The crossovers

Session wait is where the strategies trade places. The refinement points bracket each crossover.

| Question | N0 loopback | N1 slow phone (simulated) | N2 broadband (simulated) |
|---|---|---|---|
| Feature size, 2 of 10 used | eager wins to 3.2 KB, ties at 10 and 31.6 KB, loses from 100 KB | eager wins to 10 KB, ties at 31.6 KB, loses from 100 KB | eager wins to 100 KB, loses from 316 KB |
| Same work, 2 used, 50 KB each | eager ties to 5 available, loses from 7 | eager wins to 5 available, ties at 7, loses from 10 | not measured |
| Utilization, 20 features of 50 KB | on-demand wins to 4 used (20 %), ties at 6 and 8, eager wins from 12 (60 %) | on-demand wins to 4 used (20 %), eager ties at 6, eager wins from 8 (40 %) | not measured |
| Every feature used (100/100) | eager wins or ties | eager wins (2.3 s against 11.5 s adaptive, 21 s lazy at 10 KB) | eager wins |

In unused compressed code, the N1 crossover sits between about 66 and 210 KB, the N2 one between
about 210 and 660 KB. The model (median error 7 %, largest 42 %, against 207 measured N1 and N2
values) puts the break-even at about **28 KB of unused compressed code per extra request on the
critical path on N1, and 80 KB on N2**: one bandwidth-delay product plus the evaluation the
deferred code would have cost. Each first use of a lazy feature costs one round trip, two when its
shared dependency is not loaded yet; with two used features in one context that is three requests,
about 83 KB on N1 and 240 KB on N2, inside the measured brackets.

### What moves the crossover

- **Available count with the work held fixed** moves only eager: its startup grows with every
  feature (6.1 s at 100 available on N1), while lazy and adaptive stay at about 520 ms and the
  manifest grows by 23 bytes per feature (3.1 KB at 2, 5.3 KB at 100, uncompressed).
- **Used count** moves only on-demand loading: each first use is a round trip a user waits for.
  At 100 of 100 used on N1, lazy waits 21 s where eager waits 2.3 s.
- **Shared dependencies** shrink eager's penalty (133 KB at 0 % shared, 41 KB at 90 %) and add a
  waterfall step to the first lazy use in each context; on N1 eager wins session wait at 50 % and
  90 % sharing.
- **Initialization cost** is paid on first use in every strategy here, so a large one evens them
  out (30 M iterations on N0: all four tied). It separates them only where adaptive suspension
  re-creates instances.
- **Switching** matters only to adaptive: with random order over five features, suspension
  re-created instances a median of 9 times in 40 steps and adaptive lost session wait on N0 (101 ms against
  69 eager). Blocked or round-robin order within its four-step window cost nothing.
- **Context prefetch** pays when the used features sit in one context and the link is fast
  (50/3 and 100/5 at 100 KB on N0: best session wait). It costs on slow links and with
  scattered use: 293 KB instead of 74 KB and 3.4 s instead of 2.5 s session wait (50/5 scattered,
  N1), and 6.2 s instead of 3.3 s with 1 MB features on N1, because prefetch traffic delays the
  next feature the user asks for.
- **Hybrid** wins on slow links when its common set is the used set and small (10/2 to 50/2 and
  50/3 on N1), and loses as its common set (10 % of the catalog) grows past what is used (100/2
  on N1: 1,270 ms against 1,158 lazy). It also pays a fourth startup round trip, because its
  bundle imports its shared dependency; preload hints would remove that and are not modelled.
- **Cache**: warm, every strategy transfers 0.3 KB (the HTML revalidation) and on-demand still
  starts faster because it evaluates less (209 against 292 ms on N1). After a partial deploy,
  eager re-downloads everything; on-demand re-downloads only what changed and is used.
- **Session length** barely moved the ranking between 10 and 300 steps (adaptive best at 10,
  tied with eager at 60 and 300); idle work did not grow with it, because instances are created
  once.
- **Loader overhead** is small: a 23-byte manifest entry per feature and a median of 1.2 ms of
  bookkeeping per adaptive session (0 for the others). The real overhead of on-demand loading is
  the round trip per first use, not the loader.

### Unknown or not shown

- Real phones and their CPU, energy and memory: N1 is DevTools throttling of a server CPU.
- Per-feature memory: the heap figure is whole-page and indicative (eager 2.2 MB against 1.5 MB at
  50 features).
- HTTP/3, a CDN, TCP slow start, connection limits beyond one HTTP/2 connection, Brotli: the model
  ignores them and the server uses gzip only.
- Bundler preload hints and service workers, which would change hybrid's startup and the warm
  cases.
- Real UI rendering and real user think time: the workload is a script with 20 ms between steps.

None of this is a recommendation for the Desk. Adoption rules belong to #373 and need AFS-07's
real Desk evidence (#368).
