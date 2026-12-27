# Can the page index a person's documents without help from a server?

Making a project searchable on the device, on the page and in a worker, and the same job at a simulated service:
AW-08 (#605) of Adaptive Workspace & Resources (#597). The code under test is [`src/lib/workspace/`](../../../src/lib/workspace/README.md#running-a-job).

**Decision.** Index in a worker. No remote service is needed for this job at any size measured here.

- **One large document is why.** A table of 6.9 MB holds the page for 263 ms; with a worker the page stands still for 27 ms. A person who cancels halfway is heard 100 ms late on the page, after the work is already done, and at once with a worker.
- **A worker is not faster.** It takes 2.5 times as long for 100 notes and twice as long for 5,000, because each document is handed over by itself. That keeps at most one document on its way and lets progress be told.

## Times

Milliseconds, median (lowest to highest) of 9, order alternating. Same documents as in [workspace-storage](../workspace-storage/README.md):
100 notes of 2 KB, 5,000 notes of 4 KB (21 MB), 100 notes with a table of 6.9 MB. Starting the worker is included.

| | Whole job | Longest standstill of the page | Page busy in all | Cancel halfway: ended after |
|---|--:|--:|--:|--:|
| 100 notes, page | 11 (8–13) | 0 | 11 | 0 |
| 100 notes, worker | 26 (24–34) | 0.1 | 8 | 0 |
| 5,000 notes, page | 784 (743–1,003) | 7 (2–48) | 776 | 0 |
| 5,000 notes, worker | 1,530 (1,179–1,764) | 2 (0–41) | 491 | 0.3 |
| table, page | 277 (252–316) | 263 (238–302) | 278 | 100 (91–158), job finished |
| table, worker | 312 (293–450) | 27 (24–33) | 44 | 0 |

"0" is below what the timer can tell apart. The 27 ms left with a worker are reading the table, measuring and copying it to the worker; that is still more than one frame.
Both places found the same documents in every round.

## What was sent

Counted in the browser and at the receiving server, on a page with a real question on screen:

| Case | Asked | Requests | Used |
|---|---|--:|--:|
| not allowed (the default), offline, allowance used up, allowance not readable | no | 0 | 0 |
| declined, closed with Escape | yes | 0 | 0 |
| connection lost while the question was open, then agreed | yes | 0 | 0 |
| agreed | yes | 1 | as estimated |
| indexed on the device, connection cut after the worker had started | no | 0 | 0 |

## Limits

- One machine, headless Chromium 159, documents in memory. Not measured: phones, other browsers, a real folder, other work beside it, energy, memory of the index.
- The worker's own file has to be loaded once. Starting without a connection needs it in the application cache (#611).
- The service is simulated on the same machine and its figures are examples, so nothing here says how fast or dear a real one is.
- Each run of letters or digits is one word. Text without spaces between words, as in Chinese or Thai, is therefore found by whole phrases only.

## Run it

```bash
node --experimental-strip-types scripts/perf/workspace-indexing-probe.ts --write
```

About 40 seconds. It fails if the two places index differently or a refused run sends a request. Numbers: [results.json](results.json).
