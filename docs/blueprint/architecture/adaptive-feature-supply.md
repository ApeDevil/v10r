# Adaptive Feature Supply

A workspace can offer many panels and tools while a person uses few of them. Adaptive Feature
Supply keeps every feature **discoverable** from the start and lets its **code** arrive when someone
first opens it, with an explicit lifecycle for what follows: failure, hiding, closing, reopening.
The opposite, **eager** supply, sends all of it with the page.

This page states the rules, the lifecycle, what was measured on one Desk, and when eager is the
better choice. The measured answer here is **eager**: for the Desk as the playground builds it, the
benchmark does not support adaptive supply. The production Desk is unchanged.

The exhibit is `/showcases/supply`: the same Desk in an eager and an adaptive page, and an
inspector that draws where code and data are at each step. Its calculator applies the adoption
rules to your own numbers and says separately what to change, keep or measure first.

## The rules

Five decisions are taken apart from each other. Each has one deterministic rule: the same action in
the same state always gives the same result, and nothing is predicted.

| Decision | Question | Rule in the playground |
|---|---|---|
| **Discovery** | What can a person see before any code is there? | A static catalog declares every panel, nested tool and command. Nothing is reachable only after its code has loaded |
| **Supply** | When is a unit's code fetched? | On an explicit open, or when saved state brings the unit back. Never on a guess |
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
second eager arm as the noise floor. The criteria were fixed before the run. "Slow phone" is
emulation (150 ms latency, 1.6 Mbit/s, CPU slowed 4×), on a phone-sized viewport.

| Measure | Eager | Adaptive | Evidence |
|---|---:|---:|---|
| Script and style before first use, gzip | 454.5 KB | 439.2 KB | inferred from the files |
| Requests before first use | 166 | 150 | observed |
| Script and style for the whole task, gzip | 454.5 KB | 454.7 KB | inferred from the files |
| Desk ready, slow phone | 9,454 ms | 9,166 ms | simulated, inside the noise |
| First opening of the sheet, slow phone | 153 ms | 419 ms | simulated |
| First opening of the notes, slow phone | 117 ms | 435 ms | simulated |
| Reopening the sheet, desktop | 6.6 ms | 14.7 ms | observed |
| Work left after closing, desktop | 0 | 0 | observed |

Adaptive supply met its target, less startup code, by 15.2 KB or 3.3 %. It failed two others. The
first opening of the notes took 318 ms longer than eager on the slow phone, over the 300 ms bound,
and every opening with the code already loaded was slower than eager by more than the noise. Edits, discoverability, failure handling and
work after closing were the same in both.

A separate **synthetic** benchmark, on generated features and not the Desk, agrees in direction: on
the slow profile, code had to leave about 28 KB (gzip) unused for every extra request before
loading on demand paid for itself. The Desk's three units are 4 to 7 KB each and need 4 to 7
requests. That figure belongs to the synthetic setup and is not a threshold for another project.

## When eager is preferable

Load everything with the page when one of these holds:

- **The units are small.** A few kilobytes cost less to send than the round trips to fetch them
  later.
- **Most units are used in most sessions.** The total transfer is the same, as it was here, and
  every first opening adds a wait.
- **Opening must feel immediate on slow connections.** Eager won every opening that was measured.
- **The page must work offline after one visit.** A unit never opened cannot load offline.
- **Nobody has compared the two.** Adaptive supply adds states, a failure path and a release-skew
  case. Startup bytes alone do not show whether that is repaid.

Adaptive supply remains worth measuring when units are large, rarely used, and fetched in few
requests. No such case has been measured on a real workspace here.

The rules on discovery, work after closing and edits outside the component are worth having with
either supply.

## Limits

- **Scale.** Three small units. The result says nothing about larger or more numerous panels.
- **Devices and network.** No real phone, radio or battery, and no CDN compression or HTTP/3. The
  lab server sent files uncompressed over one machine's loopback.
- **The delay on repeat openings** (8 to 17 ms on desktop hardware) is not explained. Its cause was
  not isolated, so whether it can be removed is unknown.
- **Phone gaps.** Closing and reopening were measured on the desktop viewport only: the Desk's
  "More panel actions" menu on phones crashed the page in both variants.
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
