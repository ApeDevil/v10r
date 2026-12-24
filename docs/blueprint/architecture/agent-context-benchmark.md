---
draft: true
---

# Agent context benchmark

How much repository context an AI coding agent needs for a routine change, and whether handing it
excerpts picked from the request does better than letting it search. This is the agent trial that
[Codebase Evolution Efficiency](../code-garden/research.md) §10 deferred, run for goal #407.

**Decision: keep ordinary discovery.** The target was 75 % less context at equal quality. No
approach came near it. Context picked by a script saved 19 % of what was read from the repository
on the held-out tasks. One paragraph of advice (search first, then read line ranges) saved 47 %, but
missed a companion edit in one run of twelve. Agent instructions were not changed.

## What was compared

| Way | What the agent gets besides the request |
|---|---|
| `ordinary` | nothing: it searches and reads as it likes |
| `targeted` | 10 to 12 KB of excerpts from 12 to 15 files, chosen from the request text by `scripts/patterns/agent-context.ts`, plus 15 further paths |
| `ranges` | one paragraph: search first, read at most 80 lines at a time, search once for leftovers before finishing |

`targeted` ranks files by the words of the request, follows interface text to its message keys, and
lifts files that use, test, are cited with, or changed together with the leaders. It reads the
working tree each time (3 to 5 s) and stores no index.

## Setup

- **Tasks.** Four representative and six held-out change requests, each with a grader (patterns per
  required file, plus existing tests) that fails on the untouched tree and passes on a reference
  solution. Two fresh agents wrote the two sets without knowing what would be compared. No task
  names a file.
- **Order of events.** The excerpt script was committed at `e8085416`, before anyone working on it
  had read a held-out task. The sets were committed at `689c1f08`; a test pins their bytes. The
  script was tuned on the representative set only. The held-out set is exposed from now on.
- **Runs.** Base revision `650afef`, a separate worktree and a fresh agent per run, one model
  (`claude-sonnet-5-6`), 2026-12-24. Held-out tasks ran twice each way, representative tasks once:
  48 runs. Agents did not run tests; grading did afterwards.
- **Pilot.** Three earlier runs of one task showed every agent loading the project's memory page.
  The brief then asked them not to, and those three runs were discarded. All 48 agents loaded it
  anyway, at the same size, so it is counted apart as `memoryBytes`.

## Results

Means per run. "Read" is everything tool calls returned from the repository, including the brief
and its excerpts. "Final context" is the actual token count of the last model call. "Processed" sums the context
of all calls, most of it served from cache.

| Set | Way | Correct | Read | Files named | Final context | Processed | Turns | Time |
|---|---|---|---|---|---|---|---|---|
| Representative | ordinary | 4 of 4 | 18.7 KB | 6 | 113,577 | 596,409 | 6 | 18 s |
| | targeted | 3 of 4 | 25.5 KB | 6 | 116,454 | 530,017 | 5 | 17 s |
| | ranges | 4 of 4 | 17.8 KB | 5 | 112,789 | 538,697 | 5 | 14 s |
| Held-out | ordinary | 12 of 12 | 55.0 KB | 8 | 131,599 | 865,555 | 8 | 29 s |
| | targeted | 12 of 12 | 44.7 KB | 6 | 126,238 | 717,148 | 6 | 26 s |
| | ranges | 11 of 12 | 29.2 KB | 6 | 119,421 | 744,765 | 7 | 24 s |

Held-out change against `ordinary`, with a 95 % interval from resampling the six tasks:

| Measure | targeted | ranges |
|---|---|---|
| Read from the repository | −19 % (−29 to −1) | −47 % (−57 to −33) |
| Final context, tokens | −4 % (−7 to −1) | −9 % (−13 to −5) |
| Processed, tokens | −17 % (−23 to −13) | −14 % (−24 to −4) |
| Time | −10 % (−25 to +9) | −17 % (−30 to −5) |

Two runs of the same task and way differed by up to 73 % in bytes read.

## What it shows

- **Ordinary discovery is already lean.** Its agents search, then read slices, in 5 to 10 turns. For
  a change of one to four files they read 6 to 84 KB of a repository of thousands of files.
- **Excerpts cost more than they save on small changes.** The excerpts alone are larger than everything
  `ordinary` read for two of the four representative tasks. They pay on wider ones, mainly by saving
  turns.
- **Partial context hides what it lacks.** The `targeted` miss edited one line of a document whose
  excerpt did not show a second statement of the same limit further down. The `ranges` miss changed
  a list and not the test that names the new value as invalid. `ordinary` missed neither.
- **Most of the context is not discovery.** Every agent began at 75,619 tokens before its first
  action, and the memory page added 49 KB. A fit over all runs puts the context at about 105,000
  tokens when nothing is read from the repository. Removing discovery entirely would therefore cut
  the final context of a held-out run by about a fifth. A 75 % cut in total context is out of reach
  from this side.

Published studies agree on the direction. Repository context files did not generally improve success
and raised inference cost by over 20 % on average ([arXiv 2602.11988](https://arxiv.org/abs/2602.11988)).
Context retrieved on demand changed success on neither of two agents
([arXiv 2607.27250](https://arxiv.org/html/2607.27250v1)).

## Limits

- One model, ten tasks and at most two repeats. A difference of one miss in twelve or sixteen runs
  says nothing reliable about quality. Neither "equal" nor "worse" is established.
- The agents ran inside a cloud project session. Its fixed start (tools, instructions, memory
  listing) was not broken down and will differ elsewhere.
- Times come from a machine shared by up to 18 agents at once.
- Agents did not run tests. A test run would have shown the `ranges` miss, at the price of more
  context.
- "Files named" counts repository paths in tool calls, not files read to the end.

## Run it again

```bash
bun scripts/patterns/agent-context-bench.ts report
bun scripts/patterns/agent-context-bench.ts prepare <folder> [repeat]
bun scripts/patterns/agent-context-bench.ts score <folder> <transcripts>
```

`report` prints the recorded table from `pattern-library/bench/agent-context/results.json`.
`prepare` writes one brief and one worktree per run. Give each brief to a fresh agent with the
message "Read `<brief>` in full and carry out the change request in it.", then pass `score` the
folder of agent transcripts (`.jsonl`). It grades, measures and rewrites `results.json`. Remove the
worktrees with `git worktree remove` afterwards. Claims about a new approach need a new blind set.
