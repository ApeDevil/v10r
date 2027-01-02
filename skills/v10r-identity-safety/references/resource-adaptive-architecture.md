# Resource-Adaptive Architecture

> Generated from `pattern-library/registry.json` by `scripts/agent-skills/build.ts` — do not edit; change the registry and run `bun run skills:build`.

**Kind:** principle — apply it to the work; it builds nothing and is never a step to build first

**Category:** Anti-Abuse · **Tier:** deep · **Maturity (derived):** demonstrated · 0/5 invariants verified, 5 partial · **Risk:** medium — thresholds decide when visitors without an account lose live optional work; changing them, or giving accounts more, is an owner decision

Cost-Efficient Design read for how service changes as resources run short. Every operation declares its criticality; every scarce resource is bounded in layers from the request to the provider, each saying where it counts; the system reads how close it is to a hard cap, with hysteresis and backoff, and only optional work is served prepared as that pressure rises. Reading never degrades, and a bound called shared refuses rather than counting per instance when its state cannot be read.

**When to use:** Read before adding an operation that spends a free-tier quota, model tokens or a shared pool, before choosing what happens when a dependency is out, and before calling any bound global.

**Capabilities:** criticality per operation · budgets in layers · pressure with hysteresis · prepared answers under pressure · shared bounds refuse when unreadable

[Explore its composition, dependencies, evidence and adoption plan](https://www.v10r.dev/ontology/resource-adaptive-architecture)

## Avoid when

- Nothing the operation spends is scarce or shared: a file or a fixed per-request bound is enough, and a pressure reading would only add a read
- The operation is essential: it keeps its hard caps and never reads pressure, so there is nothing to adapt

## Alternatives

- **Fixed hard caps only** — prefer when one cap is enough and nobody minds the sudden stop when it is reached
- **Retries, timeouts and circuit breaking** — prefer when the question is one call's failure, not how much of a shared allowance is left

## Docs

- `docs/foundation/cost-efficient-design.md#resource-adaptive-operation` — Criticality, budgets in layers, dependencies out, the claims and their status, the billed units ([GitHub](https://github.com/ApeDevil/v10r/blob/main/docs/foundation/cost-efficient-design.md) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/docs/foundation/cost-efficient-design.md))
- `docs/blueprint/abuse/resource-entitlement.md#resource-pressure-and-criticality` — The pressure levels, thresholds and service modes as the allocation applies them ([GitHub](https://github.com/ApeDevil/v10r/blob/main/docs/blueprint/abuse/resource-entitlement.md) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/docs/blueprint/abuse/resource-entitlement.md))

## Code

- `src/lib/server/entitlement/resource-pressure.ts` — createPressureSensor, OPERATION_CRITICALITY and serviceModeFor: levels with hysteresis, one read per window, unknown held with jittered backoff ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/entitlement/resource-pressure.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/entitlement/resource-pressure.ts))
- `src/lib/server/http/shared-in-flight-limit.ts` — createSharedInFlightLimit: weighted leases in one shared set, refused when the set cannot be read ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/http/shared-in-flight-limit.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/http/shared-in-flight-limit.ts))
- `src/lib/server/analytics/list-buffer.ts` — createListBuffer: a bounded drain and backlog that hold through a suspended dependency ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/analytics/list-buffer.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/analytics/list-buffer.ts))

## Evidence

_What each check covers and its current result (generated ledger)._

- unit-test `src/lib/server/entitlement/resource-pressure.test.ts` (4 selected test groups) — partially verifies (passed, current) · covers essential-never-reads-pressure (partly), unknown-is-not-normal (partly), levels-hold-and-back-off (partly), optional-prepared-not-dropped (partly) · claims: Pressure levels hold with hysteresis and back off when unreadable; only optional work is prepared, for visitors from constrained and for everyone from critical or unknown; protected domains never read the policy. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/entitlement/resource-pressure.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/entitlement/resource-pressure.test.ts))
- unit-test `src/lib/server/showcases/cycle/ai-handlers.test.ts` (1 selected test group) — partially verifies (passed, current) · covers optional-prepared-not-dropped (partly) · claims: Under pressure the model showcase answers prepared: it spends nothing metered, stores nothing and says why. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/showcases/cycle/ai-handlers.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/showcases/cycle/ai-handlers.test.ts))
- unit-test `src/lib/server/http/shared-in-flight-limit.test.ts` (1 selected test group) — partially verifies (passed, current) · covers unknown-is-not-normal (partly) · claims: The in-flight limit admits no more than its capacity across instances and refuses, never counting locally, when its shared state fails. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/http/shared-in-flight-limit.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/http/shared-in-flight-limit.test.ts))
- unit-test `src/lib/server/analytics/list-buffer.test.ts` (1 selected test group) — partially verifies (passed, current) · covers background-bounded-when-dependency-out (partly) · claims: The analytics list buffers drain in bounded batches and time, cap their backlog and count what they drop, and hold through a suspended Redis. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/analytics/list-buffer.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/analytics/list-buffer.test.ts))

## Invariants

- `essential-never-reads-pressure` [partially verified] Essential work (public reading, rendering, a reader's personal pages) is served live at every pressure level to every caller class, and auth, security, abuse, privacy and audit never read the pressure policy.
- `unknown-is-not-normal` [partially verified] A pressure that cannot be read is unknown and treated like critical for optional work, never like normal; a shared bound whose state cannot be read refuses rather than counting per instance.
- `levels-hold-and-back-off` [partially verified] Pressure levels are entered and left at different shares, a reading is reused for its validity window and shared by concurrent callers, and an unreadable count is retried after a growing, jittered hold.
- `optional-prepared-not-dropped` [partially verified] Only optional work changes under pressure: it is answered prepared, spending no metered unit and saying why, while required work keeps running inside its hard caps.
- `background-bounded-when-dependency-out` [partially verified] Work that drains into a suspended dependency is bounded in commands per batch, in time and in backlog; what it drops is counted, never silent.

## Emulation notes

- Start from the allocation: give every operation one criticality before any threshold, and test that essential work never reads the pressure; the cheapest degradation is the one reading never meets.
- Read pressure on demand from the count the hard cap already keeps, once per instance per window, shared by concurrent callers; no scheduler and no new store.
- Use different enter and leave shares and a jittered, doubling hold when the count cannot be read: a level that flaps or a read that retries in lockstep costs more than it saves.
- Serve optional work prepared, from what the build or a fixture made, and say so in the answer; a silent fallback is indistinguishable from a broken feature.
- Name a bound shared only if it counts in shared state; when that state is unreadable, refuse. A per-instance fallback is N bounds, and the table must say so.
- Keep the provider's spend cap and pause as the final layer; application pressure only withholds work before it.

## Relationships

**References (context only, never a step)**

- [Cost-Efficient Design](https://github.com/ApeDevil/v10r/blob/main/docs/pattern-library/cost-efficient-design.md) — The method it applies to scarcity over time: the seven questions decide the bounds, this decides what changes as they are approached.
- [Resource Entitlement](resource-entitlement.md) — Who may spend: the caller's class is one input of the service mode, and an account keeps optional work longer than a visitor.
- [Scale-Appropriate Architecture](https://github.com/ApeDevil/v10r/blob/main/docs/pattern-library/scale-appropriate-architecture.md) — The binding limits of the scale model are the allowances whose share is read as pressure.
- [Software Assurance](https://github.com/ApeDevil/v10r/blob/main/docs/pattern-library/software-assurance.md) — Criticality decides how strongly a claim is held: essential guarantees are tested and never degrade, optional ones may.
- [AI daily token budget](https://github.com/ApeDevil/v10r/blob/main/docs/pattern-library/ai-token-budget.md) — The hard caps the pressure reads and never replaces: optional work is refused while the shared budget is unreadable.
- [Rate limiting](rate-limiting.md) — The inner layers: per address and per class, falling back to one count per instance only where that is declared.
- [Resilience policy](https://github.com/ApeDevil/v10r/blob/main/docs/pattern-library/resilience-policy.md) — One call's retries and deadlines; the pressure read backs off with jitter instead of retrying.
- [Static delivery](https://github.com/ApeDevil/v10r/blob/main/docs/pattern-library/static-delivery.md) — What never degrades: a page the same for everyone is a file and spends no scarce resource.
- [Intent-Driven Execution](https://github.com/ApeDevil/v10r/blob/main/docs/pattern-library/intent-driven-execution.md) — The other half of program #195: work that waits for intent spends nothing until it is needed, this bounds it once it runs.

**Applies (principles to review the work against)**

- [Secure by Design](https://github.com/ApeDevil/v10r/blob/main/docs/pattern-library/secure-by-design.md) — Records that add a connection, a secret, an endpoint or stored personal data answer its seven questions in order, and write down an answer that does not hold.

**Assumes (platform conventions in scope)**

- [Multi-client core](https://github.com/ApeDevil/v10r/blob/main/docs/pattern-library/multi-client-core.md) — Server-side records put their logic in a framework-free domain module behind thin adapters (UI, AI tools, REST, jobs).

**Referenced by**

- [Intent-Driven Execution](https://github.com/ApeDevil/v10r/blob/main/docs/pattern-library/intent-driven-execution.md)
- [Cost-Efficient Design](https://github.com/ApeDevil/v10r/blob/main/docs/pattern-library/cost-efficient-design.md)


---

_Machine-readable record: `resource-adaptive-architecture` in `pattern-library/registry.json`._
