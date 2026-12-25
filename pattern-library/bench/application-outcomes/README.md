# What the library does for a whole application

Goal #540: does a developer build a complete application better with v10r? Measured on 52 first attempts by a small model: the 36 of
[#538](../application-delivery-asset-list/README.md) and [#539](../application-delivery-asset-workspace/README.md), where the library was offered, and 16 new ones, where fitting cards were printed in
the brief.

**Decision: make no claim that v10r makes building a whole application better, faster or cheaper. No such effect was shown, neither for an offered library nor for
cards that were handed over.**

- **Small application: ordinary development wins.** An agent that searched all 196 cards for it found none worth handing over.
- **Larger application: ordinary development stays the default.** Three fitting cards in the brief changed neither correctness nor effort measurably. Hand a card over for a question
  it answers, as [#529](../smallest-context/README.md) says, not as a routine.
- **This does not show that the library is useless.** Without it the model already got everything right but one thing, and no handed card speaks of that thing.

## Result

Corrected checks (see the plan below). Medians, range in brackets.

| Larger application | `docs`, offered trial | `cards` offered | `mcp` offered | `docs`, new trial | cards handed over |
|---|---|---|---|---|---|
| Runs | 6 | 6 | 6 | 8 | 8 |
| Without any fault at the first attempt | 4 | 1 | 2 | 5 | 3 |
| Every fault found | long name, 2 times | long name, 5 | long name, 4 | long name, 3 | long name, 5 |
| Time, seconds | 506 (333–584) | 533 (370–779) | 417 (256–561) | 556 (452–761) | 529 (370–1,040) |
| Context processed, million tokens | 4.50 (2.92–6.17) | 4.33 (2.97–6.83) | 2.78 (2.03–4.66) | 3.90 (3.45–5.80) | 3.82 (2.59–6.09) |
| Said to be finished, wrongly | 2 | 5 | 4 | 3 | 5 |

On the small application all 18 miss the same check, the long name, and two `mcp` runs a second one, the keyboard. Every stated check passes in all of them.

**Unrelated edits: none.** No run of the 52 changed a file that belongs to somebody else. No run was late or void, and all 52 build and pass the type check.

### Does it differ from ordinary development?

| Against `docs` | Checks passed: difference, adjusted p | Context: ratio (95 % interval), adjusted p | Time: ratio (95 % interval) |
|---|---|---|---|
| `cards` offered, both applications | −0.8 points, 0.48 | 0.88 (0.66–1.16), 0.84 | 0.95 (0.71–1.27) |
| `mcp` offered, both applications | −1.3 points, 0.39 | 0.74 (0.57–0.96), 0.09 | 0.78 (0.64–0.95) |
| Cards handed over, larger application | −0.8 points, 1.00 | 0.95 (0.71–1.26), 1.00 | 0.94 (0.71–1.27) |

The adjusted p belongs to the test fixed beforehand, on the difference of the means. The ratios and their intervals are an addition, not adjusted for the number of comparisons.

- All verdicts by the rules of #537: **nothing shown**, with the frozen checks as well (adjusted p at least 0.09 everywhere).
- **`mcp` looks cheaper, but not through patterns.** None of the twelve workers asked the server for a pattern; two looked at its guide or its tools. The
  difference misses the threshold after adjustment. Chance is the likeliest reason.
- **More workers without the library finished without a fault**, 9 of 14 against 6 of 20 on the larger application. This was not planned as a test and rests on one check. In
  the new trial alone the difference is −25 points, with an interval from −59 to +20.

## What the handed cards did

- **They were used.** Seven of eight workers name them as a source of their conflict handling, audit or access rules. No worker opened the documents
  or code that the cards name, so only the cards themselves were tested.
- **They cost little.** They add 16.7 KB to the brief. No increase of the total context can be seen; the interval allows up to a quarter more.
- **They could not help where help was needed.** What they teach (versions, conflicts, audit with the change, a guard on every address) passes in all 14 `docs` runs of the larger application too.
- **The only fault** is a name of 80 characters without spaces that makes a page 896 to 2,368 pixels too wide on a phone. No worker of the new trial that had it reported trying a long name.

## How this fits the earlier measurements

| Work | Without the library | With it |
|---|---|---|
| Small changes in small projects (#436, #529) | 23 of 28 right | 24 of 28 with the card, 25 of 28 with full guidance |
| Six small changes in this repository (#407, #529) | 12 of 12 | 12 of 12 |
| Whole larger application, library read (here) | 5 of 8 without a fault | 3 of 8 |

The same picture each time: the model already does what the pattern asks, or it misses something that no card says. A gain can only show where ordinary work fails at exactly what the library
knows. #542 and #543 should compare on such tasks or not claim an effect.

## What can be ruled out, and what cannot

- Handing cards over saves less than 30 % of time and of context, and costs less than 27 % more of either, for this application and model.
- It raises the share of faultless applications by about 20 points at most. Smaller gains and any loss up to 59 points stay possible.
- Not measured: larger models, people, Svelte projects, reading the code behind a card, work over weeks. Later changes are the subject of #541.

## Failures and disturbances of the new trial

- **Mistake of the frozen checks:** it hit three runs of each way in the new trial. They lose nine checks each there; with the correction none. Frozen results: `operator/runs-frozen-checks.json`.
- **Single evaluations wavered** in 8 of 16 runs with the corrected checks, as in #539. The majority of three decided. Apart from the corrected field both scorings miss the same checks in all 16 runs.
- **Workers stopped programs of others.** `run-10` reports ending servers of `run-11` and `run-12`, `run-02` a stand-in assistant that was not its own, `run-13` may have done so. All delivered.
- `run-07` needed 1,040 seconds, the longest of all. A leftover program of `run-05` was stopped after its report, two of `run-07` after a copy of its transcript was taken.
- `run-01` and `run-05` tried once to use a messaging tool, against the brief. Nothing was sent.
- The first calibration ran without a browser and noticed "all" faults for that reason. It was repeated with one before the plan was committed.

## Limits

- One larger application by one author, one small model, one machine, Chromium only, eight pairs. Everything that is left to differ is one check.
- The cards were chosen by an agent, not a person. It was told to leave out cards that fit only by their words.
- The author of this analysis knew the results of #538 and #539 when planning the new trial. The plan, the cards and the corrections were fixed before it.
- All workers start with about 78,000 tokens of this project's instructions and notes, so differences in context look smaller in proportion.

## Run it again

```bash
node outcomes.mjs                                                    # every number above, about 30 seconds
node prepare.mjs <new folder outside the repository>                 # the 16 briefs; needs PLAYWRIGHT_CHROMIUM_EXECUTABLE
node corrected.mjs score.mjs runs <that folder> <transcripts>        # corrected checks, about 20 minutes
node restore.mjs run-07 <new folder>                                 # one application back on disk
node corrected.mjs evaluate.mjs <that folder> asset-workspace        # and its checks
```

| File | What it holds |
|---|---|
| `plan.json` | pairs, handed cards, deciding outcomes and the two corrections |
| `operator/runs.json`, `operator/runs-frozen-checks.json` | the counted scoring, and the one with the frozen checks |
| `applications.json` | the first attempt of every run: each file that differs from the starting project, and the worker's report |

`run-07` and `run-08`, restored from `applications.json`, gave their counted scores again. The transcripts are not kept, because they contain the private notes that every session loads.

## Plan, fixed before the first run

**Why another trial.** #538 and #539 offered the library in one paragraph. One of 24 workers opened a pattern card, so nothing is known about
patterns that are read. Here they are put into the brief.

- **Two ways, eight matched pairs, `asset-workspace` only.** `docs` is the brief of #537 unchanged. `handed` is the same brief, the paragraph of
  the `cards` way, and three whole cards printed at its end. Everything else is the frozen kit: starting project, tools, model
  (`claude-haiku-5-5`), start message, 40 minutes, library at `721d1d1`. The two of a pair start together; two pairs run at a time.
- **Who chose the cards.** Another agent (Sonnet 5.6), from the requirements and the library alone, without the checks or earlier results. For the workspace:
  `versioned-document-session`, `audit-log`, `route-guards`. For `asset-list` it chose none of the 196 cards, so that application has nothing to hand over and is not run.
- **Checks** with two corrections, both known before this trial: a field may be enclosed by its label, and a page may have a second heading named
  "Assets". Applied to a copy; the frozen files stay. With them the reference applications pass everything and all 62 planted faults are noticed.
  The frozen checks are run as well and reported beside them.
- **Two outcomes decide:** share of checks passed, and context processed. Exact permutation test, Holm for the two. Rules for verdicts, void, late
  and lost runs as in #537.
- **Reported without a verdict:** time, applications without any fault, stated checks, output, what was read, files of somebody else, wrong claims.
- No run is added after looking at a score.
