# Smallest sufficient context

How much of a pattern an AI coding agent has to be handed before it adopts it correctly. Run for goal #529
on the frozen tasks of the [implementation accuracy](../implementation-accuracy/README.md) (#436) and
[agent context](../agent-context/README.md) (#407) benchmarks.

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
