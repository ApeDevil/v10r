# Which benchmarks exist, and how to compare with them

One list of the measurements of the three excellence programs that are worth repeating (#397, #465, #506), and one
command that compares this tree with the recorded counts. Written for goal #543.

**Decision.** Compare only what the same tree always counts the same: seven counts, about five seconds, nothing to
install or start. Times, phones, energy, AI trials and cost estimates are listed with their command and are never
compared here. The command is run by hand and is no gate. What `validate` stops is in
[held-results](../held-results/README.md), whose limits leave some room; here one step the wrong way is worse.

```bash
bun run bench:compare                                  # the seven counts, then the list of the others
bun run bench:compare --only mcp-answer-bytes,glyph-unfold-outlines
bun run bench:demonstrate                              # breaks a copy of the tree in six places, about 40 s
```

`bench:compare` ends with 0 when nothing is worse, 1 when a count is worse and 2 when an id has no count here.

## The seven counts

Baselines were counted at `fb5a1cb8`. "Before" was counted
the same way on the revision before the improvement; for the outlines, by drawing the unfold as one pose on today's code.

| Id | Workload | Before | Baseline | Better |
|---|---|--:|--:|---|
| `discovery-right-first-english` | 84 English requests that have an answer | 47 | 75 | more |
| `discovery-right-first-german` | 40 German requests that have an answer | 5 | 28 | more |
| `discovery-right-first-russian` | 40 Russian requests that have an answer | 5 | 28 | more |
| `planner-unclear-adopted` | 310 unclear requests: how often the planner decides without asking | 26 | 8 | less |
| `planner-clear-adopted-right` | 208 clear requests: how often it answers rightly without asking | – | 53 | more |
| `mcp-answer-bytes` | 50 recorded Pattern MCP calls | 367,403 | 308,863 | less |
| `glyph-unfold-outlines` | Outlines drawn again while the product browser unfolds in 34 pictures | 15,229 | 4,131 | less |

- The fifth is the counterweight of the fourth: a planner that always asks would win the fourth. It was 64 before #528, a
  cost that goal accepted.
- The questions were fixed before the search was changed and have been seen since. They show a loss, never a gain in
  understanding. The first blind runs were lower: 26 of 40 in Russian, and 16 of 310 unclear requests adopted.
- Outlines are work, not time. How much time they cost is `glyph-unfold-frame` in the list.

## The other sixteen

`benchmark-index.json` holds for each its kind, workload, last result, revision, command and what it needs.

| Kind | Ids | Why it is not compared here |
|---|---|---|
| Count | `first-load-weight`, `crawler-function-runs`, `function-bundle-bytes`, `list-screen-rows` | A gate in `validate` or `validate:build` holds it already |
| Count | `planted-faults-noticed`, `critical-evidence-lost` | Needs about 50 minutes, or two revisions |
| Timing | `warm-navigation`, `glyph-unfold-frame`, `spatial-placement` | Differs between runs and machines: compare both sides in turn, in one session |
| Hardware | `phone-acceptance` | No phone was available. Nothing was measured |
| Energy | `browser-energy` | This machine has no sensor. Processor time is a stand-in, never energy |
| AI trial | `implementation-accuracy`, `smallest-context`, `application-delivery` | A model answers differently each time, and the tasks are no longer unseen |
| Cost estimate | `month-cost`, `cost-model-fit` | Follows prices and traffic. Real cost is verified in #307 only |

## Does it notice a loss?

`bench:demonstrate` copies the tree, breaks one place at a time, compares, and puts the place back.

| Broken place | Count that gets worse |
|---|---|
| Nothing (first run) | none, exit 0 |
| The planner no longer asks when another record clearly outranks its pick | `planner-unclear-adopted` 8 to 11 |
| The planner always asks | `planner-clear-adopted-right` 53 to 0 |
| German and Russian words are no longer translated | both languages 28 to 5 |
| Search ignores how people describe a problem | `discovery-right-first-english` 75 to 57, both other languages, `planner-unclear-adopted` 8 to 12 |
| An excerpt no longer stops at a section | `mcp-answer-bytes` 308,863 to 344,437 |
| A glyph that unfolds is drawn where it stands | `glyph-unfold-outlines` 4,131 to 10,164 |
| Everything put back (last run) | none, exit 0 |

The first row shows why the seven are read together: with that place broken, `planner-clear-adopted-right` gets better, 53
to 55.

## Keep it comparable

- **An id keeps its workload for good.** Other questions, another scene or another way of counting is a new id.
- **Change a baseline** in the commit that changes the count, together with `revision`, and say why. New pattern records
  add answer bytes: that is growth, not a fault.
- **Compare two revisions** by running it in a checkout of each. One older than this directory needs it copied in, without
  the counts it has no code for: before `29832f8f` the outlines cannot be counted.
- **Add a row** only for a number somebody would act on. `benchmark-index.test.ts` refuses an id listed twice, a time or
  estimate that is compared or called a gate, a count without a baseline and a file that is gone.

## Limits

The counts see seven results. They say nothing about speed on a real device, about correctness, which the tests hold, or
about whether an agent builds better with the library. For that, 88 runs showed no effect:
[application-comparisons](../../../pattern-library/bench/application-comparisons/README.md).
