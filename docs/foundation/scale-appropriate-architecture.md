# Scale-Appropriate Architecture

An architecture is appropriate when it serves the demand it actually has, within its
constraints, at the least standing complexity, and keeps a way back. More infrastructure is not
better; it is a cost bought for a reason. This page is the discipline: the words, the rules in
order, the invariants that make it checkable, and the shared model that computes it. It is
written to be carried to another project.

> **Name the demand. Find what binds first. Apply the cheapest change that is easy to reverse.
> Remove what demand no longer needs.**

Simplification and expansion are the same decision read in two directions. A rule that justifies
adding a part also says when to take it away, and the model evaluates both with the same
signals.

## Where it sits

| Discipline | What it owns | How this one uses it |
|---|---|---|
| [Cost-Efficient Design](./cost-efficient-design.md) | Cost of an operation = demand × amplification × resources × price; the seven questions; the one price engine | Cost is one of four constraints here, priced only by its engine (`#lib/ced/workload-cost.ts`) |
| [Data movement and data computation](./cost-efficient-design.md#data-movement-and-data-computation) | Bytes and work per useful operation | "Remove work" is the first strategy: less per unit moves every limit further away than any added part |
| [Self-Expressive Project and the Code Garden](./self-expressive-project.md) | Structure expresses architecture; pruning is cultivation | An architecture's parts are named in its model; a part demand no longer needs is pruned, not kept "for scale" |
| [Architecture Engineering](../blueprint/architecture-engineering/README.md) | The architecture model, checks, comparison, Studio | The six [reference architectures](../blueprint/architecture-engineering/reference-architectures.md), scaling strategies and capacity transitions are the domain this discipline reads |
| Pattern ontology (`pattern-library/registry.json`) | How each part is built | Strategies name the records that realize them (`static-delivery`, `hierarchical-cache`, `rate-limiting`, `resilience-policy`, `bounded-work-coalescing`) |

## Words

The canonical terms are in [naming.md](../naming.md); these are the ones the discipline speaks in.

| Term | Meaning |
|---|---|
| reference architecture | One of six comparable profiles, minimal static to multi-region; alternatives, never ranks |
| workload class | What a unit of demand is: a reading session, a write action, an agent tool call, a crawler fetch |
| demand mix | Units a month per class plus the peak-to-average ratio: a what-if input, never a measurement |
| architecture variant | Levers a scaling strategy pulls without changing the topology: edge cache share, requests per session, background queries, hosts, cores |
| capacity constraint | performance · safety · economic · capability; one never stands in for another |
| capacity evidence kind | observed · measured · documented · modelled · theoretical · unknown |
| provider allowance | A dated quota with its consequence when spent: billed · cut-off · suspended · refused · degraded |
| headroom factor | How far the configured mix may be multiplied before a resource binds; not a user count |
| bottleneck | The resource with the least headroom, with every candidate whose uncertainty band overlaps it |
| served, refused, degraded, unsupported | What became of offered demand; only served is served |
| capacity transition | A justified move between two reference architectures, with criteria and a reverse |
| scale evaluation | One architecture under one mix, read in the six perspectives below |

## Decision rules, in order

1. **Name the workload before the architecture.** Units a month per class, and how much busier
   the busiest hour is. Demand nobody can describe is not a reason to add a part.
2. **Ask whether the simplest profile can do the work.** A capability (writes, a secret, shared
   data, long jobs, residency) can rule a profile out; load rarely does. A high-traffic static
   site never needs a platform.
3. **Find what binds first, by kind.** Read the four constraints apart: a spent free-tier quota is
   economic, a saturated core is performance, a crawler that can make the server spend is safety,
   a job longer than a function may run is capability. The first to bind under the configured
   demand is the one to work on.
4. **Remove work before adding capacity.** Each later strategy multiplies whatever work is left.
   Fewer requests per session, batched background writes, files instead of renders: these move
   every limit at once.
5. **Bound what demand you do not control.** Crawlers and agents arrive regardless of plan; a path
   that turns their traffic into spend gets a budget before it gets capacity.
6. **Prefer the change cheapest to reverse.** Cache, then scale up, then clone, then queue, split,
   replicate, partition, distribute, orchestrate. Each step adds standing parts that run with no
   visitor.
7. **Expand on a sustained signal with evidence, not on a forecast.** A transition criterion is a
   condition on an observable signal with its evidence kind. A range is where a cost step or a
   failure mode begins, not a target.
8. **Simplify on the same signals.** When the signal that justified a part falls back below its
   range, or the part's capability goes unused while its quota is spent, take the part away.
9. **State what is unknown.** A crossover with no price, a limit no source states, a coefficient
   nobody fitted: each stays unknown, and the decision says it was made without it.

## Invariants

Each is held by a test of the shared model (`src/lib/scalability/*.test.ts`) and declared on the
registry record `scale-appropriate-architecture`.

| Key | Invariant |
|---|---|
| `served-not-offered` | Demand beyond a spent or saturated resource is reported as refused, degraded or unsupported, never as served. |
| `binding-constraint-named` | An evaluation names the resource that binds first and, where uncertainty bands overlap, every candidate. |
| `evidence-on-every-number` | Every number carries its capacity evidence kind and uncertainty band; a result at a what-if demand is never stronger than modelled, and a missing limit stays unknown. |
| `no-user-count` | No result is a maximum user count or a guaranteed throughput; headroom is a factor of the configured demand. |
| `reversible-transitions` | Transition criteria are evaluated for simplifying and expanding moves alike, each with its reverse. |
| `one-model-one-price-engine` | The evaluation reads the reference architectures and prices only through the Cost-Efficient Design engine; there is no second calculator. |
| `bounded-local-evaluation` | The evaluation is deterministic and browser-local, does a fixed amount of work per call, and refuses out-of-range input instead of clamping it. |

## Avoid when

- Demand is known, small and fixed, and the simplest profile serves it: pick it and stop; a model
  adds nothing.
- The question is one slow operation: profile it ([data computation](./cost-efficient-design.md#data-movement-and-data-computation)), do not reason about architecture.
- The decision is driven by a contract or regulation (residency, a recovery objective): that is a
  capability, answered yes or no, not by modelled load.

## The shared model

Browser-safe and framework-free, in `src/lib/scalability/`:

| Module | Responsibility |
|---|---|
| `demand-mix.ts` | Workload classes, the demand mix, architecture variant levers and their strategies, bounds, `demandProblems`, illustrative examples |
| `scale-evaluation.ts` | `evaluateScale(architecture, mix, prices, variant)`: the six perspectives, limits stated |
| `scale-comparison.ts` | All six profiles under one mix, variants of one profile, `breakEven` at the reader's hourly prices |
| `architecture-fit.ts` | `architectureFits(mix, prices)`: every profile under one mix, read down to a choice (classes served, share served, bottleneck, list-price month, standing parts, transition criteria both ways, limits nobody states); what the Studio and the MCP tool show |
| `bottleneck-laboratory.ts` | One laboratory setting (profile, illustrative mix grown by a factor, levers) read as one evaluation, beside the mitigations in the doctrine's order and the same mix on every profile; what the [/scalability](/scalability) page runs in the browser and in the build |

It reads, and never copies: reference architectures with their per-class work
(`classWork`) and standing capacity, provider allowances with their consequence, the capacity
laws (duty cycle, Little's law), the transitions with their measures, and the CED engine through
`reference-architecture-cost.ts`, which is handed one month of the mix as one unit of session
work. There is no server endpoint. A call does constant work: four classes, at most nine
allowances, bisections of at most 200 steps.

### The six perspectives

| Perspective | Computes | From |
|---|---|---|
| Demand | Units per month, average and peak per second, work in flight at the peak (Little's law, CPU time as a lower bound), unsupported classes | the mix, the class work |
| Flow | Per class and tier (CDN, function, host, database, cache, replication), per unit and per month; the share answered at the edge | the class work after the variant |
| Capacity | Per resource: used, limit, utilisation, headroom factor, consequence, each with a band; the bottleneck and its candidates | allowances, standing hosts |
| Economics | CED-priced lines at list price, counted units the list cannot price, coverage, operational complexity | the CED engine |
| Resilience | Served, refused, degraded and unsupported per class; spent allowances and how long they last; losing a host, a region or the database | allowance consequences, `needsDatabase`, standing capacity |
| Evolution | Every leaving transition's criteria read against computed measures (below, within, above), expanding and simplifying; profiles that can serve every offered class; the levers pulled and their strategies | capacity transitions |

### Evidence and uncertainty

A demand mix is a what-if, so every result computed from it is `modelled` at best; allowances
keep their own kind (`documented`, or `observed` for Upstash's refusal). Work counters carry
their basis's band: measured ±15 %, observed ±10 %, modelled ±30 %. A limit no source states
(serverless concurrency, database load at the peak) is `null`, not a default, and the resource
has no utilisation.

### Assumptions and limits

- Spending is even across the month: an allowance used at 1.5× lasts two thirds of it. A burst
  spends it sooner.
- Queueing delay is not modelled. Above a utilisation of one the excess is refused or waits
  without bound; nothing pretends to know how long.
- Cores per host default to one; host sizes in the profiles are illustrative.
- The edge cache moves only the server work a profile marks as the same for every reader
  (`cacheableShare`: three quarters of full-stack renders by assumption; none for v10r, whose
  server work is a page-view write and per-reader state).
- A crawler fetches the document only and runs no script; on v10r that is one file, no ping.
- Agent tool calls are modelled, not measured (#84 §6).
- Prices are the CED list (iad1, 2026-12-05) before any allowance or credit. Host-hours and
  database compute-hours are counted; a break-even needs the reader's own hourly prices.

## What the model shows (illustrative mixes, modelled)

`DEMAND_MIX_EXAMPLES` at the CED list of 2026-12-05; none of these mixes is v10r's traffic.

| Mix | Profile | Bottleneck (headroom) | What happens to demand |
|---|---|---|---|
| Quiet site (1,000 sessions, 50 writes, 500 agent calls, 20,000 crawler fetches) | minimal static | CDN requests (≈ 36×) | writes and agent calls unsupported |
| | full-stack | Neon compute (≈ 0.29×) | ≈ 42 % of reads, writes and crawls refused once the quota is spent |
| | **v10r-hybrid** | **Neon compute (0×: the background floor)** | pages and agent calls served; ≈ 18 % of writes refused |
| | v10r with background writes batched to 20 % | Neon compute (≈ 3.3×, band overlaps CDN requests) | everything served |
| Growing audience (100,000 sessions …) | minimal static | CDN requests (1×: reached) | billed beyond the allowance, nothing fails |
| | v10r-hybrid | Neon compute (0×) | ≈ 45 % of writes refused; CDN requests billed |
| | independently scaled | CDN requests (≈ 0.63×) | everything served; standing hosts and databases counted, not priced |

Read it this way: v10r's first limit is economic and comes from its own background writes, not
from readers; the cheapest move is removing that work, not a platform. At illustrative prices of
$0.05 a host-hour and $0.10 a CU-hour, the independently scaled platform costs the same as v10r
near 62 × 10,000 reading sessions a month, because v10r pays for 151 CDN requests per session;
requests per session, not hosts, decide where that crossing lies.

## Where to use it

One model, three surfaces, the same answer for the same mix:

| Surface | For | What it adds |
|---|---|---|
| [/scalability](/scalability) | a person learning or testing a design | the spectrum, the bottleneck laboratory with free levers and growth, six perspectives on one setting |
| [Studio → Fit at scale](/studio/architecture#fit-at-scale) | a person choosing between profiles beside the decision records and Cost at scale | the three illustrative mixes across the six profiles, drawn in the build |
| Pattern MCP `explore_architecture` with `demand` | an agent choosing or reviewing an architecture | the same fit for any mix the agent states, next to the decision records of its workload profile |

The record `scale-appropriate-architecture` (`get_pattern`, `search_patterns` "scalability",
the `v10r-foundations` agent skill) carries the rules, invariants and evidence.

### One case, a person and an agent (modelled, CED list of 2026-12-05)

From a quiet site to a launch, the question is the same: name the demand, read what binds first,
remove work before adding parts.

| Mix | Minimal static | Current Velociraptor | Independently scaled |
|---|---|---|---|
| Quiet site | writes and agent calls unsupported; CDN requests bind at ≈ 36× | everything served; Neon compute already binding (0×: the background floor) | agent calls unsupported; CDN requests at ≈ 29×; 5 standing parts |
| Growing audience | CDN request allowance reached (1×, billed beyond) | ≈ 99 % served; Neon compute binding; the simplifying criterion is above its range, so no way back to files | CDN requests binding (≈ 0.63×, billed); list month ≈ $11 as a floor with host and database hours unpriced |
| Launch spike | CDN requests at ≈ 0.37× (billed) | list month ≈ $147 as a floor | CDN requests at ≈ 0.22× |

A person reads it in the Studio, then moves the background-queries lever in the laboratory: at a
fifth of the background writes v10r stops binding on Neon (the table in "What the model shows").
An agent asks the same with
`explore_architecture {"demand": {"example": "growing-audience", "agent_call": 200000}}` and gets
the same rows for its own mix, each number with its band and evidence kind, and the limits it
cannot state. Neither gets a user count, and neither gets a recommendation to add a platform:
the cheapest move is removing work.

## Adopting it elsewhere

Bring your own reference architectures (or adapt the six), your own allowances with their
consequences, and your own price list into the same shapes; keep the evidence kinds and the
rule that unknown stays unknown. The rules and invariants above are general; the numbers are
Velociraptor's.

In order:

1. List the workload classes your system serves and the work one unit of each does per tier
   (files, function runs, host CPU, database queries, cache commands). Measure what you can;
   mark the rest `modelled`.
2. Write each provider allowance with its amount, unit, date read and consequence when spent.
   A limit no source states stays `null`.
3. Describe your current architecture and its simpler and larger neighbours as reference
   architectures with standing capacity, and the transitions between them with their criteria.
4. Evaluate your demand mix against all of them before changing anything; act on the first
   binding limit with the cheapest reversible move, and re-read the simplifying criteria
   whenever demand falls.
5. Keep the gates: input bounds refused by name, results never stronger than `modelled`, no
   user counts, one price engine.
