# Hierarchical cache

> Generated from `pattern-library/registry.json` by `scripts/agent-skills/build.ts` — do not edit; change the registry and run `bun run skills:build`.

**Kind:** pattern — build it in the target project

**Category:** Data Velocity · **Tier:** deep · **Maturity (derived):** demonstrated (health: 2 not-run · 4 unverified-showcase) · 1/6 invariants verified, 5 partial · **Risk:** medium — a mis-scoped key is a data leak, which is why the key builder refuses rather than warns

A read walks outward from process memory to Redis to the origin. The policy declares namespace, TTL, stale window and scope, and `cacheKey` refuses both scope mistakes — a per-user key with no owner, and a shared key handed one.

**When to use:** Use when reads substantially outnumber writes, the result is expensive and reused, and bounded staleness is acceptable. Not because a cache exists.

**Capabilities:** caching · cache tiers · TTL · cache invalidation · cache scope

[Explore its composition, dependencies, evidence and adoption plan](https://www.v10r.dev/ontology/hierarchical-cache)

**Needs:** conditional key-value-store (when more than one instance serves and the shared tier is wanted; one process runs on the memory tier)

## Avoid when

- The data changes constantly or must be strongly current — the cache becomes a second source of truth
- The computation is already cheap, or invalidation would cost more than the work it saves
- Reads do not substantially outnumber writes, so entries are invalidated before they are reused

## Alternatives

- **Remove or combine the work (drop the fetch, one cheaper query)** — prefer when the cost is avoidable work rather than a reused expensive answer — the decision hierarchy puts removal ahead of caching
- **HTTP / CDN cache headers** — prefer when the response is public and identical for every reader, so the edge can hold it without a key scope
- **A single bounded process-local TTL cache, no shared tier** — prefer when the app runs as one long-lived instance, so there is no second instance for a shared tier to serve

## Docs

- `docs/blueprint/velocity/data.md#hierarchical-cache` — The tiers, and key identity as a security boundary ([GitHub](https://github.com/ApeDevil/v10r/blob/main/docs/blueprint/velocity/data.md) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/docs/blueprint/velocity/data.md))

## Code

- `src/lib/server/cache/tiered.ts` — Policy, key discipline, both tiers, TTL jitter ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/cache/tiered.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/cache/tiered.ts))
- `src/lib/server/cache/withdrawable.ts` — readWithdrawable: stops serving at the next read. No production read uses it yet ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/cache/withdrawable.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/cache/withdrawable.ts))
- `src/lib/server/cache/client.ts` — The nullable Upstash client every consumer must handle ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/cache/client.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/cache/client.ts))
- `src/lib/server/style/cookie-scope.ts` — Keeps the style cookie off responses meant for the CDN ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/style/cookie-scope.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/style/cookie-scope.ts))
- `src/lib/server/cache/` — Redis cache client ([GitHub](https://github.com/ApeDevil/v10r/tree/main/src/lib/server/cache) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/tree/main/src/lib/server/cache))

## Evidence

_What each check covers and its current result (generated ledger)._

- unit-test `src/lib/server/cache/tiered.test.ts` — verifies (passed, current) · covers declared-owner-scope (partly), key-encodes-inputs (partly), freshness-on-policy (partly), bounded-lru-local, no-redis-always-miss (partly) · claims: definePolicy refuses a non-kebab-case namespace and a non-positive ttl, keeps the local tier off for per-user values unless asked, and prefixes keys with cache:. TTL jitter is pinned at the extremes of Math.random so two keys of one policy written together expire at different times. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/cache/tiered.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/cache/tiered.test.ts))
- unit-test `src/lib/server/style/cookie-scope.test.ts` — supports claims only (passed, current; covers no invariant) · claims: scopeStyleCookie keeps the style cookie on HTML pages and page data, strips only it (not lookalikes or other cookies) from endpoint responses so they stay CDN-cacheable, and tolerates immutable headers. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/style/cookie-scope.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/style/cookie-scope.test.ts))
- unit-test `src/lib/server/cache/account-isolation.test.ts` (1 selected test group) — partially verifies (passed, current) · covers values-closed-to-readers (partly) ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/cache/account-isolation.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/cache/account-isolation.test.ts))
- unit-test `src/lib/server/cache/tiered.shared.test.ts` — partially verifies (passed, current) · covers no-redis-always-miss (partly), declared-owner-scope (partly) · claims: A read walks local, then shared, then misses; a shared hit is promoted so the next read sends no Redis command, and the Redis expiry covers TTL plus stale window. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/cache/tiered.shared.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/cache/tiered.shared.test.ts))
- unit-test `src/lib/server/cache/withdrawable.test.ts` (1 selected test group) — not executed · claims: A read that starts after a withdrawal never gets the text, also after a restart or a late refresh, and fails when the revision cannot be read. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/cache/withdrawable.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/cache/withdrawable.test.ts))
- db-test `src/lib/server/test/planted-faults.pglite.test.ts` (1 selected test group) — not executed · claims: Five faulty ways to withdraw, such as deleting only the cached copy, are each noticed; two correct ones raise no alarm. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/test/planted-faults.pglite.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/test/planted-faults.pglite.test.ts))

## Proof

- [`/showcases/velocity/data`](https://www.v10r.dev/showcases/velocity/data)
- [`/showcases/db/cache/connection`](https://www.v10r.dev/showcases/db/cache/connection) — Redis cache client
- [`/showcases/db/cache/patterns`](https://www.v10r.dev/showcases/db/cache/patterns) — Redis cache client
- [`/showcases/db/cache/ephemeral`](https://www.v10r.dev/showcases/db/cache/ephemeral) — Redis cache client

## Invariants

- `declared-owner-scope` [partially verified] Every cache entry has a declared owner and scope; `cacheKey` throws on a per-user policy with no owner AND on a shared policy handed one — the second is the more dangerous, because it parks a personal value where everyone reads.
- `key-encodes-inputs` [partially verified] A cache key encodes every input that changes the answer. A key that does not is a data leak, not a performance bug.
- `freshness-on-policy` [partially verified] Freshness lives on the policy (`ttl`, `staleFor`), never argued at the call site; `staleFor` defaults to 0 because serving stale is a decision about correctness.
- `bounded-lru-local` [verified] The local tier is bounded and evicts oldest-used first.
- `no-redis-always-miss` [partially verified] With no Redis configured every shared read is a miss and every write a no-op — a miss is always correct, only slower.
- `values-closed-to-readers` [partially verified] A cached value is read-only: readers on one instance share one object.

## Emulation notes

- Store the freshness horizon INSIDE the envelope rather than relying on Redis TTL: Redis expiry is a floor that reclaims memory, and the envelope has to survive a read from the local tier where no Redis TTL exists.
- Jitter the per-key TTL. Keys written together otherwise expire together, and synchronised expiry is how a cache becomes a stampede.
- Skip the local tier for per-user policies only while the shared store is reliable: it saves one entry per user on a warm instance, and without the store every read is a miss. Give each store call a time limit.
- The CDN is a tier with its own admission rules: Vercel caches a function response only with s-maxage (max-age alone is the browser's) and never one that sets a cookie. v10r's crawler endpoints carried s-maxage and were never cached, because every cookieless crawler was handed a style cookie; the cookie is now kept only on app-shell responses.
- Invalidate by expiry or by a revision in the key. A purge can fail, misses the copies in other instances' memory, and is undone by a refresh already running, so with the local tier on the TTL is the real staleness bound. Content that must disappear at once needs its revision read from the primary source on every read (`withdrawable.ts`), and the read fails when that does; if the revision costs as much as the content, do not cache it. Old copies stay unserved until they expire: that is no erasure, and browser and CDN copies are outside it.

## Relationships

**Assumes (platform conventions in scope)**

- [Multi-client core](https://github.com/ApeDevil/v10r/blob/main/docs/pattern-library/multi-client-core.md) — Server-side records put their logic in a framework-free domain module behind thin adapters (UI, AI tools, REST, jobs).

**Built on by**

- [Stale-while-revalidate](stale-while-revalidate.md)
- [Singleflight stampede protection](singleflight.md)
- [Multi-source aggregation](https://github.com/ApeDevil/v10r/blob/main/docs/pattern-library/multi-source-aggregation.md)

**Referenced by**

- [Data Movement Efficiency](https://github.com/ApeDevil/v10r/blob/main/docs/pattern-library/data-movement-efficiency.md)
- [Data Computation Efficiency](https://github.com/ApeDevil/v10r/blob/main/docs/pattern-library/data-computation-efficiency.md)
- [Scale-Appropriate Architecture](https://github.com/ApeDevil/v10r/blob/main/docs/pattern-library/scale-appropriate-architecture.md)
- [Cost-Efficient Design](https://github.com/ApeDevil/v10r/blob/main/docs/pattern-library/cost-efficient-design.md)


---

_Machine-readable record: `hierarchical-cache` in `pattern-library/registry.json`._
