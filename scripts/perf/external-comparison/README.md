# External comparison: resilience policy against Cockatiel

Answers one question: does Velociraptor's own resilience policy (`#lib/server/resilience`,
`#lib/server/http/deadline.ts`) hold up against an established open library doing the same job?
The alternative is [Cockatiel](https://github.com/connor4312/cockatiel) 4.0.0, chosen because one
package covers all four mechanisms: bulkhead, circuit breaker, retry and timeout.

## Decision

Keep the in-house policy and do not add the dependency. Cockatiel is a sound alternative, not a worse one.

- Both meet all eleven shared contracts.
- Cockatiel adds less time on the circuit, the time limit and calls that combine them. The gap is a few
  microseconds per call, which matters little beside a network call.
- The in-house breaker can share its state between instances through Redis, and the in-house retry never
  calls the dependency after the caller was refused.
- Each side is better on part of the [known differences](#known-differences).

## Run it

```bash
bun install --frozen-lockfile --cwd scripts/perf/external-comparison
bun scripts/perf/external-comparison/run.ts --processes 14          # about 2 minutes, prints only
bun scripts/perf/external-comparison/run.ts --processes 14 --write  # re-records the committed result
```

The install fetches one package from the npm registry. After it, nothing leaves the machine. The
library is not a dependency of the application: it lives in this folder's own `package.json` and
lockfile. `external-comparison.gate.test.ts` runs in `validate` without it: it re-checks Velociraptor
and the unprotected control live, and Cockatiel through the recorded result. The record carries a digest of the
comparison's sources, so changing an arm or a contract fails the gate until it is recorded again.

## What makes it fair

| Risk ([Raasveldt et al., 2018](https://mytherin.github.io/papers/2018-dbtest.pdf)) | Answer here |
|---|---|
| Different functionality | Eleven shared contracts, written as required origin calls and outcome, not taken from either arm's output. Behaviour only one side offers is left out or listed as a difference |
| Checks that cannot fail | An `unprotected` control arm must fail all eleven |
| One side badly configured | Same limits on both. Cockatiel gets full jitter, a filter that does not retry refusals, a time limit on each attempt and on the whole call, and `abortOnReturn: false`, because Velociraptor does the same. Its default aborts the signal after every success and cost it two to three times as much here |
| Different toolchains | Both arms bundled by the same tool, unminified, run by the same Node |
| Warm and cold runs mixed | 20,000 warm-up calls, then 30 batches of 2,000. Cold start is not measured |
| Order and noise | One fresh process per arm and round, arm order shuffled, medians with a bootstrap 95 % interval |

## Result

Recorded 2026-12-24 on Node 22.24.0, linux-x64, 4 vCPU (shared cloud host), 14 processes per arm.
Source, with intervals per arm: [`external-comparison.json`](../../../src/lib/server/perf/external-comparison.json).

Shared contracts met: Velociraptor 11 of 11, Cockatiel 11 of 11, unprotected 0 of 11.

Median nanoseconds per call around work that does nothing. The ratio compares *added* time (the
unprotected time is subtracted from both), Velociraptor divided by Cockatiel: below 1 means
Velociraptor adds less.

| Path | Unprotected | Velociraptor | Cockatiel | Added-cost ratio (95 % interval) | Reading |
|---|---|---|---|---|---|
| pool | 87 | 176 | 203 | 0.76 (0.58 to 1.32) | leans to Velociraptor |
| circuit | 87 | 819 | 301 | 3.42 (2.70 to 3.88) | Cockatiel adds less |
| time limit | 70 | 4,843 | 1,781 | 2.79 (2.50 to 3.01) | Cockatiel adds less |
| retry within a budget | 65 | 5,701 | 4,191 | 1.37 (1.31 to 1.42) | leans to Cockatiel |
| circuit around pool around retry | 68 | 7,802 | 4,605 | 1.70 (1.65 to 2.11) | Cockatiel adds less |
| refusal by an open circuit | 97 | 2,929 | 3,958 | 0.73 (0.56 to 0.77) | leans to Velociraptor |

"Leans" marks a row whose interval includes 1 in this run or in the second run made straight after it.
The second run put every ratio on the same side of 1. Medians still moved by up to 76 % between the two on this
shared host, so read the direction, not the digits.

## Known differences

- **Recovery burst.** Ten callers arrive as the open circuit's waiting time ends and the dependency is
  still down. Velociraptor lets all 10 through, Cockatiel one. `breaker.ts` documents this choice.
- **Abandoned while waiting.** A caller times out in the pool's queue. Cockatiel drops its work;
  Velociraptor's bulkhead takes no abort signal and still runs it. A time limit placed *around* the
  bulkhead therefore wastes a call. The name check, which starts its time limit inside the bulkhead,
  is not affected: an expired limit there starts nothing.
- **Late attempt.** The budget ends during a retry's backoff. Cockatiel finishes the wait and calls the
  dependency once more, after the caller was already refused. Velociraptor does not start a wait that
  outlasts the budget.

## Where the time goes

`deadline.ts` builds its `DeadlineExceededError`, with a stack trace, before every call, including calls
that succeed. Building it only when the timer fires took the time limit from about 5.6 µs to 1.4 µs in a
scratch copy (median of five processes each), below Cockatiel. That module is outside this comparison,
so the change is proposed, not made.

## Limits

- Velociraptor ran without Redis. Its breaker shares state between instances through Redis, which
  adds network round trips per call. The circuit row is its best case, and it already adds more time than Cockatiel there.
- Cockatiel's breaker keeps its state in one process. Shared state is an advantage of the in-house
  breaker that this comparison does not measure.
- One machine, one Node version, sequential calls. The intervals cover variation between processes on
  that machine, not between machines.
- Bundle size is not compared: the in-house modules pull in this application's cache client and error
  handling, so the number would not describe the resilience code.

## Licence

Cockatiel is MIT (© 2019 Connor Peet). Nothing of it is copied or redistributed here. Copying its code
into a project, or shipping a bundle that contains it, requires keeping that notice.
