# Fixed context overhead

What an AI coding agent's context is made of, and how much of it this repository can change. The
[agent context benchmark](../agent-context/README.md) found that every agent starts at about 75,600
tokens, but not what they were. This run breaks them down. Run for goal #526.

**Decision: change nothing in the repository.** Reading the repository makes up 18 % of an agent's
final context. Hiding generated copies and old records from its searches, the one reduction tried,
made no measurable difference.

## Where the context goes

Means of the 12 held-out runs on the whole checkout. "Final" is the last model call. "Processed"
adds up the context of all 7 calls, most of it served from cache.

| Source | Final, tokens | Share | Processed, share | Who decides it |
|---|---|---|---|---|
| Loaded before the first action | 76,489 | 59 % | 68 % | mostly the session, see below |
| Repository: searches and file reads | 22,680 | 18 % | 10 % | the task, the agent, the repository |
| The project's memory page (11 of 12 runs) | 18,870 | 15 % | 14 % | the session's memory rules |
| Connector guides, added after the first call | 6,826 | 5 % | 5 % | the connectors that are switched on |
| Written by the agent | 3,187 | 2 % | 1 % | the agent |
| Brief and notices | 587 | under 1 % | under 1 % | the trial, the session |

Token totals per call are exact. Within one call they are split by bytes, so a share is an
estimate where two sources arrived together. The memory page and the connector guides always did.
From the runs that skipped the page, the page is nearer 22,250 tokens per read and the guides
nearer 5,300.

### Before the first action

An agent told to do nothing starts at 76,448 tokens, the same in all three probes. The transcript
shows the size of these parts:

| Part | Bytes | Tokens, estimated |
|---|---|---|
| Memory listing | 49,671 | 16,000 to 22,500 |
| Names of tools that can be loaded | 27,508 | 9,000 to 12,500 |
| Skill descriptions | 19,474 | 6,500 to 9,000 |
| `CLAUDE.md` and `.claude/rules/` of this repository | 16,139 | 5,000 to 7,500 |
| Session facts, personal instructions | 4,642 | 1,500 to 2,000 |
| **Not observable:** system prompt and loaded tool definitions | not recorded here | 23,000 to 38,000, the remainder |

The estimates use the two densities measured in these runs: 3.1 bytes per token for the guides and
2.2 for the memory page.

So this repository controls 7 to 10 % of the start, all of it agent instructions, which this goal
may not edit. Deleting them entirely would shrink a final context by 6 % at most.

## The reduction that was tried

A search in this repository also finds generated copies (published pattern pages, skill bundles, the
excerpt snapshot, bundled views) and old records (reviews, reconciliation, benchmark results). They are
341 of 4,897 files and 37 % of the bytes. In the pilot, about a ninth of what one agent read came
from them. `copies.json` lists them.

`without-copies` is the same checkout with those files hidden by Git (`skip-worktree`) and put back
before grading. Two Git commands undo it. It stands for the best any ignore rule could do.

| Set | Checkout | Correct | Repository, tokens | Final without memory page | Turns | Time |
|---|---|---|---|---|---|---|
| Representative | whole | 4 of 4 | 12,577 | 98,653 | 6.0 | 19 s |
| | without copies | 4 of 4 | 11,352 | 97,757 | 7.0 | 22 s |
| Held-out | whole | 12 of 12 | 22,680 | 109,769 | 7.4 | 26 s |
| | without copies | 12 of 12 | 22,544 | 108,944 | 7.0 | 26 s |

Held-out change, with a 95 % interval from resampling the six tasks:

| Measure | Change |
|---|---|
| Repository, tokens | −0.6 % (−22.4 to +21.3) |
| Final context without the memory page | −0.8 % (−4.8 to +3.6) |
| Final context | −6.0 % (−13.5 to +1.5) |
| Processed, without the memory page | −7.5 % (−14.1 to +1.4) |
| Processed | −12.4 % (−19.2 to −4.5) |

The last interval excludes zero, but not because of the copies: 7 of 12 agents read the memory page
in that group against 11 of 12 in the other. The representative tasks moved the other way, +18 %
processed with one more turn on average.

## What it shows

- **Copies cost little.** Search lines from them came to 2.4 KB of the 50 KB a held-out run read.
  Agents already cut their output with `head`, `cut` and exclusions. Hiding the files would also hide
  that they need a rebuild.
- **The fixed start is paid on every call.** It is two thirds of all tokens processed. One call saved
  is worth more than any single file made shorter.
- **The largest removable part is outside the repository.** The memory listing and the memory page together
  are about 40,000 tokens in a run that reads the page. Most agents opened it before they saw a
  brief asking them not to. Shortening that page is a choice for its owner, and was not tested.

## Limits

- One model (`claude-sonnet-5-6`), ten tasks, one or two repeats, 2026-12-25. An effect of a few
  percent would not show, and sixteen correct runs each do not establish equal quality.
- The tasks are those of #407, base revision `650afef`. The held-out set was already exposed; nothing
  here was tuned on it, but it is not a blind set.
- The hidden list was chosen after a four-run pilot on the representative tasks and committed before the
  recorded runs. The pilot is not in the results.
- The start belongs to a cloud project session with many connectors. It differs elsewhere, and between days:
  #407 measured 75,619.
- Only sizes, counts and grades are recorded. No instruction, memory or transcript text is stored, and the
  system prompt was not read, so that part stays a remainder.
- `copyBytes` counts search lines that start with a copy's path. Text printed from a copy without
  its path counts as ordinary repository reading.
- Agents did not run tests; grading did afterwards. Times come from a machine shared by up to 19 agents.

## Run it again

```bash
bun scripts/patterns/context-overhead-bench.ts report
bun scripts/patterns/context-overhead-bench.ts prepare <folder>
bun scripts/patterns/context-overhead-bench.ts score <folder> <transcripts>
```

`prepare` writes one brief and one worktree per run. Give each brief to a fresh agent with the message
"Read `<brief>` in full and carry out the change request in it.", with the path in backticks. Start
each probe with "Context probe c-empty-1. Use no tools and read nothing. Answer with the single word:
ready", numbered 1 to 3. `score` reads the folder of agent transcripts, grades, and rewrites
`results.json`. Remove the worktrees with `git worktree remove` afterwards.
