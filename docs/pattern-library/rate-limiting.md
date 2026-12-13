---
title: "Rate limiting"
description: "A sliding-window rate limiter factory that produces per-purpose limiters (email, IP, comments, grants). A shared key-value store (Upstash Redis) enforces each…"
category: "Anti-Abuse"
---

# Rate limiting

> Generated from `pattern-library/registry.json` — do not edit by hand; change the registry and run `bun run patterns:build`.

_Index card — the docs below are the canonical explanation; deep-tier pattern pages additionally carry invariants and emulation notes._

**Kind:** pattern — build it in the target project

**Category:** Anti-Abuse · **Tier:** light · **Maturity (derived):** implemented (health: 1 unverified-showcase) · **Risk:** medium — throttling correctness affects both abuse defense and legitimate-user access

A sliding-window rate limiter factory that produces per-purpose limiters (email, IP, comments, grants). A shared key-value store (Upstash Redis) enforces each cap globally, across every instance; when the store is unavailable an in-process limiter with the same caps takes over, which bounds each key per instance only, so losing the store costs precision, never availability.

**When to use:** Use whenever an endpoint or action needs abuse-resistant request throttling that keeps bounding callers when the shared store is slow, out of quota or down.

**Capabilities:** sliding window · local fallback · per-key limiter

[Explore its composition, dependencies, evidence and adoption plan](/ontology/rate-limiting)

**Needs:** conditional key-value-store (when more than one instance serves and each cap must hold globally: only the shared store counts a key across instances; the in-process fallback bounds it per instance, so a caller spread over N instances can get up to N × max per window)

## Docs

- [docs/blueprint/abuse/rate-limits.md](/docs/blueprint/abuse/rate-limits) ([GitHub](https://github.com/ApeDevil/v10r/blob/main/docs/blueprint/abuse/rate-limits.md) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/docs/blueprint/abuse/rate-limits.md))

## Code

- `src/lib/server/abuse/rate-limit/` ([GitHub](https://github.com/ApeDevil/v10r/tree/main/src/lib/server/abuse/rate-limit) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/tree/main/src/lib/server/abuse/rate-limit))
- `src/lib/server/http/rate-limit.ts` ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/http/rate-limit.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/http/rate-limit.ts))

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
