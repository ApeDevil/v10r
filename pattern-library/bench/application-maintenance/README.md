# The same applications, changed by somebody else

The maintenance trial for goal #541. The 36 applications of [#538](../application-delivery-asset-list/README.md) and
[#539](../application-delivery-asset-workspace/README.md) each got a fresh worker who had not built them, and a change nobody had announced: the owner now wants to
note who has borrowed something. Every worker worked on a separate copy, in the way its application was built: with the framework's documentation
only (`docs`), or with the pattern library offered as files (`cards`) or through its MCP server (`mcp`).

**Decision: no claim that v10r makes applications easier, safer or cheaper to maintain.** None of the 24 workers who had the library opened a
single pattern, so this trial measures the offer, not the patterns. All 36 changes work, nothing that worked before broke, and the ways differ in no
measured outcome by more than chance explains. The harness is worth keeping, repeating it unchanged is not: a next trial has to put
fitting patterns in front of the worker and use a harder change. For building, [#540](../application-outcomes/README.md) did hand fitting cards over, and showed no effect either.

## Result

| | `docs` | `cards` | `mcp` |
|---|---|---|---|
| Changed applications that build and pass their types | 12 of 12 | 12 of 12 | 12 of 12 |
| Everything the change asks for in words works | 12 of 12 | 12 of 12 | 12 of 12 |
| Things that worked before and are broken now | 0 | 0 | 0 |
| Packages added | 0 | 0 | 0 |
| Added checks passed of 12, small application | 11 in all six | 11 in all six | 11 in all six |
| Added checks passed of 12, large application | 12, 12, 11, 12, 12, 12 | 11, 11, 11, 11, 12, 11 | 11, 12, 12, 11, 11, 11 |
| Void or late runs | 0 | 0 | 0 |

Effort, median (range):

| | `docs` | `cards` | `mcp` |
|---|---|---|---|
| Small: seconds | 118 (76–165) | 125 (108–141) | 103 (58–138) |
| Small: context processed, million tokens | 1.99 (0.94–3.01) | 1.73 (1.05–2.63) | 1.16 (0.84–2.35) |
| Small: lines changed | 107 (101–165) | 106 (87–192) | 109 (105–124) |
| Large: seconds | 228 (176–262) | 280 (146–432) | 227 (120–313) |
| Large: context processed, million tokens | 2.98 (2.76–3.48) | 3.39 (1.95–3.58) | 3.11 (1.68–3.91) |
| Large: lines changed | 93 (81–147) | 94 (69–105) | 90 (68–112) |

The six comparisons fixed before the first counted run, over both applications, adjusted for six tests (Holm):

| Way against `docs` | Outcome | Difference | p | Adjusted |
|---|---|---|---|---|
| `cards` | added checks passed | −2.8 points | 0.08 | 0.48 |
| `mcp` | added checks passed | −2.1 points | 0.24 | 1.00 |
| `cards` | regressions | 0 | 1.00 | 1.00 |
| `mcp` | regressions | 0 | 1.00 | 1.00 |
| `cards` | context processed | −0.004 million tokens | 0.99 | 1.00 |
| `mcp` | context processed | −0.34 million tokens | 0.22 | 1.00 |

All six: **nothing shown**, which does not mean equal. The smallest p of the 18 secondary comparisons is 0.12.

Changing cost less than building. On the large application the median change took 248 seconds against 473 for the first version, on the small one 117
against 141. On the small one it processed slightly more context than building did, 1.44 against 1.28 million tokens.

## The one check that fails was inherited

`lend-phone` is the only added check that any worker missed: a long name without spaces in `Lent to` makes the page too wide on a phone. It fails in 28 changed
applications, and **every one of them already failed the same check for the asset's own name before the change** (`phone`). One more original has that fault: `run-14` (`docs`, large), whose
worker wrapped the new text and left the name as it was. Nobody repaired the old fault, and none of the seven sound applications caught it. So the differences between the ways in the table above were made when the applications were built, and say nothing about the
change. The brief names the phone width in the requirements and hides the long name, so the 28 did not break a rule written for them to see.

Two small applications (`run-10`, `run-17`, both `mcp`) fail `keyboard` before and after the change.

## What the workers read

| Way | Looked at the offer | Opened a pattern |
|---|---|---|
| `cards` | 5 of 12 the start of the index | 0 of 12 |
| `mcp` | 5 of 12 the source of the command that asks the server | 0 of 12, and none asked the server anything |

One of 36 opened a page of the framework's documentation. All others worked from the two documents and the existing code. The originals were built almost without the library
as well (one card opened in the large application), so they do not show how code made from patterns is to maintain either.

## Dependencies, bytes, latency and resource use

Medians over 18 applications, before the change, after it, and of the growth inside each pair:

| | Small: before | after | growth | Large: before | after | growth |
|---|---|---|---|---|---|---|
| Direct packages / all packages | 6 / 31 | 6 / 31 | 0 | 6 / 31 | 6 / 31 | 0 |
| Build output, KB | 4,076 | 4,084 | +8.6 | 7,305 | 7,315 | +8.3 |
| First visit, bytes | 144,573 | 144,977 | +431 | 155,636 | 155,757 | +217 |
| Script in the first visit, bytes | 141,749 | 142,103 | +366 | 144,217 | 144,318 | +143 |
| Requests of the first visit | 9 | 9 | 0 | 20 | 20 | 0 |
| First visit until usable, ms | 168 | 175 | +8 (11 up, 7 down) | 177 | 176 | +3 (9 up, 9 down) |
| Page from the server, ms | 4.0 | 4.0 | 0.0 | 8.1 | 9.1 | 0.0 (9 up, 9 down) |
| Read one asset, ms | – | – | – | 3.6 | 3.8 | +0.1 (9 up, 7 down) |
| Save one change, ms | – | – | – | 7.0 | 6.8 | +0.1 (9 up, 7 down) |
| Processor time per page, ms | 3.1 | 3.1 | 0.0 | 9.1 | 10.0 | +0.2 (9 up, 8 down) |
| Memory idle, MB | 83 | 83 | −0.4 | 92 | 92 | 0.0 |
| Memory after the requests, MB | 90 | 90 | −0.6 | 152 | 152 | +0.5 (11 up, 7 down) |

Growth is the median of the 18 differences, not the difference of the medians.

What is certain: no packages, a few hundred bytes more to transfer, and 72 bytes more on disk for the six stored assets (12 for each). Those hold in nearly every pair. Everything measured in milliseconds
or megabytes moved up in about as many pairs as down, so the change has no effect on latency, processor time or memory that this machine can show. The ways differ in none of
these growths: of the 68 comparisons against `docs` where anything varied, one has p below 0.05, unadjusted (time for the page of the small application, `mcp`, 0.2 ms). Chance alone would give about three.

## Does it reproduce?

**Yes, for the outcomes.** All 36 changed applications were scored twice, about two hours apart. Every one of the 1,386 check results was the same, and no check wavered between its three rounds in
either scoring. That covers the scoring only: no worker was repeated, and the resource measurements ran once, each a median of repeated requests.

## Method

- **The change.** One text per application in `changes/`, the same feature in both: a field, a rule for it, a button that empties it, a filter, and data stored by the old version that must survive.
  The large one adds an API parameter, the audit and the conflict handling, because the original has them. It was written after the applications existed and no builder had seen it.
- **The checks.** 12 added per application, nine for things the text says and three for things a careful developer would think of. The frozen checks of #537 run as well, before and after, so that
  a check failing in both is not counted as a regression. Three rounds each, the majority counts.
- **Corrected in memory.** The frozen checks have known mistakes, described in the reports of #538 and #539. `evaluator/corrected.mjs` corrects them while loading, the files themselves are untouched.
- **Calibration.** Both reference applications pass everything. Of 31 planted faults 30 were noticed; the 31st, a damaged stored `Show` choice, was removed before the freeze, so
  that case is not tested.
- **Frozen first.** The change, the checks, the brief, the comparisons and the limits are in `frozen.json`, committed before the first counted run. Two pilots are not counted.
- **Originals.** Never written to: they are restored from the stored results into folders of their own, and each worker got a copy.

## What went wrong around the runs

- While `run-06` (`cards`, large) was working, the operator's tidying script stopped its servers by mistake. It started them again and finished in 289 seconds.
- `run-18` (`docs`, large) once stopped all processes named `next start`, which may have hit up to five runs beside it. None of them lost a check.
- Two workers (`run-11`, `run-13`, large) tried to send a message. Both calls failed and nothing left the machine.
- The transcripts of `run-01` and `run-07` (large) go on half an hour after the work was handed in, because a leftover background task woke the worker again. Effort therefore ends
  at the first hand-in, for every run alike. This rule was added after the runs and before the comparison. Without it both would show about 1,970 seconds.
- Up to six workers ran side by side on four cores. Seconds are therefore the weakest of the effort numbers.

## Limits

- **The library was offered, not read.** Nothing here says what patterns are worth to somebody who reads them.
- **The change was too easy.** Every stated check passed in all 36 runs, so correctness had no room to differ. The brief points at the hidden checks and at "a careful developer", which helps all ways alike.
- One author wrote the applications' requirements, the change and the checks. One model did the work (Haiku 5.5), one change per application, six runs per cell. A difference has to be large to show.
- An application and its maintainer always belong to the same way, so the effect of the code cannot be told from the effect of the offer.
- Simulated upkeep: one change right after building, not months of use. The data is invented.
- One machine, Chromium, a local server. Milliseconds and megabytes are lab values, not field data. Memory includes the npm process that starts the server.
- Money was not measured; processed context counts cached tokens in full.

## Files

| File | Holds |
|---|---|
| `changes/`, `kit/brief.md`, `protocol.json` | What the workers were told |
| `evaluator/`, `calibration/`, `calibrate.mjs`, `evaluate.mjs`, `outcomes.mjs` | The checks, their planted faults and the verdict rules |
| `prepare.mjs`, `evaluate-runs.mjs`, `score.mjs`, `resources.mjs`, `store.mjs`, `freeze.mjs` | From stored applications to stored results |
| `results/<app>/runs.json` | Outcome and effort of every run |
| `results/<app>/applications.json` | Every file each worker changed, and its own report |
| `results/<app>/scorings.json` | Failed checks before the change and in both scorings after it |
| `results/<app>/resources.json` | Resource use of every application before and after |
| `restore.mjs`, `compare-resources.mjs` | Rebuild a changed application, compare resource use |

```sh
export PLAYWRIGHT_CHROMIUM_EXECUTABLE=/path/to/chromium
node calibrate.mjs asset-list
node restore.mjs asset-workspace run-05 /tmp/changed
node resources.mjs /tmp/changed asset-workspace
node ../application-delivery-asset-workspace/restore.mjs run-05 /tmp/original
(cd /tmp/original && npm run build)
node evaluate.mjs /tmp/changed asset-workspace /tmp/original
node score.mjs compare results/asset-list/runs.json results/asset-workspace/runs.json
node compare-resources.mjs
```

`prepare.mjs <new folder>` sets up all 36 runs again. The transcripts of the workers are not kept here, because they contain private notes loaded by the environment.
