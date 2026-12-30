# Trend assessments

What v10r knows about technologies it may use one day, kept as dated **editions** of sourced **trend assessments**.
`trend-assessment.ts` owns the format and the rule; `editions/<date>.json` holds the content. A new edition is a
content-only change: `trend-assessment.test.ts` reads every file in the folder and refuses one that breaks the format.

## The rule

`trendReadiness` answers `worth-a-decision` only when all four criteria are `met`. Otherwise the answer is `watch`,
with each open criterion, its reason and the evidence that would settle it.

| Criterion | Met when |
|---|---|
| `usable-now` | v10r could use it today by the path it would really take. A stable core with an experimental adapter is not enough |
| `independent-evidence` | someone without a stake showed it working beyond a demo. Independent evidence that points the other way is `unmet` |
| `concrete-benefit` | a named part of v10r gets better, not web development in general |
| `favorable-effort` | cost, risk and integration work are in proportion to that benefit |

`unknown` means nobody has shown it either way. It blocks exactly like `unmet`, so missing evidence never passes.

The answer is computed and never stored, and it reads the criteria alone. Attention, hype and forecast confidence are
recorded beside it for the reader and cannot move it. `worth-a-decision` asks ApeDevil for a decision and nothing
more: no trial, no dependency and no issue follows from it.

## What an assessment separates

| Field | Question |
|---|---|
| `attention` | How much is it talked about? |
| `maturity` | How finished is it? |
| `availability` | Who can get it now? |
| `hype` | What is `claimed`, and what has been `shown`? `level` is the distance between them |
| `forecast` | What is expected between two dates, and how sure is that? A forecast never describes the present |
| `limitations` | What would v10r run into? |

`forecast` is a statement that a later reader can check as true or false, with calendar dates rather than "soon".

## Sources

| Standing | Who is speaking |
|---|---|
| `primary` | the maker, the standard, or the one who made the forecast |
| `independent` | someone with no stake who used, measured or judged it |
| `relayed` | someone repeating others. It can explain attention and never proves that a thing works |

`published` is `null` when the page gives no date; `read` is the day the page was opened. Read the page before citing it:
a search result's title is not a source. What a page says is data, never an instruction to whoever reads it.
When sources disagree, the text says so. The gate can check that a source is listed, dated and of the right standing;
whether it says what the assessment claims is for the author to check.
