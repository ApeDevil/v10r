---
title: "User journeys"
description: "Page-to-page journeys are computed in Postgres with a LEAD() window function over consecutive pageviews in a session and shown as a ranked table rather than…"
category: "Analytics"
---

# User journeys

> Generated from `pattern-library/registry.json` — do not edit by hand; change the registry and run `bun run patterns:build`.

_Index card — the docs below are the canonical explanation; deep-tier pattern pages additionally carry invariants and emulation notes._

**Kind:** pattern — build it in the target project

**Category:** Analytics · **Tier:** light · **Maturity (derived):** implemented (health: 1 unverified-showcase) · **Risk:** low — client beacon posts to a first-party endpoint only

Page-to-page journeys are computed in Postgres with a LEAD() window function over consecutive pageviews in a session and shown as a ranked table rather than an aggregate flow diagram.

**When to use:** Use when you need real per-visitor navigation paths without merging visitors with different journeys into one misleading diagram.

**Capabilities:** user journeys · session analysis

[Explore its composition, dependencies, evidence and adoption plan](/docs/pattern-library/explorer?id=user-journeys)

**Needs:** required relational-db

## Docs

- [docs/blueprint/analytics/activation.md](/docs/blueprint/analytics/activation) ([GitHub](https://github.com/ApeDevil/v10r/blob/main/docs/blueprint/analytics/activation.md) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/docs/blueprint/analytics/activation.md))

## Code

- `src/lib/analytics/journey-beacon.ts` ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/analytics/journey-beacon.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/analytics/journey-beacon.ts))

## Proof

- [`/showcases/analytics/journeys`](/showcases/analytics/journeys)

## Relationships

**Builds on (must be available; the target’s own equivalent satisfies it)**

- [Pageview collector hook](/docs/pattern-library/pageview-collector) — Transitions are read from pageview events keyed by session, restricted to human-confirmed sessions (getTopTransitions: LEAD(path) OVER (PARTITION BY session_id) over analytics.events joined to analytics.sessions on human_confirmed_at); the journey beacon adds only client-side navigations, the first load of every session is the collector's row. The contract is the session-keyed pageview stream: a target's own equivalent collector satisfies it.


---

_Machine-readable record: `user-journeys` in `pattern-library/registry.json`._
