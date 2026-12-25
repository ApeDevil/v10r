# Adaptive Feature Supply

A workspace can offer many panels and tools while a person uses few of them. Adaptive Feature
Supply keeps every feature **discoverable** from the start and lets its **code** arrive when someone
first opens it, with an explicit lifecycle for what follows: failure, hiding, closing, reopening.
The opposite, **eager** supply, sends all of it with the page.

This page states the rules, the lifecycle, what was measured on one Desk, and when eager is the
better choice. The measured answer here is **eager**: for the Desk as the playground builds it, the
benchmark does not support adaptive supply. The production Desk is unchanged.

The exhibit is `/showcases/supply`: the same Desk in an eager and an adaptive page, and an
inspector that draws where code and data are at each step. Its calculator applies the
adoption rules to your own numbers.

## The rules

Five decisions are taken apart from each other. Each has one deterministic rule: the same action in
the same state always gives the same result, and nothing is predicted.

| Decision | Question | Rule in the playground |
|---|---|---|
| **Discovery** | What can a person see before any code is there? | A static catalog declares every panel, nested tool and command. Nothing is reachable only after its code has loaded |
| **Supply** | When is a unit's code fetched? | On an explicit open, or when saved state brings the unit back. Never on a guess. A small usable part, here the notes editor, may come with the page and leave the rest for first use |
| **Initialization** | What starts once the code is there? | The panel mounts once and registers each listener, observer and timer by name |
| **Suspension** | What does a hidden panel do? | It stays mounted and keeps its state. Showing it again fetches nothing |
| **Retention** | What outlives closing? | The edits, which belong to the document and not to the component, and the evaluated code. All work ends |

They are separate because they fail separately. A design can keep eager supply and still suspend
hidden panels, or supply code on use and still lose edits on close.

## The lifecycle

```
declared → requested → loading → mounted → shown ⇄ hidden → closed → disposed
                          ↓                                       (code retained)
                        failed → retried → loading
```

- **Failed** is a state of the panel, with a Retry in its place. The other panels keep working. A
  second failure also offers to reload the page, because an old page may ask for a file that a new
  release replaced; the saved edits survive that reload.
- **Disposed** counts the work still running for the unit. The expected count is 0.
- **Retained** is a deduction, not an observation. A browser does not unload a module it has
  evaluated, so closing a panel frees its work and never its code.

Every transition is one event in a **supply log**, labelled **observed**, **inferred**,
**simulated** or **unknown**. A size the browser does not expose is unknown, never zero.

## What was measured

One task (open the sheet, edit it, open its nested tool, open the notes, close and reopen) ran on
both pages, built from one commit, in headless Chromium on a cloud machine: 556 trials, with a
second eager arm as the noise floor. The figures are from the third run, after the first had led to
two repairs and the second to splitting the notes. The criteria were fixed before each run. "Slow phone" is
emulation (150 ms latency, 1.6 Mbit/s, CPU slowed 4×), on a phone-sized viewport.

| Measure | Eager | Adaptive | Evidence |
|---|---:|---:|---|
| Script and style before first use, gzip | 426.2 KB | 412.5 KB | inferred from the files |
| Requests before first use | 179 | 166 | observed |
| Script and style for the whole task, gzip | 426.2 KB | 426.4 KB | inferred from the files |
| Desk ready, slow phone | 9,164 ms | 8,889 ms | simulated, inside the noise |
| First opening of the sheet, slow phone | 284 ms | 508 ms | simulated |
| First opening of the notes editor, slow phone | 172 ms | 92 ms | simulated |
| The same, until its preview shows | 172 ms | 361 ms | simulated |
| Reopening the sheet, desktop | 7.3 ms | 8.3 ms | observed |
| Opening the sheet after a reload, desktop | 14.3 ms | 31.1 ms | observed |
| Work left after closing, desktop and phone-sized | 0 | 0 | observed |

Adaptive supply met its target, less startup code, by 13.6 KB or 3.2 %, and every
first opening stayed within the bound of 300 ms over eager on the slow phone (188 to 248 ms). It
failed one other: the first opening after a reload or on a return visit was 11 to 20 ms slower at
full CPU speed, although nothing was downloaded. Edits, discoverability, failure handling, idle work and work after
closing were the same in both.

**Count the files, not only the bytes.** Before the split, the first opening of the notes took 316 to
339 ms longer than eager on the same machine. It needed 8 files, and over HTTP/1.1 Chromium fetches
at most six at once, so two waited for a second round trip. The editor now comes with the page for
2 KB more, and its preview needs 5 files. Over HTTP/2 there is no such queue, and there the unsplit
notes were already within the bound.

**Reopening costs nothing if loaded code is handed back at once.** In the first run every reopening
was about 10 ms slower, because `import()` finishes after the click even for loaded code and the
browser drew the Loading state first. The loader now keeps what it has loaded and returns it without
waiting. After a reload the code has to run again, so that one frame remains.

A separate **synthetic** benchmark, on generated features and not the Desk, agrees in direction: on
the slow profile, code had to leave about 28 KB (gzip) unused for every extra request before
loading on demand paid for itself. The Desk's units on demand are 3 to 7 KB each and need 4 or 5
requests. That figure belongs to the synthetic setup and is not a threshold for another project.

## When eager is preferable

Load everything with the page when one of these holds:

- **The units are small.** A few kilobytes cost less to send than the round trips to fetch them
  later.
- **Most units are used in most sessions.** The total transfer is the same, as it was here, and
  every first opening adds a wait.
- **Opening must feel immediate on slow connections.** Eager won every
  first opening whose code was fetched on use.
- **The page must work offline after one visit.** A unit never opened cannot load offline.
- **Nobody has compared the two.** Adaptive supply adds states, a failure path and a release-skew
  case. Startup bytes alone do not show whether that is repaid.

Adaptive supply remains worth measuring when units are large, rarely used, and fetched in few
requests. No such case has been measured on a real workspace here.

The rules on discovery, work after closing and edits outside the component are worth having with
either supply.

## Limits

- **Scale.** Three small units. The result says nothing about larger or more numerous panels.
- **Devices and network.** No real phone, radio or battery, and no CDN compression or HTTP/3, and HTTP/2 only in one check. The
  lab server sent files uncompressed over one machine's loopback.
- **Browsers.** Chromium only. Phone figures come from a phone-sized window with simulated touch.
- **Server cost** was not measured. Every file involved is static and no function ran.

Loading ahead on a prediction and a reusable supply engine are deliberately absent.

## Where it lives

| Part | Path |
|---|---|
| Catalog, producer, panel host, edits | `src/lib/components/desk/supply/` |
| The event contract | `src/lib/desk/supply-log.ts` |
| Inspector and log checks | `src/lib/showcases/supply/`, `src/lib/components/showcases/supply/` |
| Adoption rules and the calculator | `src/lib/showcases/supply/supply-adoption*`, `LoadingStrategyCalculator.svelte` |
| Contract, protocol and full reading | `docs/afs/` (not published on the site) |
| Benchmark, raw trials, generated report | `scripts/afs/playground-benchmark/` |
| Synthetic benchmark | `scripts/afs/break-even/` |

Browser checks: `tests/browser/supply-desk.spec.ts` and `tests/browser/supply-scenarios.spec.ts`,
against a production build. The record is
[`adaptive-feature-supply`](../../pattern-library/adaptive-feature-supply.md); the workspace it is
shown on is [`desk-workspace`](../../pattern-library/desk-workspace.md), and the method for judging
the trade is [Cost-Efficient Design](../../foundation/cost-efficient-design.md).
