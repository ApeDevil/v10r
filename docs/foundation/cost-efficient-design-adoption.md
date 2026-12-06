# Adopting Cost-Efficient Design

How to carry [Cost-Efficient Design](./cost-efficient-design.md) into another project: what to put
in place first, which modules of this repository are the smallest useful copy, what in them is
specific to Velociraptor, and how much verification is enough. Recommendations only: nothing here
changes another repository. The method (model, seven questions, contracts, cost profiles) is owned
by the doctrine page; this page owns the order and the transfer, and points to evidence instead of
repeating it.

## Before any code

1. **A limit outside the application.** The application's limits bound what it asks for, never
   what a provider bills ([cost-safety.md](../stack/ops/cost-safety.md#what-this-does-not-guarantee)).
   First know whether the host bills per use and whether it has a hard cap. Without a hard cap, set
   the provider's own spend limit and plan how to stop the project by hand
   ([§10](../stack/ops/cost-safety.md#10-stopping-a-project-by-hand)). A watchdog is only a bound once
   it is scheduled and armed.
2. **Free quotas are budgets, paid keys are decisions.** List every metered or free-tier service and
   whether past its quota it refuses or bills. A provider that refuses is a bounded failure; one
   that bills needs a cap at the provider.
3. **A build you can serve locally.** The deployment the build writes is what gets measured. The
   project needs an output that can be replayed on one machine, the way its router would answer.
4. **A test run that gates.** Every contract below is a declaration and a test in the ordinary
   test run; a project without a gate run has documentation, not contracts.

## Adoption order

In order of saving per hour spent. Each step names the smallest module here worth reading, what is
general in it, and what is this project's own choice.

| # | Step | Read here | General | Velociraptor's own |
|---|---|---|---|---|
| 1 | **Placement and static delivery.** Classify every public route as file, personal or dynamic; a dynamic route is declared with its reason; the build proves both directions | `#lib/server/http/static-delivery.ts` (169 lines), `static-delivery.gate.test.ts`, `scripts/build/static-delivery-routes.test.ts`; record `static-delivery` | A typed list of dynamic routes with reasons; a gate that every other public page is prerendered; a test of the routing table the build writes | SvelteKit prerender, the Vercel Build Output API, locale prefixes, the session cookie shape (`SESSION_COOKIE_PATTERN`) |
| 2 | **Bounded address space.** Each public page lists the query parameters a crawler may address; anything else is redirected before any work; values a file can answer are read in the browser | `#lib/server/http/crawlable-address.ts` (82 lines) and its gate; `browserQuery` in `REQUEST_STATE`; record `bounded-address-space` | A closed list per route, a redirect before the load, closed value sets (an unknown value is a redirect, not a default render) | Which parameters exist; crawler detection by user agent |
| 3 | **Bounded server work.** A time limit per function; a per-instance render budget for what still renders; a limiter on every anonymous endpoint and action that calls a metered service, still counting when its store is gone | `#lib/server/http/render-budget.ts` (73 lines), `render-budget.hook.ts` (30 lines), `createLimiter` in `#lib/server/http/rate-limit.ts`; records `rate-limiting`, `resilience-policy` | Budget checked before the load; the refusal is the cheapest answer (a redirect to the file, a 503 without the shell); in-process fallback counts | The figures (60 renders a minute, 30 s); Upstash REST as the shared store |
| 4 | **Failure that costs less.** Optional work is refused when its budget cannot be read; required work runs on a small local allowance that joins the shared total when the store returns; a failure that repeats per request is logged once per interval | `logRepeatedFailure` in `#lib/server/errors/index.ts`; `#lib/server/ai/budget.ts`, `step-admission.ts` (82 lines); records `bounded-observability`, `ai-token-budget` | Reserve before the call, settle after, keep the estimate when usage is unknown; one retry layer; the optional/required split | `OUTAGE_INSTANCE_TOKEN_CAP` 50,000; the provisional `SITE_DAILY_TOKEN_CAP`; the AI SDK's step hooks |
| 5 | **Provider-independent model.** Resource units per walk kept apart from a dated price list; money derived last, to compare designs | `src/lib/ced/workload-cost.ts` (87 lines), `prices.json`, `amplification.ts`, `scripts/cost/workload-cost.ts` | One engine; units first; no allowance, tier or increment applied, so no figure is a bill | The resources and prices of one Vercel plan, dated |
| 6 | **Executable contracts.** One declaration next to the code and one gate per kind of cost claim; no contract framework | The contract table in [the doctrine](./cost-efficient-design.md#a-resource-consumption-contract-is-a-declaration-with-a-gate); `ai/metered-calls.gate.test.ts`; record `resource-consumption-contract` | A claim without a gate is documentation | Which claims mattered here |
| 7 | **Proportionate verification.** Structural gates in every test run; one local walk of the built output before a release and after a routing change; a probe with every dependency unset | `scripts/perf/serve-build-output.ts`, `crawl-cost.ts`, `readiness-probe.ts`; size ceilings in `#lib/server/perf/budgets.json` | Count who answered (file, function, redirect), not how fast; dependencies down is a case to replay, not to assume | The probe's 32 cases; the ratchet's ceilings |
| 8 | **The project's own inventory.** Every operation, its trigger, resources, bound and verdict; what is deferred and why | [cost-exposure-inventory.md](./cost-exposure-inventory.md) as the template | Verdicts for the cheapest caller that can reach the operation | The 47 domains and their findings |

Steps 1–3 remove most of the exposure of a public site on a per-use host; 4 matters as soon as a
model or a metered API is called; 5–8 keep the result true as the project changes.

## Representative examples

Evidence already recorded here, one per kind of saving. The figures are local measurements of the
built deployment, not production observations.

- **Elimination (step 1).** Public pages became files: a full walk honouring robots fell from
  5,688 to 793 function runs, and from 199.5 s to 14.4 s of function CPU
  ([measured](./cost-efficient-design.md#what-this-repository-measured-december-2026)).
- **Placement in the browser (steps 1–2).** Moving a record's five readings into its file turned
  2,595 renders of `?view=` into file requests: the walk that honours nothing fell from 247.2 s to
  9.0 s of function CPU.
- **Containment (step 3).** 2,000 navigations to distinct Atlas addresses gave 60 renders and 1,940
  redirects to the file. Each redirect is still an invocation: the budget bounds rendering, not
  requests.
- **Closed value sets (step 2).** A made-up `perspective` value rendered the default stage until it
  became a redirect (inventory finding 29).
- **Failure (step 4).** Spend admitted during a store outage stayed in one instance's memory until
  it was reconciled first thing when the store returned (finding 26); an anonymous query embedding
  was optional work once the policy reached it (finding 27); a sitemap without its database is
  served from cache with one log line a minute (finding 28).
- **A metered call reachable anonymously (steps 3–4).** The one anonymous AI path had no limiter,
  budget or length cap (finding 1); it now has a per-address limit, one for all anonymous visitors
  together and a prompt cap.

## Agents

An agent adopting this does not need this page read to it. The records above are in the pattern
tools over MCP: `explore_patterns` with the adoption perspective lists what adopting each takes,
and `explore_architecture` with `include_cost` compares the alternatives of the agent's own
workload with the same engine, each figure labelled as an estimate, a dated price, a declared
limit or an external cap. Deterministic: no inference is spent to answer.

## What adoption does not give

- **No hard cap.** These bound what the application asks for. A host or provider without a hard
  cap can still bill past them; only a limit outside the application stops that.
- **Per-instance bounds multiply.** Every in-process count is per running instance; the platform
  chooses how many.
- **Local evidence is not production evidence.** A walk of the built output shows routing and
  work per request on one machine; the real router, CDN, instance count and bill are only seen
  after a release ([production-acceptance.md](../stack/ops/production-acceptance.md)).
