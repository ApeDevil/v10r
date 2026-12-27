# Performance budget and ratchet

> Generated from `pattern-library/registry.json` by `scripts/agent-skills/build.ts` — do not edit; change the registry and run `bun run skills:build`.

**Kind:** pattern — build it in the target project

**Category:** Velocity Measurement · **Tier:** deep · **Maturity (derived):** demonstrated (health: 2 invalid-observation · 2 unverified-showcase) · 0/7 invariants verified · **Risk:** low — measurement and gating only; no runtime behaviour

Two thresholds with different jobs: targets are where we want to be and never fail a build, ceilings sit just above the value measured when they were accepted and move up only by an explicit, reviewed decision. A gate wired to a target gets muted the afternoon it is added.

**When to use:** Use for any deterministic metric worth defending — shared JS, route JS, prerendered document weight, known expensive queries.

**Capabilities:** performance budget · regression gate · ratchet · bundle size

[Explore its composition, dependencies, evidence and adoption plan](https://www.v10r.dev/ontology/performance-budget-ratchet)

## Avoid when

- The metric is not deterministic run to run, like cold-start time or field latency — report it, don't gate it
- No production build runs before shipping, so there is no lab measurement the gate can trust

## Alternatives

- **a target scored on a dashboard that never fails the build** — prefer when the metric is noisy or field-measured and only needs to stay visible

## Docs

- `docs/blueprint/velocity/measurement.md#performance-budget-and-ratchet` — Targets vs ratchets, and the field/lab/dev split ([GitHub](https://github.com/ApeDevil/v10r/blob/main/docs/blueprint/velocity/measurement.md) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/docs/blueprint/velocity/measurement.md))
- `docs/stack/quality/performance.md` — The measurement contexts in full ([GitHub](https://github.com/ApeDevil/v10r/blob/main/docs/stack/quality/performance.md) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/docs/stack/quality/performance.md))

## Code

- `src/lib/server/perf/budgets.json` — The single source of truth for both kinds of threshold ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/perf/budgets.json) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/perf/budgets.json))
- `src/lib/server/perf/budgets.ts` — Scoring, and why lab and field budgets cannot be shared ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/perf/budgets.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/perf/budgets.ts))
- `scripts/perf/snapshot.ts` — routeNodes(): each route's layout chain from the generated client app ([GitHub](https://github.com/ApeDevil/v10r/blob/main/scripts/perf/snapshot.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/scripts/perf/snapshot.ts))
- `scripts/perf/held-results/` — The guards that hold each accepted improvement; removing or skipping one fails the tests ([GitHub](https://github.com/ApeDevil/v10r/tree/main/scripts/perf/held-results) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/tree/main/scripts/perf/held-results))

## Evidence

_What each check covers and its current result (generated ledger)._

- unit-test `src/lib/server/perf/snapshot.gate.test.ts` — invalid observation · covers targets-distinct-from-gates, dev-lab-field-separate (partly), non-production-refused (partly), one-measuring-tool · claims: Every metric with a ceiling in budgets.json is at or below that ceiling in the committed snapshot.json. Every ceiling names a numeric metric the snapshot emits, and the snapshot carries an ISO timestamp and a git SHA. An unparseable generatedAt is treated as infinitely stale. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/perf/snapshot.gate.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/perf/snapshot.gate.test.ts))
- unit-test `src/lib/server/perf/budgets.test.ts` — invalid observation · covers dev-lab-field-separate (partly), one-measuring-tool (partly) · claims: scoreBudget passes at or below warn, warns up to and including fail, fails above, and throws on an unknown key. Every Web Vitals field metric maps to a field-kind budget, unknown metrics map to null, and hasEnoughSamples gates at MIN_SAMPLES_FOR_P75. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/perf/budgets.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/perf/budgets.test.ts))
- unit-test `scripts/perf/held-results/held-results.test.ts` (3 selected test groups) — supports claims only (passed, current; covers no invariant) · claims: Every recorded result names a guard that exists and runs, and the counts of this tree stay under their limits. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/scripts/perf/held-results/held-results.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/scripts/perf/held-results/held-results.test.ts))

## Proof

- [`/showcases/observability/budgets`](https://www.v10r.dev/showcases/observability/budgets)
- [`/showcases/observability/honesty`](https://www.v10r.dev/showcases/observability/honesty)

## Invariants

- `targets-distinct-from-gates` [not verified] Targets and regression gates stay distinct — a target may be red today, and saying so is the point.
- `ratchets-move-down` [not verified] Ratchets move down, not up, except through explicit architectural review. Lowering a ceiling is how an improvement gets banked.
- `dev-lab-field-separate` [not verified] Development measurements are never mixed with lab or production ones.
- `only-deterministic-ratcheted` [not verified] A metric is only ratcheted when it is deterministic enough to be reproducible — which is why cold-start time is reported and not gated.
- `non-production-refused` [not verified] A lab snapshot from a non-production build is refused rather than scored.
- `route-scores-full-chain` [not verified] A per-route budget scores what a visitor downloads: the shared baseline, every layout on the route's chain, and the page — never the page node alone.
- `one-measuring-tool` [not verified] A ceiling is compared only with a measurement from the tool version it was accepted with; another version is refused, not tolerated.

## Emulation notes

- Place a ceiling between ordinary work and the smallest library it must catch, a few percent over the measurement. Set exactly at the measured value, one ordinary feature trips the gate — and a gate that fails on ordinary work is a gate that gets muted. The headroom absorbs a feature and deliberately not a heavy dependency.
- Keep the thresholds in ONE file that both the application and the shell probes read. Two copies drift, and the copy that drifts is always the one the gate uses.
- Field and lab budgets for the same metric name are different numbers. Scoring a real-user p75 against a warm-preview budget reports a failure on every healthy deployment.
- Derive the chain from the build, not from file paths: v10r parses the route dictionary in the generated client app.js. Scoring page nodes only had under-reported the median route by 81 KB gz, because the public shell layout alone was ~160 KB.
- Growth inside the headroom passes in silence. Where a slow creep matters, commit the measured value too and fail when it changes unrecorded. Keep one entry per raise (old, new, reason); one long comment string becomes unreadable.
- Record the compressor's version beside the ceilings. An older Bun gzipped the same build 16 KB smaller, which hid a planted 7.8 KB regression. The gap is no fixed factor, so a tolerance does not help: after a tool update measure again and move version and ceilings together.

## Relationships

**Assumes (platform conventions in scope)**

- [Multi-client core](https://github.com/ApeDevil/v10r/blob/main/docs/pattern-library/multi-client-core.md) — Server-side records put their logic in a framework-free domain module behind thin adapters (UI, AI tools, REST, jobs).

**Built on by**

- [Query budget and N+1 proof](query-budget.md)
- [Heavy dependency quarantine](heavy-dependency-quarantine.md)
- [Side-effect-free component tree](side-effect-free-components.md)
- [Performance scenario harness](scenario-harness.md)

**Referenced by**

- [Data Movement Efficiency](https://github.com/ApeDevil/v10r/blob/main/docs/pattern-library/data-movement-efficiency.md)
- [Software Assurance](https://github.com/ApeDevil/v10r/blob/main/docs/pattern-library/software-assurance.md)
- [AI eval regression suite](https://github.com/ApeDevil/v10r/blob/main/docs/pattern-library/ai-eval-regression-suite.md)
- [Cost-Efficient Design](https://github.com/ApeDevil/v10r/blob/main/docs/pattern-library/cost-efficient-design.md)
- [Resource-consumption contract](https://github.com/ApeDevil/v10r/blob/main/docs/pattern-library/resource-consumption-contract.md)


---

_Machine-readable record: `performance-budget-ratchet` in `pattern-library/registry.json`._
