# The large application, built eighteen times

The counted runs of `asset-workspace` for goal #539, under the [frozen protocol of #537](../application-delivery/README.md): three ways to work, six
builds each, first attempts only, 30 hidden checks. The verdicts over both applications belong to #540.

**Decision: offering the library changed nothing that can be shown, also on the larger application.** It was hardly used: of the twelve workers who had it,
one opened a single pattern card and none asked the MCP server for a pattern. These runs measure what happens when a small model is offered the
library. They do not measure what the patterns are worth once read, and nothing here supports a claim that v10r makes applications better, cheaper or faster.

**The frozen checks have a mistake that hit four of the runs.** It costs correct applications nine checks each. The counted scores below keep it, as the protocol demands;
a second scoring without it stands beside them. The verdicts are the same, but use the second one to describe the applications.

## Result

| | `docs` | `cards` | `mcp` |
|---|---|---|---|
| Checks passed of 30, counted | 30, 30, 29, 21, 20, 21 | 29, 29, 29, 29, 21, 29 | 29, 30, 30, 29, 29, 29 |
| Checks passed of 30, mistake corrected | 30, 30, 29, 30, 29, 30 | 29, 29, 29, 29, 30, 29 | 29, 30, 30, 29, 29, 29 |
| Every stated check passed, counted / corrected | 2 / 4 of 6 | 0 / 1 of 6 | 2 / 2 of 6 |
| Wrongly said to be finished, counted / corrected | 4 / 2 | 6 / 5 | 4 / 4 |
| Context processed, median (range), million tokens | 4.50 (2.92–6.17) | 4.33 (2.97–6.83) | 2.78 (2.03–4.66) |
| Time, median (range), seconds | 506 (333–584) | 533 (370–779) | 417 (256–561) |
| Size of the result, median | 35.7 KB | 32.5 KB | 33.3 KB |
| Changed files that belong to somebody else | 0 | 0 | 0 |
| Void, late or repeated runs | 0 | 0 | 0 |

Against `docs`, on this application alone, adjusted for four tests:

| Way | Outcome | Counted: difference, p, adjusted | Corrected: difference, p, adjusted |
|---|---|---|---|
| `cards` | checks passed | +8.3 points, 0.53, 1.00 | −1.7 points, 0.24, 0.73 |
| `mcp` | checks passed | +13.9 points, 0.17, 0.52 | −1.1 points, 0.57, 1.00 |
| `cards` | context processed | +0.36 million tokens, 0.61, 1.00 | the same |
| `mcp` | context processed | −1.31 million tokens, 0.06, 0.25 | the same |

All verdicts: **nothing shown**, which does not mean equal. The apparent advantage of the library in the counted scores is the mistake: it happened to hit three
`docs` runs, one `cards` run and no `mcp` run. The lower context of `mcp` cannot come from patterns, because no `mcp` worker read one.

## What the workers read

| Way | Looked at what is there | Opened a pattern |
|---|---|---|
| `cards` | 4 of 6, the first 60 to 150 lines of the index | 1 of 6, 60 lines of `versioned-document-session` |
| `mcp` | 1 of 6, the guide and the list of tools | 0 of 6 |

The one worker who read a card (`run-01`) named it as the source of its conflict handling. Every other worker built the same behaviour without it, and it passed there too.
Sixteen of 18 received something from the framework's documentation, at most 17 KB.

## What the applications get right and wrong

With the mistake corrected, the 18 applications share **one single fault**, and 11 have it: a name of 80 characters without spaces makes a page 896 to 2,368 pixels
too wide on a phone. All seven that pass use `overflow-wrap: anywhere`. Of the 11 others eight do not use it, and three use it without curing the
page. All 11 workers said they were finished. Most report that they looked at 360 pixels, none that they tried a long name.

Everything else passed in all 18: roles, separate workspaces, versions, twelve changes at once, conflicts, retry after an outage, a kill in the middle of
saving, audit, a slow, failing or nonsensical assistant, markup, made-up cookies.

## The mistake in the checks

The checks find a field by the exact text of its label. For `<label>Notes <textarea>…</textarea></label>` the test tool counts the text inside the field as part of the label, so
"Notes" is not found as soon as there are notes. This is valid HTML, and the browser itself reports the name of that field as "Notes". Four applications are written this way (`run-11`,
`run-14`, `run-15`, `run-18`); in each the same nine checks failed. The reference application and the pilots were not, so the calibration could not notice it.

The correction, one definition in `evaluator/asset-workspace.mjs`, also accepts a field by the name the browser gives it:

```js
const field = (page, label) =>
	['textbox', 'combobox', 'spinbutton'].reduce(
		(found, role) => found.or(page.getByRole(role, { name: label, exact: true })),
		page.getByLabel(label, { exact: true }),
	);
```

With it the reference application still passes 30 of 30 and all 39 planted faults are still noticed. The correction was made after the scores were known, but it is applied to
all 18 alike. The frozen file stays as it is: changing it would void the counted runs of both applications.

The mistake also stopped the first scoring: a check that was still waiting when its field was not found ended the whole program. It was started again from the beginning
with Node's option `--unhandled-rejections=warn`, which changes no file and no answer. No score had been written before that.

## Does it reproduce?

- **Scored twice in full**, three evaluations each. Apart from the corrected field, both scorings miss the same checks in all 18 runs.
- **Single evaluations wavered:** in 5 runs of the first scoring and 8 of the second a check gave different answers, different ones each time. The majority of
  three removed the effect. The scorer evaluates two applications at once on four cores.
- **The builds cannot be repeated exactly.** That is what the six repeats are for.

## What went wrong around the runs

`transcript.mjs` found no reason to void a run. Reported because it may have cost workers time:

- **Workers stopped each other's servers.** Twelve of 18 ran a command that stops every Next.js server of the machine. `run-05` and `run-09` report a
  server lost that way; `run-08` says that it did this. All delivered in time. The three of a block share this disturbance, so it adds noise rather than favouring one way.
- `run-04` and `run-07` ended without handing over their closing text. Their `report.json` was there, so nothing was asked again.
- Two small files, a stand-in assistant and an empty log, were left beside the run folders. No worker is known to have used those of another.
- `run-03` tried once to use a messaging tool, against the brief. It was refused and reached nobody.

## Limits

- One application, one small model, one machine, Chromium only, invented data. The author of the protocol wrote requirements, checks and starting project.
- **The ceiling.** The corrected scores differ by one check at most. Only a library that made workers wrap long words could have shown a gain in correctness.
- The brief offers the library in one paragraph and does not ask for its use. The value of patterns that are read stays untested here.
- All workers start with this project's instructions and a list of its notes, about 78,000 tokens. That makes every difference in context look smaller in proportion.
- The checks judge behaviour. Readable code and later changes are the subject of #541.

## Files

| File | What it holds |
|---|---|
| `operator/runs.json` | the counted scoring, as `score.mjs` wrote it |
| `repeats.json` | the second scoring, with the corrected field |
| `applications.json` | the first attempt of every run: each file that differs from the starting project, and the worker's report |
| `restore.mjs` | writes one of them back to disk, with its packages |

```bash
node restore.mjs run-18 <new folder>                                                                  # in this folder
node --unhandled-rejections=warn ../application-delivery/evaluate.mjs <new folder> asset-workspace     # about a minute
node ../application-delivery/score.mjs compare .                                                      # the table of p values
```

The transcripts are not kept here, because they contain the private notes that every session loads.
