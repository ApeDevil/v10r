---
title: "Rate limiting"
description: "A sliding-window rate limiter factory that produces per-purpose limiters (email, IP, comments, grants). A shared key-value store (Upstash Redis) enforces each…"
category: "Anti-Abuse"
---

# Rate limiting

> Generated from `pattern-library/registry.json` — do not edit by hand; change the registry and run `bun run patterns:build`.

_Index card — the docs below are the canonical explanation; deep-tier pattern pages additionally carry invariants and emulation notes._

**Kind:** pattern — build it in the target project

**Category:** Anti-Abuse · **Tier:** light · **Maturity (derived):** demonstrated (health: 1 unverified-showcase) · **Risk:** medium — throttling correctness affects both abuse defense and legitimate-user access

A sliding-window rate limiter factory that produces per-purpose limiters (email, IP, comments, grants). A shared key-value store (Upstash Redis) enforces each cap globally, across every instance; when the store is unavailable an in-process limiter with the same caps takes over, which bounds each key per instance only, so losing the store costs precision, never availability. A store that is merely slow is a separate policy: the request passes by default, or is refused where the limiter opts in.

**When to use:** Use whenever an endpoint or action needs abuse-resistant request throttling that keeps bounding callers when the shared store is out of quota or down.

**Capabilities:** sliding window · local fallback · per-key limiter

[Explore its composition, dependencies, evidence and adoption plan](/ontology/rate-limiting)

**Needs:** conditional key-value-store (when more than one instance serves and each cap must hold globally: only the shared store counts a key across instances; the in-process fallback bounds it per instance, so a caller spread over N instances can get up to N × max per window)

## Avoid when

- Login attempts under the default slow-store policy: a slow store lets the request pass. Opt into refusal or decide by the in-process count, and key on account plus address, account, and address separately, so an office behind one address is not locked out

## Docs

- [docs/blueprint/abuse/rate-limits.md](/docs/blueprint/abuse/rate-limits) ([GitHub](https://github.com/ApeDevil/v10r/blob/main/docs/blueprint/abuse/rate-limits.md) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/docs/blueprint/abuse/rate-limits.md))

## Code

- `src/lib/server/abuse/rate-limit/` ([GitHub](https://github.com/ApeDevil/v10r/tree/main/src/lib/server/abuse/rate-limit) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/tree/main/src/lib/server/abuse/rate-limit))
- `src/lib/server/http/rate-limit.ts` ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/http/rate-limit.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/http/rate-limit.ts))
- `src/lib/server/abuse/ip-bucket.ts` — One key per IPv6 network, not per address ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/abuse/ip-bucket.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/abuse/ip-bucket.ts))

## Evidence

_What each check covers and its current result (generated ledger; proven = every declared invariant is verified by applicable, current evidence; not mathematical proof and not a claim of universal correctness)._

- unit-test `src/lib/server/http/rate-limit.test.ts` (4 selected test groups) — supports claims only (passed, current; covers no invariant) · claims: When Redis is unconfigured or throws, a production limiter counts in process memory: it admits up to the cap, then refuses. The local window slides, and it forgets the oldest key past its key ceiling. A Redis answer slower than the deadline follows the limiter's onTimeout policy, separate from onError. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/http/rate-limit.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/http/rate-limit.test.ts))
- unit-test `src/lib/server/abuse/ip-bucket.test.ts` (2 selected test groups) — supports claims only (passed, current; covers no invariant) · claims: IPv6 callers share one bucket per /64, IPv4-mapped addresses key as IPv4, and an unknown address still gets a bucket. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/abuse/ip-bucket.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/abuse/ip-bucket.test.ts))
- unit-test `src/lib/server/abuse/rate-limit/per-email.test.ts` (2 selected test groups) — supports claims only (passed, current; covers no invariant) · claims: The email limit is checked without using a slot and charged only on a send, under the same key. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/abuse/rate-limit/per-email.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/abuse/rate-limit/per-email.test.ts))

## Proof

- [`/showcases/abuse/rate-limits`](/showcases/abuse/rate-limits)

## Relationships

**Assumes (platform conventions in scope)**

- [Multi-client core](/docs/pattern-library/multi-client-core) — Server-side records put their logic in a framework-free domain module behind thin adapters (UI, AI tools, REST, jobs); they assume this layering instead of rebuilding it.

**Built on by**

- [Hosted MCP](/docs/pattern-library/hosted-mcp)
- [MCP authorization](/docs/pattern-library/mcp-authorization)
- [Step-up verification](/docs/pattern-library/step-up-verification)
- [Asset production pipeline](/docs/pattern-library/asset-production-pipeline)
- [Comments](/docs/pattern-library/comments)
- [Name check](/docs/pattern-library/name-check)

**Referenced by**

- [Bot decision & abuse audit](/docs/pattern-library/bot-decision-audit)
- [Pageview collector hook](/docs/pattern-library/pageview-collector)
- [Resource Entitlement](/docs/pattern-library/resource-entitlement)
- [Resource-Adaptive Architecture](/docs/pattern-library/resource-adaptive-architecture)
- [Scale-Appropriate Architecture](/docs/pattern-library/scale-appropriate-architecture)
- [Cost-Efficient Design](/docs/pattern-library/cost-efficient-design)


---

_Machine-readable record: `rate-limiting` in `pattern-library/registry.json`._
