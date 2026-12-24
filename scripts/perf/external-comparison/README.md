# External comparison: resilience policy against Cockatiel

Answers one question: does Velociraptor's own resilience policy (`#lib/server/resilience`,
`#lib/server/http/deadline.ts`) hold up against an established open library doing the same job?
The alternative is [Cockatiel](https://github.com/connor4312/cockatiel) 4.0.0, chosen because one
package covers all four mechanisms: bulkhead, circuit breaker, retry and timeout.

## Decision

Keep the in-house policy; do not add the dependency. Both meet every shared contract, and the time
either adds per call (at most about 13 µs) is small beside any network call. Cockatiel is better in the
two places listed under [Known differences](#known-differences). Neither implementation is "faster" overall.

## Run it

```bash
bun install --frozen-lockfile --cwd scripts/perf/external-comparison
bun scripts/perf/external-comparison/run.ts --processes 12          # about 2 minutes, prints only
bun scripts/perf/external-comparison/run.ts --processes 12 --write  # re-records the committed result
```

The install fetches one package from the npm registry. After it, nothing leaves the machine. The
library is not a dependency of the application: it lives in this folder's own `package.json` and
lockfile. `external-comparison.gate.test.ts` runs in `validate` without it: it re-checks Velociraptor
and the unprotected control live, and Cockatiel through the recorded result.

## What makes it fair

| Risk ([Raasveldt et al., 2018](https://mytherin.github.io/papers/2018-dbtest.pdf)) | Answer here |
|---|---|
| Different functionality | Ten shared contracts, written as required origin calls and outcome, not taken from either arm's output. Behaviour only one side offers is left out or listed as a difference |
| Checks that cannot fail | An `unprotected` control arm must fail all ten |
| One side badly configured | Same limits on both; Cockatiel gets full jitter, a filter that does not retry refusals, and a time limit on each attempt and on the whole call, because Velociraptor's retry does the same |
| Different toolchains | Both arms bundled by the same tool, unminified, run by the same Node |
| Warm and cold runs mixed | 20,000 warm-up calls, then 30 batches of 2,000. Cold start is not measured |
| Order and noise | One fresh process per arm and round, arm order shuffled, medians with a bootstrap 95 % interval |

## Result

Recorded 2026-12-24 on Node 22.24.0, linux-x64, 4 vCPU (shared cloud host), 12 processes per arm.
Source: [`external-comparison.json`](../../../src/lib/server/perf/external-comparison.json).

Shared contracts met: Velociraptor 10 of 10, Cockatiel 10 of 10, unprotected 0 of 10.

Median nanoseconds per successful call around work that does nothing. The ratio is Velociraptor divided
by Cockatiel, so below 1 means Velociraptor adds less. The last column is a second, separate run.

| Path | Unprotected | Velociraptor | Cockatiel | Ratio (95 % interval) | Second run |
|---|---|---|---|---|---|
| pool | 84 | 175 | 209 | 0.84 (0.64 to 0.95) | 0.82 |
| circuit | 84 | 820 | 294 | 2.79 (2.33 to 2.97) | 2.77 |
| time limit | 68 | 4,786 | 5,172 | 0.93 (0.88 to 1.21), no clear difference | 0.93 |
| retry within a budget | 65 | 5,834 | 12,037 | 0.48 (0.45 to 0.53) | 0.50 |
| circuit around pool around retry | 65 | 7,781 | 12,734 | 0.61 (0.51 to 0.68) | 0.59 |
| refusal by an open circuit | 97 | 2,975 | 3,876 | 0.77 (0.57 to 0.91) | 0.76 |

## Known differences

- **Recovery burst.** Ten callers arrive as the open circuit's waiting time ends and the dependency is
  still down. Velociraptor lets all 10 through, Cockatiel one. `breaker.ts` documents this choice.
- **Abandoned while waiting.** A caller times out in the pool's queue. Cockatiel drops its work;
  Velociraptor's bulkhead takes no abort signal and still runs it. A time limit placed *around* the
  bulkhead therefore wastes a call. The name check, which starts its time limit inside the bulkhead,
  is not affected: an expired limit there starts nothing.

## Limits

- Velociraptor ran without Redis. Its breaker shares state between instances through Redis, which
  adds network round trips per call. The circuit row is its best case, and it already loses that row.
- Cockatiel's breaker keeps its state in one process. Shared state is an advantage of the in-house
  breaker that this comparison does not measure.
- Cockatiel also emits events on every policy, which Velociraptor does not. That is part of its cost.
- One machine, one Node version, sequential calls. The intervals cover variation between processes on
  that machine, not between machines.
- Bundle size is not compared: the in-house modules pull in this application's cache client and error
  handling, so the number would not describe the resilience code.

## Licence

Cockatiel is MIT (© 2019 Connor Peet). Nothing of it is copied or redistributed here. Copying its code
into a project, or shipping a bundle that contains it, requires keeping that notice.
