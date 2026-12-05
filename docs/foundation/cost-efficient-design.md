# Cost-Efficient Design

Cost is a quality of software, like speed and security. This page is the discipline: the order in
which to ask the questions, the model behind them, and how this repository answers each one with
something that runs. It is written to be carried to another project.

Two things are meant, and both are required:

- **Cost efficiency** is using less to get the same outcome.
- **Cost safety** is a limit on what can be spent when demand, abuse or a failure is far outside
  the plan. The rules for that are in [cost-safety.md](../stack/ops/cost-safety.md).

Efficient code does not fix an invoice. A host that bills per use and has no hard cap can bill
any amount; only a limit outside the application bounds it.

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
| Which query parameters a file answers by itself, in the browser | `browserQuery` in `REQUEST_STATE` (a record's page holds all five readings; `#lib/ontology/anatomy-reader-state.ts` opens one) | The gate (one parameter has one reader) and the routing-table test (`?view=` is answered by the file) |
| How many request-state renders one instance does per minute | `RENDER_BUDGET` in `#lib/server/http/render-budget.ts` | The gate: every `REQUEST_STATE` route's load calls `admitRender`; past the budget the request is sent to the page's file |
| Which addresses a crawler can make the server render | `CRAWLABLE_QUERY` in `#lib/server/http/crawlable-address.ts` | `crawlable-address.gate.test.ts`; the crawl probe must end |
| How long a function may run | `maxDuration` (30 s default in `vite.config.ts`, per-route `config`) | The deployment: `.vc-config.json` of each function |
| How often a caller may ask | `createLimiter(name, max, window)` at the call site | `authz-coverage.gate.test.ts` requires a guard or a written reason for every API method |
| How much script a visitor downloads | `ceilings` in `#lib/server/perf/budgets.json` | `scripts/perf/snapshot.ts --check` on the production build |

A new kind of contract is added the same way: a declaration next to the code, and a gate. If no
gate can be written, it is documentation and belongs in a doc.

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

## Applying it to a change

- A new public page: it is a file unless it is declared in `DYNAMIC_PUBLIC_ROUTES` with a reason.
- A page that reads the query: list the parameters (`CRAWLABLE_QUERY`, and `REQUEST_STATE` if the
  page is a file). A parameter with unbounded values is reader state: `nofollow` and `robots.txt`.
  If what the parameter selects can be in the file, put it there and read the parameter in the
  browser (`browserQuery`). If only the server can answer it, the load starts with `admitRender`.
- A new endpoint: who can call it, what one call spends, what limits it, what it does when its
  dependency is gone. If it calls a metered service, the limit comes before the call.
- A dependency on a free tier: its quota is a budget. No call per request on a hot path.
- A log line: never one per request in production; once per instance per minute for a failure
  that repeats.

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
