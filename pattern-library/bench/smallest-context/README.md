# Smallest sufficient context

How much of a pattern an AI coding agent has to be handed before it adopts it correctly. Run for goal #529
on the frozen tasks of the [implementation accuracy](../implementation-accuracy/README.md) (#436) and
[agent context](../agent-context/README.md) (#407) benchmarks.

## Decision

**Hand over the card first, about 1.3 KB, and open one document or file only for a question the card leaves
open. Do not hand over full guidance by default.** Nothing here shows that more text gives more correct work,
and full guidance added about 18,000 tokens to an agent's context.

This is a choice by cost, not proof that the card helps: on most tasks the agents were right with no context at
all. Where they were wrong, no size made them reliable. What was missing there is a rule, not more pages.

## Results

Two fresh agents per task and level, model `claude-sonnet-5-6`, first attempt, 2026-12-25. Rows marked
"recorded" come from #436 and #407. "Read" counts everything tools returned except the project's memory page.
The brief is part of it, so the handed bytes are included.

**Pattern tasks: 14 changes in small projects, graded by behaviour**

| Level | Correct | Handed, bytes | Read, bytes | Tokens added | Tokens added, runs without the memory page |
|---|---|---|---|---|---|
| `none` (recorded) | 23 of 28 | 0 | 19,077 | 28,638 | 22,278 (20 runs) |
| `card` | 24 of 28 | 1,338 | 20,821 | 35,802 | 22,259 (12 runs) |
| `excerpt` | 25 of 28 | 10,861 | 31,311 | 41,643 | 26,558 (10 runs) |
| `full` | 25 of 28 | 37,714 | 60,015 | 52,882 | 40,608 (11 runs) |

**Repository tasks: 6 small changes in v10r, graded by text patterns and tests**

| Level | Correct | Handed, bytes | Read, bytes | Tokens added | Tokens added, runs without the memory page |
|---|---|---|---|---|---|
| `none` (recorded) | 12 of 12 | 0 | 54,970 | 55,980 | no such run |
| `card` | 12 of 12 | 1,737 | 31,243 | 38,935 | 18,354 (3 runs) |
| `excerpt` (recorded) | 12 of 12 | 11,242 | 44,722 | 50,619 | no such run |
| `full` | 12 of 12 | 45,081 | 74,869 | 55,978 | 39,392 (4 runs) |

"Tokens added" is the context at the end minus the context at the start, about 76,000 to 79,000 tokens. The
memory page costs about 22,000 tokens whenever an agent opens it, and the levels differ in how often that
happened (8, 16, 18 and 17 of 28 pattern runs; 12, 9, 12 and 8 of 12 repository runs). Compare the last column,
not the one before it.

## Smallest reliable context by task type

By the rule fixed in the plan, on hidden checks. Setting aside the checks both reviewers called open gives 24,
25, 26 and 26 of 28. No type changes, but museum-visitor-languages then needs no context (`none`).

| Task type | `none` | `card` | `excerpt` | `full` | Smallest reliable |
|---|---|---|---|---|---|
| foundations, features, velocity, integrity, identity (each) | 4 of 4 | 4 of 4 | 4 of 4 | 4 of 4 | `none` |
| data | 1 of 4 | 2 of 4 | 3 of 4 | 3 of 4 | not found |
| intelligence | 2 of 4 | 2 of 4 | 2 of 4 | 2 of 4 | not found |
| repository: copy, limit, function, list, rule, component (each) | 2 of 2 | 2 of 2 | 2 of 2 | 2 of 2 | `none` |

Both open types come down to one task each:

| Task | `none` | `card` | `excerpt` | `full` | Smallest reliable |
|---|---|---|---|---|---|
| lending-starter-stock (data) | 0 of 2 | 0 of 2 | 1 of 2 | 1 of 2 | not found |
| ferry-assistant-release-check (intelligence) | 0 of 2 | 0 of 2 | 0 of 2 | 0 of 2 | not found |
| museum-visitor-languages (data) | 1 of 2 | 2 of 2 | 2 of 2 | 2 of 2 | `card` |

`none` as smallest reliable means these tasks cannot show a need for context. It does not mean that the
patterns are unnecessary: harder tasks, or a weaker model, could need them.

## Why more text did not fix the two tasks

- **Starter stock: the rule is not in the library.** The failed check wants `updated_at` to move for corrected
  rows only. A search of the handed text found nothing on it at any level. The card for this record is 575
  bytes and lists no rule that must hold. The two correct runs found the behaviour themselves.
- **Release check: one rule was handed over and still missed.** The card says to give every case a fact that
  silence fails. That is advice on writing cases, near the end of the list; four of the six new runs still let
  a turn without an answer pass. That an empty question set must be refused, and that a repeated id must not
  hide a failure, is not stated on the card. All six missed the first and three missed the second.

All 84 pattern agents said they were done. The ten wrong ones among them said so too.

## What this suggests for the cards

Not applied here; #445 owns the registry. This repeats two proposals of #436 with one addition.

- `ai-eval-regression-suite`: move "a turn without an answer fails" from the adaptation notes to the rules that
  must hold, and add that an empty question set and a repeated id are refused.
- `database-bootstrap-seed`: add rules that must hold; it has none. The first one: a second run leaves rows it
  does not correct untouched, their `updated_at` included.

Whether better cards make agents more reliable is not measured here. It needs new tasks.

## Limits

- **Few runs.** Four of four only shows a true rate above about 47 % (one-sided, 95 %), 20 of 20 above 86 %.
  The step from 23 to 25 of 28 is within chance. No threshold or gate follows from this.
- **Easy tasks.** 11 of the 14 pattern tasks and all repository tasks were solved every time without context.
- **Exposed tasks.** Both sets had been scored before. The levels were fixed before the first run and not
  tuned, but their author knew the earlier results.
- **Recorded rows ran at another time**, some with a slightly different start size, so small differences to
  them mean little. Repository agents could search on at every level.
- **The limits cut 12 of 28 full pattern contexts and all 12 full repository ones** at 48 KB. "Full" there is
  the first 48 KB. The excerpts come from a simple word match, not from a person's choice.
- **The memory page was opened in 68 of the 108 new runs**, although the brief rules it out, usually in the
  same step as the brief. It holds notes on this project, not on the tasks, but it is not neutral ground.
- **Times are not comparable.** Many agents shared four processors, and one had a test run killed for lack of
  memory before a second one passed. The results file keeps the seconds only for completeness.
- One model, one attempt, a laboratory comparison. It says nothing about real projects over time.

## Plan, fixed before the first run

**Levels.** Each larger level replaces the smaller one. The limit is the same for every task.

| Level | Pattern tasks (#436) | Repository tasks (#407, held-out) | Limit |
|---|---|---|---|
| `none` | the request only | the request only | |
| `card` | the record's summary, use, contraindications, invariants and adaptation notes | the paths a script ranks for the request | 4 KB |
| `excerpt` | the card, the cited section of its first doc, the start of the closest cited code | passages from those files | 12 KB |
| `full` | the complete record, every cited doc and code file, whole | those files, whole | 48 KB |

**Matched budgets.** Same model (`claude-sonnet-5-6`), same tools, one attempt, no feedback, same byte limit
per level for every task. On the pattern tasks an agent may not fetch more from the library. On the repository
tasks it may search on, since the repository is the project; what it reads is counted.

**Runs.** Two fresh agents per task and level. `none` and the repository `excerpt` level were already run with
this model for #436 and #407 and are taken from there, not repeated. New: 14 × 3 × 2 + 6 × 2 × 2 = 108 runs.

**Source.** Library revision `a122d8d`, the one #436 used. Repository revision `650afef`, the one #407 used.
No context was edited by hand; `scripts/patterns/smallest-context.ts` writes them all.

**Decision rule.** For a task type, the smallest reliable context is the smallest level from which every run,
there and at each larger level, passed all hidden checks. A second column repeats this without the three
checks that both blind reviewers of #436 called open. A type with failures at `full` gets "not found".

**Departures from the plan.** Three agents (runs 001, 003 and 088) were started with a slightly shorter
sentence than the others. A check of all 108 transcripts found every line of every brief delivered.

## Controls

- For every pattern task the reference solution passes all hidden checks, the untouched project fails, and all
  7 planted faults are noticed (`implementation-accuracy.ts verify`). For share-boat-searches this first failed
  for every solution, because the checks need the package `jsdom`, which no `package.json` names. `verify` now
  stops when a reference solution fails.
- Scoring started after the last agent had finished. Each pattern result was graded three times on a copy, with
  the same verdict each time.

## Run it again

```bash
bun scripts/patterns/smallest-context.ts report
bun scripts/patterns/smallest-context.ts prepare <folder> <node_modules> <library checkout>
bun scripts/patterns/smallest-context.ts score <folder> <transcripts>
```

`report` prints every table from the results files, down to single tasks and failures. `prepare` writes the 108
briefs; give each to a fresh agent and pass `score` the folder of their transcripts. Nothing runs this
automatically, since it costs 108 agent runs. `<library checkout>` is a checkout of `a122d8d` with its packages.
`<node_modules>` holds what the small projects need; these versions were used: `@electric-sql/pglite`,
`@types/node` 22, `typescript` 6.0.3, `drizzle-orm` 0.45.2 and `jsdom` 31.3.0. Remove the worktrees that
`prepare` adds with `git worktree remove`.
