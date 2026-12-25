# Applications built with and without v10r, compared

The report for goal #542. It brings together every matched comparison of whole applications (#537 to #541), puts the smaller tasks and adoption trials beside them, and
shows how to check the numbers. No new worker was run for it.

**Decision: publish these comparisons as they are, and make no claim that v10r makes building or maintaining an application more correct, faster or cheaper.** Over 88
first attempts by a small model, none of the twelve tests fixed beforehand shows an effect. That is not proof that the library has none:
in 48 runs it was offered, and one of those workers opened a pattern. Eight more workers got fitting cards in the brief. They did no better, because the workers without cards already did
what those cards teach.

## Results

`docs` had the documentation of the framework and no library. `cards` and `mcp` were also offered the library, as files or through its MCP server. `handed` had three fitting cards printed in the brief.
A check is stated when the requirements ask for it, and implied when ordinary care does; "every check" is both.
Seconds and context are medians with the range in brackets; context is the sum over all model calls, in million tokens.

| Work | Way | Runs | Every stated check passed | Every check passed | Seconds | Context |
|---|---|---|---|---|---|---|
| Build, small | `docs` | 6 | 6 | 0 | 157 (131–292) | 1.43 (1.06–3.33) |
| | `cards` | 6 | 6 | 0 | 123 (88–353) | 1.02 (0.84–1.91) |
| | `mcp` | 6 | 6 | 0 | 135 (111–143) | 1.17 (1.05–1.82) |
| Build, larger | `docs` | 6 | 4 | 4 | 506 (333–584) | 4.50 (2.92–6.17) |
| | `cards` | 6 | 1 | 1 | 533 (370–779) | 4.33 (2.97–6.83) |
| | `mcp` | 6 | 2 | 2 | 417 (256–561) | 2.78 (2.03–4.66) |
| Build, larger, second trial | `docs` | 8 | 5 | 5 | 556 (452–761) | 3.90 (3.45–5.80) |
| | `handed` | 8 | 3 | 3 | 529 (370–1,040) | 3.82 (2.59–6.09) |
| Later change, small | `docs` | 6 | 6 | 0 | 118 (76–165) | 1.99 (0.94–3.01) |
| | `cards` | 6 | 6 | 0 | 125 (108–141) | 1.73 (1.05–2.63) |
| | `mcp` | 6 | 6 | 0 | 103 (58–138) | 1.16 (0.84–2.35) |
| Later change, larger | `docs` | 6 | 6 | 5 | 228 (176–262) | 2.98 (2.76–3.48) |
| | `cards` | 6 | 6 | 1 | 280 (146–432) | 3.39 (1.95–3.58) |
| | `mcp` | 6 | 6 | 2 | 227 (120–313) | 3.11 (1.68–3.91) |

- **One fault explains almost everything:** a name of 80 characters without spaces makes a page too wide on a phone. The requirements of the larger application ask for phones, so the check for it is stated there. In the small one it is implied. The only other
  miss is the keyboard, in two small applications built with `mcp`.
- The checks of a later change are the 12 added ones. Nothing that worked before broke, in any of the 36.
- All 88 applications build and pass the type check. None was late or void. No worker changed a file that belongs to somebody else.
- These are the checks with two known mistakes corrected. With the frozen checks the verdicts are the same; see [#540](../application-outcomes/README.md).

### How uncertain is that?

Against `docs`. Ratio below 1 means less than `docs`. Lowest adjusted p: the smallest of the tests fixed beforehand for that row, after Holm's correction inside its trial.

| Trial | Way | Lowest adjusted p | Time, ratio (95 %) | Context, ratio (95 %) | Larger application, every check passed: difference in points (95 %) |
|---|---|---|---|---|---|
| Build, offered | `cards` | 0.48 | 0.95 (0.71–1.27) | 0.88 (0.66–1.16) | −50 (−77 to +4) |
| | `mcp` | 0.09 | 0.78 (0.64–0.95) | 0.74 (0.57–0.96) | −33 (−67 to +19) |
| Build, handed over | `handed` | 1.00 | 0.94 (0.71–1.27) | 0.95 (0.71–1.26) | −25 (−59 to +20) |
| Later change, offered | `cards` | 0.48 | 1.16 (0.93–1.44) | 0.99 (0.76–1.29) | −67 (−86 to −11) |
| | `mcp` | 1.00 | 0.90 (0.69–1.17) | 0.81 (0.61–1.08) | −50 (−77 to +4) |

The p values belong to the tests fixed beforehand, on the difference of the means in checks passed, context and regressions. The intervals use ratios and the share of
faultless applications, so a row can have a high p and an interval that leaves out "no difference". They are an addition and not corrected for their
number, so the three of fifteen that leave it out are weak evidence. They are discussed under the counterexamples.

**What that rules out**, at 95 % for each comparison and only for these applications and this model: a library that saves more than about 43 % of the time or context.
**What stays possible:** a smaller saving, up to 44 % more time, or an effect on tasks where ordinary work fails at something a pattern says.

### Packages and resources

From [#541](../application-maintenance/README.md), 36 applications before and after the change: no package added, a few hundred bytes more on the first visit, no measurable change in
latency, processor time or memory. The ways do not differ beyond chance.

### Smaller tasks

Another model (Sonnet 5.6) and other tasks, so not to be merged with the table above.

Correct changes, and the median context in million tokens.

| Work | Without the library | With it |
|---|---|---|
| 14 changes in small projects, library to search ([#436](../implementation-accuracy/README.md)) | 23 of 28, 0.45 | 24 of 28, 0.81 |
| The same, context handed over ([#529](../smallest-context/README.md)) | the same runs | card 24 of 28, 0.53; excerpt 25, 0.54; everything 25, 0.61 |
| 6 changes in this repository, files handed over (#529) | 12 of 12, searching the repository freely ([#407](../agent-context/README.md)) | list of files 12 of 12, 0.65; everything 12 of 12, 0.76 |

## Counterexamples

Results that speak against a simple reading, in both directions.

| Against | What happened | Weight |
|---|---|---|
| "The library does no harm" | Without it 9 of 14 larger applications pass every check, with it 6 of 20 | One check, not a planned test. Of the 20 workers, only the eight with handed cards and one other had read a card |
| | Later changes with `cards` pass every added check less often, and the interval leaves out zero | Inherited: each of those applications already had the fault, so it says nothing about the change |
| "Cards prevent mistakes" | An evaluation without an answer must fail. The card says so, and four of six workers who had it still let it pass (#529) | Three contexts, one task |
| | The one worker who opened a card by itself (`run-01`, larger, `cards`) made the usual fault too | One run |
| "The library is useless" | Six fresh workers built three demanding modules from the cards alone and passed 111 of 112 checks ([#530](../../review/ex25/README.md)) | No group without the library |
| | A museum's languages: 1 of 2 right without context, 2 of 2 with the library or any handed context (#436, #529) | Two runs for each way |
| "MCP saves context" | `mcp` needed 26 % less context and 22 % less time for building, and both intervals leave out 1 | No `mcp` worker asked for a pattern, so patterns cannot be the cause. Adjusted p is 0.09 |

## Limits of adoption

- **Being able to adopt is not being better off.** The adoption trials show that a stranger can build from a card. They had no group without the library.
- **Most of the library is untried.** Of 196 records, 56 were built by a fresh worker, 14 were a small benchmark task, 4 were tried in part and 122 were only read and judged ([list](../../review/ex25/README.md#assessed-only)).
- **A card cannot help with what it does not say.** No card handed over speaks of long names on a phone. In one of the 14 small tasks the missing rule stood nowhere in the library, in another the card named only one of three.
- **Small applications have nothing to take.** For the second building trial an agent looked for cards that fit each application. For the small one it chose none of the 196.
- **Another framework.** The trials use Next.js and the library is written in Svelte. A missing gain says nothing about Svelte teams.

## What is assumed about discovery

The comparisons depend on whether a worker looks for a pattern and finds the right one. These are separate steps, and only the first was seen in the application trials.

| Step | What was seen | What is assumed |
|---|---|---|
| Notices the offer | One paragraph in the brief. 19 of 48 workers looked at the index, or at the server's guide, tools or source (4, 5 and 10 in [#538](../application-delivery-asset-list/README.md#what-the-workers-read), [#539](../application-delivery-asset-workspace/README.md#what-the-workers-read), [#541](../application-maintenance/README.md#what-the-workers-read)) | A developer meets the library that way. An instruction to use it was never tried |
| Opens a pattern | 1 of 48 | Nothing about patterns that are read follows from these 48 runs |
| Finds the right one | Not seen here. On 84 everyday requests in English the right record is first for 89 %, and an agent reading the results picks it for 99 % ([#434](../intent-discovery.md)) | That this carries over to workers in the middle of a task. The trials used that version of the search |
| Is not misled | The planner still picks quietly on some unclear requests: 3 of 150 and 13 of 160 in the blind first runs ([#528](../ambiguity.md)) | The library of the application trials is older than that improvement, and than better search in German and Russian (#527) |
| Has the right cards | `handed` skips all steps: another agent chose the cards from the requirements | Its choice is as good as a developer's |

## Methods and versions

- **Two applications:** a list kept in the browser (23 hidden checks), and a workspace with teams, conflicts, audit and a stand-in assistant (30). The later change adds the same feature to both (12 checks each).
- **Matching:** same requirements, starting project, tools, model, time limit and message. Runs of one block started together. Each later change went to a copy of one of the 36 applications, in the way it was built.
- **First attempts only**, by fresh agents, judged afterwards by checks they never saw. Majority of three evaluations. The checks caught 62 of 62 planted faults, those of the later change 30 of 31; the check for the last one was not used.
- **Fixed before the runs:** checks, outcomes, tests and rules, pinned by SHA-256. Exact permutation tests inside each application.

| | |
|---|---|
| Library | `721d1d1` (applications), `a122d8d` (14 small tasks), `cf249e8` (#530). The 6 changes in this repository started from `650afef` |
| Workers | `claude-haiku-5-5` (applications), `claude-sonnet-5-6` (small tasks). 25 December 2026, the #407 runs a day earlier |
| Applications | Next.js 16.5.3, React 19.3.1, TypeScript 6.0.3, Node 22.24.0 |
| Judged with | Playwright 1.56.1, Linux, four processor cores. The trials did not record the version of Chromium; the reproductions here used 159.0.8154.112 |

All packages of the building trials are in their `operator/runs.json`.

## Check it yourself

Needs Git, Node 22.18 or newer with npm, Bun, network access to the npm registry, and about 400 MB of disk for each application put back. From the root of a clone:

```bash
bun install --frozen-lockfile
node pattern-library/bench/application-comparisons/figures.mjs
```

The second command works out the tables under Results from the stored runs, in about 10 seconds, and compares them with `figures.json`. Only two entries come from elsewhere: the
12 of 12 without the library, recorded in [#407](../agent-context/README.md), and the resources, printed by `node pattern-library/bench/application-maintenance/compare-resources.mjs`. It ends with `Every figure equals figures.json.`

The figures in the later sections, on adoption and discovery, are quoted from the linked reports.

**Reproduce one comparison.** This puts three stored applications of the small trial back on disk, one of each way, builds them, and has the hidden checks judge them again. It repeats the verdicts of one
matched block. The test over all blocks is the command above:

```bash
bunx playwright install chromium        # or: export PLAYWRIGHT_CHROMIUM_EXECUTABLE=/path/to/chromium
node pattern-library/bench/application-comparisons/reproduce.mjs asset-list 4 /tmp/block-4
```

It takes one to two minutes. Expected: `run-10` (`mcp`) misses `keyboard` and `phone`, `run-11` (`cards`) and `run-12` (`docs`) miss `phone`, and the last line is
`Every application misses the checks it missed before.` Leave the machine alone meanwhile: under load single checks waver, and a third evaluation decides when two differ.

| Comparison | Command |
|---|---|
| Small application, blocks 1 to 6 | `reproduce.mjs asset-list <block> <new folder>` |
| Larger application, blocks 1 to 6 | `reproduce.mjs asset-workspace <block> <new folder>` |
| Larger application with cards handed over, pairs 1 to 8 | `reproduce.mjs handed <pair> <new folder>` |
| Later changes, and their use of resources | the commands in [#541](../application-maintenance/README.md) |

**What cannot be reproduced this way:** time and context, because the transcripts hold private notes and are not published, only the numbers taken from them. And the building itself: a model
writes another program each time. New workers need the kit of [#537](../application-delivery/README.md), its model and about 88 agent runs, and the hidden checks are public now.

### Tried by a fresh reader

An agent (Sonnet 5.6) that had not seen this work got a clean clone and this page, and nothing else to go by. Both commands ran at the first attempt. Block 4 of the small application gave
exactly the predicted misses in 90 seconds. It also compared the main table with `figures.json`. Its complaints led to corrections here: npm and disk space were missing from the
needs, two dates and a revision were incomplete, a label was wrong, and `figures.json` was rounded so that two values seemed to differ from the table. The author ran block 5 of the small application, block 4 of the larger one and pair 5 with cards handed over as well, all with
the stored result. The reader was an agent in a session that loads this project's instructions, not a person.

## Limits

- One author wrote both applications, the change and the checks. One small model did the work, on one machine, with one browser and invented data.
- Six or eight runs for each way. A cut in misses from 80 % to 40 % would have been found 18 times in 100 (#537).
- **Little room to differ.** Correctness hangs on one check. A larger model passed everything in the pilots, with and without the library.
- The workers ran inside sessions that load this project's instructions, about 78,000 tokens. That makes every difference in context look smaller in proportion.
- Not measured: people, months of use, money, work on a real product.

A next trial is worth its price only with tasks where ordinary work fails at something a pattern says, and with workers who have read that pattern.

## Files

| File | What it holds |
|---|---|
| `figures.json` | the aggregate figures, computed from raw runs and rounded to six digits: every condition with its missed checks, the twelve tests, the intervals, the small tasks |
| `figures.mjs` | works them out from the stored runs; `write` replaces the file |
| `reproduce.mjs` | restores one block of applications and judges them again |
| `application-comparisons.test.ts` | keeps the figures equal to the stored runs |

The single runs stay where their trials keep them: [`application-delivery-asset-list`](../application-delivery-asset-list/README.md), [`application-delivery-asset-workspace`](../application-delivery-asset-workspace/README.md),
[`application-outcomes`](../application-outcomes/README.md) and [`application-maintenance`](../application-maintenance/README.md).
