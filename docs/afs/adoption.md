---
draft: true
---

# When to adopt Adaptive Feature Supply

AFS-10 (#373) of the Adaptive Feature Supply program (#361). It turns the evidence of the program
into rules that say, for a given set of tools, what to change and what to leave alone. The rules
are data and code, so the comparison of #374 can use them directly:

| File | Owns |
|---|---|
| [`supply-adoption-rules.json`](../../src/lib/showcases/supply/supply-adoption-rules.json) | limits with unit, basis, evidence and range; the rule names; what each change adds; what stays unknown |
| [`supply-adoption.ts`](../../src/lib/showcases/supply/supply-adoption.ts) | `adviseAdoption(groups, conditions)`, a pure function: advice per decision, the wait ratio behind it and an estimate for four strategies |
| [`supply-adoption-cases.ts`](../../src/lib/showcases/supply/supply-adoption-cases.ts) | the decision matrix as fixtures with expected outcomes |
| [`adoption-evidence.test.ts`](../../scripts/afs/adoption-evidence.test.ts) | checks the limits against the raw runs, and this page against the rules |

Three kinds of figures appear here and are never mixed:

- **synthetic**: generated fixtures in [the break-even benchmark](../../scripts/afs/break-even/README.md) (#372)
- **Desk**: the playground measured in [revalidation.md](revalidation.md) (#440); "first run" is [benchmark.md](benchmark.md) (#368)
- **estimate**: what `adviseAdoption` computes from your inputs; a model, never a measurement

The gates and criteria (G1–G5, M1–M6) are those of [measurement.md](measurement.md) §8 (#364).

## 1. Seven answers, not one

"Adopt AFS" is not one decision. Each group of similar tools gets seven separate answers, and one
of them never implies another:

| Decision | Covers | Question | Choices |
|---|---|---|---|
| Discovery | interface | is the tool visible before its code arrives? | `declared-ahead`, `after-loading` |
| Supply: code | transfer | when is the code fetched? | `startup`, `on-demand` |
| Supply: data | transfer, server | when is the data fetched? | `startup`, `on-demand` |
| Initialization | computation | when is the tool constructed? | `startup`, `first-use` |
| Suspension | computation | does a hidden tool keep working? | `keeps-working`, `stops` |
| Retention: memory | memory | does a hidden tool keep its instance? | `kept`, `disposed` |
| Retention: storage | browser storage | what must be stored for edits and offline use? | `as-is`, `save-edits`, `cache-ahead` |

A frequently reopened tool shows why they are apart: its code belongs in the startup download, its
hidden work should stop, and its instance should stay, because rebuilding it on every return costs
more than keeping it (case `initialized-but-idle`).

Each answer has one outcome:

- **leave-unchanged**: the current choice is as good or better, or the difference is too small to tell
- **adopt**: change it; the advice lists what has to be built and tested
- **measure-first**: the evidence or the inputs do not settle it; the advice names what to measure
- **partial-adoption** (portfolio only): some groups change and others do not

"Leave unchanged" is relative to what the application does today. Tools that load on demand but
would be cheaper at startup get the advice to move back.

## 2. How the code decision is made

For a group of tools the rule compares two waits on the given link:

- **saved at startup**: the unused compressed code times (transfer time + evaluation time)
- **added at first use**: round trips of each expected first use, plus the activation overhead of
  every use

`wait ratio = saved / added`. There is no size threshold: the same 15 KB tools are worth deferring
on the slow phone profile and not on broadband, and not on the phone either once half the sessions
use them.

| Wait ratio | Answer |
|---|---|
| up to 0.72 | supply at startup |
| between 0.72 and 1.6 | near tie: leave it as it is |
| from 1.6 | supply on demand, if everything below also holds |

On-demand supply is advised only when all of this also holds, in this order: at least 5 KB gzip
leaves the startup download; your own run has shown no regression; the first-use penalty fits your
latency budget; the gates hold (edits survive, the tool is visible before its code, a failed load
can be retried, closing stops all work, offline needs are covered); and the inputs lie inside the
measured range. The first condition that fails decides.

Groups are decided one by one. Several groups under 5 KB each are therefore each left alone, even
if their sum would exceed it; put them into one group to have them judged together.

**Implementation effort** is not measured, so it is not turned into a number. It acts in two ways:
a near tie never justifies a change, and every `adopt` lists the work it creates.

## 3. The other decisions

| Decision | Change it when | Otherwise |
|---|---|---|
| Discovery | a tool shows up only after its code loads: declare every tool ahead (`discovery-hidden`) | `discovery-visible`; `discovery-unknown` asks for a check |
| Data | never on this evidence: neither study measured data requests or server work, so a favourable estimate gives `data-never-measured` | `data-none`, `data-saving-too-small`, `data-startup-cheaper`, `data-startup-not-cheaper` |
| Initialization | constructing unused tools costs startup at least one long task (50 ms) and the construction fits the first-use budget: construct at first use (`initialization-wasted-at-startup`) | `initialization-already-first-use`, `initialization-startup-harmless`; `initialization-over-budget` and `initialization-undecided` ask for a measurement |
| Suspension | a hidden tool works more than the noise of an idle Desk and nothing needs that work: stop it, keep the instance (`suspension-stops-idle-work`) | `suspension-already-stops`, `suspension-nothing-to-stop`, `suspension-must-work`; `suspension-undecided` |
| Memory | instances exceed your memory budget, edits survive and rebuilding is cheap: dispose (`memory-over-budget`). Disposed tools lose more by rebuilding than memory allows for: keep (`memory-rebuild-costs-more`) | `memory-within-budget`, `memory-already-disposed`, `memory-edits-at-risk`; `memory-undecided` |
| Storage | edits live only in the open instance: save them (`storage-save-edits`). On-demand tools must open offline: cache them ahead (`storage-cache-ahead`) | `storage-as-is`; `storage-undecided` |

Browsers do not unload evaluated modules, so disposing an instance frees its state and never its
code.

The code rules are `code-startup-cheaper`, `code-on-demand-cheaper`, `code-near-tie`,
`code-saving-too-small`, `code-over-budget`, `code-gate-unmet`, `code-own-run-regressed`,
`code-undecided` and `code-outside-evidence`. A failed gate or a measured regression outranks any
estimate.

## 4. Limits, units and where they apply

| Limit | Value | Unit | Basis | Evidence | Range |
|---|---|---|---|---|---|
| `evaluationMsPerKb` | 0.102 | ms per KB gzip at CPU 1x | inferred | synthetic: 0.0267 ms per decoded KB at a gzip ratio of 0.261 | generated JavaScript on one server CPU |
| `startupWinsUpTo` | 0.72 | startup wait saved / first-use wait added | simulated | synthetic: highest ratio at which eager won session wait on N1 or N2 | 150 ms and 1.6 Mbit/s to 40 ms and 20 Mbit/s, 2 to 100 units |
| `onDemandWinsFrom` | 1.6 | startup wait saved / first-use wait added | simulated | synthetic: lowest ratio above every inconclusive point at which lazy won session wait on N1 or N2 | 150 ms and 1.6 Mbit/s to 40 ms and 20 Mbit/s, 2 to 100 units |
| `smallestWaitDifference` | 2 | ms | protocol | synthetic: absolute floor below which a time difference never counted | any profile |
| `smallestStartupSaving` | 5 | KB gzip leaving the startup download | protocol | protocol: M1, fixed before any result | whole page, cold visit |
| `unmeasuredActivationOverhead` | 0–36 | ms per activation at CPU 1x | simulated | desk: within 1 ms on reopening and +11 to +20 ms on the first opening after a reload or return on N0; -10 to +14 ms and +68 to +144 ms at 4x CPU | three Desk units, one frame per import() |
| `longTask` | 50 | ms of main-thread time | protocol | protocol: long-task boundary of section 5.2 | whole startup |
| `hiddenWorkNoise` | 8 | ms of task time per minute per unit | observed | desk: M6 of the first run, a 4 ms difference in a 30 s window that did not appear again | idle Desk playground at CPU 1x |
| `rebuildLoss` | 32 | ms of rebuilding per session | observed | synthetic: random switching, median 9 rebuilds, session wait 101 ms against 69 ms | 5 used units, 40 steps, CPU 1x, loopback |

The two ratio limits are read from the same runs they are checked against: every measured N1 and N2
point at or below the lower limit was won by eager, every one at or above the upper limit by lazy,
and the zone between them held all inconclusive points, one lazy win and gaps without a point. They describe those runs; they are not a law.
The Desk run is independent of them and agrees: all three units are used in the measured task, so
nothing is saved, and eager won. The six first-use penalties measured on the slow profile (188 to
248 ms, Notes counted with its preview) lie inside the range the estimate gives for one to two round trips.

Outside these ranges `adopt` is not given for code; the answer is `code-outside-evidence`:
40–150 ms round trip, 1.6–20 Mbit/s, CPU slowdown 1–4, 0.26–1,305 KB gzip per tool, 2–100 tools.

## 5. Missing and uncertain inputs

Every estimate may be a number, a range or `null`. A missing input takes its widest possible range,
and the rule is evaluated at every end:

- if the answer is the same everywhere, the missing input does not matter and the answer stands
  (`unknown-but-irrelevant`)
- if it is not, the outcome is `measure-first` and names the inputs that are missing, or the
  uncertain ones when none is missing (`unknown-usage`)

An activation overhead you have not measured counts as 0 to 36 ms, the spread seen on the Desk. Its
cause is one frame drawn before `import()` settles, even for loaded code (#390). Handing loaded code
back at once removes it on reopening, not on the first opening after a reload, so enter the average
over all openings. A missing latency budget blocks a move to on-demand supply but not
the advice to stay.

## 6. Decision matrix

Every row is a fixture in `supply-adoption-cases.ts` and a test. Unless its title says otherwise,
a case uses the slow phone profile, and code sits in the startup download today.

| Case | Situation | Outcome | Rule |
|---|---|---|---|
| `small-frequent` | Ten small tools that most sessions use | code: leave-unchanged | `code-startup-cheaper` |
| `heavy-rare` | Two heavy tools that one session in twenty uses | code: adopt; suspension: leave-unchanged; memory: leave-unchanged | `code-on-demand-cheaper` |
| `heavy-rare-over-budget` | The same heavy tools with a first use that must stay under 300 ms | code: leave-unchanged | `code-over-budget` |
| `mixed-portfolio` | Small frequent tools beside heavy rare ones | code: partial-adoption | `code-startup-cheaper`, `code-on-demand-cheaper` |
| `shared-only-by-group` | A large dependency that only these rare tools need | code: adopt | `code-on-demand-cheaper` |
| `shared-with-shell` | The same dependency, already part of the startup download | code: leave-unchanged | `code-startup-cheaper` |
| `tiny-rare` | Rare tools too small to matter at startup | code: leave-unchanged | `code-saving-too-small` |
| `small-rare-data` | A little data for rare tools | data: leave-unchanged | `data-saving-too-small` |
| `frequent-data` | Data that most sessions need | data: leave-unchanged | `data-startup-cheaper` |
| `rare-data-on-demand` | Large rare data that already loads on demand | data: leave-unchanged | `data-startup-not-cheaper` |
| `cheap-startup-build` | Tools constructed at startup in a few milliseconds, with no hidden work | initialization: leave-unchanged; suspension: leave-unchanged | `initialization-startup-harmless`, `suspension-nothing-to-stop` |
| `slow-construction` | A rare tool whose construction alone exceeds the first-use budget | code: adopt; initialization: measure-first | `initialization-over-budget` |
| `disposed-and-cheap` | Disposed tools that rebuild almost for free | memory: leave-unchanged | `memory-already-disposed` |
| `full-utilization` | Every session uses every tool | code: leave-unchanged | `code-startup-cheaper` |
| `near-tie` | Startup saving and first-use wait almost equal | code: leave-unchanged | `code-near-tie` |
| `near-tie-on-demand` | The same near tie where the tools already load on demand | code: leave-unchanged | `code-near-tie` |
| `on-demand-too-far` | Small frequent tools that load on demand today | code: adopt | `code-startup-cheaper` |
| `initialized-but-idle` | A tool reopened all the time: keep it initialized, stop its hidden work | code: leave-unchanged; suspension: adopt; memory: leave-unchanged | `suspension-stops-idle-work`, `memory-rebuild-costs-more` |
| `rebuilt-on-every-switch` | A tool disposed on every switch and rebuilt on every return | code: leave-unchanged; memory: adopt | `memory-rebuild-costs-more` |
| `heavy-memory-rarely-reopened` | Instances too large to keep and cheap to rebuild | memory: adopt | `memory-over-budget` |
| `background-stream` | A hidden tool whose work must go on | suspension: leave-unchanged | `suspension-must-work` |
| `built-at-startup` | Tools constructed at startup that many sessions never open | code: leave-unchanged; initialization: adopt | `code-startup-cheaper`, `initialization-wasted-at-startup` |
| `edits-would-be-lost` | Heavy rare tools that keep edits only in the open instance | code: leave-unchanged; memory: leave-unchanged; storage: adopt | `code-gate-unmet`, `memory-edits-at-risk`, `storage-save-edits` |
| `offline-on-demand` | On-demand tools that must open offline before their first use | code: leave-unchanged; storage: adopt | `code-on-demand-cheaper`, `storage-cache-ahead` |
| `hidden-until-loaded` | Tools that appear in the menu only after their code arrives | discovery: adopt; code: leave-unchanged | `discovery-hidden`, `code-startup-cheaper` |
| `large-rare-data` | Large data for rare tools, never measured | code: adopt; data: measure-first | `data-never-measured` |
| `unknown-usage` | Heavy tools with unknown use | code: measure-first | `code-undecided` |
| `unknown-but-irrelevant` | Unknown inputs that cannot change the answer | code: leave-unchanged | `code-near-tie` |
| `nothing-known` | No measurement at all | discovery: measure-first; code: measure-first; data: measure-first; initialization: measure-first; suspension: measure-first; memory: measure-first; storage: measure-first | `code-undecided` |
| `outside-evidence` | A link slower than any measured one | code: measure-first | `code-outside-evidence` |
| `own-run-regressed` | The model favours on-demand loading, your own run did not | code: leave-unchanged | `code-own-run-regressed` |
| `desk-playground` | The Desk playground as measured in EE-42 | discovery: leave-unchanged; code: leave-unchanged; data: leave-unchanged; initialization: leave-unchanged; suspension: leave-unchanged; memory: measure-first; storage: leave-unchanged | `code-startup-cheaper`, `suspension-already-stops` |

## 7. The four strategies

`adviseAdoption` also estimates startup and session bytes, startup, first-use and session wait,
rebuilding and hidden work for each strategy. None is preferred by the rules.

| Strategy | Here | Tends to win | Tends to lose |
|---|---|---|---|
| eager | everything at startup | most tools used, small tools, much shared code | many unused heavy tools; partial deploys re-send the bundle |
| lazy | code on first use, instance kept | few of many heavy tools used | high use, tight first-use budget |
| adaptive | as lazy, and hidden tools stop | as lazy, with real idle work | rapid switching if stopping means rebuilding |
| hybrid | groups that at least half the sessions use at startup, the rest on demand | use differs clearly between groups | one more startup round trip; a common set larger than real use |

Two differences from the synthetic benchmark matter when comparing numbers. Its *adaptive* also
prefetched the rest of a context, which this program defers as prediction; the estimate has no
prefetch. Its *hybrid* took a fixed tenth of the catalog, not the tools people use.

The estimates describe a cold visit and only the code of the given tools. They leave out the fixed
startup of the page, construction at first use, and the smaller downloads of on-demand code after a
partial deploy. Use of different tools in a group is assumed to be independent.

## 8. What this does not decide

- CPU, energy and memory on real phones, memory per tool, Brotli, HTTP/3, a CDN and preload hints
  were not measured by either study.
- Nested tools stay visible in both Desk variants, but nobody measured whether people find them.
- For the Desk playground the answer is to leave code supply unchanged. That says nothing about a
  Desk with larger or rarer tools; run the rules with its numbers, then the protocol.
- `adopt` is a reason to build and test a variant. It is not permission to ship it: G1–G5 and M1–M6
  have to pass on the real application first.
- No rule predicts what a person opens next. Prediction and a reusable engine stay deferred.

## 9. The calculator (#374)

`/showcases/supply` offers these rules as a **loading strategy calculator**
(`LoadingStrategyCalculator.svelte`). It is fetched when someone opens it, runs only in the browser and is
not part of the measured Desk pages.

- It calls `adviseAdoption` and shows its answer; no limit or rule is restated in the page.
- `supply-adoption-form.ts` turns typed text into the rules' inputs. An empty field is unknown, `4-7`
  is a range. Every case of the matrix passes through the form unchanged in its test.
- Eight cases of the matrix are the examples (`supply-adoption-examples.ts`). The other cases are parity
  fixtures only and are not sent to the browser.
- Every strategy figure is labelled as an estimate, and each answer names its `basis` and `evidence`.
- Its words are in English, German and Russian, one file per language (`supply-adoption-words.<locale>.json`),
  and so are the supply inspector's (`supply-inspector-words.<locale>.json`). They are not in `messages/`
  because a message used in the browser ships all three languages to every reader; here a reader fetches one.
  `supply-localization.test.ts` keeps the languages complete.
- The rules stay in English in `supply-adoption-rules.json`. The German and Russian files translate their
  texts; limits, rules and cases exist once.
- German and Russian pages write and read a decimal comma, English pages a decimal point. The other mark is
  refused, so `1.600` is never taken for 1.6.
- Impossible inputs throw a `RangeError` that names the input. An unbounded estimate is `Infinity`
  and means unknown.
