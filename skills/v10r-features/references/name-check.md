# Name check

> Generated from `pattern-library/registry.json` by `scripts/agent-skills/build.ts` — do not edit; change the registry and run `bun run skills:build`.

**Kind:** pattern — build it in the target project

**Category:** External Integrations · **Tier:** deep · **Maturity (derived):** demonstrated (health: 1 unverified-showcase) · 0/3 invariants verified, 3 partial · **Risk:** medium — upstream contracts change without notice; EUIPO subscription approval takes days and its Sandbox runs on separate hosts

Checks a proposed name against trademark registries, company registers and domains through a protected public endpoint: the IP limiter runs before any upstream call, then multi-source aggregation, dependency-free name similarity and a descriptive conflict signal that never claims legal availability.

**When to use:** Use when users check a proposed product or company name against several registries at once and need an honest, partial-coverage answer, served from a public endpoint that must not let one caller spend the deployment's source quotas.

**Capabilities:** name similarity · conflict signal · name availability check · public endpoint protection

[Explore its composition, dependencies, evidence and adoption plan](https://www.v10r.dev/ontology/name-check)

**Needs:** required external-api (via multi-source-aggregation) · conditional key-value-store (when breaker state must be shared across instances; or when daily per-source quotas and cached reports are shared across instances; or when more than one instance serves and each cap must hold globally: only the shared store counts a key across instances; the in-process fallback bounds it per instance, so a caller spread over N instances can get up to N × max per window; or when more than one instance serves and the shared tier is wanted; one process runs on the memory tier; or when more than one instance serves the endpoint: only the shared store holds the per-IP cap, the daily source quotas and the cached RDAP bootstrap and reports across instances; without it each instance bounds callers and spends quotas on its own count), relational-db (when paid sources need stored, encrypted API credentials; via multi-source-aggregation)

## Avoid when

- The caller needs an authoritative verdict such as legal clearance — the report only describes what was found and where it could not look

## Alternatives

- **Multi-source aggregation without the public name endpoint (an internal or authenticated caller)** — prefer when the caller is trusted or already rate-limited elsewhere, so the per-IP protection contract does not apply

## Docs

- `docs/blueprint/name-check.md` — The pattern: vocabulary, pipeline, sources, resilience, privacy, what the UI never says ([GitHub](https://github.com/ApeDevil/v10r/blob/main/docs/blueprint/name-check.md) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/docs/blueprint/name-check.md))

## Code

- `src/lib/server/name-check/similarity.ts` — Dependency-free similarity ladder; the best rung names itself as the basis ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/name-check/similarity.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/name-check/similarity.ts))
- `src/lib/server/name-check/signal.ts` — Conflict level from explicit predicates, reasons as codes ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/name-check/signal.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/name-check/signal.ts))
- `src/lib/server/name-check/sources/rdap.ts` — IANA bootstrap + registry override + DNS evidence + honest lookup_unavailable ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/name-check/sources/rdap.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/name-check/sources/rdap.ts))
- `src/lib/name-check/report.ts` — Wire contract with no field that could render as legal availability ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/name-check/report.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/name-check/report.ts))
- `src/routes/api/name-check/+server.ts` — The protected public endpoint: IP limiter before any upstream call, bounded body, deadline child for the fan-out ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/routes/api/name-check/+server.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/routes/api/name-check/+server.ts))

## Evidence

_What each check covers and its current result (generated ledger)._

- unit-test `src/lib/server/name-check/similarity.test.ts` — partially verifies (passed, current) · covers no-legal-verdict (partly) · claims: levenshtein, bigram Dice, token Jaccard and Kölner Phonetik return the textbook values; scoreSimilarity follows the exact/normalized/spelling/phonetic/token/loose ladder with fixed scores, handles legal forms, affixes and multi-word names, drops unrelated names below the floor, and bestSimilarity takes the strongest alias. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/name-check/similarity.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/name-check/similarity.test.ts))
- unit-test `src/lib/server/name-check/signal.test.ts` — partially verifies (passed, current) · covers no-legal-verdict (partly) · claims: conflictSignal grades strong, potential, similar and none from trademark, company, domain and web matches with reason codes, recommends manual review when a trademark source in scope was not searched, and ignores non-trademark gaps. territoryRelevance and categoryRelevance map jurisdictions and Nice classes to same/overlapping/other/possibly/unrelated/unknown. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/name-check/signal.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/name-check/signal.test.ts))
- unit-test `src/lib/server/name-check/check.test.ts` (2 selected test groups) — partially verifies (passed, current) · covers name-never-logged (partly) ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/name-check/check.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/name-check/check.test.ts))
- unit-test `src/routes/api/name-check/server.test.ts` (2 selected test groups) — partially verifies (passed, current) · covers limiter-before-fan-out (partly) · claims: The limiter runs before any source is asked ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/routes/api/name-check/server.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/routes/api/name-check/server.test.ts))

## Proof

- [`/showcases/name-check`](https://www.v10r.dev/showcases/name-check) — The form, the report, the coverage table with a manual link on every row

## Invariants

- `no-legal-verdict` [partially verified] The report never states legal availability, a safety verdict or a risk percentage; a similarity score is always shown with its basis.
- `name-never-logged` [partially verified] The submitted name never reaches a log line or a store; only its sha256 keys the cache, and only successes are cached.
- `limiter-before-fan-out` [partially verified] The public endpoint runs the IP rate limiter before any upstream call and never admits a caller unbounded: the shared key-value store enforces the per-IP cap across instances; without it the limiter counts in process memory with the same caps, a per-instance bound, rather than passing callers through to spend source quotas.

## Emulation notes

- Keep the similarity engine pure and fixture-tested, thresholds in config.ts; derive the level from predicates over evidence, never from a count.
- Put the rate limiter in the route before the fan-out, and keep it bounded when its store is down (a local count, never a pass-through): a check spends every live source's quota, so an unprotected endpoint is a quota-exhaustion lever.

## Relationships

**Builds on (must be available; the target’s own equivalent satisfies it)**

- [Multi-source aggregation](multi-source-aggregation.md) — The check is one adoption of the aggregation mechanism over trademark, register and domain sources.
- [Rate limiting](https://github.com/ApeDevil/v10r/blob/main/docs/pattern-library/rate-limiting.md) — The public endpoint runs the IP limiter before any upstream call; the per-IP cap holds globally through the limiter's shared store, and per instance on its in-process fallback. The target's own limiter satisfies it.

**Applies (principles to review the work against)**

- [Secure by Design](https://github.com/ApeDevil/v10r/blob/main/docs/pattern-library/secure-by-design.md) — Records that add a connection, a secret, an endpoint or stored personal data answer its seven questions in order, and write down an answer that does not hold.

**Assumes (platform conventions in scope)**

- [Multi-client core](https://github.com/ApeDevil/v10r/blob/main/docs/pattern-library/multi-client-core.md) — Server-side records put their logic in a framework-free domain module behind thin adapters (UI, AI tools, REST, jobs).


---

_Machine-readable record: `name-check` in `pattern-library/registry.json`._
