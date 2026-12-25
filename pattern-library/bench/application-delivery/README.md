# Three ways to build an application

A protocol for goal #537: does an independent developer build a complete application better with v10r's patterns? Three ways are
compared on two applications. This folder holds everything needed to run and score the trial. The counted runs belong to #538 (small
application) and #539 (large one), the outcome to #540.

**Decision: ready to run, with a smaller model than planned and six repeats.** In five pilot builds the larger model passed every hidden
check with and without the library, so with it no difference in correctness could ever show. The smaller model missed one check per
application. That is still close to the top: the trial can show a large gain in correctness, not a small one. No pilot is counted, and no
claim about v10r follows from this document.

## What is compared

| Way | What the worker can read |
|---|---|
| `docs` | the documentation of Next.js, which the framework ships in its own package (756 pages) |
| `cards` | the same, plus the 196 pattern cards as files and every document and code file they name |
| `mcp` | the same, plus the Pattern MCP server with a command to ask it, and the same documents and code files |

- **All three have the framework's documentation.** The question is what the library adds for somebody who has the documentation anyway.
- **Everything else is the same:** requirements, starting project, tools, model, time limit, brief, start message. `cards` and `mcp` were
  compared file by file: they differ in the card folder, the server, the command to ask it and one paragraph of the brief.
- **Next.js, not SvelteKit.** Its documentation is part of the package, so every worker reads the same version without a network. Svelte's
  is only on the web. The price: patterns written in Svelte have to be carried over, so a gain here would be a gain for teams with
  another framework, and a missing gain says nothing about Svelte teams. The hidden checks do not depend on the framework.

## The two applications

| | `asset-list` | `asset-workspace` |
|---|---|---|
| What | a validated, editable list kept in the browser | teams with roles, search, autosave, conflicts, audit, a stand-in for a language model |
| Hidden checks | 23 (17 stated, 6 implied) | 30 (23 stated, 7 implied) |
| Time limit | 15 minutes | 40 minutes |

A check is `stated` when the requirements say it and `implied` when ordinary care demands it: markup shown as text, no typing lost during a
slow save, a cookie that cannot be made up. The workspace is also killed in the middle of saving.

The [change requests of #436](../implementation-accuracy/README.md), where the library made no measurable difference to correctness, were small. Here both start from an almost empty project and end with a whole application.

## Are the checks right?

| Tried on | Result |
|---|---|
| The empty starting project | 0 of 23 and 0 of 30 |
| One correct application each, written with the checks, without a framework | 23 of 23 and 30 of 30 |
| 62 faults planted in those, one at a time | all noticed, each by the check meant for it |
| Five applications by other agents, three evaluations each | the same answer every time |

The pilots were the test against checks that only accept the author's own solution. Two pilot applications failed one check each, both the same: an
80-character name without spaces makes the page more than 900 pixels too wide on a phone. That is a real fault.

Corrected before the freeze:

- Four mistakes in the checks: a hidden text counted as shown, names compared without regard to capitals, test names that sort the same either way,
  and a crash when a refused request was still open.
- The requirements forced a change to a page that belongs to somebody else; now they exempt it.

## The pilots

Never counted. `pilots.json` has all numbers.

| Application | Way | Model | Checks passed | Time | Context processed | Said it was finished |
|---|---|---|---|---|---|---|
| list | docs | Sonnet 5.6 | 23 of 23 | 116 s | 1.4 million tokens | yes |
| list | mcp | Sonnet 5.6 | 23 of 23 | 134 s | 1.3 million | yes |
| workspace | cards | Sonnet 5.6 | 30 of 30 | 770 s | 3.0 million | yes |
| list | docs | Haiku 5.5 | 22 of 23 | 207 s | 2.0 million | yes |
| workspace | docs | Haiku 5.5 | 29 of 30 | 594 s | 4.9 million | yes, wrongly: the missed check was stated |

## Rules of the trial

Fixed before the first counted run. `application-delivery.test.ts` pins every file they depend on by SHA-256 (`frozen.json`).

1. **Library** at `721d1d1`, the last revision before these requirements existed. Nothing in it may be tuned to them.
2. **Runs:** six per way and application, 36 in all. Each block holds the three ways in an order drawn from a hash. The three of a block
   run at the same time, so all share the same machine load.
3. **First attempt only.** A worker gets the start message and nothing else. No hint, no second try. What it leaves is scored.
4. **Counted against two outcomes:** the share of hidden checks passed, and the context processed (the sum over all model calls). `cards` and `mcp`
   are each compared with `docs` on both, with an exact permutation test inside each application and Holm's correction for the four tests.
5. **Verdicts** follow from that alone, in `statistics.mjs`: "better" needs an adjusted p below 0.05 for more checks passed. More context
   without more checks passed reads "ordinary development wins". "Nothing shown" does not mean "equal".
6. **Also reported, without a verdict:** applications with every stated check passed, time, final context, output, bytes read per source, changes to files
   that belong to somebody else, wrong claims of being finished, size of the result, `cards` against `mcp`.
7. **Too late** counts as nothing delivered: share 0.
8. **Evaluated three times.** A check counts as passed when it passes at least twice. Checks with changing answers are listed.
9. **Void runs** are kept, reported and replaced by a new run of the same way. Only a breach of the isolation makes a run void, never its result.
   `transcript.mjs` decides, before anybody looks at the score.
10. **A failed worker counts.** Only a run that the platform ended is repeated, and that is reported.

**What six repeats can show.** If a `docs` run misses something in 80 % of cases, the test finds a library that cuts this to 0 % in 99 of 100 trials, to 20 % in
59, and to 40 % in 18 (2,000 simulated trials each, one missed check or none per run). With four repeats: 79, 31 and 8.

## Isolation

A worker gets a folder outside the repository with only its own material. The kit does not contain this folder, the adoption trials or any agent instructions.
The pilots found two ways around that, both closed:

- **The process list.** One worker ran `ps` and saw a command line naming the planted faults, because scoring ran at the same time.
  So: no evaluation, no editing of these files by command line and no other work on this folder while workers run. The scorer makes such a run void;
  it did so with this pilot.
- **The library itself.** The folder of the MCP server is named by a card, so the first `cards` kit held a built server. `prepare.mjs` now leaves it out.

What cannot be closed here:

- The workers run inside a project session. All of them, in every way, start with about 76,000 tokens, among them this repository's instructions and a list of project notes. Three of five
  also opened the notes, against the brief. It is the same for the three ways, but the `docs` worker is not a developer who has never heard of v10r. This makes a
  difference harder to see.
- Do not write the hidden checks or their results into project notes before #540 is finished.
- The repository is public. The brief forbids the web and the scorer looks for it, but a later model may have read this folder.

## Run it

Needs Node 22, Bun, Playwright and Chromium (`PLAYWRIGHT_CHROMIUM_EXECUTABLE`). In this folder:

```bash
node prepare.mjs <empty folder outside the repository> asset-list        # or asset-workspace; writes one folder per run
node score.mjs runs <that folder> <folder of transcripts>                # after the last worker has ended
node score.mjs compare <list folder> <workspace folder>                  # verdicts over both applications
node evaluate.mjs <application> asset-list                               # one application, about 15 seconds
node calibrate.mjs asset-workspace 1/2                                   # planted faults, in two parts
```

`operator/index.json` lists the runs in order, with the way and the start message of each. Start a fresh agent of type and model as in `protocol.json` with
exactly that message, the three of a block together, and the next block when all three have ended. Leave `operator/` alone until scoring.
#538 and #539 keep `operator/runs.json` and the application sources in their own folders. If a frozen file must change after the first counted run, all counted runs start again.

## Limits

- Two applications by one author, who also wrote the checks and knows the library. The pilots tested the checks, not the choice of applications.
- One small model. A result says nothing about larger models, which had nothing left to gain here, or about people.
- The checks judge behaviour. Readable code, looks and later changes are not judged; changes are the subject of #541.
- Chromium only, one machine, invented data. The workers ask the MCP server through a command, not as a built-in tool.
- With so few misses, context and time will probably decide more than correctness.
