# Can a stranger adopt the Velocity patterns?

Trials of 24 December 2026 for issue #432. Library revision `d78c455`. No product surface reads this directory.

**Decision: yes for the twelve records tried, also without SvelteKit, Redis and Vercel. The cards should name better files and say how the
parts fit together.** Six fresh workers, given only the cards and their links, each built a working solution in a blank project and passed every
hidden check. With a one-page guide six others opened 19 library files instead of 49, but were not faster and not more correct. One of them failed
a check because a sentence in the guide was wrong. The other twelve records were assessed, not tried.

## All 24 records

`reconciliation.json` holds every record with its earlier review and the files its cited code pulls in without naming them. Earlier adoption
results were the reviewer's own: 13 read-throughs and 11 self-checks. None was independent, so nothing was repeated.

| Record | Now | Uncited files |
|---|---|---|
| `hierarchical-cache`, `stale-while-revalidate`, `singleflight` | Tried together: `shared-cache` | 119, 8, 3 |
| `bounded-work-coalescing` | Tried: `expensive-exports` | 3 |
| `resilience-policy`, `deadline-propagation` | Tried together: `dependency-guard` | 16, 128 |
| `critical-path-deferred-tail`, `latency-tracing` | Tried together: `answer-first` | 150, 206 |
| `main-thread-budget`, `idle-work` | Tried together: `busy-page` | 23, 191 |
| `heavy-dependency-quarantine`, `performance-budget-ratchet` | Tried together: `size-gate` | 196, 4 |
| `no-waterfall-loading`, `asset-delivery-pipeline`, `screen-read-model` | Assessed. Next candidates: 215, 173 and 167 | |
| `scenario-harness`, `side-effect-free-components`, `intent-driven-execution` | Assessed | 21, 10, 3 |
| `query-budget`, `critical-rendering-path`, `virtualized-rendering` | Assessed | 2, 1, 1 |
| `compute-locality`, `intent-preloading`, `optimistic-mutation` | Assessed. Nothing hidden | 0 |

Chosen for scheduling and caching (required by the issue), for many uncited files, and for rules that break only under load or failure, which is what
the memory, main-thread and page-size studies of this program kept finding (#399, #401, #398).

## Method

1. `needs.md`, `checks/` and `examples/` were written and committed before the first trial. A blank project passes none of the checks, except two of 13
   in `size-gate`: the library is unchanged, and without a build there is no verdict. No worker saw the checks or the author's examples.
2. **Card only**: one new worker per need, with `worker-instructions.md`, a blank project (Node 22, TypeScript; Vite 8.3.5 for the last two), the
   local MCP package and a reader for the cards' links. Every read was logged.
3. The reports became `guides/`, committed before the retry.
4. **Card and guide**: six new workers, same needs, same blank projects. After the guide for `answer-first` was corrected, one more tried it.
5. All thirteen results were scored at least three times, and the four Node ones once more on one processor core shared with a
   busy loop, with a 64 MB heap (`checks/constrained.mjs`). The page is always judged with its processor slowed six times. Results never changed between runs.

Synthetic data only: a store, vendors, a renderer and a clock inside the test process, generated log files, a generated chart library of 53 KB.

## Results

Card only → card and guide, one worker each. Lab values. Details and every reported gap: `trials.json`.

| Need | Checks passed | Worked on try | Library files opened | KB read | Seconds | Tokens (thousand) | Setup |
|---|---|---|---|---|---|---|---|
| `shared-cache` | 19 → 19 of 19 | 1 → 2 | 8 → 3 | 82 → 33 | 230 → 250 | 139 → 129 | none |
| `expensive-exports` | 12 → 12 of 12 | 1 → 1 | 3 → 3 | 61 → 18 | 80 → 104 | 105 → 108 | none |
| `dependency-guard` | 20 → 20 of 20 | 1 → 1 | 10 → 4 | 92 → 36 | 255 → 211 | 138 → 125 | none |
| `answer-first` | 13 → **12** of 13 | 1 → 1 | 5 → 3 | 74 → 17 | 125 → 119 | 118 → 109 | none |
| `busy-page` | 15 → 15 of 15 | 2 → 2 | 16 → 4 | 127 → 12 | 245 → 240 | 133 → 112 | Vite setting `worker.format` |
| `size-gate` | 13 → 13 of 13 | 1 → 1 | 7 → 2 | 143 → 67 | 182 → 215 | 136 → 117 | a small Vite plugin; with the guide also `jsdom` |
| **Sum** | 92 → 91 of 92 | | 49 → 19 | 579 → 183 | 1,117 → 1,139 | 769 → 700 | |

**The failed check.** The guide said that a slow staff check "means no". The worker obeyed and gave staff no steps when the check took 80 ms.
The guide now says to wait for the answer; a further worker with it passed 13 of 13 in 116 seconds.

"KB read" includes the cards and leaves out the guide, about 3 KB. "Worked on try" is the worker's own statement. With one worker per cell, seconds and tokens show a
direction, not a size.

**Do the checks notice a fault?** `plant-faults.mjs` puts 21 faults into the examples, one at a time. At first four of 20 went unnoticed; the checks
were tightened, see below. Now all 21 are caught.

## What the cards do not say

| Records | Found by the workers |
|---|---|
| Cache | A time limit per store call and one for the calculation; reading the store again after winning the claim; a claim that lasts as long as the work; how to build a key from structured input |
| `bounded-work-coalescing` | Copy the job before building its identity; all who joined share one changeable result; `errors.ts` |
| Resilience, deadline | The parts do not nest: see the first fault below. Record the failure before giving the place back |
| Deferred tail, tracing | The wrapper starts the work at once, before the answer; steps must not go into an answer that caches store; cleaned names can collide |
| `main-thread-budget`, `idle-work` | `model-evaluator.ts` and `when-idle.ts` are the files that matter, neither is named; a time limit for a silent worker; a worker reading a stream must pause or `terminate()` comes late |
| Quarantine, ratchet | The build has to record its own mode; an `import()` that runs while loading escapes a walk over static imports; what to show when the import fails |

## Faults found in v10r

Not changed here: they lie outside this directory. "Run" means reproduced against the library code.

| Where | Fault | Checked |
|---|---|---|
| `bulkhead.ts` with `http/deadline.ts` | `deadline.run` inside `bulkhead.run` frees the place at the time-out while the work goes on: with one place, four ran at once. The other way round, work started after its caller gave up; since #427 the caller passes its signal to `bulkhead.run` and leaves the queue | Run |
| `bulkhead.ts`, `work-coalescing.ts` | `Math.max(1, limit)` turns `NaN` into no limit | Run for the first, same line read in the second |
| `breaker.ts` | One success forgets all failures, so a dependency that fails every second call never opens it. The card says failures are counted in a window | Run |
| `retry.ts` | When its own failure opens the breaker, the caller gets the refusal, not the dependency's error, although the work ran | Run |
| `cache/swr.ts` | The claim lasts at most as long as the TTL: a longer calculation is started by a second process. The store is read before the claim, not after | Read |
| `cache/tiered.ts` | The jitter is rounded to whole seconds and vanishes for a TTL of a few seconds | Read |
| `platform/after-response.ts` | Calls the work before the answer is out; its synchronous part delays it | Read |
| `http/request-timing.ts` | Two cleaned names can be equal; steps beyond 64 vanish without a word | Read |
| `workers/model-evaluator.ts` | No time limit for a worker that never answers | Read |
| `scripts/perf/snapshot.ts` | Records `NODE_ENV` of the measuring script, not of the build. `validate:build` sets both, so only a call by hand is affected | Read |

## Proposed card changes for #445

| Record | Change |
|---|---|
| `hierarchical-cache` | Docs: drop `redis.md` and `caching.md` as entry points. Say: a time limit per store call, a canonical key for structured input. Correct "skip the local tier per user": not when the store may be missing or down |
| `stale-while-revalidate` | Correct the note on the claim: "no longer than the TTL" becomes "as long as the calculation may take, released after success, and the store is read again after winning it" |
| `singleflight` | Say: the limit for the leader's work is the adopter's to add; `singleflight.ts` has none |
| `bounded-work-coalescing` | Code: add `errors.ts`. Say: identity and work from one private copy; the shared result is read-only; refuse an invalid budget |
| `resilience-policy` | Code: add `errors.ts`, drop `ai/providers.ts`. Say: how the four parts are ordered in one attempt (`guides/dependency-guard.md`), and that one success clears the count |
| `deadline-propagation` | Say: inside a bulkhead the place must follow the work, not the wait |
| `critical-path-deferred-tail` | Say: the wrapper starts the work at once; use a later turn when its first part is heavy. A failure log carries no error message |
| `latency-tracing` | Say: never in an answer that a shared cache stores; names unique after cleaning; `unattributed` is exact with the union of the intervals |
| `main-thread-budget` | Code: `workers/model-evaluator.ts` instead of the folder. Say: `terminate()` to cancel, a time limit for silence, pause in long loops |
| `idle-work` | Code: `utils/when-idle.ts` instead of `AppShell.svelte`. Say: a timer beside `requestIdleCallback` |
| `heavy-dependency-quarantine` | Say: warming at idle trades bytes for waiting; leave it out when unused bytes are the problem. Say what to show when the import fails |
| `performance-budget-ratchet` | Say: the build records its mode; place a ceiling between ordinary work and the smallest library to catch, not by percentage |

## Corrections made after seeing results

- After the first round and before the retry: three checks added and two tightened, because planted faults passed. They cover an old value found by a process
  that has just started, an attempt that may outlast the request, a large file picked right after a small one, and the glossary coming without a touch.
- After the retry: one check added, that a cancelled worker really ends. The author's own example failed it (about 600 to 800 ms of further work) and was corrected.
- All results of both rounds were scored again with the final checks; none changed.
- The examples took over what workers did better: unique step names, exact unexplained time, a copied job, the order of claim and read.
- After the retry the guides got additions, marked as such. Only the correction for `answer-first` was tried again.

## Limits

One worker per cell, all the same kind of AI agent as the author, working in a session that knows this repository's rules. They were told not to
open the repository, project memory or other trials; the commands of all thirteen were searched and show none of it. No human adopter, no real Redis, no
second process or server, no Firefox or Safari, no phone. A slowed page does not slow its workers. The checks cover what a need states, not
everything a record claims.

## Run it

`examples/` holds one checked minimal solution per need. With `<repo>` as the path of this repository, whose packages are installed:

```bash
A=<repo>/pattern-library/review/velocity-adoption
node $A/create-project.mjs shared-cache /tmp/shared-cache && cd /tmp/shared-cache
cp $A/examples/shared-cache.ts src/index.ts      # busy-page, size-gate: copy the folder's content; size-gate also needs the script "size": "node scripts/size.mjs"
npm install && npm run build && npm run check
node $A/checks/shared-cache.mjs .                # busy-page, size-gate: set PLAYWRIGHT_CHROMIUM_EXECUTABLE if Playwright has no browser of its own
node $A/checks/constrained.mjs shared-cache .    # one core, 64 MB; the four Node needs
node $A/plant-faults.mjs <folder with one built project per need, named like the need>
bun <repo>/pattern-library/review/foundations-adoption/carry-along.ts velocity       # reconciliation.json, run in the repository
```

The blank page projects install Vite 8.3.5, as in the trials. It has a [security advisory](https://github.com/advisories/GHSA-p4f5-76q4-ffq7) for a development server open to
the network. The trials only build; take 8.3.7 or later for anything else.

A new trial: a blank project, `../data-adoption/kit/` with `LIBRARY_SERVER` (`server.mjs` from `bun run mcp:local:build`), `LIBRARY_REPOSITORY`,
`LIBRARY_REVISION` and `CONSULT_LOG` set in `kit/env.sh`, one section of `needs.md`, `worker-instructions.md`, and a worker that sees nothing else.

## Sources

- [RFC 5861](https://datatracker.ietf.org/doc/html/rfc5861): a stale answer is allowed up to the window, renewing "without blocking", and not served after it. So
  the checks test both ends of the window.
- [W3C Server Timing](https://www.w3.org/TR/2026/WD-server-timing-20261102/): a metric name is a token, and metrics may be kept to authenticated users.
- [Google SRE book, chapter 22](https://sre.google/sre-book/addressing-cascading-failures/): pass deadlines on, randomize the pause, limit retries, keep queues short.
- [MDN, Background Tasks](https://developer.mozilla.org/en-US/docs/Web/API/Background_Tasks_API): idle callbacks are not guaranteed. So the checks remove them and silence them.
- [Vite, backend integration](https://vite.dev/guide/backend-integration): static and dynamic imports in the manifest.
