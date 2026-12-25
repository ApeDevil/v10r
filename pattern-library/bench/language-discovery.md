# Discovery in German and Russian (#527)

Can someone who asks in German or Russian find the right pattern, without the library deciding an
unclear request for them?

## Result

Blind set `language-holdout.json`: 192 requests, 64 per language. 40 records drawn at random are each
asked for in all three languages; 12 topics are ambiguous and 12 are covered by nothing. An evaluator
that saw only the record cards wrote it, and it was committed (`08a322e`) before any tuning. Base:
`721d1d1`, same machine, same 196 records.

| Right record listed first, of 40 | Before | First run (blind) | Shipped |
|---|---|---|---|
| German | 5 | 28 (70 %, 95 % interval 55–82 %) | 28 |
| Russian | 5 | 26 (65 %, 95 % interval 50–78 %) | 28 |
| English (control) | 36 | 36 | 36 |

| Right record in the first five, of 40 | Before | First run (blind) | Shipped |
|---|---|---|---|
| German | 11 | 39 | 39 |
| Russian | 8 | 38 | 38 |
| English (control) | 40 | 40 | 40 |

| Silently adopted by the planner | Before | First run (blind) | Shipped |
|---|---|---|---|
| Ambiguous, German / Russian / English, of 12 each | 0 / 0 / 1 | 0 / 0 / 1 | 0 / 0 / 1 |
| Covered by nothing, German / Russian / English, of 12 each | 0 / 2 / 0 | 0 / 1 / 0 | 0 / 0 / 0 |
| Right record adopted without a question, German / Russian, of 40 each | 1 / 3 | 1 / 3 | 1 / 1 |

Use the first run as the measure of the method: the shipped column followed one correction made after
seeing it. Every row of the six older English sets is byte-identical before and after. The 20 older
German and Russian requests (`lexicon-holdout.json`, exposed) went from 7 to 19 right first.

**German and Russian still trail English**, 28 against 36 of 40. In almost every miss the right record is
in the first five, so a reader who looks at the list finds it.

**What got worse.** A request nothing covers used to return an empty list in German and Russian most of the
time (17 of 24), because nothing in it could be read. It now returns loosely related records, as English
always has (2 of 24 empty, English 0 of 12). Their grades: 13 weak, 8 partial, 1 strong, against 7, 3 and 2 for
the 12 English ones.

## What changed

1. **Word tables** (`pattern-library/word-translations.json`): 2,300 German and 2,100 Russian stems, each with
   one to four English search terms, and the filler words of both languages. Two agents wrote them from
   the record cards and the index vocabulary, without seeing any test request. The lookup takes the longest
   stem that begins a word and splits German compounds.
2. **Words, not phrases.** A translated word meets the declared fields and the English intent phrases that
   #434 added, so one table serves every record, and a new record needs no German or Russian text unless it
   brings a new word.
3. **Translations rank, they never authorize.** The planner still adopts on declared evidence alone.
4. **An unread part counts against an adoption.** A Russian request used to be judged by the one word the
   lexicon knew. Every other word now weighs against the match. This is the correction made after the first
   run: it stopped the last wrong adoption, and two right Russian adoptions became an open choice with the right
   record listed first.
5. **A reader is told which words nothing translated**, now also for German words without an umlaut.

## Alternatives

| Alternative | Outcome |
|---|---|
| German and Russian intent phrases per record | Not built: about 3,100 phrases to write and to keep in step with the English ones, against one table |
| More lexicon labels | Kept for names. A label says what a concept is called and may complete an adoption, so everyday words do not belong there |
| Letting one English term count for several words of a request | Development set 70 against 72 of 80: "проверка прав доступа" counted "permission" three times |
| Lower weight for the second and later translations of a word (0.8, 0.6) | No change |

## Limits

- Requests, labels and tables come from one model family; no native speaker and no real user checked them.
- A German request is recognized by an umlaut or by at least half of its words. A short German request made
  of English words is read as English.
- Both sets are exposed now and cannot prove a later change.
- Scoring costs about 0.3 ms more per search for English and about 1 ms more for German and Russian.

## Reproduce

`bun run patterns:intent-bench --sets languageDev,languages --misses`. Rows: `language-results.json`. For the base,
copy the script and both sets into a worktree at `721d1d1`.
