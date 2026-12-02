---
title: "Funnels"
description: "Funnel conversion is computed as count(distinct session_id) per step in one grouped query, so a reload mid-funnel is deduped instead of double-counted."
category: "Analytics"
---

# Funnels

> Generated from `pattern-library/registry.json` — do not edit by hand; change the registry and run `bun run patterns:build`.

_Index card — the docs below are the canonical explanation; deep-tier pattern pages additionally carry invariants and emulation notes._

**Kind:** pattern — build it in the target project

**Category:** Analytics · **Tier:** light · **Maturity (derived):** implemented (health: 1 unverified-showcase) · **Risk:** low — read-only aggregate query

Funnel conversion is computed as count(distinct session_id) per step in one grouped query, so a reload mid-funnel is deduped instead of double-counted.

**When to use:** Use when measuring step-by-step conversion through a defined sequence of pages or events.

**Capabilities:** funnel analysis · conversion tracking

[Explore its composition, dependencies, evidence and adoption plan](/docs/pattern-library/explorer?id=funnels)

**Needs:** required relational-db

## Docs

- [docs/blueprint/analytics/activation.md](/docs/blueprint/analytics/activation) ([GitHub](https://github.com/ApeDevil/v10r/blob/main/docs/blueprint/analytics/activation.md) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/docs/blueprint/analytics/activation.md))

## Code

- `src/lib/server/db/analytics/` ([GitHub](https://github.com/ApeDevil/v10r/tree/main/src/lib/server/db/analytics) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/tree/main/src/lib/server/db/analytics))

## Proof

- [`/showcases/analytics/funnels`](/showcases/analytics/funnels)

## Relationships

**Builds on (must be available; the target’s own equivalent satisfies it)**

- [Pageview collector hook](/docs/pattern-library/pageview-collector) — Funnel steps are counted from pageview events keyed by session, restricted to human-confirmed sessions (getFunnelSteps joins events to sessions on humanConfirmedAt); only the collector produces that data. The contract is the session-keyed pageview stream: a target's own equivalent collector satisfies it.

**Assumes (platform conventions in scope)**

- [Multi-client core](/docs/pattern-library/multi-client-core) — Server-side records put their logic in a framework-free domain module behind thin adapters (UI, AI tools, REST, jobs); they assume this layering instead of rebuilding it.


---

_Machine-readable record: `funnels` in `pattern-library/registry.json`._
