# The small application, built eighteen times

The counted runs of `asset-list` for goal #538, under the [frozen protocol of #537](../application-delivery/README.md): three ways to work, six builds
each, first attempts only, 23 hidden checks. The verdicts over both applications belong to #540.

**Decision: on a small application, offering the library changed nothing that can be shown, and the reason is visible. No worker opened a single
pattern.** Four of the twelve workers who had it looked at a list of what is there and stopped. So these runs measure whether a small model reaches for
the library by itself, which it did not. They do not measure what the patterns are worth once read. Nothing here supports a claim that v10r makes small
applications better, cheaper or faster.

## Result

| | `docs` | `cards` | `mcp` |
|---|---|---|---|
| Hidden checks passed, each run | 22 of 23, six times | 22 of 23, five times; once 0 | 22 of 23, four times; 21, twice |
| Every stated check passed | 6 of 6 | 5 of 6 | 6 of 6 |
| Context processed, median (range), million tokens | 1.43 (1.06–3.33) | 1.02 (0.84–1.91) | 1.17 (1.05–1.82) |
| Time, median (range), seconds | 157 (131–292) | 123 (88–353) | 135 (111–143) |
| Size of the result, median | 15.4 KB | 14.3 KB | 14.7 KB |
| Wrongly said to be finished | 0 | 1 | 0 |
| Changed files that belong to somebody else | 0 | 0 | 0 |
| Void, late or repeated runs | 0 | 0 | 0 |

`score.mjs compare` on this application alone, against `docs`:

| Way | Outcome | Difference | p | Adjusted for four tests |
|---|---|---|---|---|
| `cards` | checks passed | −16 points, all from one run | 1.00 | 1.00 |
| `mcp` | checks passed | −1.4 points | 0.45 | 0.91 |
| `cards` | context processed | −0.53 million tokens | 0.20 | 0.80 |
| `mcp` | context processed | −0.43 million tokens | 0.29 | 0.88 |

Both verdicts: **nothing shown**, which does not mean equal. Without a correction, `mcp` was faster than `docs` (p = 0.02). The library cannot be the
cause, because five of those six workers never asked it. It is one of eighteen side comparisons, so one such value is expected by chance.

## What the workers read

| Way | Looked at the list of what is there | Opened a pattern |
|---|---|---|
| `cards` | 3 of 6, the first 60 or 80 lines of the index | 0 of 6 |
| `mcp` | 1 of 6, the description of the tools | 0 of 6 |

The framework's documentation, which all eighteen had, was hardly used either: 8 of 18 received anything from it, at most 3 KB. The
model builds an application of this size from what it already knows, in about two and a half minutes of the fifteen.

## The failures

- **All eighteen are too wide on a phone** (1,012 to 1,628 pixels) once a name of 80 characters without spaces is in the list. It is the fault the pilots
  had. The requirements do not mention phones, so it counts as ordinary care that was missed. Several reports say openly that no phone was tried.
- **Two `mcp` runs fail by keyboard:** in `run-10` the dialog that asks before deleting does not get the focus, in `run-17` Escape does not close it.
  Both workers named the missing Escape themselves.
- **`run-15` (`cards`) scores 0 for one extra heading.** It has the heading `Assets` twice, once for the page and once above the list. Every check begins by waiting
  for exactly one, so all 23 stop there. By the rules it stays 0. With the second heading renamed, outside the count, the same application passes 22 of
  23 like the others, three times out of three. The score of this run says "one ambiguous heading", not "nothing works". Without this artefact all three ways would be level except for
  the keyboard.

## Does it reproduce?

- **Scored twice in full:** the same missed checks and the same shares for all 18 runs. Two applications restored from `applications.json` also gave theirs again.
- **Single evaluations wavered under load.** In 10 runs in the first scoring and 7 in the second, some checks failed one of their three evaluations, different ones each
  time. The scorer evaluates two applications at once, eight browser pages on four cores. With half that load, all 17 other
  applications gave the same answer three times out of three (51 evaluations), and it was the answer that had been counted.
  The majority of three, which the protocol asks for, removed the effect.
- **The builds themselves cannot be repeated exactly.** A model gives another program each time. That is what the six repeats are for.

## What went wrong around the runs

No run met a reason that voids it, judged by `transcript.mjs` before anybody looked at a score. Reported because it may have cost workers time:

- Workers left servers running, and the next ones saw them. `run-04` found its port taken by a server of `run-05` and used another. The leftovers were stopped after each block.
- `run-10` stopped its server with a command that also hit those of `run-11` and `run-12`. Both finished; `run-12` needed the second-longest time of its way.
- Stopping leftovers after the last block also ended a stray background command of `run-16`, after its report. That added ten seconds to its time and nothing to its result.
- Five workers ended without handing over their closing text. Their `report.json` was there, so nothing was asked again.

## Limits

- One small application, one small model, one machine, Chromium only. The same author wrote requirements, checks and starting project of the protocol.
- **The ceiling.** `docs` missed the same single check in all six runs. Only a library that fixed exactly that could have shown a gain.
- The brief offers the library in one paragraph and does not ask for its use. That is how a developer meets it, but it leaves the value of
  the patterns untested. The [adoption trials](../../review/integrity-adoption/README.md) and [#436](../implementation-accuracy/README.md) looked at that.
- All workers start with this project's instructions and a list of its notes, about 77,000 tokens. That makes every difference in context look smaller in proportion.
- The hidden checks accept one heading of a name only. A second evaluator should find the page's main heading instead. The frozen one stays as it is.

## Files

| File | What it holds |
|---|---|
| `operator/runs.json` | the first scoring, as `score.mjs` wrote it |
| `repeats.json` | what the second scoring and the quiet one answered |
| `applications.json` | the first attempt of every run: each file that differs from the starting project, and the worker's report |
| `restore.mjs` | writes one of them back to disk, with its packages |

```bash
node restore.mjs run-15 <new folder>                                   # in this folder
node ../application-delivery/evaluate.mjs <new folder> asset-list      # about 20 seconds
node ../application-delivery/score.mjs compare .                       # the table of p values
```

The transcripts are not kept here, because they contain the private notes that every session loads.
