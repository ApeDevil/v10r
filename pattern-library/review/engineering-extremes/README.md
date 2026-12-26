# Engineering excellence: results of program #397

What was still open at the end of the programs that followed: `../excellence-iii/README.md`.

Forty-seven goals (#398 to #444, December 2026) looked for the limits of this library and either improved it or
showed why the present design stays. This is the reconciled result. Per-goal reports with method, tables and raw
data are on the issues; the lab code is in the directories named below.

**Base:** `71805ea0`, the first revision that holds every goal. **Tested:** the commit that adds this file, on top of
`7693777`.

## Decision

Keep the library's 196 records and its architecture. Take over the measured improvements, which are already on
`main`; correct 102 cards where a trial, a measurement or a test showed a wrong, missing or repeated statement; name
for each result a gate, a check by hand or only advice (`scripts/perf/held-results/README.md`). Reject the rest, with the
reason beside each. Nothing here claims to be better than other libraries: only #409 compared one, on resilience.

## How to read the numbers

- **Lab**: measured here, in headless Chromium, Node or PGlite, on one shared cloud machine, before and after on the
  same input. Phones are emulated by slowing the processor. **Count**: exact, repeats without spread.
- No number is **field** data. None was taken from production.
- A trial used fresh agents that saw only the library, not the authors. Checks were written before the work. The
  person who wrote the goal also scored it, so trials are not blind external reviews.

## Reconciliation

`reconciliation.json` has one row per live id: the state from the prior review (`../ledger.json`), how the adoption
goal read the card, its trial, and the parts of the card that this goal changed.

| Group | Records | Read through by the reviewer | Self-checked by the reviewer | In a trial | Corrected now |
|---|---|---|---|---|---|
| Data | 12 | 11 | 1 | 6 | 7 |
| Features | 39 | 24 | 15 | 8 | 18 |
| Foundations | 60 | 34 | 26 | 8 | 31 |
| Identity | 20 | 14 | 6 | 11 | 12 |
| Integrity | 13 | 7 | 6 | 7 | 7 |
| Intelligence | 28 | 16 | 12 | 6 | 8 |
| Velocity | 24 | 13 | 11 | 12 | 19 |
| **All** | 196 | 119 | 77 | 58 | 102 |

The prior review left 169 records improved and 27 retained. Every live id is in it and in exactly one adoption
goal; none is missing on either side. Both kinds of reading are the reviewer's own work, not
independent; only a trial used fresh agents.

## Gains

| Goal | Result | Kind |
|---|---|---|
| #399 | Tasks over 50 ms while typing in the comparison demo: 1 to 0; slowest key 96 to 15 ms at 4x slowdown | lab |
| #400 | List pages read 22 rows, from 5,001 | count |
| #401 | Reopening a 3D viewer keeps 4 GPU contexts, from 7 growing to 16; heap per opening 131.6 to 36.1 KB | lab |
| #402 | Function bundles 267.9 to 238.7 MB (−10.9 %) | count |
| #405, #427 | Provider calls have limits; a combined time limit and retry costs 2.8 µs, from 7.2 | lab |
| #410 | Start scripts on a plain page 204 to 123 KB; a press answers 0.2 to 0.5 s sooner | count, lab |
| #411 | Back 84 to 34 ms; 82 % of warm navigations within 50 ms, from 40 % | lab |
| #412 | An insert into a keyed long list renders 1 row, from 20 to 25 | count |
| #413 | SVG unfold frame on a slow phone 148.5 to 119.6 ms, WebGL 71 to 39 | lab |
| #414, #441 | A crawl of the site runs 202 functions, from 440; 223 dead links fixed | count |
| #415 | Fifty simultaneous identical reads send 1 request, from 50 | count |
| #417, #418, #420 | A revoked session is refused while Redis is down; accounts stay apart across sign-out and late answers; every approval state follows a model | tests |
| #422 | Decision function complexity 26 to 3, with 525,704 equal answers | count |
| #425, #426, #443 | No silent loss in 8,055 orders of concurrent edits; in four of five interruptions of a form, 60 typed characters are kept, from none; three autosave faults fixed | count |
| #434 | The right record is first for 75 of 84 plain questions, from 47; ambiguous adoptions 2 of 30, from 14 | count |
| #435 | Pattern MCP answers 16.2 % smaller (307,942 bytes for 51 calls), 87 of 87 checks kept | count |
| #437, #438 | An error thrown by a tool is escaped too; 61 of 64 deliberate breaks noticed, the other 3 change nothing | tests |
| #439 | Stale evidence 25 to 3 | count |
| #440 | First opening of Notes in the adaptive playground on a slow phone: the editor is as early as with eager loading, its preview 230 ms (desktop) or 188 ms (phone) later; before, everything came 316 to 339 ms later | lab |

Adoption trials passed 61/61 Data, 55/55 Foundations, 79/79 Identity, 86/86 Integrity, 102/102 Intelligence,
64/64 Features and 91/92 Velocity checks (13/13 after its guide was corrected). A one-page guide cut the files an
agent opened by 41 to 61 %; it did not raise correctness.

## Regressions accepted

| Goal | Cost | Why |
|---|---|---|
| #422 | A full recommendation takes 52 µs, from 35 | It runs once per visit; the rules became readable |
| #418 | A cache write takes about 17 µs, from 0.3 | A shared value can no longer be changed by a reader |
| #426 | A keystroke in a draft of 100 characters 2.0 ms, from 0.9, at 6x slowdown | The draft survives an interruption |
| #421 | Two more Redis commands per normal AI call, four fewer per refused one | A charge can no longer be settled twice |
| #435 | Seven more calls in the same tasks | Total bytes still fall |
| #436 | Reading patterns costs 41 KB and 66 % more context | See below: no accuracy gain shown |

## Targets missed and designs kept

- **#398** The least page for one screen is 83 KB in 4 requests; the live one is 337 KB in 130. Kept: the difference
  buys navigation, themes and languages.
- **#403** Seventy-six index files could go; the browser would receive the same bytes. Kept; #475 measured the removal and advises
  against it.
- **#404** The AWS SDK stays: writing it by hand saves 2.9 % of function storage.
- **#407** Agents read 19 % fewer repository bytes with equal results, or 47 % fewer with one of 12 answers wrong, and their
  final context shrank by 4 and 9 %. The target was 75 %. Ordinary discovery stays.
- **#409** The in-house resilience code and Cockatiel pass the same 11 of 11 scenarios. Ours
  was 3.42 times slower on the circuit and 2.79 times on the time limit, all within 5 µs; #427 then cut the time limit
  to a quarter. Kept.
- **#399, #413** The 16 and 16.7 ms frame targets are not met on slow phones. **#411** Nothing is under 50 ms there.
- **#416** 356 of 521 addresses need no function; two secrets are the least for a dynamic site.
- **#424** A simpler starting-design module was no easier to understand in 36 agent runs. The original stays.
- **#436** With patterns 24 of 28 first attempts were right, without 23. Nine of 56 agents were wrong and all 56
  claimed success. No accuracy gain may be claimed.
- **#440** Openings after a reload stay slower than with eager loading, so the Desk keeps loading its panels eagerly.
- **#443** Saving only the changed parts asked about no needless conflict, where the present design asked in 5,038 of
  about 64,000 orders. The Desk is unchanged; the card now names the choice.
- **#442** Choose the algorithm first, then the page up to about 512 × 512, then a worker, then WebAssembly. A vendored WebAssembly
  blur took 170 ms where a better JavaScript algorithm took 29.
- **#419, #423, #428 to #433, #444** Correctness and trial results; their findings are in the cards or below.

Repairs from this program's findings are on `main` too: #466 to #469, #472 and #473.

## Results of program #506 that were on `main` when this landed

| Goal | What it changes here |
|---|---|
| #507, #508 | A decision on a permission request, its right and its audit rows are stored together, and no request older than 14 days can be approved or denied. The card claims both |
| #509, #510 | A stored credential opens only for its own record, and a key rotation keeps every byte of it. Both are verified guarantees now |
| #511, #512, #513 | One-time codes work once; the card and its evidence say so. #512 and #513 needed no further card change |
| #520 to #525 | Drawing each glyph as one group cut the median main-thread time of an unfold picture by 23 to 28 % on three simulated profiles. On the slowest, 68 % of the pictures still take more than 16.7 ms. A worker frees the page but does not make the motion clearly smoother. No phone and no energy was measured |
| #526, #529 | The card alone is enough by default: 24 of 28 pattern tasks right with the card, 25 with excerpts and 25 with everything. Context stays mostly outside this library |
| #527, #528 | The right record comes first for 28 of 40 German and 26 of 40 Russian questions, from 5 each. Of 310 unclear requests 16 were still adopted silently on first runs, from 26; 16 more of 208 clear ones get a question |
| #531, #534, #535, #536 | No modeled month costs only €0.01 a day. The model's cost of a run fits the billed days up to 5,000 runs a day and is too high above that. Bundles stay as they are. Two services are the least for an editor with accounts |
| #532, #533 | The crawl of #441 runs 193 functions, from 202. It read no links on pages that functions draw. A walk that does counts 773 with 40 posts, and the build now holds that |
| #537, #538, #539 | 36 applications built with and without the library: no difference that can be shown, because one of the 24 agents that were offered it opened a card |

## Corrections in this goal

- **Desk menus.** The card promised one identical menu on phone and desktop. It now promises shared actions with one
  exception: the View menu stays on the desktop. `compose-menus.test.ts` compares every kind of item and its effect;
  `desk-menu-parity.spec.ts` compares what both devices show.
- **Four new guarantees**: a caller that gives up ends only its own wait (`singleflight`), a cached value is read-only
  (`hierarchical-cache`), a newer value is never replaced by an older draft (`form-draft-recovery`),
  and a stored credential opens only for its own record (`encryption-key-ring`).
- **Checks that existed but were not cited** are cited, and three citations of another record's test are gone.
- **History notes and repeated remarks** are gone from the cards; `../../reconciliation/manifest.json` lists what
  was dropped and why.
- **Guides**: button variants, alternates of translated pages, sidebar pin, cron limit, publish question, style
  memory, d3-dag and the cost of a Redis script match the code. Generated pages no longer link a live address through
  GitHub.
- **Record pages.** Opening a record with a guarantee that no check covers drew the whole page a second time: 35 of the
  196 pages on `main`, 57 with the corrected cards. The page now stays as sent, and `pattern-explorer.spec.ts` checks it.
- **Repeated text** on the generated pages is shorter, so the corrections fit under the size limits as they were.

## Guarantees

The library declares 437 guarantees, four more than before. 75 are verified (from 65), 308 partly (from 301), 54 not
at all (from 67), and none fails. Most of the gain is tests that existed and are now cited or run again, not new behaviour. Three
of the 54 need the service's container, which did not run here.

- **Session revocation.** Tested by #417: with Redis down, the session row decides, and with no store every session is
  signed out. Open: a session stays valid for up to 5 minutes when the marker of its revocation cannot be written.
  The rule that a fallback never grants more is tested for sessions only, so it stays partial.
- **Notifications.** Tested by #466: routing one notification twice schedules each channel once. Other deferred calls
  have no such test, so the rule stays partial.

`bun run patterns:gaps` prints every open guarantee with its risk and the evidence it needs.

## Unresolved

Faults found and not repaired here, because each needs its own change:

- Exact totals, deep pages and the delivery log without a filter still read more as data grows (#400, #473).
- A create form needs an idempotency key, and drafts never expire (#426). Three or more lost answers in a row can
  still make a client conflict with itself (#425).
- The Desk layout in the browser is not kept per account (#418). The feedback form and admin tags are outside the
  shared input check (#419).
- Search text typed on `/ontology` before its scripts start is lost (#439).
- German and Russian word tables were not checked by a native speaker (#527), and some unclear English requests are
  still adopted silently (#528).
- A blog post causes six function runs per crawl, half of them sign-in pages linked from its comments (#533).
- The publish question in the editor closes after 10 s, which some people cannot answer in time.
- `desk-mobile-bar.spec.ts` is not steady: its keyboard step failed 4 of 9 repeats on the base and 2 of 9 on this branch, probably
  because a key pressed while the menu still moves focus is lost. A whole run passed. Neither the component nor the test was changed here.
- Nine browser checks of the interop lab state no scope and count for nothing.

Decisions for the owner:

- Repair four weaknesses of the starting design (#424)? A dropped live connection, a WebSocket tied to the wrong
  decision, a job queue tied to the data store, and alternatives that add nothing.
- Serve the 60 product browser class pages as files, for about 1 MB (#414)?

Proposed and not taken: a rule that every question set has a check that silence fails (#529), because v10r's own set
does not enforce it, so it stays advice on the card; a scope for the interop lab checks (needs its own assertions), a Redis lane as evidence
for `resource-entitlement` (no Redis in the test run), and further references that would repeat a cited one.

## Reproduce

```bash
bun run pattern-library/review/engineering-extremes/reconcile.ts 71805ea0
bunx vitest run pattern-library/review pattern-library/reconciliation scripts/perf/held-results
bunx playwright test tests/browser/desk-menu-parity.spec.ts
bun run patterns:gaps
bun run validate && bun run validate:build
```

Lab code: `scripts/perf/` (`minimum-page`, `first-load`, `list-render`, `compute-location`, `external-comparison`),
`scripts/cost/` (`infrastructure-footprint`, `delivery-architectures`, `dependency-footprint`), `pattern-library/bench/`
and `../test-sensitivity/`. No live ingest and no deployment were done.
