# Local comprehension trial

Does splitting a difficult module make a specific change easier for a reader who has never seen it?
The module is `pattern-library/architecture-engineering/model-from-recommendation.ts`: it turns an
architecture recommendation into a starting design. Its main function has the highest cognitive
complexity in the folder (29). Run for goal #424.

**Decision: keep the module as it is.** The refactored version scored better on paper and gave the
same designs, but fresh readers understood both equally well and needed the same files. Two tests now
state the behaviour that readers got wrong.

## What was compared

- **Before:** `1bd9e27`. One function of 222 lines that adds components and connections in order.
- **After:** `73dd929`, on the branch `claude/cloud/424-locally-understandable-module`. One function
  per part of the design, each returning what it adds, and one place that merges them.

| Measured on the source | Before | After |
|---|---|---|
| Highest cognitive complexity of a function (Biome) | 29 | 6 |
| All functions over 1 in the file | 39 | 31 |
| Lines in the file | 298 | 291 |

Both versions gave identical designs for 217,280 recommendations: every combination of alternatives
under four workload profiles, and every subset of decisions for the ten examples. Four deliberate
faults in the new version were each reported.

## Setup

- **Tasks.** The questions ask for the components, connections and traits of three designs, and for
  the alternatives that change nothing. The answers are computed from the module. The two change
  requests are graded on 7,715 recommendations each. No task names a file.
- **Order of events.** The tasks were committed (`c49385e`) before the refactor. The same author
  wrote both, so this is not a blind set.
- **Runs.** A separate worktree and a fresh agent per run, 2026-12-24. The first round had 24 runs
  with `claude-sonnet-5-6`. Every answer was right, so a second round asked the questions of a
  smaller model, `claude-haiku-5-5`, in 12 runs. The second round was decided after seeing the first.
- **Same help on both sides.** The tests added with the refactor state some of the answers, so the
  refactored worktrees kept the old test file.

## Results

Means per run.

| Task | Model | Version | Fully correct | Files named | Read | Turns | Time |
|---|---|---|---|---|---|---|---|
| Questions | Sonnet | before | 4 of 4 | 6 | 39 KB | 8 | 34 s |
| Questions | Sonnet | after | 4 of 4 | 5 | 37 KB | 9 | 32 s |
| Show live updates | Sonnet | before | 4 of 4 | 24 | 108 KB | 15 | 70 s |
| Show live updates | Sonnet | after | 4 of 4 | 21 | 107 KB | 14 | 66 s |
| Show the result cache | Sonnet | before | 4 of 4 | 19 | 77 KB | 11 | 50 s |
| Show the result cache | Sonnet | after | 4 of 4 | 22 | 92 KB | 13 | 57 s |
| Questions | Haiku | before | 4 of 6 | 7 | 52 KB | 12 | 80 s |
| Questions | Haiku | after | 4 of 6 | 6 | 47 KB | 11 | 82 s |

Every run that answered questions opened the same four files: the module, `decisions.json`,
`model-operations.ts` and `vocabulary.ts`. A reader needs the same five ideas in both versions: the
ids of the alternatives, the order in which parts are added, that a component added twice is merged,
that a second connection between the same two components is dropped, and the default traits.

## What it shows

- **The file boundary was never the obstacle.** The refactor shortened the functions, but the ids,
  defaults and rules it depends on live in the same other files.
- **One surprise caused every wrong answer but one.** The code adds a live connection for Server-Sent
  Events, and the rule about second connections drops it. Two of six readers of the old version and
  one of six of the new one missed that; the fourth wrong answer left out an alternative the module
  never mentions. Naming the rule at each use did not prevent it.
- **Lower complexity was not evidence of easier reading here.** The highest score fell by 79 %; accuracy and
  effort did not move beyond the spread between runs.

## Limits

- Four to six runs per cell. A difference of one or two runs says nothing reliable, so a small effect
  in either direction would not show.
- The readers were AI agents of two models, not people. The larger model was at the ceiling of the
  questions.
- Many agents read the project's memory page against the brief. One run of the old version (`run-09`)
  also printed a test file from the main checkout. Both are left in.
- "Files named" counts file names in tool calls, not files read to the end.

## Run it again

```bash
bun scripts/architecture/comprehension-trial.ts key
bun scripts/architecture/comprehension-trial.ts prepare <folder> <refactored revision> [repeats] [only this task]
bun scripts/architecture/comprehension-trial.ts score <folder> <transcripts>
bun scripts/architecture/engine-equivalence.ts <revision to compare with>
```

`prepare` writes one brief and one worktree per run. Give each brief to a fresh agent, then pass
`score` the folder of agent transcripts (`.jsonl`). It writes `results.json` into the trial folder.
Remove the worktrees with `git worktree remove` afterwards.
