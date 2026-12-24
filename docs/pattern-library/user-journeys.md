---
title: "User journeys"
description: "Page-to-page journeys are computed in Postgres with a LEAD() window function over consecutive pageviews in a session and shown as a ranked table of…"
category: "Analytics"
---

# User journeys

> Generated from `pattern-library/registry.json` — do not edit by hand; change the registry and run `bun run patterns:build`.

_Index card — the docs below are the canonical explanation; deep-tier pattern pages additionally carry invariants and emulation notes._

**Kind:** pattern — build it in the target project

**Category:** Analytics · **Tier:** light · **Maturity (derived):** demonstrated (health: 1 unverified-showcase) · **Risk:** low — client beacon posts to a first-party endpoint only

Page-to-page journeys are computed in Postgres with a LEAD() window function over consecutive pageviews in a session and shown as a ranked table of page-to-page steps rather than an aggregate flow diagram.

**When to use:** Use when you need to see which page visitors go to next, without merging different journeys into one misleading diagram.

**Capabilities:** user journeys · session analysis

[Explore its composition, dependencies, evidence and adoption plan](/ontology/user-journeys)

**Needs:** required relational-db

## Avoid when

- Whole paths matter: the table ranks single page-to-page steps

## Docs

- [docs/blueprint/analytics/activation.md](/docs/blueprint/analytics/activation) ([GitHub](https://github.com/ApeDevil/v10r/blob/main/docs/blueprint/analytics/activation.md) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/docs/blueprint/analytics/activation.md))

## Code

- `src/lib/analytics/journey-beacon.ts` ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/analytics/journey-beacon.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/analytics/journey-beacon.ts))
- `src/lib/server/db/analytics/aggregations.ts` — getTopTransitions: the LEAD() query ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/db/analytics/aggregations.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/db/analytics/aggregations.ts))

## Evidence

_What each check covers and its current result (generated ledger; proven = every declared invariant is verified by applicable, current evidence; not mathematical proof and not a claim of universal correctness)._

- db-test `src/lib/server/analytics/session-paths.pglite.test.ts` (1 selected test group) — supports claims only (passed, current; covers no invariant) · claims: Steps follow each session in time order, never join two visitors, and leave out reloads, unconfirmed and debug-owned sessions. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/analytics/session-paths.pglite.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/analytics/session-paths.pglite.test.ts))

## Proof

- [`/showcases/analytics/journeys`](/showcases/analytics/journeys)

## Relationships

**Builds on (must be available; the target’s own equivalent satisfies it)**

- [Pageview collector hook](/docs/pattern-library/pageview-collector) — Transitions are read from pageview events keyed by session, restricted to human-confirmed sessions (getTopTransitions: LEAD(path) OVER (PARTITION BY session_id) over analytics.events joined to analytics.sessions on human_confirmed_at); the journey beacon adds only client-side navigations, the first load of every session is the collector's row. The contract is the session-keyed pageview stream: a target's own equivalent collector satisfies it.

**Assumes (platform conventions in scope)**

- [Multi-client core](/docs/pattern-library/multi-client-core) — Server-side records put their logic in a framework-free domain module behind thin adapters (UI, AI tools, REST, jobs); they assume this layering instead of rebuilding it.


---

_Machine-readable record: `user-journeys` in `pattern-library/registry.json`._
