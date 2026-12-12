# Data Meaning Efficiency

> Generated from `pattern-library/registry.json` by `scripts/agent-skills/build.ts` — do not edit; change the registry and run `bun run skills:build`.

**Kind:** principle — apply it to the work; it builds nothing and is never a step to build first

**Category:** Analytics · **Tier:** deep · **Maturity (derived):** demonstrated · 0/4 invariants verified, 4 partial · **Risk:** low — a reading of what is kept; the lanes it references carry the collection code

Cost-Efficient Design read for what a kept datum is for. A count that serves a decision is kept as an aggregate without an identifier; a row exists only for a purpose that needs one. Every measure states its unit, population, window, coverage and freshness; measures of different populations are never added or divided; what was not collected, not imported or not yet flushed is shown as unknown, never as zero. Fewer writes and fewer identifiers, and numbers that can be read.

**When to use:** Read before adding a metric, a counter, a log or analytics lane, or a dashboard figure, and before comparing two counts from different systems.

**Capabilities:** aggregate before row · declared measure · like-with-like comparison · unknown is not zero

[Explore its composition, dependencies, evidence and adoption plan](https://www.v10r.dev/ontology/data-meaning-efficiency)

## Avoid when

- The record is required for security, audit or a legal obligation: it keeps its own purpose and retention
- A decision genuinely needs individual sequences (a consented journey): keep rows for that cohort only

## Alternatives

- **Event rows for every request** — prefer when every row serves a consented, analysed session and its volume is bounded
- **The provider's analytics** — prefer when the question is the provider's cohort, compared by hand, like with like

## Docs

- `docs/blueprint/analytics/measure-comparison.md` — The rules every measure on the admin comparison obeys, and the by-hand Vercel procedure ([GitHub](https://github.com/ApeDevil/v10r/blob/main/docs/blueprint/analytics/measure-comparison.md) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/docs/blueprint/analytics/measure-comparison.md))
- `docs/foundation/cost-efficient-design.md#resource-entitlement-and-data-meaning` — The lens beside resource entitlement, the before and after of program #163 and its trade-offs ([GitHub](https://github.com/ApeDevil/v10r/blob/main/docs/foundation/cost-efficient-design.md) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/docs/foundation/cost-efficient-design.md))

## Code

- `src/lib/server/analytics/measure-comparison.ts` — Six kinds of measure never added across; shares only of a part over its whole; unknown and stale stated ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/analytics/measure-comparison.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/analytics/measure-comparison.ts))
- `src/lib/server/analytics/page-request-buffer.ts` — Rendered requests below consent folded into day × route × country counters, written in batches ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/analytics/page-request-buffer.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/analytics/page-request-buffer.ts))

## Evidence

_What each check covers and its current result (generated ledger; proven = every declared invariant is verified by applicable, current evidence; not mathematical proof and not a claim of universal correctness)._

- unit-test `src/lib/server/analytics/measure-comparison.test.ts` (3 selected test groups) — partially verifies (passed, current) · covers declared-measure (partly), like-with-like (partly), unknown-not-zero (partly) · claims: The comparison keeps six kinds apart in one UTC window, gives no share over a zero denominator or across populations, and reports missing or unflushed data as unknown instead of zero. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/analytics/measure-comparison.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/analytics/measure-comparison.test.ts))
- db-test `src/lib/server/analytics/page-request-buffer.pglite.test.ts` (2 selected test groups) — partially verifies (passed, current) · covers aggregate-first (partly) · claims: Rendered requests fold into day, route and country counters with no identifier, written once per interval and summed on flush; bot readers sum hits instead of counting rows. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/analytics/page-request-buffer.pglite.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/analytics/page-request-buffer.pglite.test.ts))

## Invariants

- `aggregate-first` [partially verified] Where a decision needs a count, the count is kept as an aggregate without an identifier; a per-request row with an identifier exists only for a purpose that needs it, such as a consented session or security.
- `declared-measure` [partially verified] Every measure shown states its unit, its population, its window, what it cannot see and how fresh it is.
- `like-with-like` [partially verified] A share or comparison is formed only of a part over its whole in the same unit and population, never over a zero denominator; counts of different populations are shown side by side, never added or divided.
- `unknown-not-zero` [partially verified] Data not collected, not imported or not yet flushed is shown as such, never as zero, and a total over the known parts is a lower bound.

## Emulation notes

- Ask what decision each count serves before storing it. Here an unconfirmed render below consent cost two statements and a visitor hash; as a counter it costs nothing on the request path, at least 5,700 statements a day fewer at the measured Atlas rate.
- State what the counter loses, by design and by failure: unconfirmed visitors and per-request times are gone; an instance that ends loses up to 30 s of counts; a store over quota drops counts, never the page.
- Give every measure its unit, population, window, coverage and freshness, and refuse a share whose parts are of different populations. 396 confirmed pageviews, about 100k unconfirmed and 213 provider pageviews were read against each other here before.
- Show unknown and stale as words, not zeros. A buffered lane with nothing in the database is unknown until its first flush.
- Do not collect more to explain a discrepancy; compare like with like first (cohort, dates and time zone, environment, routes, visitor identity, operator traffic, blocking).

## Relationships

**Specializes (its invariants hold here; it is never built twice)**

- [Cost-Efficient Design](https://github.com/ApeDevil/v10r/blob/main/docs/pattern-library/cost-efficient-design.md) — The seven questions read for the data an operation keeps and shows: it keeps the principle's model, order and contracts and adds the rules of meaning.

**References (context only, never a step)**

- [Data Movement Efficiency](https://github.com/ApeDevil/v10r/blob/main/docs/pattern-library/data-movement-efficiency.md) — Keeping less is moving less: a counter replaces a row and its round trip on the request path.
- [Resource Entitlement](https://github.com/ApeDevil/v10r/blob/main/docs/pattern-library/resource-entitlement.md) — The other half of the program: what is measured is decided apart from who may spend, and neither reads the other.
- [Pageview collector hook](https://github.com/ApeDevil/v10r/blob/main/docs/pattern-library/pageview-collector.md) — The lane whose rows became counters below consent.
- [Rollup & cleanup jobs](https://github.com/ApeDevil/v10r/blob/main/docs/pattern-library/analytics-rollups.md) — Aggregates computed once per day, read like the counters.
- [Consent-gated sessions](https://github.com/ApeDevil/v10r/blob/main/docs/pattern-library/consent-gated-sessions.md) — The cohort for which rows are kept; consent coverage describes the data, it is not a target.
- [Data retention policy & purge jobs](https://github.com/ApeDevil/v10r/blob/main/docs/pattern-library/data-retention.md) — What is kept has an owner and an end; a counter row has its own retention.
- [Evidence status dimensions](https://github.com/ApeDevil/v10r/blob/main/docs/pattern-library/evidence-status-dimensions.md) — Unknown, measured and estimated kept apart, as a claim keeps its evidence status.
- [Software Assurance](https://github.com/ApeDevil/v10r/blob/main/docs/pattern-library/software-assurance.md) — A measure that says what it cannot see is assurance about the numbers themselves.

**Assumes (platform conventions in scope)**

- [Multi-client core](https://github.com/ApeDevil/v10r/blob/main/docs/pattern-library/multi-client-core.md) — Server-side records put their logic in a framework-free domain module behind thin adapters (UI, AI tools, REST, jobs); they assume this layering instead of rebuilding it.

**Referenced by**

- [Resource Entitlement](https://github.com/ApeDevil/v10r/blob/main/docs/pattern-library/resource-entitlement.md)
- [Cost-Efficient Design](https://github.com/ApeDevil/v10r/blob/main/docs/pattern-library/cost-efficient-design.md)


---

_Machine-readable record: `data-meaning-efficiency` in `pattern-library/registry.json`._
