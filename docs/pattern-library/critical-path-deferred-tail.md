---
title: "Critical path / deferred tail"
description: "Only work the caller's intent depends on runs before the response; analytics, indexing, outbox routing and telemetry run after it through one wrapper that…"
category: "Runtime Velocity"
---

# Critical path / deferred tail

> Generated from `pattern-library/registry.json` — do not edit by hand; change the registry and run `bun run patterns:build`.

**Kind:** pattern — build it in the target project

**Category:** Runtime Velocity · **Tier:** deep · **Maturity (derived):** demonstrated (health: 1 unverified-showcase) · 2/5 invariants verified, 2 partial · **Risk:** medium — work moved off the response must be genuinely optional to it

Only work the caller's intent depends on runs before the response; analytics, indexing, outbox routing and telemetry run after it through one wrapper that owns the platform's survival rule and the catch-before-handoff rule.

**When to use:** Use whenever an operation performs secondary effects before returning. Not for a durable write that must be acknowledged before the response.

**Capabilities:** deferred work · after-response execution · fire-and-forget · background effects

[Explore its composition, dependencies, evidence and adoption plan](/ontology/critical-path-deferred-tail)

**Needs:** v10r's implementation uses relational-db

## Avoid when

- The side effect is a durable write the caller must see acknowledged — that is critical work, not a deferred tail
- The work is not idempotent, so a repeated request would apply it twice
- The work is heavy enough to be background class (exports, media processing, AI enrichment) and should not ride the response's tail

## Alternatives

- **await the effect inline before responding** — prefer when the effect is cheap and its failure must reach the caller
- **a background job or outbox drained by a worker** — prefer when the work is heavy, must outlive the request, or needs retries with its own schedule
- **streaming deferral with safeDeferPromise** — prefer when the result belongs inside the response body and should stream in after the first bytes

## Docs

- [docs/blueprint/velocity/runtime.md#critical-path--deferred-tail](/docs/blueprint/velocity/runtime) — The two platform facts behind the wrapper ([GitHub](https://github.com/ApeDevil/v10r/blob/main/docs/blueprint/velocity/runtime.md) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/docs/blueprint/velocity/runtime.md))

## Code

- `src/lib/server/platform/after-response.ts` — deferAfterResponse — the one place the rules live ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/platform/after-response.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/platform/after-response.ts))
- `src/lib/server/analytics/collector.hook.ts` — The largest consumer: pageviews, bot hits, user events ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/analytics/collector.hook.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/analytics/collector.hook.ts))

## Evidence

_What each check covers and its current result (generated ledger; proven = every declared invariant is verified by applicable, current evidence; not mathematical proof and not a claim of universal correctness)._

- unit-test `src/lib/server/platform/after-response.test.ts` — verifies (passed, current) · covers catch-before-handoff, logged-never-rethrown · claims: deferAfterResponse hands the work promise to a mocked waitUntil and the work runs. The caller returns while the work is still pending, and failed work is not run again. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/platform/after-response.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/platform/after-response.test.ts))
- unit-test `src/lib/server/cache/swr.test.ts` (2 selected test groups) — partially verifies (passed, current) · covers deferred-not-needed (partly) ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/cache/swr.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/cache/swr.test.ts))
- db-test `src/lib/server/notifications/scheduling.pglite.test.ts` (1 selected test group) — partially verifies (passed, current) · covers deferred-idempotent (partly) ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/notifications/scheduling.pglite.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/notifications/scheduling.pglite.test.ts))

## Proof

- [`/showcases/velocity/data`](/showcases/velocity/data)

## Invariants

- `deferred-not-needed` [partially verified] Deferred work is never necessary for the correctness of the returned result.
- `catch-before-handoff` [verified] The `.catch` is attached BEFORE the promise is handed to the platform — attached after, an unhandled rejection can take the serverless process down (SvelteKit #9785).
- `logged-never-rethrown` [verified] Deferred failures are logged, never rethrown: the response is gone and there is nobody to tell.
- `deferred-idempotent` [partially verified] Deferred work is idempotent and safe to lose — the platform cancels it at the function's timeout and never retries it, and a client may repeat the request that spawned it.
- `acked-writes-critical` [not verified] A durable write that must be acknowledged before the response is critical, not deferred.

## Emulation notes

- On Vercel the execution environment FREEZES when the response returns: a bare un-awaited promise is not merely unordered, it is not guaranteed to run at all. Off-platform the same wrapper degrades to plain fire-and-forget, which is correct there.
- Keep this separate from streaming deferral (`safeDeferPromise`), which keeps a promise alive INSIDE a response body. Two lifetimes, two files — one file holding both is how buckets start.
- Name the deferred work for the effect (`analytics:pageview`), not the mechanism: the label is what someone reads in a failure log at 3am.
- The wrapper starts the work at once: its first synchronous part still delays the answer, so begin a heavy one in a later turn.

## Relationships

**Assumes (platform conventions in scope)**

- [Multi-client core](/docs/pattern-library/multi-client-core) — Server-side records put their logic in a framework-free domain module behind thin adapters (UI, AI tools, REST, jobs); they assume this layering instead of rebuilding it.

**Built on by**

- [Pageview collector hook](/docs/pattern-library/pageview-collector)
- [Stale-while-revalidate](/docs/pattern-library/stale-while-revalidate)


---

_Machine-readable record: `critical-path-deferred-tail` in `pattern-library/registry.json`._
