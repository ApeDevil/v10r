# Implementation accuracy

Does an AI coding agent get a change right at the first attempt more often when it can read v10r's
patterns? Measured for goal #436 on 14 held-out tasks in small projects that have nothing to do with v10r.

**Decision: claim no gain in accuracy, and change nothing in the library or the agent instructions.**
With the library 24 of 28 first attempts were correct, without it 23 of 28. The difference is one run.
Reading the library cost 41 KB more, 19 % more final context and 66 % more processed context. This does
not show that the library is useless or that both ways are equal; the trial is too small for either.

The clearer finding is about verification: **all 56 agents said they were done and all 56 projects passed
their own checks, including the nine that were wrong.**

## What was compared

| Way | What the agent gets |
|---|---|
| `alone` | the project and the change request |
| `library` | the same, plus the v10r pattern library as an offline MCP package, with the commands to ask it |

No agent was told which record fits. All 28 `library` agents found and opened the fitting one.

## Setup

- **Order of events.** The library was frozen at `a122d8d` before any task existed. Nothing in it, or in
  any instruction, was tuned on these tasks. The tasks were committed (`b221331`, final bytes `f794171`)
  before the first run, and `tasks.test.ts` pins them by SHA-256.
- **Tasks.** Seven fresh agents, one per registry group, each wrote two tasks from records that no earlier
  adoption trial had used. They were not told what would be compared. Each task is an existing project of
  10 to 18 files, a request in everyday words, a reference solution and 13 to 16 hidden checks. A check is
  `stated` when the request says it and `implied` when ordinary care demands it.
- **Checks on the checks.** Every untouched project fails, every reference solution passes, and each of 98
  faults planted into the reference solutions is noticed.
- **Runs.** 56 fresh agents, one model (`claude-sonnet-5-6`), two per task and way, 2026-12-25. One attempt,
  no feedback and no repair. The hidden checks ran afterwards in a clean copy, three times per result;
  all repeats agreed.
- **Interval.** 95 %, from resampling the 14 tasks 10,000 times.

## Results

Means per run.

| Measure | alone | library | Difference (95 %) |
|---|---|---|---|
| Correct first attempt | 23 of 28 | 24 of 28 | +0.04 (0.00 to 0.11) |
| Hidden checks passed | 98 % | 99 % | +1 point (0 to 2) |
| Said done, was wrong | 5 of 28 | 4 of 28 | −0.04 (−0.11 to 0.00) |
| Project's own check passes | 28 of 28 | 28 of 28 | 0 |
| Edited a file outside the author's list | 4 of 28 | 4 of 28 | 0 |
| Tidied something nobody asked for | 2 of 28 | 4 of 28 | +0.07 (0.00 to 0.18) |
| Read, bytes | 19,077 | 60,332 | +41,255 (35,998 to 46,711) |
| Final context, tokens | 107,734 | 128,159 | +20,425 (14,428 to 25,810) |
| Processed, tokens | 498,902 | 827,124 | +328,222 (248,428 to 410,189) |
| Turns | 5.3 | 7.7 | +2.4 (1.8 to 3.0) |
| Time | 96 s | 110 s | +14 s (1 to 27) |

| Group | Task | alone | library |
|---|---|---|---|
| foundations | keep-unfinished-inspections, share-boat-searches | 4 of 4 | 4 of 4 |
| data | lending-starter-stock | 0 of 2 | 0 of 2 |
| data | museum-visitor-languages | 1 of 2 | 2 of 2 |
| identity | vet-letter-daily-allowance, museum-handset-walks | 4 of 4 | 4 of 4 |
| intelligence | ferry-assistant-release-check | 0 of 2 | 0 of 2 |
| intelligence | audio-guide-model-spend | 2 of 2 | 2 of 2 |
| features | pickup-messages, booking-path-report | 4 of 4 | 4 of 4 |
| velocity | bakery-packing-taps, rental-pickup-sheet | 4 of 4 | 4 of 4 |
| integrity | dish-allergen-sheet, lending-rules | 4 of 4 | 4 of 4 |

Eleven of the 14 tasks were solved every time, so only three could show a difference, and two of those
failed both ways.

## Are the failed checks fair?

All nine wrong results failed only `implied` checks. Two fresh reviewers, told nothing about the results,
judged every implied check of the three tasks. They called none wrong.

| Failed check | Runs | Reviewers |
|---|---|---|
| starter stock: `updated_at` moves for corrected rows only | 2 alone, 2 library | both: required |
| release check: a turn without an answer fails | 2 alone, 1 library | both: open |
| release check: an empty question set is refused | 2 alone, 2 library | both: open |
| release check: a repeated id cannot hide a failure | 2 alone, 1 library | split |
| visitor languages: an unknown language is refused the way staff know | 1 alone | both: open |

"Open" means that a correct solution could reasonably do otherwise. Setting aside the checks both called
open gives 24 of 28 alone and 25 of 28 with the library: the same picture. The score above stays the one
fixed before the runs. The first row is also arguable. All four agents moved the date on purpose for tools
whose deposit had changed through their price band, because the deposit is printed on the tool's label.

## Unrelated edits

The eight edits outside the author's list (`src/days.ts`, `src/attempts.ts`) extended an existing module the
change needed. The list was too narrow, so they are not unrelated work. The six tidied runs did rewrite
text building next to the change, in two tasks. Neither way is shown to stay closer to the request.

## Compared with the agent context benchmark (#407)

| Measure, per run | #407, ordinary, held-out | `alone` | `library` |
|---|---|---|---|
| Correct | 12 of 12 | 23 of 28 | 24 of 28 |
| Read, bytes | 54,970 | 19,077 | 60,332 |
| Final context, tokens | 131,599 | 107,734 | 128,159 |
| Processed, tokens | 865,555 | 498,902 | 827,124 |
| Edited outside the expected files | 2 of 12 | 4 of 28 | 4 of 28 |
| Own verification passes | not run | 28 of 28 | 28 of 28 |

Same model and the same counting code, but other tasks: #407 made small changes in the large v10r
repository, graded by text patterns and existing tests. These are bigger changes in tiny projects, graded by
behaviour. The columns set the scale; their differences are not an effect of anything.

## What it shows

- **A green check and "done" say nothing about these mistakes.** The errors sit in consequences the request
  does not state, and the project's own check did not cover them either. Hidden checks found them.
- **The library did not repair them.** The record on evaluation suites does not say what happens to an empty
  set, a repeated id or a silent turn, and agents missed all three with and without it.
- **No threshold follows from this.** 28 runs per way are too few for a floor or a gate, so none was added.

Published work points both ways, on much larger sets. Curated skills raised the average pass rate from
33.9 % to 50.5 % in [SkillsBench](https://arxiv.org/abs/2602.12670); a
[later audit](https://arxiv.org/pdf/2611.33943) found that raw loss counts there cannot identify harmed
tasks. That passing tests can hide wrong results is well known: stronger tests exposed 345 wrong patches
recorded as passed in [SWE-bench](https://arxiv.org/abs/2506.09289).

## Limits

- One model, 14 tasks, two repeats, one machine shared by up to 14 agents (which affects the times).
- Most tasks were too easy for this model to separate the ways.
- Task authors belong to the same model family as the agents. Several had opened the project's notes on
  earlier adoption trials, so they were not fully unaware of how such trials work.
- The agents ran inside a v10r session: its project instructions and memory listing load before the first
  action, for both ways alike, and 20 runs (8 alone, 12 with the library) also touched the project's
  notes (`strayed` in the results).
- Stand-ins: bytes returned by tools stand for "read", the author's lists for "related", snippets that should
  survive for "tidied", and the word DONE for "claims success".
- The set is **exposed** from now on. A new claim needs new tasks.

## Proposed card changes

Not applied here; #445 owns the registry.

- `ai-eval-regression-suite`: add that an empty question set and a repeated id are refused, and that a turn
  that ended without an answer fails. v10r does this today in its runner and golden-set test, not in the
  scoring code, so an adopter who copies only the scoring misses it.
- `database-bootstrap-seed`: say what counts as a change to a reference row, for example whether a row whose
  shown value depends on a corrected row also gets a new `updated_at`.

## Run it again

```bash
bun scripts/patterns/implementation-accuracy.ts report
bun scripts/patterns/implementation-accuracy.ts verify <scratch> <node_modules>
bun scripts/patterns/implementation-accuracy.ts prepare <folder> <node_modules> <library revision> <library package>
bun scripts/patterns/implementation-accuracy.ts score <folder> <transcripts>
```

`report` prints the tables from `results.json`, `verify` repeats the checks on the checks. `prepare` writes
one project and one brief per run; give each brief to a fresh agent, then pass `score` the folder of agent
transcripts (`.jsonl`). `<node_modules>` holds the packages the projects name in their `package.json`.
