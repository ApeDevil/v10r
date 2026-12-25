# Unclear requests stay open (#528)

When a request could mean several patterns, does the planner say so, or does it quietly pick one?

## Result

Base: `a80ef89`, same machine, same 196 records. Two blind sets, each committed before its first run.

| Planner | Before | First run (blind) | Shipped |
|---|---|---|---|
| First set: unclear request adopted silently, of 150 | 7 | 3 | 1 |
| Second set: the same, of 160 | 19 | 13 | 7 |
| Clear request adopted with the wrong record, of 108 / 100 | 3 / 3 | 1 / 1 | 0 / 1 |
| Clear request adopted with the right record, of 108 / 100 | 30 / 34 | 26 / 31 | 23 / 30 |
| Clear request answered with a question, of 108 / 100 | 75 / 63 | 81 / 68 | 85 / 69 |
| Uncovered request adopted, of 36 / 20 | 0 / 2 | 0 / 1 | 0 / 1 |
| Right among all adoptions | 30 of 40 / 34 of 58 | 26 of 30 / 31 of 46 | 23 of 24 / 30 of 39 |

**Zero is not reached.** The first runs are the fair measure: the shipped column follows corrections made
after seeing them. On the unclear requests of the four older sets, exposed, silent adoptions went from
3 to 0 of 93, and b22 and b30, the two that #434 left open, now come back as a choice.

**All silent picks were English.** German and Russian requests had none before or after (0 of 160 in these
two sets), because translated words never authorize an adoption (#527).

**The price is more questions.** 16 more of 208 clear requests are asked back. The order of the candidates did
not change: the right record is first for 172 of 208 before and after. Of the 154 clear requests that come
back as a question, 120 list the right record first and 146 in the first five. The planner already
asked for 138 of them, so it remains a tool for exact names and ids, and search plus reading for the rest.

## What changed

Search ranking, records, permissions, tools and their arguments are unchanged. Only the planner's choice is
stricter (`select` in `planner.ts`):

1. **A record that clearly outranks the leader keeps the request open** (`OUTRANKS_RATIO`). The planner sorts by kind of
   evidence, search by score. "Audit trail" picked `provenance-record` while search listed `audit-log` first.
2. **Short requests count every record that fits.** Before, only records that could be adopted themselves were
   rivals. A one-word request that is only part of a name ("monitoring") is open when others carry the word.
3. **Scattered words do not lead** (`meetsPhrase`). When no whole name, capability or keyword is said, two words
   of the request must stand in one phrase of the record. "Key setup" had picked `read-aloud`, from "key" in one
   field and "setup" in another. Such a record still counts as a rival.

## Alternatives

| Alternative | Outcome |
|---|---|
| Any higher-ranked record opens the request, without a margin | Broke "throttle my API" and a dev plan that must stay complete |
| The short-request rule for whole names and capabilities too | Lost "redis cache" and "throttle my API", and saved no silent pick |
| Scattered words lead when one intent phrase shares a single word | 7 more silent picks (one in the development set), 9 more right ones |
| Scattered words make no rival either | Opened a new silent pick (q062) |

## Remaining silent picks

p18, q047, q052, q055, q056, q061, q075, q077. Mostly the request says a whole capability or keyword of one record
("bundle size", "product configurator") that others also serve without declaring it. A stricter rule would
also refuse requests that rightly name a capability. The planner also picks wrongly for c30 of the second set
and adopts `read-aloud` for "speech to text transcription" (z03).

## Limits

- Requests, labels and the change come from one model family. No real users were measured.
- A second evaluator labelled the first set without seeing the labels and agreed on 293 of 294, which says the
  labels are consistent, not that people would agree. The second set has one labeller.
- The evaluators' project notes mentioned that search uses a word lexicon. They saw no rule, word list or score.
- What an AI agent picks from the listed candidates was not measured again (28 of 30 held open in #434).
- Both sets are exposed now and cannot prove a later change.

## Reproduce

`bun run patterns:intent-bench --sets ambiguity,ambiguity2 --misses`. Rows: `ambiguity-results.json`. For the base, copy
`scripts/patterns/intent-answers.ts` and the sets into a worktree at `a80ef89`.
