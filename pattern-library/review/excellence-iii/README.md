# Final report: the three excellence programs

Goal #543 closes #506 (37 goals) and accounts for #397 (48) and #465 (10): 95 goals, December 2026.

**Decision.** All 95 results are on `main` with a supported outcome; none is lost on a branch except the rejected
trial version of #424. Nothing found blocks a release. Seven faults and six owner decisions stay open, listed below with impact and advice. No
next program is proposed.

**Tested tree:** `fb5a1cb8`, the last of the 94 earlier goals, plus this goal's scripts and documents. No code of the application changed here.

## 1. Delivery

```bash
bun run bench:compare         # seven counts against their baselines, 5 s
bun run bench:demonstrate     # six planted regressions noticed, then the restored tree passes, 40 s
bun run validate && bun run validate:build
bun run patterns:gaps         # every guarantee without full proof
bun pattern-library/review/ex25/reproduce-findings.ts    # three of the open faults
```

Checks on the final tree stand in the pull request of this goal. Earlier goals each ran the gates on their own tree; their
test counts overlap and are not added up.

| What | Where |
|---|---|
| Benchmarks, their commands and how to compare two revisions | [`benchmark-index`](../../../scripts/perf/benchmark-index/README.md) |
| What notices the loss of each result: 57 by a gate, 17 by hand, 20 advice only | [`held-results`](../../../scripts/perf/held-results/README.md) |
| Costs accepted, targets missed and card corrections of #397 | [`engineering-extremes`](../engineering-extremes/README.md) |
| All 95 goals with outcome and revision | [below](#the-95-goals) |

**Branches.** The content of every goal branch that still exists is on `main`. The branch of #424, which was to be kept, is gone. Its version was
rejected; GitHub still shows it as commit `73dd9293`. Pull request #322 (payments, #270) is open and belongs to no program.

## 2. Results

Every number is a count or a lab time on one shared cloud machine. **None is field data.** Phones are a slowed-down processor. No real phone, graphics chip
or energy was measured, and production was not touched.

### Strongest gains

| Gain | Workload | Price or limit |
|---|---|---|
| Rows read per list page: 5,001 to 22 (#400) | 5,000 synthetic rows, PGlite | Exact totals still read everything |
| 50 equal reads send 1 request, not 50 (#415) | Readers that arrive together | One process only |
| Function runs per crawl: 440 to 193 (#414, #441, #532) | The crawl of #441 | That crawl skipped links on drawn pages. A walk with 40 posts counts 771 now (#533) |
| Function bundles: 267.9 to 225 MB (#402 and later) | Production build | 59 % of it is the same content repeated |
| Start scripts of a plain page: 204 to 123 KB (#410) | Production build | More files load after the start |
| Warm navigations within 50 ms: 40 to 82 % (#411) | 50 ms of simulated delay | None on slow phones |
| Picture of an unfold on a slow phone: 45.6 to 32.8 ms (#522) | 34 pictures as SVG, simulated | 68 % still over 16.7 ms |
| Right record first: English 47 to 75 of 84 (#434), German and Russian 5 to 28 of 40 each (#527) | Questions fixed before the change | Blind first run in Russian 26. No native speaker checked the words |
| Unclear requests decided silently: 26 to 8 of 310 (#528) | Two fixed sets | Blind first run 16. Eleven more clear requests get no direct answer |
| Pattern MCP answers: 16 % smaller (#435) | 50 recorded calls | Seven more calls for the same tasks |
| Planted faults noticed: 164 of 168, the other 4 harmless (#438, #515) | Critical behavior, one fault at a time | The faults were chosen by the author of the tests |

Correctness has no single number: no silent loss in 8,055 orders of concurrent edits (#425), a one-time code works
once (#511), a credential opens only for its own record (#509), a decision and its audit rows are stored together or not
at all (#507).

### Evidence of the library

From the generated projection (`patterns:gaps`): 437 guarantees = **83 verified**, 300 partly, 54 not at all, 0 failing.
Of the 54, 4 carry high risk, 21 medium and 29 low.
Among 196 records, 2 are proven, 182 demonstrated, 7 implemented and 5 planned.

### Designs kept, hypotheses that failed

| Tried | Outcome |
|---|---|
| The library makes agents build whole applications better (#537 to #542) | No effect in 88 runs. Most never opened a pattern, so its worth once read stays unknown. No such claim may be made |
| The library makes agents more accurate (#436) | 24 against 23 of 28 correct. Not shown |
| More context helps (#529) | Card 24, excerpt 25, everything 25 of 28. The card is the default |
| 75 % less reading for an agent (#407) | 19 % with equal results. Most of it lies outside this library (#526) |
| A worker, fewer sides or a canvas makes the glyphs smooth (#520, #521, #523) | Not clearly. The shipped drawings stay |
| €0.01 a day (#531) | No modeled month reaches it. The model is 1.5 to 1.9 times off above 5,000 runs a day (#536) |
| Remove 76 index files (#403, #475), replace the AWS SDK (#404) or the resilience code (#409) | No gain worth the change |
| A simpler starting design reads better (#424) | No difference in 36 runs |

Counts of function runs are replays of a local build. They are not savings on a bill: that is for #307 to settle.

## 3. Remaining risks

Checked against the code of the tested tree. **None blocks a release.** "Protected" means the change needs ApeDevil's approval on its pull request.

### Open faults

| Fault | Impact | Advice |
|---|---|---|
| **Pagination** (#530). `listPeerTools` has a bound of 8 pages, but the SDK's own listing reads up to 64 | A partner server can make one check cost 20 or more requests. The tool limit of 64 holds | Page by hand with the bound. Small |
| **Tool validation** (#530). `conformsToSchema` compiles every schema in one place, so two with the same `$id` are confused | Right data can be refused, or wrong data accepted, when a partner reuses an `$id` | A fresh validator per schema. Small, first in line |
| **Naming** (#518). `cleanName` keeps two line separators and can cut an emoji in half | A connected app's name can look odd. No right depends on it | Repair with the next change there. Protected |
| **Lost claims** (#515). `claimExternalOperation` checks the error's name, which the database package sets to another word | The loser of a race gets an error instead of the winner's answer. Nothing is sent twice | One line, `instanceof TransactionRollbackError`. Protected |
| **Error message** (#507). The requests page answers "Already resolved" to every failure | An administrator may think a failed approval went through. The data is right | Tell the two cases apart. Small |
| **Assistant turn** (#516). When one step holds a finished action and an open approval, the browser starts the next turn | One needless model call, and an answer before the decision. The approval is not bypassed | Wait while an approval is open. With the planned Desk rework |
| **Combobox** (#517). Options that do not match stay visible, because `flex` and `hidden` are both set | Search in that list has no visible effect | Hide with an attribute, and say when nothing matches. Small |

### Resolved or limited

| Subject | State |
|---|---|
| **Test timeout** (#540) | Resolved: the slow case has 20 s since `1e92cd74`. Here it took 2.3 s, all others at most 1 s of 5 |
| **Query limits** (#473) | Open, low: exact totals, deep pages, the email search and the delivery log without a narrow filter read more as data grows. Bounding the log needs an index, so a schema decision. Wait until a list is slow |
| **Evidence comparison** (#519) | Limit: a test that keeps its name and asserts less is not found. `test-sensitivity` finds that for critical behavior, by hand |
| **Session revocation** (#417) | Limit: a session stays valid for up to 5 minutes if the note of its revocation cannot be written |
| **Notifications** (#466) | Limit: an outside message whose sending timed out after it was accepted can arrive twice |
| **Database errors** (#467) | Resolved for duplicates. Other wrapped error codes still answer in general terms |
| Smaller limits of #397 | Listed under "Unresolved" in [`engineering-extremes`](../engineering-extremes/README.md) |

### Decisions for ApeDevil

1. **Retention** (#513). Nothing ends two kinds of rows: apps that registered themselves without an owner, and open feedback from anonymous
   visitors. Four more tables inherit this. Advice: choose a period for each. No period is proposed as fact, and nothing was deleted.
2. **`agent-actions#result-never-authorizes`** (#516). Creating a file needs no approval, by design, but the sentence reads as if every change did.
   Advice: narrow the sentence.
3. **`untrusted-content-boundary#egress-needs-approval`** (#516). A search sends the question to the embedding provider without approval. Advice: name that exception.
4. **Four weaknesses of the starting design** (#424): a dropped live connection, a WebSocket tied to the wrong decision, a job queue tied to the data store,
   alternatives that add nothing. Advice: repair when that studio is next changed.
5. **Product browser pages as files** (#414, #532): fewer runs for about 1 MB. Advice: leave it, because the limit on document size is almost reached.
6. **The two protected repairs** above (`cleanName`, `claimExternalOperation`).

## 4. Release readiness

Nothing was deployed, resealed or checked live. Which revision production runs was not looked up.

**The one step with a deadline: check saved connections before the sweep.** From #509 and #510 on, each stored credential is bound to its record.
The rules are in [`key-ring.md`](../../../docs/blueprint/security/key-ring.md).

1. **Before the deploy:** know the current release, and pick a time that leaves hours before 03:00 UTC.
2. **After the deploy, before the next 03:00 UTC:** test every saved AI provider and name-check connection in the admin pages. The daily job
   `encryption-reseal` runs then by itself and binds each secret to the row it finds it in.
3. **Then** run it from `/admin/jobs`, or let it run. Repeat until it reports 0 once the old release serves nothing.

**Rollback boundary: the first new credential saved, or the first sweep.** Up to there an older release reads everything. After it, a release from before `v3` shows
those credentials as `undecryptable`. They are intact: deploy forward again and do not type them in anew.

None of the 95 goals changed the database schema, the cron schedule or the environment variables. Whether production already has the tables of
earlier work, such as device sign-in (#344), was not checked.

After the release, look at: a permission approved and refused, a sign-in with a code, leaving the Desk right after a change, and the audit export.

**Separate from this program, and still open:**

- **#307**: verification of real cost, from settled billing days.
- **A real phone**: `scripts/perf/device-acceptance/` is ready and has never run on one. No smoothness, heat or battery claim until it has.
- **#113**: parked.

## The 95 goals

- **improved**: the product, the library or its evidence got better.
- **checked**: a test, gate or tool was added; behavior is the same.
- **kept**: an alternative was measured and rejected.
- **measured**: a measurement or a way to measure; nothing was replaced.
- **trial**: fresh AI agents did the work; a small sample, not a guarantee.

"Held by" says what notices a loss: a gate, a command run on demand, or nothing but this record (advisory).

### #397 Engineering Extremes: 48 goals

28 improved, 4 checked, 4 kept, 3 measured, 9 trial.

| Goal | Kind | Outcome | On `main` | Held by |
|---|---|---|---|---|
| #398 | measured | The lower bound of a public page, 83 KB in 4 requests | `d58af329` | advisory |
| #399 | improved | The boundary comparison runs in a worker | `d78c455d` | on demand |
| #400 | improved | List screens read about one page of rows | `99810cc6` | gate |
| #401 | improved | Repeated viewers release contexts and clips | `74dcc5cd` | gate |
| #402 | improved | Smaller function bundles | `eca993c1` | gate |
| #403 | kept | Which re-export layers could go | `90630f64` | on demand |
| #404 | kept | What each dependency adds to the build | `9482337b` | on demand |
| #405 | improved | Provider calls end during an outage | `a6f56090` | gate |
| #406 | trial | Foundations records adopted from the card alone | `d8a1a641` | advisory |
| #407 | trial | What an agent reads for a routine change | `30293584` | advisory |
| #408 | checked | Every unverified guarantee is listed | `fba82d40` | gate |
| #409 | kept | The in-house resilience policy meets every shared contract | `244b3da3` | gate |
| #410 | improved | About 40 % less script at the start | `787cb746` | gate |
| #411 | improved | Returns to a page make no data request | `e38fba32` | gate |
| #412 | improved | An inserted row renders one row with a key | `69970530` | on demand |
| #413 | improved | Glyph frames draw the same picture with less work | `1913a18a` | gate |
| #414 | improved | Blank forms and sign-in redirects run no function | `b6db0a25` | gate |
| #415 | improved | 50 equal readers send one request | `2eee69a9` | gate |
| #416 | measured | Which capability needs which service | `ae871fd3` | on demand |
| #417 | improved | An unconfirmed session counts as signed out | `a9dac2c9` | gate |
| #418 | improved | Two accounts in one browser stay apart | `d83d62bd` | gate |
| #419 | improved | One verdict on input in browser and server | `d0581e23` | gate |
| #420 | improved | Assistant changes wait for approval and run once | `8a43151c` | gate |
| #421 | improved | Shared allowances hold under concurrency | `56162396` | gate |
| #422 | improved | The decision engine reads each rule once | `8f4d727b` | gate |
| #423 | checked | Exception counts have one owner | `1bd9e270` | gate |
| #424 | kept | The starting-design module states what it does silently | `1874f6af` | gate |
| #425 | improved | Concurrent writes are kept or reported | `0cbfaa44` | gate |
| #426 | improved | Typed work survives an interruption | `76af5ab1` | gate |
| #427 | improved | Bounded answers when a pool is full | `02d1667e` | gate |
| #428 | trial | Data records adopted from the card alone | `88e6cbc6` | advisory |
| #429 | trial | Identity records adopted from the card alone | `a122d8df` | advisory |
| #430 | trial | Intelligence records adopted from the card alone | `16c9daba` | advisory |
| #431 | trial | Features records adopted from the card alone | `e9c2bf8d` | advisory |
| #432 | trial | Velocity records adopted from the card alone | `672c4339` | advisory |
| #433 | trial | Integrity records adopted from the card alone | `29077daa` | advisory |
| #434 | improved | The right record comes first | `2edb4067` | gate |
| #435 | improved | Smaller Pattern MCP answers | `ef56f23b` | gate |
| #436 | trial | No accuracy gain from the library was shown | `33d99f73` | advisory |
| #437 | improved | Partial guarantees are classified by the proof they lack | `a1578a4f` | gate |
| #438 | checked | Tests notice deliberate breaks | `721d1d13` | on demand |
| #439 | improved | A changed file makes its recorded result stale | `347577d1` | gate |
| #440 | improved | Notes opens at once in the adaptive playground | `25c9a690` | on demand |
| #441 | improved | Documentation links lead to a page or to GitHub | `c7df1a99` | gate |
| #442 | measured | Where browser work should run | `726c9529` | gate |
| #443 | improved | Autosave keeps newer and unsent work | `d0096155` | gate |
| #444 | checked | What holds the earlier results is itself checked | `71805ea0` | gate |
| #445 | improved | Every record is reconciled with its review and its trial | `cf249e88` | gate |

### #465 Repairs: 10 goals

8 improved, 1 checked, 1 kept.

| Goal | Kind | Outcome | On `main` | Held by |
|---|---|---|---|---|
| #466 | improved | A notification routed twice schedules each channel once | `8f9cbc78` | gate |
| #467 | improved | A duplicate key answers 409, not 500 | `7e012398` | gate |
| #468 | improved | Two first saves of preferences both succeed | `750b0a82` | gate |
| #469 | improved | A sign-in email stops after 5 seconds when its provider does not answer | `7873a768` | gate |
| #470 | improved | A dependent job waits while its producer runs in another sweep | `0234672e` | gate |
| #471 | improved | The Markdown preview is empty when the editor is | `7377a12d` | gate |
| #472 | improved | Leaving the page keeps the latest Desk arrangement | `9afddc03` | gate |
| #473 | improved | Log lists read only the page they show | `38813d75` | gate |
| #474 | checked | The cache outage test does not depend on the speed of the machine | `41c23e6c` | gate |
| #475 | kept | The index files stay: removing them brings the visitor nothing | `ae8d9241` | advisory |

### #506 Engineering Excellence III: 37 goals

11 improved, 7 checked, 4 kept, 6 measured, 8 trial, and this closing goal.

| Goal | Kind | Outcome | On `main` | Held by |
|---|---|---|---|---|
| #507 | improved | A decision on a request, its right and its audit rows are stored together | `67d068a2` | gate |
| #508 | improved | A request older than 14 days cannot be decided | `6b5eb748` | gate |
| #509 | improved | A stored credential opens only for its own record | `6f1070b1` | gate |
| #510 | improved | A key rotation keeps every byte of a credential | `4f70e1a7` | gate |
| #511 | improved | A one-time code works once | `521b0796` | gate |
| #512 | improved | The privacy report masks every spelling of an address | `93e1d9f3` | gate |
| #513 | checked | A table counts as covered by a cascade only when every row has the parent | `abf36350` | gate |
| #514 | checked | Each of 103 high-risk claims names its proof or its gap | `25d920be` | gate |
| #515 | checked | Tests notice 103 of 104 more planted faults; the last does no harm | `e55c9d20` | gate |
| #516 | checked | Eight claims about who may approve an action have full proof | `2f683929` | gate |
| #517 | checked | Interface claims are checked in a browser | `5939cf71` | on demand |
| #518 | improved | Published statements match the code | `c2047c9c` | gate |
| #519 | checked | Lost evidence is found by comparing two revisions | `fb5a1cb8` | gate |
| #520 | measured | The stage of a frame that takes the time is known | `c0650ae5` | on demand |
| #521 | kept | Cylinders with fewer sides save about 12 % on slow phones and are not used | `c0650ae5` | on demand |
| #522 | improved | A glyph that moves is moved as a group, not drawn again | `29832f8f` | gate |
| #523 | kept | Drawing in a worker frees the page and is not clearly smoother | `76937772` | on demand |
| #524 | measured | Browser work in windows of fixed length | `c0650ae5` | on demand |
| #525 | measured | How a real phone is accepted | `0b437765` | on demand |
| #526 | kept | Most of what an agent reads lies outside this library | `70efc54d` | advisory |
| #527 | improved | German and Russian requests find the right record more often | `a80ef896` | gate |
| #528 | improved | Unclear requests get a question more often | `7eea3b90` | gate |
| #529 | trial | The card alone is enough to start with | `952c6e0a` | advisory |
| #530 | trial | Three records for outside tools can be adopted from the card alone | `d3afef95` | advisory |
| #531 | measured | What a month costs, modeled | `6ced0fae` | on demand |
| #532 | improved | Form and signed-out pages are files | `d2320994` | gate |
| #533 | checked | A crawl runs no more functions than recorded | `f69b7008` | gate |
| #534 | kept | Distinct content of the function bundles is known | `733f55dc` | on demand |
| #535 | measured | An editor with accounts needs two services | `e0854cb0` | on demand |
| #536 | measured | The cost model compared with settled billing days | `39943f5b` | on demand |
| #537 | trial | The protocol for whole applications built with and without the library | `dbcd9198` | advisory |
| #538 | trial | Eighteen builds of a small application show no effect of the library | `1bee742c` | advisory |
| #539 | trial | Eighteen builds of a larger application show no effect of the library | `a919a661` | advisory |
| #540 | trial | Over 52 builds of whole applications no effect of the library is shown | `cc7112d5` | advisory |
| #541 | trial | Thirty-six later changes by other agents show no effect of the library | `bf8d2306` | advisory |
| #542 | trial | All application trials taken together | `14caddbc` | advisory |
| #543 | checked | This report, the benchmark index and its comparison | this commit | gate |
