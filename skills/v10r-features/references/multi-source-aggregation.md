# Multi-source aggregation

> Generated from `pattern-library/registry.json` by `scripts/agent-skills/build.ts` — do not edit; change the registry and run `bun run skills:build`.

**Kind:** pattern — build it in the target project

**Category:** External Integrations · **Tier:** deep · **Maturity (derived):** demonstrated (health: 1 unverified-showcase) · 0/4 invariants verified, 4 partial · **Risk:** medium — upstream contracts change without notice; a source without a usable API still needs its manual row

One honest report from several unreliable upstreams: concurrent per-source deadlines, a breaker, bulkhead and daily quota per source, and a coverage row per source instead of an all-or-nothing failure.

**When to use:** Use when a feature aggregates third-party APIs of uneven reliability and the user needs an honest partial answer — what was found, and where the search could not look — rather than an all-or-nothing one.

**Capabilities:** multi-source aggregation · per-source coverage · external api resilience · daily quota · manual fallback links

[Explore its composition, dependencies, evidence and adoption plan](https://www.v10r.dev/ontology/multi-source-aggregation)

**Needs:** required external-api · conditional key-value-store (when breaker state must be shared across instances; or when daily per-source quotas and cached reports are shared across instances; or when more than one instance serves and the shared tier is wanted; one process runs on the memory tier), relational-db (when paid sources need stored, encrypted API credentials)

## Avoid when

- One reliable upstream answers the question — per-source breakers, quotas, bulkheads and coverage rows have nothing to aggregate

## Alternatives

- **Manual links to each authoritative search (the manual-only NameSource)** — prefer when no upstream has a usable API, or its contract or terms forbid scripted access
- **Call the single upstream directly with plain error handling** — prefer when one reliable source covers the whole question and a failure can simply be an error response

## Docs

- `docs/blueprint/name-check.md#pattern-boundaries` — The reusable aggregation mechanism and what the name-check feature adds on top ([GitHub](https://github.com/ApeDevil/v10r/blob/main/docs/blueprint/name-check.md) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/docs/blueprint/name-check.md))
- `docs/blueprint/name-check.md` — The pattern: vocabulary, pipeline, sources, resilience, privacy, what the UI never says ([GitHub](https://github.com/ApeDevil/v10r/blob/main/docs/blueprint/name-check.md) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/docs/blueprint/name-check.md))

## Code

- `src/lib/server/name-check/check.ts` — The fan-out: cache → breaker → bulkhead → deadline → quota per source; every error class mapped to one coverage status ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/name-check/check.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/name-check/check.ts))
- `src/lib/server/name-check/name-source.ts` — The NameSource contract: territories and manualUrl before search ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/name-check/name-source.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/name-check/name-source.ts))
- `src/lib/server/name-check/connections.ts` — Saved source connections → the credentials closure; configured decided once, secrets never on a field ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/name-check/connections.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/name-check/connections.ts))
- `src/lib/server/name-check/quota.ts` — The daily quota per source ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/name-check/quota.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/name-check/quota.ts))
- `src/lib/server/name-check/errors.ts` — The error classes behind the coverage statuses ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/name-check/errors.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/name-check/errors.ts))

## Evidence

_What each check covers and its current result (generated ledger)._

- unit-test `src/lib/server/name-check/check.test.ts` — partially verifies (passed, current) · covers failure-to-coverage-row (partly), manual-link-always (partly), quota-breaker-deadline (partly) · claims: checkName runs every source in scope (manual ones as manual_only), maps thrown errors, quota_exhausted, rate_limited and unconfigured sources to their coverage statuses, times a never-settling source out within the deadline, and consults only sources covering the territory. An identical second check is served from cache keeping the upstream retrievedAt, a failure is not cached, and cache keys separate spellings, territories and EUIPO sandbox vs production only where the search reads them. A failing source's error log names the source but not the submitted name. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/name-check/check.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/name-check/check.test.ts))
- unit-test `src/lib/server/name-check/connections.test.ts` — partially verifies (passed, current) · covers sealed-admin-credentials (partly) · claims: resolveNameSourceConnections opens AES-GCM-sealed secrets only into the credentials closure and only for enabled, configured vendors, marks secrets the key ring cannot open as undecryptable and the set as degraded, and needs a client id before EUIPO counts as configured. publicNameSourceConnection carries no secret, ciphertext or closure. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/name-check/connections.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/name-check/connections.test.ts))
- unit-test `src/routes/api/name-check/server.test.ts` (1 selected test group) — partially verifies (passed, current) · covers failure-to-coverage-row (partly) · claims: A failed source never changes the HTTP status ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/routes/api/name-check/server.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/routes/api/name-check/server.test.ts))

## Proof

- [`/showcases/name-check`](https://www.v10r.dev/showcases/name-check) — The form, the report, the coverage table with a manual link on every row

## Invariants

- `failure-to-coverage-row` [partially verified] A source failure changes its coverage row, never the HTTP status of the check.
- `manual-link-always` [partially verified] Every source shows its authoritative manual link, searched or not.
- `sealed-admin-credentials` [partially verified] Vendor credentials are administrator-managed source connections sealed under ENCRYPTION_KEY, never environment variables; the only shape that reaches a client is the projection without the envelope.
- `quota-breaker-deadline` [partially verified] Each live source has a daily quota, a breaker and a deadline child of the request's budget.

## Emulation notes

- Declare each upstream as a NameSource — territories and manualUrl first, search second. A registry you cannot query still earns a coverage row.
- Map every thrown error class to exactly one coverage status in one function; new failure modes choose their status there.
- Keep vendor credentials as administrator-managed source connections sealed under the deployment key, opened once per operation into a closure that hands the sources a credentials object; nothing is read from .env and the public check never fails because its settings table could not be read.
- Fire an onSourceSettled callback per source so a streaming route can be added without touching the orchestration.

## Relationships

**Builds on (must be available; the target’s own equivalent satisfies it)**

- [Resilience policy](https://github.com/ApeDevil/v10r/blob/main/docs/pattern-library/resilience-policy.md) — Each source gets its own breaker, bulkhead and quota; any resilience policy the target runs satisfies it.
- [Deadline propagation](https://github.com/ApeDevil/v10r/blob/main/docs/pattern-library/deadline-propagation.md) — Every source call takes the remaining request budget.
- [Hierarchical cache](https://github.com/ApeDevil/v10r/blob/main/docs/pattern-library/hierarchical-cache.md) — Successful source results are cached per source.

**Applies (principles to review the work against)**

- [Secure by Design](https://github.com/ApeDevil/v10r/blob/main/docs/pattern-library/secure-by-design.md) — Records that add a connection, a secret, an endpoint or stored personal data answer its seven questions in order, and write down an answer that does not hold.

**Assumes (platform conventions in scope)**

- [Multi-client core](https://github.com/ApeDevil/v10r/blob/main/docs/pattern-library/multi-client-core.md) — Server-side records put their logic in a framework-free domain module behind thin adapters (UI, AI tools, REST, jobs).

**Built on by**

- [Name check](name-check.md)


---

_Machine-readable record: `multi-source-aggregation` in `pattern-library/registry.json`._
