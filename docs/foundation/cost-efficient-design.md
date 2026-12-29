# Cost-Efficient Design

Cost is a quality of software, like speed and security. This page is the discipline: the order in
which to ask the questions, the model behind them, and how this repository answers each one with
something that runs. It is written to be carried to another project.

Two things are meant, and both are required:

- **Cost efficiency** is using less to get the same outcome.
- **Cost safety** is a limit on what can be spent when demand, abuse or a failure is far outside
  the plan. The rules for that are in [cost-safety.md](../stack/ops/cost-safety.md), its
  safeguards by layer with their status in [§12](../stack/ops/cost-safety.md#12-safeguards-by-layer).

Efficient code does not fix an invoice. A host that bills per use and has no hard cap can bill
any amount; only a limit outside the application bounds it.

> **Eliminate unnecessary work. Minimize necessary work. Bound resource consumption. Verify cost
> efficiency.**

The credo is the seven questions below read in four steps: eliminate (1), minimize (2–4: reuse,
placement, reduction), bound (5–6: containment, degradation), verify (7).

## Always on

This is an engineering discipline, not a phase or an audit. Every change that adds work at run time
(a public page, an endpoint, a query parameter, a call to a metered or free-tier service, a retry,
a log line on a request path) answers the seven questions as part of its design. It is the
[self-expressive project](./self-expressive-project.md) applied to economic behavior:

| The project expresses… | For cost, that is… | Here |
|---|---|---|
| Behavior, in code | What one request does, and how it grows with demand | [Cost complexity](#cost-complexity-and-cost-profiles) |
| Architecture, in structure | Where work runs: file, browser, build, function, database | Placement; [static delivery](../stack/ops/cost-safety.md#2-static-first) |
| Rules, in constraints | The most it can do, declared next to the code | [Resource-consumption contracts](#a-resource-consumption-contract-is-a-declaration-with-a-gate) |
| Facts, in executable checks | A gate that fails when a claim stops being true | The contracts' gates in `bun run validate`; the perf ratchet in `validate:build` |
| The why, in documentation | Why the bound is where it is, what is left uncovered | This page; the pattern's cost profile; the [inventory](./cost-exposure-inventory.md) |

A change produces no separate cost report. Its evidence is the declaration it adds or reuses and
the gate that holds it; a change that no existing contract covers adds one, or says in the
[inventory](./cost-exposure-inventory.md) why it cannot. Rules for limits and stopping a project
live in [cost-safety.md](../stack/ops/cost-safety.md), measured exposure in the inventory, prices in
`src/lib/ced/prices.json`; this page owns the method and points to them.

Choosing an architecture by its demand, and simplifying it when demand falls, is
[Scale-Appropriate Architecture](./scale-appropriate-architecture.md); cost is one of its four
constraints, priced by this page's engine.

What the application cannot do is named in [cost-safety.md](../stack/ops/cost-safety.md#what-this-does-not-guarantee):
its limits bound what it asks for, not what a provider bills, and the outside limits listed
[before unpausing](../stack/ops/cost-safety.md#11-before-unpausing) are a person's steps, not code.

## The model

```
cost of an operation = demand × amplification × resources per unit × unit price
```

- **Demand**: how often something outside asks. Not under our control.
- **Amplification**: how many units of work one ask becomes: renders per page view, queries per
  render, upstream calls per request, retries per failure, addresses per page.
- **Resources per unit**: invocations, CPU time, memory time, bytes sent, database statements,
  commands to a metered service, model tokens, log lines.
- **Unit price**: the provider's, with its included allowance, minimum increments and tiers.

Each resource is a line of its own; a page view costs an invocation and CPU and transfer and
perhaps a log line, and they are priced separately. The model is for comparing designs as demand
grows. It is not a billing forecast.

The design work is on the two middle terms. An architecture is judged by how its cost grows with
demand, in the way an algorithm is judged by how its time grows with input:

| Growth | Meaning | Example here |
|---|---|---|
| 0 | No runtime work on our side per request | A public page served as a file |
| O(1) per request | A bounded amount of work per request | A search, a form post |
| O(n) in something the caller controls | Work grows with caller input | A fan-out over a list the caller sent |
| Unbounded address space | The caller can mint new work by following links | The Explorer's condition links before December 2026 |
| Amplified on failure | A failure causes more work, not less | A retry per request against an exhausted quota |

The last three are defects, not costs.

## The seven questions, in order

Ask them in this order. An answer higher up removes the need for the ones below it.

1. **Elimination. Does this have to happen at run time at all?** A page that is the same for
   every visitor is a file. A result known at build time is computed at build time.
2. **Reuse. Is the result already there?** Cache, derive once per change, coalesce equal requests.
   Not a remote cache where recomputing is cheaper than asking it.
3. **Placement. Where is it cheapest to run and still correct?** The visitor's browser, the build,
   a workstation, the CDN, a function, the database. Security and the device decide with cost.
4. **Reduction. Is the work itself as small as it can be?** Queries, batches, payloads.
5. **Containment. What is the most it can do?** Time, input size, output size, fan-out, retries,
   concurrency, the number of distinct addresses.
6. **Degradation. What happens when a dependency or an allowance is gone?** Less is done: an
   older result, a local count, a refusal that costs nothing downstream. Never more work, and
   never a way around a security or integrity check.
7. **Verification. What would fail if this stopped being true?** A structural check on the build
   or the source is preferred to a timing.

## A resource-consumption contract is a declaration with a gate

A statement like "this page costs no invocation" is worth nothing as a comment: it drifts. Here a
contract is a typed declaration that a test holds equal to what the code and the build do. There
is no contract framework; the existing ones are:

| What is declared | Where | What holds it true |
|---|---|---|
| Which public pages are rendered per request, and why | `DYNAMIC_PUBLIC_ROUTES` in `#lib/server/http/static-delivery.ts` | `static-delivery.gate.test.ts`: every other public page is written as a file; a page cannot opt out without a declared reason |
| What a request may carry to get a render instead of the file | `REQUEST_STATE`, `VISITOR_COOKIE_PATTERN` (same file) | The gate (declared state covers the crawlable parameters) and `scripts/build/static-delivery-routes.test.ts` (the routing table sends exactly those requests to a function) |
| Which query parameters a file answers by itself, in the browser | `browserQuery` in `REQUEST_STATE` (a record's page holds all five readings; `#lib/ontology/anatomy-reader-state.ts` opens one; the Atlas reads its selection, filters and `rel` with `atlas-reader-state.ts`) | The gate (one parameter has one reader) and the routing-table test (`?view=` is answered by the file) |
| Which request-state values are files of their own | `files` in `REQUEST_STATE` (the five Atlas perspectives, asked or remembered; `scripts/build/request-state-files.ts` writes four, the default is the page's own file) | The routing-table test (a value alone is its file; with more state, an unknown value, a personal shell or a data request it is rendered) and the build, which stops when a value does not answer `200` |
| How many request-state renders one instance does per minute | `RENDER_BUDGET` in `#lib/server/http/render-budget.ts` | The gate: every `REQUEST_STATE` route's load calls `admitRender`; past the budget the request is sent to the page's file |
| How many anonymous renders one instance does of a page declared dynamic | `DYNAMIC_RENDER_BUDGET` (same file), applied to every `DYNAMIC_PUBLIC_ROUTES` entry by the hook `dynamicRenderBudget` | `render-budget.hook.test.ts`; the handle-chain gate holds it right after the session is read. The hook reads the declaration itself, so a new dynamic page cannot miss it |
| How large an anonymous upload may be | `ContentLength` and `signableHeaders` in the presigned PUT (`showcases/store/mutations.ts`) | `mutations.test.ts` reads the signed headers of a real presigned URL |
| How often a failure that repeats per request is logged | `logRepeatedFailure(channel, …)` (`#lib/server/errors/index.ts`) | `repeated-failure.test.ts`; the unsafe-logging gate still applies to the line |
| Which addresses a crawler can make the server render | `CRAWLABLE_QUERY` in `#lib/server/http/crawlable-address.ts` | `crawlable-address.gate.test.ts`; the crawl probe must end |
| How long a function may run | `maxDuration` (30 s default in `vite.config.ts`, per-route `config`) | The deployment: `.vc-config.json` of each function |
| How often a caller may ask | `createLimiter(name, max, window)` at the call site | `authz-coverage.gate.test.ts` requires a guard or a written reason for every API method |
| How many recordings a person and the site may have transcribed, and how large each is | `TRANSCRIPTION_BOUNDS` in `#lib/server/transcription/bounds.ts` | `transcription-bounds.gate.test.ts`: under half of the free allowance, and every bound refuses |
| Which function families a crawl of the build reaches | `CRAWL_PLAN` in `scripts/cost/crawl-regression.ts` | `cost:crawl` in `validate:build` |
| How much script a visitor downloads | `ceilings` in `#lib/server/perf/budgets.json` | `scripts/perf/snapshot.ts --check` on the production build |

A new kind of contract is added the same way: a declaration next to the code, and a gate. If no
gate can be written, it is documentation and belongs in a doc.

## Accounting a resource area

A contract bounds one claim. Accounting answers the question before it: which resources does this
project hold at all, and who answers for each? Every meaningful resource area (a function's runs, a
worker pool, a cache directory, a build output, a bucket, a model budget) is declared with:

| Field | Question |
|---|---|
| Identity | Which area, named once (one name, one concept) |
| Unit | What it is counted in: runs, CPU seconds, peak bytes, stored bytes, draws, workers, runner minutes |
| Owner or scope | Who it belongs to, and whose data is in it |
| Trigger | What makes it grow: a request, a build, a change, time |
| Evidence source | Where a reading comes from, and what kind it is |
| Coverage | What the reading covers; what it leaves out |
| Bound or admission | The declared limit, and where it is counted (process or shared) |
| Lifecycle and removal | When it is reclaimed, and who may delete it |

Four rules keep the account honest:

- **Unknown is not zero.** A resource nobody measured is reported as unknown. A total over the
  lines that are known says so: partial coverage is a lower bound, never the figure.
- **Units are not summed.** CPU seconds, bytes, draws, workers and runner minutes stay on their own
  lines. Money is derived last, from a dated price list, and only for resources that have a price.
- **A configured allowance is not consumption.** A limit in the code is a declared figure, not a
  measurement, and neither is a provider's billing cap. Each figure carries its kind: configured,
  documented, measured, estimated, partial or unknown
  ([evidence-status-dimensions](../pattern-library/evidence-status-dimensions.md)).
- **Accounting reports; it does not delete.** Derived storage is declared with its owner and its
  removal authority and reclaimed by an explicit [retention](../pattern-library/data-retention.md)
  policy, never as a side effect of being counted.

A small project needs a short list and one gate that fails when an area appears without its
declaration; a provider's ledger is for reconciling a bill, not a replacement for the list. The
record is [`resource-consumption-contract`](../pattern-library/resource-consumption-contract.md);
`src/lib/ced/workload-cost.ts` keeps units apart and an unpriced line `null`, and its test holds it.

## Measuring it

The deployment the build writes is the thing measured, not the source.

- `bun run build` writes `.vercel/output`: the files, the functions and the routing table.
- `scripts/perf/serve-build-output.ts` serves that output locally the way the routing table says,
  marks each response `file`, `function` or `route`, and counts function runs, bytes and CPU per
  route (`/__build-output/stats`).
- `scripts/perf/crawl-cost.ts` walks it like a crawler and reports how many addresses there were,
  whether the walk ended, and who answered.

Unit economics from that: function runs per page view, CPU seconds and megabytes per full crawl.
Money is derived last, from a dated price list kept outside the code.

## What this repository measured (December 2026)

A full-site walk of the local deployment by a declared crawler, before and after public pages
became files. One walk honours `robots.txt` and `nofollow`, the other honours nothing:

| Walk | | Function runs | Function CPU | Bytes from functions |
|---|---|---:|---:|---:|
| Honours robots | before | 5,688 | 199.5 s | 130.8 MB |
| | after | 793 | 14.4 s | 21.7 MB |
| Honours nothing | before | 15,742 | 401.8 s | 278.2 MB |
| | after | 13,137 | 247.2 s | 156.6 MB |
| | after, readings in the file | 5,871 | 9.0 s | 22.1 MB |

The second "after" (9 s) is the same walk once a record's page held all five Explorer readings:
the 2,595 renders of `?view=` (237 s, the largest item left by static delivery) became requests
for a file. What still runs a function in that walk: redirects of reader-state addresses (about
5,000, around a millisecond each) and the pages declared dynamic.

A client that navigates like a browser is not turned away as a crawler, and the addresses that
ask for request state have no end. That is what the render budget bounds: 2,000 navigations to
distinct Atlas addresses gave 60 renders and 1,940 redirects to the file, 6.5 s of function CPU
where rendering each would have taken about 180 s (estimated from 90 ms a render).

All of these are local measurements of the built deployment, not production figures. A request
that is redirected still reaches a function: the budget bounds rendering, not invocations.

## Cost complexity and cost profiles

**Cost complexity** is the growth class of the table above, given per resource: invocations, CPU
time, memory time, bytes, database statements, commands to a metered service, model tokens, log
lines, distinct addresses. An operation's class is the worst of its resources. Classes three to five
(grows with caller input without a cap, unbounded address space, amplified on failure) fail review.

A **cost profile** says, for one pattern or one operation, provider-independent:

| Field | Question |
|---|---|
| Removes | What work no longer happens at run time? |
| Remains | What still runs, per what (per request, per change, per instance per minute)? |
| Resources | Which of the units above, and their growth class |
| Placement | Where it runs and why there (browser, build, CDN, function, database) |
| Failure | Which failure would raise the cost, and what happens instead |
| Bound | Which declared limit holds the worst case, and where it is counted (process or shared) |
| Verified by | The gate or measurement that fails when the claim stops being true |
| Exposure left | What no limit in the application covers |

Profiles are written in the pattern's documentation, not in a registry field: a field no gate reads
drifts, and the gates are the profile's "verified by" row. Prices are kept apart, in one dated file
(`src/lib/ced/prices.json`, with sources and what it leaves out). One engine,
`src/lib/ced/workload-cost.ts`, turns a walk into resource units and then money, scaled by demand;
it applies no allowance, credit, tier or billing increment, so it compares designs and does not
predict a bill. `scripts/cost/workload-cost.ts` runs it on a measured walk of the built deployment;
the Cost Engineering Lab on `/cost-efficiency` runs it in the browser on an illustrative one
(`src/lib/ced/delivery-scenario.ts`: a file, a cached render, a render per view), with no request
to the server. Beside it, the **amplification examples** (`src/lib/ced/amplification.ts`) put a design
that lets one ask grow next to one that bounds it (input-dependent work, a crawler's address space,
retries, scale-out of a per-instance limit, an exhausted quota), price both with the same engine,
and name the record and the contract above that hold the bound here, or say that no gate does. The
page shows them beside the limits this repository declares, read from the code at build time: the
examples enforce nothing, and the declared limits bound what the application asks for, not what a
provider bills. Architecture Engineering reads the same comparisons for its decisions
(`src/lib/ced/decision-cost.ts`, "Cost at scale" on `/studio/architecture`): an alternative is matched
to a delivery by where it runs and to an example by the records both name, or is said to be not
compared. Agents get the same comparison from the MCP tool `explore_architecture` with
`include_cost`, for the decisions of their own workload profile.

## Beyond hosting: every stage of the lifecycle

The model and the seven questions are not about web hosting. They apply wherever work is done
again and again: on a developer's machine, in a test run, in a build, in a deployment, in a
function, in a visitor's browser, in a local worker, in storage. What changes per stage is the
resource, and whether it has a per-use price at all:

| Stage | Resources, in their own units | Per-use price | The equivalence to show before a saving counts |
|---|---|---|---|
| Development | Wall-clock and CPU of the loop, human waiting | Usually none | Same feedback: the same errors reported |
| Build, test, CI | CPU seconds, runner minutes, peak memory, cache bytes | Runner minutes where billed | Same tests discovered and passed, named coverage requirements kept |
| Deployment | Files and bytes uploaded, function package size | Sometimes, by transfer | Same routing, headers, fallbacks and error pages |
| Runtime | Invocations, CPU, memory time, transfer, statements | Yes, on per-use hosts | Same response per request |
| Client presentation | Bytes downloaded, frames drawn, main-thread CPU | None to us; the visitor's battery | Same picture (pixel comparison), same accessibility |
| Local processing | Workers, CPU seconds, peak memory | None | Same output (bytes, samples, pixels) |
| Storage | Stored bytes, objects, derived copies | Yes past a quota | Same canonical data; derived copies reproducible |

Resource quantities come first. Wall-clock time, CPU time, peak memory, bytes, draws, worker count,
runner minutes and human effort are different quantities: none is converted into another, and none
is turned into money where nobody bills it. Where no price exists, the saving is stated in its own
unit and the comparison is "less of this, same outcome". Without the equivalence column the
saving is not evidence: a faster test run that discovers fewer tests, or a smaller package that
breaks a fallback route, did not save anything.

The records that carry the stages beyond hosting: an input-derived build identity and a no-change
rebuild test ([`reproducible-artifact-build`](../pattern-library/reproducible-artifact-build.md),
[`derivation-key`](../pattern-library/derivation-key.md)); delivery representations derived from
canonical originals ([`asset-delivery-pipeline`](../pattern-library/asset-delivery-pipeline.md));
drawing on demand and settling ([`adaptive-spatial-rendering`](../pattern-library/adaptive-spatial-rendering.md));
equal expensive work joined and distinct work admitted within a budget
([`bounded-work-coalescing`](../pattern-library/bounded-work-coalescing.md)); storage with an
owner and a reclamation policy ([`data-retention`](../pattern-library/data-retention.md)).
A deployment's built output partitioned by execution target (what each runtime package must carry,
with negative checks on the rest) has adopting evidence but no implementation here yet: it is
recorded in the [adoption guide](./cost-efficient-design-adoption.md#evidence-from-adopting-projects),
not as a record.

## Data movement and data computation

"Resources per unit" in the model is two families. **Data movement** is every byte that crosses a
boundary: browser and CDN, function and database, process and service, build and deployment.
**Data computation** is every operation done on data: in the browser, the build, a function, the
database. A design that moves less often computes more, and the other way round, so the two are
read together and judged on the whole operation. Each is a principle of its own that narrows this
one: [`data-movement-efficiency`](../pattern-library/data-movement-efficiency.md) and
[`data-computation-efficiency`](../pattern-library/data-computation-efficiency.md). Their
invariants, evidence and derived maturity are in the records; this section is the method they share.

| Lens | Data movement efficiency | Data computation efficiency |
|---|---|---|
| Question | What crosses a boundary for this operation, and is any of it unused, repeated or larger than it must be? | What is computed for this operation, and is any of it repeated, done for rows nobody gets, or done where its inputs are not? |
| Unit per useful operation | Requests, and decoded and encoded bytes, per class of bytes; bytes handed to the GPU | CPU time per layer (script, style, layout, function, query), memory peak, function runs, statements; at rest, frames and CPU per second |
| Eliminate and reuse | Do not move what the view does not use; reuse what moved while it is valid (immutable files, the client's cache) | Compute at build time or once per change; reuse a result keyed by every input that changes it |
| Place and reduce | Select and limit at the source; send a large value once; encode for how often a body is served | Run where the inputs are and the output is smallest; evaluate expensive output after the limit |
| Bound and verify | A ceiling per class of bytes on the built output | A budget per frame, render or statement; the plan or profile before a rewrite |
| Found here | The search shard on every page load, a 407 KB favicon, unbounded classes, a whole thread read per chat turn, every glyph buffer re-sent per picture (fixed, findings 31–39) | Style and layout outweigh script on file pages; a shell transition on hydration; 3D loops drawing nothing at 60 frames a second; a rank computed twice (fixed, 36–41); every file page view still runs one function |
| Measured with | A request census per operation: the browser's network log against `scripts/perf/serve-build-output.ts`, encodings estimated where none was sent | CDP `Performance.getMetrics` per layer, `EXPLAIN (VERBOSE)` for where in a plan work is done, CPU per function run from the same server |
| Risk when overdone | Moving less by computing more on a weak device; a cache that serves what changed; an encoding that breaks a fallback | Rewriting what a planner or compiler already does; trading the output for speed; optimizing the layer that is easy to see instead of the largest |
| Held here by | The shard loaded on first use (`search.svelte.test.ts`); a ceiling for every served class (`served-file-class.ts`, `budgets.json`); the graph seed vector bound once (`graph.pglite.test.ts`); `listPosts` projection; the window-scoped turn read; changed glyph ranges only (`upload-ranges.test.ts`); the census reader | The planner's postponement of `ts_headline` and the rank computed once (`queries.pglite.test.ts`); the docs lane's token prefilter; the sleeping frame loop of every 3D canvas (`frame-loop-sleep.test.ts`); static delivery's gate |

Three rules hold for both:

- **Per useful operation, across layers.** A page view, a search, a tool call: count everything
  it moves and computes, in each layer's own unit. A saving in one layer that costs more in
  another is not a saving: compare the operation, not the file or the function.
- **Equivalence first.** An alternative counts only when the useful output is the same: the same
  rows, the same pixels, the same answer. Rounding a favicon's coordinates to two decimals saved
  21 % and changed pixels; it is not a candidate until a person accepts the picture.
- **Measured, estimated and unknown stay apart.** An encoded size estimated by compressing a
  captured body is an estimate; an encoding nobody observed is unknown, and a total over the known
  lines is a lower bound. Local and PGlite figures are not production figures.

### One page view, measured

A cold view of `/cost-efficiency` on the built deployment, by class of bytes: medians of five runs at `main`
`54d574a` (issue #121), served by `scripts/perf/serve-build-output.ts` in a cloud container to
headless Chromium, with the probe and the five workloads of issue #75 so the two revisions compare.
Sizes in KB of 1,024 bytes. "Encoded" is estimated by compressing each captured body with brotli
at level 4, because the local server sends no `Content-Encoding`; the fonts are woff2 and the icon
is a PNG, already compressed.

| Transfer | Class | Needed by | Requests | Decoded KB | Encoded KB |
|---|---|---|---:|---:|---:|
| Scripts | script | the view | 106 | 626.1 | 208.9 |
| Stylesheets | style | the view | 17 | 306.1 | 42.5 |
| Document | document | the view | 1 | 204.6 | 34.0 |
| Fonts | font | the view | 3 | 98.7 | 98.7 |
| Favicon (`static/favicon-32.png`) | icon | the view | 1 | 2.0 | 2.0 |
| Footer logo | image | the view | 1 | 50.0 | 22.2 |

Read with `src/lib/ced/movement-census.ts` against the ceilings of `budgets.json`: nothing moves
before the interaction that needs it, and every class is held by a ceiling. The search shard
(48.9 KB gzip, bounded by `search_shard_kb`) now moves when the palette is first used, as JSON.
The `/cost-efficiency` page draws this table.

**Before and after.** The same probe at `3a7b167` (issue #75) and at `54d574a`, after #103 (shard on
use), #105 (raster favicon), #107, #109, #110 and #120. Medians of five runs; requests are every
resource of the view, KB are what moved. The #75 encoded totals counted the shard at its decoded
size because its encoding was unknown; the range gives both readings.

| Workload | Requests | Decoded KB before → after | Encoded KB before → after | Script, style, layout ms before → after |
|---|---|---|---|---|
| `/` cold | 127 → 127 | 1,951 → 1,303 | 592–834 → 428 | 41, 167, 93 → 31, 100, 48 |
| `/cost-efficiency` cold | 129 → 130 | 1,949 → 1,288 | 563–805 → 408 | 40, 97, 46 → 33, 64, 29 |
| `/ontology` cold | 131 → 130 | 2,168 → 1,501 | 561–803 → 413 | 48, 133, 200 → 26, 100, 149 |
| Product browser cold | 150 → 150 | 2,524 → 1,844 | 679–921 → 537 | 258, 85, 24 → 145, 56, 20 |
| `/cost-efficiency` repeat | 5 → 4 not cached | 913 → 257 | 205–447 → 58 | 23, 60, 33 → 13, 34, 17 |
| `/`→`/cost-efficiency` client navigation | 8 → 8 | 511 → 125 | 132 → 30 | 18, 27, 17 → 18, 24, 12 |

Eliminated: the shard on every full load (287 KB decoded) and 405 KB of favicon SVG. Moved
elsewhere: the shard, to the palette's first use. Left: about 130 requests per cold view, which no
ceiling counts. Documents grew with features (`/` 148 → 213 KB), so they do not compare like for
like, and browser differences under about 40 ms are inside the run spread. Since then the shell's
rail transition on hydration (about 230 ms on `/ontology`, #108) is gone (#236), the docs search
lane went 12.4 → 6.5 ms per query (#109) and a 3D scene at rest 19 → 0.2 ms of CPU per second
(#110, #233). GPU time, low-end devices, production encodings and cold starts were not measured.

**Against the scale model.** The binding limits measured in the scalability work (#84) are counts,
not bytes: the CDN's flat request allowance at about 127 requests per cold view, and the database's
awake time. A 34 % cut in bytes per view moves neither; a terabyte of transfer is about 800,000
cold views at today's 1.3 MB. The next lower bound in movement is therefore the request count per
cold view, not its size.

### Shared trade-offs

| Trade-off | Moves less | Computes more, or elsewhere | When it pays here |
|---|---|---|---|
| Compression level | Brotli 11 moves 7–9 % less than level 4 on a cold page | Several times the CPU per KB | Once at build time for immutable files; not per request for dynamic bodies |
| Caching | A repeat visit fetched 5 of about 130 resources | Validation, and memory or storage for the copy | Hashed files are immutable for a year; a remote cache only where recomputing costs more than asking it |
| Filtering at the source | The projected latest-revision read moves about 250 times less on the test's fixture (970 B against 247,282 B) | The database selects and limits | Always, when the source can filter; the code already does it |
| Readings in the file | Record pages carry all five Explorer readings (about 14 KB encoded) | No function renders `?view=` (237 s of crawl CPU to 9 s) | When the readings are small next to what a render costs |
| Search placement | The palette sends a query and gets 4 KB back | About 6.5 ms of docs-lane CPU per query (12.4 before #109); the whole request about 20 ms locally | Full bodies stay on the server; only titles travel, in the shard, once the palette opens |
| Raster icon | The shell's 32 px PNG is 2 KB against 108 KB of brotli SVG (#105) | A raster per size, made once in the build | When the sizes shown are known; a vector icon at any size needs a simpler source |
| Derived match text | The docs lane lowercases its corpus once per instance (#109) | About 9 ms once and 3.7 M characters held per instance | When queries outnumber instance starts; a query every document matches still costs the scan |
| Idle frame loop | — | A loop that stops after 30 frames that draw nothing and wakes on input (#110, every canvas since #233) | Always for a scene that draws on demand; a scene in motion draws anyway |
| Check interval | 12 deploy checks per open tab-hour, not 60 (#239) | A focused tab may run the old build 5 minutes longer | When freshness within minutes is enough |

### Applying them to a change

- A new resource on a page: who needs it, the view or an interaction? Fetch it when that runs.
  What class is it, and which ceiling holds that class? If none does, say so in the
  [inventory](./cost-exposure-inventory.md).
- A new query: select the columns the caller uses, limit at the source, and look at the plan for
  where expensive output is evaluated before rewriting anything.
- A large parameter (a vector, a document): bind it once per statement.
- A new computation on a hot path: where are its inputs, how often do they change, and what is its
  output's size? Compute it per change where it can be; measure the layer that dominates before
  choosing what to optimize.
- A saving claimed: name the operation, the units, the equivalence check and the environment.

Findings 31–34, 36–39 and 41 of the [inventory](./cost-exposure-inventory.md#findings) are closed
with their evidence; 35 is the accepted floor; 40, 42 and 43 stay open with their reasons.

## Resource entitlement and data meaning

Two more readings of the model narrow it for one question each. **Resource entitlement** asks
who may spend a scarce resource: public knowledge is a file for everyone, and only the work that
costs per request (a model call, a personal render, a dynamic render) is admitted per caller,
under bounds declared in one table. **Data meaning efficiency** asks what a kept datum is for: a
count that serves a decision is kept as an aggregate, every measure says what it counts, and what
nobody collected is shown as unknown, never as zero. Each is a principle of its own:
[`resource-entitlement`](../pattern-library/resource-entitlement.md) and
[`data-meaning-efficiency`](../pattern-library/data-meaning-efficiency.md). The allocation itself
is [resource-entitlement.md](../blueprint/abuse/resource-entitlement.md); the rules a measure
obeys are [measure-comparison.md](../blueprint/analytics/measure-comparison.md). The evidence is
program #163: the census (#164), the policy (#165), the Atlas file for phones (#166), the privacy
assessment (#167), aggregate-first collection (#168) and the measure comparison (#169).

Program #324 carried the same question to the MCP surfaces: reading stays a file for everyone,
the anonymous Pattern MCP stays, and metered hosted tools are admitted per account through an
authorized application that is built and switched off. `bun run cost:access` holds the anonymous
side at build time. What each caller may reach, what is tested and what is deployed:
[access-guarantees.md](https://github.com/ApeDevil/v10r/blob/main/docs/blueprint/abuse/access-guarantees.md) (in the repository).

| Lens | Resource entitlement | Data meaning efficiency |
|---|---|---|
| Question | Who may spend this resource, and how much, before it is spent? | What decision does this datum serve, and does the count say what it counts? |
| Unit | Function runs, provider tokens and limiter calls per operation and caller class | Statements and rows written per request, identifiers kept, measures shown per window |
| Stays open | Pages, documents and Markdown for agents, as files, to every caller, crawlers included | Security and audit lanes, which keep their own purpose and retention |
| Decided by | The caller's class, from what the server validated: a session, a declared user agent; never consent, payment or a client claim | The decision the measure serves; a count without an identifier where a count is enough |
| Bound and verify | One allowance per operation and class, each naming the code that enforces it; a test fails on a class without one | Unit, population, window, coverage and freshness on every measure; shares only of a part over its whole |
| Fails when absent | A crawler spends a pool people share; an account becomes a promise of unlimited spend | Rows written per render nobody confirms; counts of different populations read against each other |
| Risk when overdone | A login wall over public knowledge; a quota on reading | Too little kept to explain a discrepancy, then more collected to explain it |
| Held here by | `resolveCaller` (`caller.test.ts`), `RESOURCE_ALLOWANCES` (`resource-allowances.test.ts`), `admitOperation` (`admission.test.ts`) | The page-request counter (`page-request-buffer.pglite.test.ts`), the measure model (`measure-comparison.test.ts`) |

Identity, entitlement, analytics consent and cost are four questions with four answers. Declining
analytics never removes an allowance or a privacy right; an account is never consent and never
proof that its holder is a person; a script-confirmed visit is not proof of a person either.

### Before and after

Each change of the program, with what it moved and how sure the figure is. **Status** says how
far the change has come: proposed (not built), implemented (in `main`), tested (in `main` with a
test or measurement on the built output) or deployed (running on the production domain).
**Evidence** says what kind of figure it is: measured, estimated (derived from measured figures,
derivation in the source) or unknown.

| Change | Before | After | Evidence | Status |
|---|---|---|---|---|
| The Atlas for phones is a file (#166) | Every phone or smartphone-crawler view of `/ontology` rendered in a function: at least 2,846 browser-shaped renders in 23 hours on 11 December, 48–77 KB compressed and 26–45 ms each | The bare Atlas address answers with a file for every screen: 0 function runs for 4 addresses with a smartphone crawler's user agent on the production build, and one `x-vercel-id` hop on the production domain | measured | deployed |
| Unconfirmed renders are counted, not stored (#168) | Two Neon statements per render below consent (an event of about 192 B and a session of about 204 B, with a visitor hash) and one limiter call | No statement and no limiter call per render; one list write per instance every 30 s and one batched upsert a day, about 53 B per new day, route and country | measured | deployed |
| Neon statements saved by counting (#168) | At least 5,700 statements a day at the 11 December Atlas rate | None on the request path | estimated | deployed |
| Crawlers refused paid model inference (#165) | A self-declared crawler could spend the anonymous showcase pool people share | Refused before any limiter or token is spent; the page, its explanation and its trace stay readable | measured | deployed |
| Caller resolution cost (#165) | — | 0.3 µs for a browser and 0.6 µs for a crawler, no I/O | measured | deployed |
| Measures read as one comparison (#169) | 396 confirmed pageviews, about 100k unconfirmed, 28,765 bot hits, 39 % consent and Vercel's 213 read against each other across different windows and populations | One UTC window; six kinds never added or divided across; not collected, not imported and not yet flushed shown as such; one read statement per admin view | measured | deployed |
| Share of the 6–11 December bill caused by analytics | — | Not attributable: per-route usage is not retained | unknown | — |
| Sitemap, robots and llms.txt as build files (census C2, #199) | One function run per crawler fetch; the sitemap is 249 KB uncompressed | Prerendered files; `robots.txt` wrote 12–28 log lines per window before the deploy and none after | measured | deployed |
| Atlas reader parameters as files (#200) | `?perspective=wheel`: a function, 69 ms and 84.5 KB compressed per address | Every perspective, plate and anatomy address in three locales is a file (one `x-vercel-id` hop) | measured | deployed |
| Function runs of a file page view below consent (#197) | 1 (the landing ping) | 0 on `/`, `/cost-efficiency` and a phone's `/ontology` | measured | deployed |
| Signed-in readers served files (census C5, #203) | Every public page and client navigation renders per request for a signed-in reader: 12 function runs, 586 KB of function output for 2 document loads and 5 client navigations | The same files as anyone; the account is one private, never-stored request per document (`GET /api/account/shell`): 2–4 runs (2 of them the landing pings every reader sends), 138 B, on the same journey | measured | tested |

Program #163 and the first pieces of #195 run on the production domain since 13 December 12:46
UTC (`2b76988`); signed-in files (#203), the bounded buffers (#204), shared budgets (#205) and
resource pressure (#206) are in the release production served on 23 December (`7ffb5b8`). No saving is claimed yet: the traffic each change targets
had stopped before it shipped, and no billed day runs on one deployment alone (see the unit table
below).

### Trade-offs and failure modes

| Choice | Saves | Costs or loses | Held by |
|---|---|---|---|
| Counters below consent instead of rows | Two statements and one identifier per unconfirmed render | Unconfirmed visitors, the address-class ranking and per-request times are no longer known; an instance that ends loses up to 30 s of counts; Redis over quota drops counts, never the page | Coverage stated on the measure comparison: lost by design, not zero |
| The phone's layout chosen in the browser | A function run per phone view of the Atlas | Tablets wider than 720 px get the desktop default; a script-less phone gets the CSS fallback | The file is the same for every visitor; screenshots on two widths |
| Crawlers refused paid inference | The shared anonymous pool and every crawler limiter call | A crawler sees no live run; one that hides its user agent counts as public and is bounded by the public limits | The public limits still apply to it |
| An account gets its own pool, not a bigger one | A crawl cannot exhaust what account holders spend | Signed-in renders are not counted by the render budget today (`open` in the table) | The account is attributable and can be banned |
| Redis unavailable | Every per-address and per-route limiter keeps counting in each instance's memory | Those bounds multiply by the number of instances: a declared exception to refusing when a shared count cannot be read | Optional model work is refused while the token budget cannot be read: zero tokens during an outage |
| Consent kept apart from entitlement | No allowance or right depends on optional analytics | Fewer consented sessions to analyse | A test fails if the entitlement domain reads consent |

## Resource-adaptive operation

The site's resources are not equally scarce, and they do not run out at once. **Resource-adaptive
architecture** is the cross-cutting reading: every operation declares how critical it is, every
scarce resource is bounded in layers from the request to the provider, the system reads how close
it is to a hard cap, and only optional work changes how it is served as that pressure rises.
Reading never does. Each layer says where it counts (one instance or shared state) and what it does
when it cannot count: a bound called shared refuses rather than counting per instance. The record is
[`resource-adaptive-architecture`](../pattern-library/resource-adaptive-architecture.md); its
evidence is program #195 (#199–#206). The provider's budgets, alerts and pause are
[provider-governance.md](../stack/ops/provider-governance.md) (#207). It ties this page to two others: the
[Scalability](/scalability) page shows the pressure and what degrades, the
[Assurance](/assurance) page how strongly each safety and privacy claim is held.

### Criticality decides what may change

`OPERATION_CRITICALITY` (`src/lib/server/entitlement/resource-pressure.ts`) gives every operation
of the allocation one level, and `serviceModeFor` decides its mode from the level, the caller's class
and the pressure. The pressure levels and their thresholds are in
[resource-entitlement.md](../blueprint/abuse/resource-entitlement.md#resource-pressure-and-criticality).

| Criticality | Under pressure | Never loses |
|---|---|---|
| essential | Never reads pressure: served live at every level, to every caller class | Public reading, rendering and a reader's personal pages; auth, security, abuse, privacy and audit never import the policy |
| required | Runs inside its hard caps and, while the shared count is unreadable, the per-instance outage allowance | Its hard caps: the daily token caps per account and site |
| optional | Live when normal; for accounts only when constrained; answered prepared, from what was made in advance, when critical or unknown | Its explanation: a prepared answer says why it is prepared and spends no metered unit |

### Budgets in layers

A scarce resource is bounded more than once, from the request outward. The inner layers are cheap
and local, the outer ones shared and final. **Counted** says whether a layer counts per instance
(so N instances allow N times its value), in shared state, or at the provider. A shared count falls
back to one per instance only where the table of dependencies below says so.

| Layer | Bound | Counted | Enforced by | Status |
|---|---|---|---|---|
| Address | 5 showcase runs a minute per address | shared | `rate-limiting` (`createLimiter`) | deployed |
| Route renders | The dynamic render budget: 60 renders a minute per route | per instance | `render-budget.ts` | deployed |
| Caller class | 60 showcase runs an hour for all public callers together; crawlers refused paid inference; an account's own daily pool | shared | `admitOperation` (`entitlement/admission.ts`) | deployed |
| Account renders | The same render budget again for each signed-in account | per instance | `render-budget.ts` (#205) | deployed |
| Work in flight | 12 External Service wake checks at once across every instance; refused while Redis cannot be read | shared | `createSharedInFlightLimit` (#205) | deployed |
| Resource pressure | Optional work prepared from 70 % of the site's daily token cap (accounts keep it until 90 %); each instance reads the shared count at most every 30 s | shared | `resource-pressure.ts` (#206) | deployed |
| Daily caps | `DAILY_TOKEN_CAP` per account, `SITE_DAILY_TOKEN_CAP` for the site; optional work refused while the count cannot be read | shared | `reserveTokens` (`ai/budget.ts`) | deployed |
| Provider | On-demand budget with alerts and a pause at the hosting provider: the final safety, never replaced by application logic | at the provider | the owner's configuration (`docs/stack/ops/provider-governance.md`, #207) | proposed |

### When a dependency is out

What each dependency's failure changes, and the bound that still holds. None of these turns into a
quietly unbounded path.

| Dependency | Reading and rendering | Optional work | Bound kept | Held by | Status |
|---|---|---|---|---|---|
| Redis unreadable or over quota | Files and renders served; page-request counts dropped and reported as a coverage gap | Resource pressure `unknown`: the model showcase answers prepared; wake checks refused | The client suspends itself (#282); limiters count per instance (at most N times their value); required model work within `OUTAGE_INSTANCE_TOKEN_CAP` per instance | `client.test.ts`, `resource-pressure.test.ts`, `shared-in-flight-limit.test.ts`, `budget.test.ts` | deployed |
| Neon suspended or unreachable | Files served; counts wait in their Redis list | — | One command per batch while draining; backlog capped, the oldest dropped and counted | `list-buffer.test.ts` (#204) | deployed |
| Site token cap near | Unchanged | Prepared for visitors without an account from 70 %, for everyone from 90 % | The hard caps; pressure withholds work before them and pauses nothing at the provider | `resource-pressure.test.ts`, `ai-handlers.test.ts` | deployed |
| Hosting spend past the owner's budget | The whole site stops when the provider pauses it | — | The pause: the provider's, not the application's | provider configuration (#207) | proposed |

### What each claim rests on

The safety and privacy claims of the program, with the kind of harm they prevent and how far each
has come. **Status**: implemented, tested on `main`, deployed, enabled in production, verified there
by production evidence, proposed where only the owner can act, unknown where nothing readable shows it.

| Claim | Kind | Criticality | Held by | Status |
|---|---|---|---|---|
| Reading never depends on pressure, an account or consent | availability | essential | `serviceModeFor` (`resource-pressure.test.ts`), `RESOURCE_ALLOWANCES` (`resource-allowances.test.ts`) | deployed |
| Auth, security, abuse, privacy and audit never read resource pressure | security | essential | a source scan in `resource-pressure.test.ts` | deployed |
| An allowance never depends on analytics consent | privacy | essential | `resource-allowances.test.ts` | deployed |
| Optional analytics waits for consent; declining sends no analytics request (#197) | privacy | optional | `analytics.pglite.test.ts` | deployed |
| A visitor key lasts one UTC day and visitors without an account can export and erase their data (#198) | privacy | essential | `analytics-session.pglite.test.ts` | tested |
| Optional model work spends no token while the shared budget cannot be read | financial | optional | `budget.test.ts` | deployed |
| A bound called shared refuses rather than counting per instance | financial | required | `shared-in-flight-limit.test.ts` | deployed |
| Pressure withholds optional work before the hard cap is reached | financial | optional | `resource-pressure.test.ts`, `ai-handlers.test.ts` | deployed |
| Atlas reader state is answered from files (#278) | financial | essential | `cost:crawl`; billing 16 Dec | verified |
| A crawl finds no condition address on a record page (#296) | financial | essential | `cost:crawl` | deployed |
| A Redis refusal suspends the client until a probe (#282) | financial | required | `client.test.ts`; runtime logs 17–18 Dec | verified |
| Analytics writes keep a Redis reserve (#286; off, #298) | financial | optional | `redis-reserve-operation.test.ts` | deployed |
| The spend watchdog reports one project, never pauses (#297) | financial | required | `spend-watchdog.test.ts` | tested |
| Hosting spend is capped at the provider | financial | essential | the owner's budget (#207, D1) | unknown |

### Units per billed day

What a day of the project cost in the units the provider bills, read offline from the FOCUS export
with `scripts/cost/billing-units.ts` (#208). Days run from 08:00 UTC. Invocations, CPU and memory
are complete per project; origin transfer is bounded within 0.8 %; CDN requests and deployment
storage per project are unknown, never zero. 17 December was read 3 hours after it closed and is
**provisional**; the others are settled. The days mix deployments, so a row is a reading of the
traffic, not of a change: no saving is attributed to any piece.

| Day | Invocations | CPU h | Origin GB | ms CPU per invocation | KB origin per invocation | Reading |
|---|---|---|---|---|---|---|
| 6 Dec | 8,264 | 0.162 | 0.174 | 71 | 21 | settled |
| 7 Dec | 30,362 | 0.290 | 0.429 | 34 | 14 | settled |
| 8 Dec | 27,721 | 0.330 | 0.924 | 43 | 33 | settled |
| 9 Dec | 2,734 | 0.168 | 0.083 | 222 | 30 | settled |
| 10 Dec | 15,119 | 0.411 | 0.683 | 98 | 45 | settled |
| 11 Dec | 97,010 | 1.990 | 5.83 | 74 | 60 | settled |
| 12 Dec | 503,479 | 4.595 | 13.26 | 33 | 26 | settled |
| 13 Dec | 1,080,556 | 6.122 | 16.83 | 20 | 16 | settled |
| 14 Dec | 1,925,737 | 10.254 | 29.73 | 19 | 15 | settled |
| 15 Dec | 1,484,684 | 8.461 | 24.25 | 21 | 16 | settled |
| 16 Dec | 124,199 | 1.824 | 3.20 | 53 | 26 | settled |
| 17 Dec | 469,067 | 4.869 | 8.19 | 37 | 17 | provisional |

The quiet floor (9 December) costs most per invocation: a few runs carry the fixed work. The crawl
days cost least per invocation and most in total. 16 December, the first whole day with Atlas reader
state in files (#278), ran 8 % of 15 December's invocations; 17 December rose again on the Anatomy
condition crawl that #296 (since deployed) removes.

### Intent-driven execution

**Intent-driven execution** is the computation lens read for when work starts: work that a reader
may never need waits for the sign that they need it, and work started on intent ends by itself. A
guess may cost transfer from a file; it never costs a function run. The record is
[`intent-driven-execution`](../pattern-library/intent-driven-execution.md), a specialization of
[`data-computation-efficiency`](../pattern-library/data-computation-efficiency.md).

| Work | Waits for | Measured | Status |
|---|---|---|---|
| Data of a page a function renders (#201) | The committed navigation, never a hover or a press dragged away | Resting on the five Atlas perspective switches: 5 renders (505 KB, about 0.5 s CPU) before, 0 after | deployed |
| The account shell (#203) | A sign-in remembered in this browser, or one under way | A signed-in journey: 12 function runs and 586 KB before, 2–4 runs and 138 B after | deployed |
| The live analytics stream (#202) | An explicit start; it ends itself at 55 s and closes when the tab is hidden | At most 3 streams per instance; a restart is the reader's | deployed |
| The landing narrative's motion (#156) | The first scroll | Stills in the file; the motion chunk loads only after it | deployed |

## The patterns

The nine research families (elimination, reuse, placement, demand management, containment,
financially safe failure, data economy, operational economy, governance) are a reading order, not
nine groups of records. Of the 45 candidate patterns, most were already records here or a facet of
one; new records were added only where a concept had no home and running code existed:

| Record | Kind | Holds |
|---|---|---|
| `cost-efficient-design` | principle | This page; references every record below and the existing ones it leans on |
| `static-delivery` | pattern | Files by default, declared dynamic routes and request state, both render budgets |
| `bounded-address-space` | pattern | Crawlable addresses and the redirect before any work |
| `resource-consumption-contract` | pattern | A cost claim as a declaration with a gate |
| `bounded-observability` | pattern | Repeated failures logged once per interval; dashboard records batched |
| `bounded-work-coalescing` | pattern | Equal expensive work joined, distinct work admitted within a budget or refused; added from adopting evidence (December 2026) |
| `data-movement-efficiency` | principle | What crosses a boundary per useful operation: moved when used, selected at the source, every class of bytes under a ceiling; added from the measurements of issue #75 |
| `data-computation-efficiency` | principle | What is computed per useful operation: expensive output after the limit, the plan before a rewrite, the dominant layer first; added from the same measurements |
| `resource-adaptive-architecture` | principle | Criticality per operation, budgets in layers, pressure read with hysteresis, optional work prepared, shared bounds refused when unreadable; added from program #195 |
| `intent-driven-execution` | principle | Work waits for the reader's intent and ends by itself; a guess never runs a function; added from the same program |
| `adaptive-feature-supply` | pattern | Panels and tools declared up front, their code supplied on first opening; on the measured Desk it saved startup code and lost every opening, so eager stays the choice there |

Existing records cover the rest: request coalescing for cache rebuilds (`singleflight`), cache-aside and stale values
(`hierarchical-cache`, `stale-while-revalidate`), retry, concurrency and deadline budgets
(`resilience-policy`, `deadline-propagation`), rate limits and AI budgets (`rate-limiting`,
`ai-token-budget`), round trips (`query-budget`), size ratchets (`performance-budget-ratchet`),
retention (`data-retention`), prebuilt deployment (`deployment-target`). Not adopted, with reason:
backpressure (serverless instances, the bulkhead covers it), event-driven scheduling (the jobs are
clock-driven by design), minimal projection and compile-time validation (correctness concerns already
covered). Independent kill switches exist per surface (Experiences) and are not yet one record.

## AI and agents

Model inference is the most expensive unit here and the easiest to reach by accident. The rules:

- Deterministic first: a question the catalogue, search or the pattern graph answers does not go to
  a model (`navigation grounding`, the pattern tools over MCP).
- A model call has a caller-independent bound before it is made: a per-account limiter and the daily
  token budget for signed-in use; for the one anonymous path (`/showcases/cycle/ai`), a per-address
  limit, a limit for all anonymous visitors together, and a prompt length cap.
- Output tokens, steps and retries are capped at the call (`maxOutputTokens`, step limits,
  `maxRetries`); retries are not stacked across layers.
- Agents read this discipline through the existing surfaces: the pattern records above are in the
  MCP pattern tools, the Markdown layer and `llms.txt`, like every other record, and
  `explore_architecture` with `include_cost` applies it to a workload: per decision, which
  alternatives grow less with demand and what ruled them out, priced by the one engine, each figure
  labelled as an illustrative estimate, a dated price, a declared limit or an external cap. No paid
  inference and no new service were added for it.
- Every metered call reserves its tokens before it runs and settles to the reported usage after;
  a chat turn is admitted one step at a time (`step-admission.ts`). Unknown usage keeps the
  estimate. Optional work is refused when the shared budget cannot be read, before any provider
  call, an anonymous showcase's query embedding included; required work runs on a small
  per-instance allowance, and what it spent reaches the shared totals before shared admission
  resumes ([inventory](./cost-exposure-inventory.md), findings 12, 13, 21–23, 26, 27).
- The budgets are the application's own. They bound what it asks a provider for, not what a
  provider bills: a paid key needs a cap at the provider too.

## Applying it to a change

- A new public page: it is a file unless it is declared in `DYNAMIC_PUBLIC_ROUTES` with a reason.
- A page that reads the query: list the parameters (`CRAWLABLE_QUERY`, and `REQUEST_STATE` if the
  page is a file). A parameter with unbounded values is reader state: `nofollow` and `robots.txt`.
  If what the parameter selects can be in the file, put it there and read the parameter in the
  browser (`browserQuery`). If its values are a small closed set and each needs the server's
  drawing, write each as a file (`files`). If only the server can answer it, the load starts with
  `admitRender`.
- A new endpoint: who can call it, what one call spends, what limits it, what it does when its
  dependency is gone. If it calls a metered service, the limit comes before the call.
- A dependency on a free tier: its quota is a budget. No call per request on a hot path.
- A log line: never one per request in production; a failure that repeats goes through
  `logRepeatedFailure`.
- A page declared dynamic is under the dynamic render budget by construction; its actions still
  need their own limiter when they call a metered service.
- A presigned upload signs its length and type.

## Adopting it in another project

What to put in place first, the order, the smallest modules worth copying, what in them is this
project's own choice, and how much verification is enough:
[cost-efficient-design-adoption.md](./cost-efficient-design-adoption.md).

## References

Verified 5 December 2026. Where a claim here leans on one, it is named.

- Azure Well-Architected, cost optimization design patterns: static content hosting ("using an
  application platform to deliver static content isn't cost-effective"), throttling as an upper
  bound that "can inform cost modeling".
- Google SRE book, chapters 21 and 22: criticality, retry budgets (retry at one layer, a
  per-client retry ratio), randomized backoff, "serve lower-quality, cheaper-to-compute results".
- Google Search Central, faceted navigation: filter parameters are disallowed in `robots.txt`,
  kept in a consistent order, and empty combinations return 404.
- OWASP API Security 2023, API4 Unrestricted Resource Consumption: missing execution timeouts,
  page sizes and third-party spending limits are the vulnerability.
- Kelly, Glavin, Barrett, "Denial of wallet", J. Inf. Secur. Appl. 60 (2021): protection against
  denial of service is not protection against cost.
- Stripe, "Scaling your API with rate limiters" (2017): rate, concurrency and load-shedding
  limiters; a limiter that errors fails open.
- FinOps Foundation, Unit Economics: cost per unit of outcome. FOCUS: one schema for billing data
  across providers (Vercel publishes it).
- Ribeiro et al., "Skyler", ASPLOS 2026: static prediction of API-driven serverless cost;
  "economic sinks" as the paths to look at first.
- Green Software Foundation, SCI: a rate per functional unit, reduced only by eliminating work.
- OpenTelemetry Metrics SDK: a cardinality limit (default 2,000 series) as bounded observability.
