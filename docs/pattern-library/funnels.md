---
title: "Funnels"
description: "Funnel conversion counts each session once per step, and only when it reached every earlier step first, in one query, so neither a reload nor a visit out of…"
category: "Analytics"
---

# Funnels

> Generated from `pattern-library/registry.json` — do not edit by hand; change the registry and run `bun run patterns:build`.

_Index card — the docs below are the canonical explanation; deep-tier pattern pages additionally carry invariants and emulation notes._

**Kind:** pattern — build it in the target project

**Category:** Analytics · **Tier:** light · **Maturity (derived):** demonstrated (health: 1 unverified-showcase) · **Risk:** low — read-only aggregate query

Funnel conversion counts each session once per step, and only when it reached every earlier step first, in one query, so neither a reload nor a visit out of order inflates a step.

**When to use:** Use when measuring step-by-step conversion through a defined sequence of pages or events.

**Capabilities:** funnel analysis · conversion tracking

[Explore its composition, dependencies, evidence and adoption plan](/ontology/funnels)

**Needs:** required relational-db

## Docs

- [docs/blueprint/analytics/activation.md](/docs/blueprint/analytics/activation) ([GitHub](https://github.com/ApeDevil/v10r/blob/main/docs/blueprint/analytics/activation.md) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/docs/blueprint/analytics/activation.md))

## Code

- `src/lib/server/db/analytics/` ([GitHub](https://github.com/ApeDevil/v10r/tree/main/src/lib/server/db/analytics) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/tree/main/src/lib/server/db/analytics))

## Evidence

_What each check covers and its current result (generated ledger; proven = every declared invariant is verified by applicable, current evidence; not mathematical proof and not a claim of universal correctness)._

- db-test `src/lib/server/analytics/session-paths.pglite.test.ts` (1 selected test group) — supports claims only (passed, current; covers no invariant) · claims: A session counts for a step only after every step before it, once however often it reloads, so a later step never exceeds an earlier one. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/analytics/session-paths.pglite.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/analytics/session-paths.pglite.test.ts))

## Proof

- [`/showcases/analytics/funnels`](/showcases/analytics/funnels)

## Relationships

**Builds on (must be available; the target’s own equivalent satisfies it)**

- [Pageview collector hook](/docs/pattern-library/pageview-collector) — Funnel steps are counted from pageview events keyed by session, restricted to human-confirmed sessions (getFunnelSteps joins events to sessions on humanConfirmedAt); only the collector produces that data. The contract is the session-keyed pageview stream: a target's own equivalent collector satisfies it.

**Assumes (platform conventions in scope)**

- [Multi-client core](/docs/pattern-library/multi-client-core) — Server-side records put their logic in a framework-free domain module behind thin adapters (UI, AI tools, REST, jobs); they assume this layering instead of rebuilding it.


---

_Machine-readable record: `funnels` in `pattern-library/registry.json`._
