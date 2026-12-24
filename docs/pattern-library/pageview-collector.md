---
title: "Pageview collector hook"
description: "A hooks.server.ts middleware stage that runs last in the hook sequence and records public GET pageviews into separate anonymous and authenticated lanes, only…"
category: "Analytics"
---

# Pageview collector hook

> Generated from `pattern-library/registry.json` — do not edit by hand; change the registry and run `bun run patterns:build`.

_Index card — the docs below are the canonical explanation; deep-tier pattern pages additionally carry invariants and emulation notes._

**Kind:** pattern — build it in the target project

**Category:** Analytics · **Tier:** light · **Maturity (derived):** demonstrated (health: 1 unverified-showcase) · **Risk:** low — server-side telemetry write, no external service

A hooks.server.ts middleware stage that runs last in the hook sequence and records public GET pageviews into separate anonymous and authenticated lanes, only with analytics consent, after auth and routing have resolved (below that tier it only counts the request); sessions gain human_confirmed_at via a confirm ping sent only with analytics consent so dashboards count JS-corroborated visitors, and collection is muted in dev because every environment shares one database.

**When to use:** Reach for it when first-party pageview logging needs to sit directly in the request hook chain instead of a third-party analytics script.

**Capabilities:** pageview tracking · first-party pageview collection

[Explore its composition, dependencies, evidence and adoption plan](/ontology/pageview-collector)

**Needs:** required relational-db · optional key-value-store

## Docs

- [docs/blueprint/analytics/activation.md](/docs/blueprint/analytics/activation) ([GitHub](https://github.com/ApeDevil/v10r/blob/main/docs/blueprint/analytics/activation.md) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/docs/blueprint/analytics/activation.md))

## Code

- `src/lib/server/analytics/collector.hook.ts` ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/analytics/collector.hook.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/analytics/collector.hook.ts))

## Evidence

_What each check covers and its current result (generated ledger; proven = every declared invariant is verified by applicable, current evidence; not mathematical proof and not a claim of universal correctness)._

- db-test `src/lib/server/analytics/analytics.pglite.test.ts` (4 selected test groups) — supports claims only (passed, current; covers no invariant) · claims: Without analytics consent a page view writes no event, session or cookie, only an increment of a counter without an identifier. Unmatched routes and rejected loads write nothing. A confirm ping is honoured only at the analytics tier. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/analytics/analytics.pglite.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/analytics/analytics.pglite.test.ts))

## Proof

- [`/showcases/analytics/overview`](/showcases/analytics/overview)

## Relationships

**Builds on (must be available; the target’s own equivalent satisfies it)**

- [Consent-gated sessions](/docs/pattern-library/consent-gated-sessions) — Reads the consent tier: events and a session id only at the analytics tier, a counter without identifier below it.
- [Critical path / deferred tail](/docs/pattern-library/critical-path-deferred-tail) — Every write runs after the response through deferAfterResponse, so collection never touches time to first byte.

**References (context only, never a step)**

- [Rate limiting](/docs/pattern-library/rate-limiting) — Uses the shared limiter for a per-IP collection limit, with its default local fallback.

**Assumes (platform conventions in scope)**

- [Multi-client core](/docs/pattern-library/multi-client-core) — Server-side records put their logic in a framework-free domain module behind thin adapters (UI, AI tools, REST, jobs); they assume this layering instead of rebuilding it.

**Built on by**

- [User journeys](/docs/pattern-library/user-journeys)
- [Funnels](/docs/pattern-library/funnels)

**Referenced by**

- [Data Meaning Efficiency](/docs/pattern-library/data-meaning-efficiency)


---

_Machine-readable record: `pageview-collector` in `pattern-library/registry.json`._
