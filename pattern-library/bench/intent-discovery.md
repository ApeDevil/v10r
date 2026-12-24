# Discovery by intent (#434)

Can someone who does not know a pattern's name find it, without the library quietly deciding an
unclear request for them?

## Result

Second blind set (`intent-holdout2.json`, 144 requests), scored once. Base: `3029358`, same
machine, same 196 records.

| | Before | After |
|---|---|---|
| Right record listed first | 47 of 84 (56.0 %) | 75 of 84 (89.3 %) |
| Right record in the first five | 66 of 84 (78.6 %) | 83 of 84 (98.8 %) |
| AI agent, given those results, picks the right record | 67 of 84 (79.8 %) | 83 of 84 (98.8 %) |
| Ambiguous request silently adopted by the planner | 14 of 30 | 2 of 30 |
| Request nothing covers, adopted by the planner | 0 of 30 | 0 of 30 |
| Correct among the planner's automatic adoptions | 9 of 24 | 10 of 12 |

**The 95 % target is met by an agent reading the results, not by the ranking alone** (95 % interval
of the ranking: 81–94 %). First blind set, before any correction from it: ranking 51.6 % → 84.4 %,
ambiguous requests adopted 7 → 3 of 20.

Older sets, all exposed, right record first in the planner's order, before → after: dev 59 → 62 of 62,
holdout 22 → 24 of 25, holdout2 28 → 31 of 34, fresh-2 25 → 30 of 34, lexicon 23 → 31 of 46. Wrong
adoptions over these sets fell from 6 to 0.

**German and Russian did not gain.** The phrases are English only. Of the 20 such requests in the lexicon
set, 8 → 7 have the right record first, and three that the planner used to adopt correctly (lh37, lh39,
lh42) now come back as ambiguous with the right record listed first.

## What changed

1. **Intent phrases** (`pattern-library/intents.json`): about eight per record, in the words of someone
   who has the problem. Four fresh agents wrote them from the record cards without seeing any test
   request. Terms that name a capability only another record declares were removed (50), and
   `intents.test.ts` keeps it so.
2. **They rank, they never authorize.** `score` and `strength` count them; the planner adopts on
   `declaredScore` and `declaredStrength`, which leave them out. A word found only there is half the
   evidence for a grade, so requests nothing covers still read as weak.
3. **Shared topics stay open.** A one- or two-word request that several unrelated records carry in
   their name, capability or keyword is ambiguous ("cache", "tracing", "push").
   This also holds back a bare word that one record declares as a capability: "caching" used to adopt
   `hierarchical-cache` and now offers `service-worker-caching` beside it.
4. **A detail does not win a long request.** A partial answer must rank near the best candidate to be
   adopted.

## Alternatives tried

| Alternative | Outcome |
|---|---|
| BM25F over the declared fields, no phrases | 76.5 % against 75.6 % on the older English sets: the scorer was not the problem |
| BM25F with the phrases | 90.8–92.4 %, same as the present scorer with them: kept the present scorer |
| A longer list of filler words | No gain |
| No search: an agent reads all 196 cards | 84 of 84 right, 28 of 30 ambiguous held, for about 24,000 tokens once (95,872 B of cards). Works for a long session; search costs about 800 tokens a request |

## Remaining misses in the second set

- Ranking: j10, j11, j22, j46, t01, t08, t13, t18 have the right record second or third; t22 ("above-the-fold
  optimization") does not find `critical-rendering-path`.
- Silently adopted: b22 and b30. The planner also adopted `desk-workspace` for s11 of the first set.
- The agent picked one of two records for b16 and b17.

## Limits

- Requests, labels, phrases and picks all come from one model family. No real users were measured.
- One agent run per request and condition; the picking agents saw 48 requests at a time.
- The second set followed corrections from the first. One later correction restored a dev plan; every
  row of the second set stayed identical.
- `intent-results.json` holds every row. To rerun: `bun run patterns:intent-bench --misses`; for the
  base, copy the script and the two sets into a worktree at `3029358`.
