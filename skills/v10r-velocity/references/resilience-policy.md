# Resilience policy

> Generated from `pattern-library/registry.json` by `scripts/agent-skills/build.ts` — do not edit; change the registry and run `bun run skills:build`.

**Kind:** pattern — build it in the target project

**Category:** Runtime Velocity · **Tier:** deep · **Maturity (derived):** demonstrated (health: 1 unverified-showcase) · 1/6 invariants verified, 5 partial · **Risk:** medium — fail-open and fail-closed are both wrong somewhere

Four separate decisions about an unhealthy dependency — should we call it, how much of the pool may it hold, is this work worth doing under pressure, and is this failure worth repeating — kept apart because none of them substitutes for another.

**When to use:** Use around any dependency that can fail, throttle or slow down: AI providers, Redis, the database, external APIs, object storage.

**Capabilities:** circuit breaker · bulkhead · load shedding · bounded retry · timeout policy · fail-open · fail-closed · graceful degradation

[Explore its composition, dependencies, evidence and adoption plan](https://www.v10r.dev/ontology/resilience-policy)

**Needs:** conditional key-value-store (when breaker state must be shared across instances)

## Avoid when

- No dependency actually throttles or stalls — breakers, bulkheads and shedding are listed for AI-heavy apps, not CRUD or static sites
- You want one resilientCall() wrapper for every call site — its defaults are wrong for most of them
- You plan to retry non-idempotent work — a timed-out first attempt may already have succeeded unseen

## Alternatives

- **a bounded wait from a propagated deadline with a per-leaf fallback** — prefer when the dependency is only occasionally slow and never needs to be stopped from being called
- **an in-process breaker with no shared state** — prefer when the app runs as one long-lived process rather than many serverless instances
- **serve the last good cached value (stale-if-error)** — prefer when the dependency backs a read whose stale result is acceptable during an outage

## Docs

- `docs/blueprint/velocity/runtime.md#resilience-policy` — Which mechanism answers which question, and why they are separate ([GitHub](https://github.com/ApeDevil/v10r/blob/main/docs/blueprint/velocity/runtime.md) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/docs/blueprint/velocity/runtime.md))

## Code

- `src/lib/server/resilience/breaker.ts` — Shared open-state in Redis with an in-process mirror; no half-open, and why ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/resilience/breaker.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/resilience/breaker.ts))
- `src/lib/server/resilience/bulkhead.ts` — In-process concurrency compartment that refuses rather than queues without bound ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/resilience/bulkhead.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/resilience/bulkhead.ts))
- `src/lib/server/resilience/retry.ts` — Backoff with full jitter, drawn from the request's budget ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/resilience/retry.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/resilience/retry.ts))
- `src/lib/server/resilience/errors.ts` — ResilienceError: the refusal, apart from a failure ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/resilience/errors.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/resilience/errors.ts))
- `src/lib/server/resilience/shedding.ts` — Priority admission under pressure ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/resilience/shedding.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/resilience/shedding.ts))

## Evidence

_What each check covers and its current result (generated ledger; proven = every declared invariant is verified by applicable, current evidence; not mathematical proof and not a claim of universal correctness)._

- unit-test `src/lib/server/resilience/breaker.test.ts` — partially verifies (passed, current) · covers mechanisms-observable (partly) · claims: trip opens a breaker immediately, per subject and per breaker name, and it closes when the open window lapses with no half-open state. recordFailure opens at the threshold, forgets failures older than the window, a success resets the count but does not close an open breaker, and reset clears both. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/resilience/breaker.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/resilience/breaker.test.ts))
- unit-test `src/lib/server/resilience/retry.test.ts` — partially verifies (passed, current) · covers no-retry-storms (partly), refusal-not-failure (partly), retry-idempotent-only (partly) · claims: retryWithin returns the first success, retries up to the configured attempts, rethrows the last failure and passes the attempt index. Backoff caps double per attempt up to maxDelayMs, and attemptMaxMs bounds each attempt. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/resilience/retry.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/resilience/retry.test.ts))
- unit-test `src/lib/server/resilience/exhaustion.test.ts` (4 selected test groups) — partially verifies (passed, current) · covers bulkhead-isolates-failure (partly), refusal-not-failure (partly) ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/resilience/exhaustion.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/resilience/exhaustion.test.ts))
- db-test `src/lib/server/auth/authorization-boundary.pglite.test.ts` (2 selected test groups) — partially verifies (passed, current) · covers fallback-drops-privileges (partly) ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/auth/authorization-boundary.pglite.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/auth/authorization-boundary.pglite.test.ts))
- unit-test `src/lib/server/resilience/breaker.shared.test.ts` — partially verifies (passed, current) · covers mechanisms-observable (partly) · claims: Instances on one simulated Redis share the open state, the failure count and a reset. A breaker stays open on the instance that tripped it when Redis refuses the write but still answers reads, and a count that lost its expiry gets one with the next failure. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/resilience/breaker.shared.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/resilience/breaker.shared.test.ts))
- unit-test `src/lib/server/resilience/bulkhead.test.ts` — verifies (passed, current) · covers bulkhead-isolates-failure, refusal-not-failure (partly) · claims: Concurrency and queue stay at their limits, a freed slot goes to the waiter, and a refusal maps to 503. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/resilience/bulkhead.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/resilience/bulkhead.test.ts))
- unit-test `src/lib/server/resilience/shedding.test.ts` — partially verifies (passed, current) · covers mechanisms-observable (partly) · claims: Background work is shed before deferred, and critical work is never shed for load. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/resilience/shedding.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/resilience/shedding.test.ts))

## Proof

- [`/showcases/velocity/runtime`](https://www.v10r.dev/showcases/velocity/runtime)

## Invariants

- `no-retry-storms` [partially verified] Retry storms are impossible: retries draw down the same deadline as the attempt they replace, and every backoff carries full jitter so clients that failed together do not return together.
- `bulkhead-isolates-failure` [verified] Failure of one optional capability does not block unrelated capabilities — that is the bulkhead's only job, and it is why one shared pool is not one.
- `mechanisms-observable` [partially verified] Resilience mechanisms are observable: every refusal names its kind, every shed decision returns its reason, and a breaker logs the count and window that opened it.
- `fallback-drops-privileges` [partially verified] Fallback behaviour preserves domain safety. A fallback that widens a permission is not a fallback; degradation may only ever drop privileges.
- `refusal-not-failure` [partially verified] A refusal is distinct from a failure. `ResilienceError` means the work never ran, so the caller knows a retry is pointless and a fallback is the only useful response.
- `retry-idempotent-only` [partially verified] Only idempotent work is retried. The library cannot check this; the call site can, which is why the judgement lives there.

## Emulation notes

- Keep the four mechanisms as four modules. Every attempt to merge them produces a 'resilient call' wrapper whose defaults are wrong for most call sites and whose behaviour nobody can predict at the one that matters.
- Breaker state belongs in shared storage on serverless — an in-process breaker lets every cold instance independently rediscover the outage, which is the hammering it exists to prevent. Mirror it in memory, write the mirror FIRST, and let an opening the store never accepted outrank its "closed": a store over quota can refuse writes and still answer reads.
- Skip the half-open state. The first caller after the window is the probe; a true half-open needs a second lock to admit exactly one request, and a handful of duplicate probes is cheaper than that coordination.
- A bulkhead bounds one instance and no amount of local bookkeeping changes that. Say so where it is defined — the fleet-wide bound is the platform's concurrency setting and the dependency's connection limit.
- Size the queue as a burst absorber, not a backlog. An unbounded queue is latency the caller cannot see and a slower way to exhaust memory.
- Shed by priority against pressure that rises BEFORE capacity is reached. Dropping optional work at half load is how the pool avoids being full for the work that is not optional; critical work is never shed for load alone.
- Fail-open and fail-closed are both wrong somewhere, so make each call site declare which — `http/rate-limit.ts` splits 'slow' from 'down' for exactly this reason.
- Count towards the breaker only failures of the dependency itself. A 4xx caused by the request, a caller's abort or a timeout after a leftover sliver of budget would open it for every other caller.
- Put the deadline around the pool and pass its signal on; a caller that gave up is not a failure of the dependency. One success clears the breaker's count, so a dependency that fails every second call never opens it.

## Relationships

**Assumes (platform conventions in scope)**

- [Multi-client core](https://github.com/ApeDevil/v10r/blob/main/docs/pattern-library/multi-client-core.md) — Server-side records put their logic in a framework-free domain module behind thin adapters (UI, AI tools, REST, jobs); they assume this layering instead of rebuilding it.

**Part of**

- [External service runtime](https://github.com/ApeDevil/v10r/blob/main/docs/pattern-library/external-service-runtime.md) (required)

**Built on by**

- [Provider registry & routing](https://github.com/ApeDevil/v10r/blob/main/docs/pattern-library/provider-routing.md)
- [Multi-source aggregation](https://github.com/ApeDevil/v10r/blob/main/docs/pattern-library/multi-source-aggregation.md)

**Referenced by**

- [Bounded work coalescing](bounded-work-coalescing.md)
- [Resource-Adaptive Architecture](https://github.com/ApeDevil/v10r/blob/main/docs/pattern-library/resource-adaptive-architecture.md)
- [Scale-Appropriate Architecture](https://github.com/ApeDevil/v10r/blob/main/docs/pattern-library/scale-appropriate-architecture.md)
- [Deadline propagation](deadline-propagation.md)
- [Performance scenario harness](scenario-harness.md)
- [Cost-Efficient Design](https://github.com/ApeDevil/v10r/blob/main/docs/pattern-library/cost-efficient-design.md)


---

_Machine-readable record: `resilience-policy` in `pattern-library/registry.json`._
