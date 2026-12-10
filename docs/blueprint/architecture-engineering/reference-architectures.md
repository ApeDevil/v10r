# Reference architectures and capacity transitions

Scale-Appropriate Architecture, piece SAA-02 (#85, program #83). Six comparable architecture
profiles, the scaling strategies between them, and the criteria that justify a move, anchored on
the capacity envelope of current Velociraptor (#84, report comment 7583041910, 2026-12-10).

**The profiles are alternatives, not maturity ranks.** More infrastructure is not better. A
high-traffic static site never needs to become a platform, and every profile has a workload a
simpler one serves better. Only `v10r-hybrid` is current Velociraptor; every other profile is
illustrative.

## Where it lives

| What | File |
|---|---|
| The six profiles (each an `ArchitectureModel` built with the model operations) | `pattern-library/architecture-engineering/reference-architectures.ts` |
| Scaling strategies | `pattern-library/architecture-engineering/scaling-strategies.ts` |
| Capacity transitions and their criteria | `pattern-library/architecture-engineering/capacity-transitions.ts` |
| The laws the ranges come from (duty cycle, Little, USL, propagation) | `pattern-library/architecture-engineering/capacity-laws.ts` |
| Evidence kinds and dated provider allowances | `pattern-library/architecture-engineering/capacity-evidence.ts` |
| Pricing at equal sessions, counted standing capacity, degradation order | `src/lib/ced/reference-architecture-cost.ts` |
| Verification | `reference-architectures.test.ts`, `reference-architecture-cost.test.ts` |

Nothing is duplicated. The models are ordinary architecture files (strict parser, byte-stable
export), so Studio's Design mode can import them, the checks run on them and
`compareArchitectures` diffs any two. Money comes only from the Cost-Efficient Design engine
(`workload-cost.ts`) at the one dated price list (`prices.json`): a profile's session work
becomes the counters of a walk and is priced line for line like a measured walk. What that list
has no price for is counted, not priced.

## Evidence kinds

Every number carries a `CapacityEvidenceKind`, separate from a decision's `EvidenceKind`:

| Kind | Meaning | Example |
|---|---|---|
| observed | read-only from production or a provider account | Neon 59 % awake in December (#84) |
| measured | bounded local experiment | 20–90 renders/s per core (#84) |
| documented | provider page, dated | Neon Free 100 CU-h/month, read 2026-12-10 |
| modelled | derived here, assumptions stated | ≈ 222–229 random queries/day spend the Neon quota |
| theoretical | a law or physical bound | 165 ms round-trip floor over 16,500 km of fibre |
| unknown | not known; never filled in | where standing hosts become cheaper than serverless |

## The equivalent useful workload

Profiles are compared at the same number of **reading sessions** a month: one cold load and
three client-side navigations, four page reads (#84's session; no session telemetry was
readable). All six can serve it. What a profile can do beyond reading (writes, sign-in, long
jobs, surviving a region) is listed as its capabilities, not priced into the session, because a
static site that cannot sign anyone in is not "cheaper" at a workload it cannot do.

| Profile | Session work (CDN requests · KB · invocations · CPU) | Basis | Standing capacity |
|---|---|---|---|
| minimal-static | 8 · 300 KB · 0 · 0 | modelled | none |
| browser-interactive | 24 · 600 KB · 0 · 0 (device CPU) | modelled | none |
| full-stack (render per request) | 14 · 500 KB · 4 · 360 ms, 4 queries | modelled | scale-to-zero database |
| **v10r-hybrid (current)** | 151 · 1.2 MB · 2 · 20 ms, 1 query, 2 limiter commands | **measured** (#84) | scale-to-zero database; background ≈ 257 queries/day (modelled from 59 % observed) |
| independently-scaled | 14 · 500 KB · 0 · 36 ms on hosts, 0.4 queries | modelled | 3 hosts, primary + replica at 1 CU |
| multi-region | as above + 2 KB replication | modelled | 2 regions × 3 hosts, 1 database each |

## Results at equal sessions (modelled, CED price list of 2026-12-05, list price before any allowance or credit)

| Sessions/month | minimal-static | browser-interactive | full-stack | v10r-hybrid | independently-scaled | multi-region |
|---:|---:|---:|---:|---:|---:|---:|
| 1,000 | $0.06 | $0.14 | $0.12 | $0.48 | $0.10 + 2,190 host-h + 1,460 DB-h | $0.10 + 4,380 host-h + 1,460 DB-h |
| 10,000 | $0.61 | $1.38 | $1.24 | $4.84 | $1.03 + same | $1.03 + same |
| 100,000 | $6.10 | $13.80 | $12.42 | $48.41 | $10.30 + same | $10.30 + same |
| 1,000,000 | $61.00 | $138.00 | $124.20 | $484.12 | $103.00 + same | $103.00 + same |

Read it this way:

- **Priced totals of the last two columns are floors** (`coverage: 'partial'`): their hosts and
  always-on databases have no price in the dated list and are counted in hours. They cost the
  same at 1,000 sessions as at 1,000,000; host utilisation stays under 0.5 % at a million reading
  sessions. Standing capacity is bought for peaks, recovery and capability, not for reading load.
- **v10r costs about 8× a minimal static site per reading session**, and the reason is one
  number: 151 CDN requests per session (127 on a cold load, mostly script chunks). Its CPU and
  invocations are small. ±30 % requests per session moves the 100,000-session total from $39 to
  $57 and the CDN allowance crossing from ≈ 9,400 to ≈ 5,100 sessions.
- The full-stack row (four renders, 360 ms CPU per session) costs about twice the static site
  at every level, and ±30 % render CPU moves its total by only ±3 %: its real constraint is the
  database duty cycle (below), not its compute.
- The engine applies no allowance, so v10r's $484 at a million sessions is above #84's $420,
  which subtracted the flat 1 TB transfer and used fra1 request prices. Both are models.

## Degradation order (where each allowance is reached, modelled)

| Profile | First | Then |
|---|---|---|
| minimal-static | CDN requests ≈ 125,000 sessions | transfer ≈ 3.3 M |
| browser-interactive | CDN requests ≈ 41,700 | transfer ≈ 1.7 M |
| full-stack | **Neon compute ≈ 1,700 sessions** | CDN requests ≈ 71,000 |
| **v10r-hybrid** | **Neon compute at 0 sessions** (background floor) | CDN requests ≈ 6,600 · Upstash ≈ 250,000 · transfer ≈ 830,000 |
| independently-scaled, multi-region | CDN requests ≈ 71,000 | transfer ≈ 2 M (their database is always-on: paid by the hour, never suspended) |

v10r's order reproduces #84's observation: the Neon quota is spent by the background floor
before any visitor (≈ 116 CU-h at 1,000 sessions against 100). A full-stack app with no
background writes sleeps at low demand, and wakes to the quota near 1,700 sessions a month
because four queries per session spread over the day keep a 5-minute idle timer from expiring.
The duty cycle caps at always-awake, 0.25 CU × 730 h = 182.5 CU-h: past that point load no
longer matters until the compute scales above its minimum.

## Scaling strategies

Twelve strategies, ordered from the cheapest to reverse: remove work, bound and shed work,
cache, scale up, clone (AKF X), autoscale, queue (load levelling, outbox), split by function
(AKF Y, Strangler Fig), read replicas, partition (AKF Z), distribute across regions (AWS REL13
recovery strategies), orchestrate. Each records its trigger, costs, risks, counterexamples,
alternatives, reverse path and registry patterns. Removing work comes first because every later
strategy multiplies whatever work is left; bounding comes second because v10r's demand is not
under its control (crawlers, agents) and an unbounded path turns traffic into spend.

## Transitions and criteria

Edges between alternatives, each with a way back:

| Transition | Constraint → signal → range (kind) |
|---|---|
| static → interactive | capability: per-reader computation on public inputs (documented, yes/no) |
| interactive → full-stack | safety: a secret or authorization decision; capability: shared mutable data (yes/no) |
| full-stack → v10r-hybrid | economic: same-for-everyone pages rendered per view (modelled); economic: **222–229 random queries/day** spend Neon Free by awake time (modelled, 744 h and 730 h months); safety: crawl spend (observed, ≈ 200,000 invocations/h on 2–5 Dec) |
| v10r-hybrid → independently-scaled | economic: database **awake > 55 % of the month** anyway (modelled; v10r 59 % observed); capability: jobs of **300–800 s** (documented); performance: legitimate request-state demand above budgets, **20–90 renders/s per core** before hosts (measured); economic: host vs serverless crossover (**unknown**: no host price in the list) |
| independently-scaled → multi-region | safety: region recovery objective of minutes (documented, AWS REL13); performance: **60–165 ms** round-trip floor at 6,000–16,500 km (theoretical); capability: residency |
| v10r-hybrid → minimal-static | economic: unused dynamic features with spent quotas (observed); economic: **5,100–9,500 sessions** at the CDN request allowance (modelled, ±30 %) |
| multi-region → independently-scaled | economic: a second region buying an objective nobody needs (modelled) |

No criterion is a user count or a guaranteed provider throughput; a test refuses both. A range
is where a cost step or failure mode begins under stated assumptions.

### Sensitivity

- **Duty cycle**: arrival pattern dominates. The same query count in bursts keeps the compute
  awake far less than evenly spread traffic, which is the model's worst case. Batching or
  deferring background writes (page-view rows, MCP telemetry) lowers v10r's floor without a plan
  change; that is #84's first question.
- **CDN requests**: requests per session is the lever, not traffic (bundling halves the cost
  step, demand doubling only moves it).
- **CPU**: local CPU stands in for a platform vCPU within ±2×; render size (Atlas 459 KB of
  origin transfer) moves cost more than render CPU.
- **USL**: no contention or coherence coefficients have been fitted for v10r (one core was
  measured, not a series), so horizontal-scaling returns are theoretical here.

## Assumptions and gaps

- Every profile but `v10r-hybrid` is hypothetical, hosted on the same CDN and price list as
  v10r so the comparison isolates the design. A component marked `deployed` in another profile
  means v10r runs one of that kind in that role (CDN files, showcase workers), not that the
  profile exists.
- Session shapes for the illustrative profiles are modelled; only v10r's is measured.
- The CED list prices Vercel iad1 (checked 2026-12-05); v10r runs in fra1 (#84 lists both).
- **Read by #86**: each profile also carries its **class work** (`classWork`: one write action,
  one agent tool call, one crawler fetch, whether each needs the database, and the share of
  server work a shared cache could answer), each allowance its **consequence** when spent, and
  four transition criteria a **measure** the scale evaluation computes. The discipline and the
  model that reads them: [Scale-Appropriate Architecture](../../foundation/scale-appropriate-architecture.md).
- **Vocabulary gaps (still open after #86)**: the model has no first-class CDN, load balancer, queue or region
  kind. The profiles use object storage for the CDN, an external service for a managed queue and
  global routing, and extra zones for a second region. Public read-only files raise the
  `boundary.unauthenticated` error by design; each profile accepts it with a reason, and a test
  keeps the acceptance from going stale.
- **Pricing gaps (still open after #86)**: hosts, database compute-hours, cache commands and inter-region
  transfer have no price in the dated list. Adding them belongs in `prices.json` with sources,
  not in a second calculator. Until then the scale comparison's `breakEven` takes the reader's
  own hourly prices, labelled illustrative.
- Unknowns carried from #84 §6 (usage by path, Neon daily trend, who wakes the database, R2,
  Aura and AI usage, database-backed latency, cold starts) still bound every modelled range.

## Sources (read 2026-12-10)

- #84 SAA-01 capacity envelope report (provider pages, plans, measurements and their dates).
- AWS Well-Architected, REL13-BP02 recovery strategies:
  https://docs.aws.amazon.com/wellarchitected/latest/framework/rel_planning_for_recovery_disaster_recovery.html
  and https://docs.aws.amazon.com/whitepapers/latest/disaster-recovery-workloads-on-aws/disaster-recovery-options-in-the-cloud.html
- Google SRE, Handling Overload: https://sre.google/sre-book/handling-overload/ and Addressing
  Cascading Failures: https://sre.google/sre-book/addressing-cascading-failures/
- AKF scale cube: https://en.wikipedia.org/wiki/Scale_cube
- N. J. Gunther, A General Theory of Computational Scalability (USL): https://arxiv.org/abs/0808.1431
- M. Fowler, MonolithFirst: https://martinfowler.com/bliki/MonolithFirst.html and
  StranglerFigApplication: https://martinfowler.com/bliki/StranglerFigApplication.html
- Neon scale to zero and plans: https://neon.com/docs/introduction/scale-to-zero,
  https://neon.com/docs/introduction/plans
- Vercel Pro plan and function limitations: https://vercel.com/docs/plans/pro-plan,
  https://vercel.com/docs/functions/limitations
