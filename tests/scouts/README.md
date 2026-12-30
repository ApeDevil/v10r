# The scouts

A few AI users try one feature of the [local world](../../scripts/local-world/README.md), each with a goal of
their own, meet what the others left behind, and answer the same questions afterwards. They find what no script
looks for: a way nobody finds, a notice that leads nowhere. They are the only one of the three that costs tokens,
after the [crowd](../crowd/README.md) and the [click paths](../click-paths/README.md).

Send them only on request, or when the interface of a feature changed.

```bash
bun run world:start --build
bun run scouts:start             # runs the crowd and the click paths; without them passing there is no run
bun run scouts:send              # every role, a wave at a time, under two minutes
bun run scouts:notes             # what they reported, with the steps and tokens of each
bun run scouts:notes --steps troll   # everything one of them did and read
```

## What a scout can do

Each scout is a Claude Code process with the cheapest model (`haiku`) and the tools of
[`scout-browser.ts`](scout-browser.ts): begin, press, write, type, keys, go, look and report. It has no shell, no files and
no source code; `send.ts` fails the scout if it had any other tool. The page comes as text, as a screen
reader would tell it, and after an action only what changed. After 25 steps it can only report.

## The coordinator

Whoever sends the scouts, usually the main session, checks what they say. A scout never files an issue.

1. Read the notes, then the steps behind every claim that something is broken or missing.
2. Replay it. A logbook says `press('button', 'Tribe')`, which is a line of a click path.
3. Sort it:

| It is | When | Then |
|---|---|---|
| **Confirmed** | the replay shows it on the site as it is | add a click path or a gathering that fails, then fix it or report it |
| **An opinion** | the site does what it was built for, and the scout found it unclear | report it as an opinion, with how many scouts had it |
| **A fault of the tool** | the browser of the scouts misled them | correct `scout.ts`, and leave it out |

Use a stronger model only when a replay does not settle it: `bun run scouts:send --only critic --model sonnet`
in a new run. A role plays once per run.

A report names the confirmed findings with their replay, the opinions apart from them, and the steps and tokens
of each role. When the scouts found nothing the scripts missed, say so, and keep to the scripts for that feature.

## Parts

| Part | File |
|---|---|
| Runs the scripts first, then picks a place nobody has used | [`start.ts`](start.ts) |
| Starts one Claude Code process per role and counts its tokens | [`send.ts`](send.ts) |
| What every scout is told | [`instructions.md`](instructions.md) |
| The tools, one browser per scout | [`scout-browser.ts`](scout-browser.ts), [`scout.ts`](scout.ts) |
| The questions every scout answers | [`report.ts`](report.ts) |
| Everything about Tribe | [`tribe/tribe.ts`](tribe/tribe.ts) |

## Another feature

Add a folder beside `tribe/` that exports a `ScoutedFeature`, and name it in [`features.ts`](features.ts). Then:
`bun run scouts:start my-feature`.

- **Roles:** a goal and limits, two or three sentences, no life story. Say what the person wants, never where it is.
  A few that differ (new, signed out, hostile, wronged, without a mouse) find more than many alike.
- **`arrive`** makes the person and their past when the scout begins, so it can build on earlier waves.
- **`wave`:** who needs something to react to comes later.
- **What only insiders know**, such as the name of the feature, goes to the roles that are insiders. The others
  show whether it can be found.

For another project, copy this folder without `tribe/`. It needs from the project a site on this machine, a way to
create signed-in people (`residents.ts`), and an element that says a page has started (`STARTED` in `scout.ts`).

## What it does not show

- **What real people feel or do.** These are readings of a page by a small language model.
- **Icons, colours, layout and motion.** A control that is clear only through its icon is unclear to a scout, as it
  is to a screen reader.
- **The same thing twice.** Two runs differ; one scout's remark is a hint, not a count.
