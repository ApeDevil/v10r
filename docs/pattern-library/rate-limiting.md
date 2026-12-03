---
title: "Rate limiting"
description: "A sliding-window rate limiter factory backed by Upstash Redis that produces per-purpose limiters (email, IP, comments, grants) and falls back to an in-process…"
category: "Anti-Abuse"
---

# Rate limiting

> Generated from `pattern-library/registry.json` — do not edit by hand; change the registry and run `bun run patterns:build`.

_Index card — the docs below are the canonical explanation; deep-tier pattern pages additionally carry invariants and emulation notes._

**Kind:** pattern — build it in the target project

**Category:** Anti-Abuse · **Tier:** light · **Maturity (derived):** implemented (health: 1 unverified-showcase) · **Risk:** medium — throttling correctness affects both abuse defense and legitimate-user access

A sliding-window rate limiter factory backed by Upstash Redis that produces per-purpose limiters (email, IP, comments, grants) and falls back to an in-process limiter with the same caps when Redis is unavailable, so losing the store costs precision, never availability.

**When to use:** Use whenever an endpoint or action needs abuse-resistant request throttling that keeps bounding callers when the shared store is slow, out of quota or down.

**Capabilities:** sliding window · local fallback · per-key limiter

[Explore its composition, dependencies, evidence and adoption plan](/docs/pattern-library/explorer?id=rate-limiting)

**Needs:** required key-value-store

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
- [Asset production pipeline](/docs/pattern-library/asset-production-pipeline)
- [Comments](/docs/pattern-library/comments)
- [Name check](/docs/pattern-library/name-check)

**Referenced by**

- [Bot decision & abuse audit](/docs/pattern-library/bot-decision-audit)
- [Pageview collector hook](/docs/pattern-library/pageview-collector)


---

_Machine-readable record: `rate-limiting` in `pattern-library/registry.json`._
