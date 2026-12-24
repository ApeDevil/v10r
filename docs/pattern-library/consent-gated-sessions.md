---
title: "Consent-gated sessions"
description: "A session id cookie exists only at the analytics consent tier. Below it no session is written and a stale id is deleted; the page view adds to a counter that…"
category: "Analytics"
---

# Consent-gated sessions

> Generated from `pattern-library/registry.json` — do not edit by hand; change the registry and run `bun run patterns:build`.

_Index card — the docs below are the canonical explanation; deep-tier pattern pages additionally carry invariants and emulation notes._

**Kind:** pattern — build it in the target project

**Category:** Analytics · **Tier:** light · **Maturity (derived):** demonstrated (health: 1 unverified-showcase) · **Risk:** low — reads a consent cookie only, no external service

A session id cookie exists only at the analytics consent tier. Below it no session is written and a stale id is deleted; the page view adds to a counter that holds no identifier.

**When to use:** Use when session tracking must depend on the visitor's consent and a plain page count is enough without it.

**Capabilities:** consent management · identifier-free counting

[Explore its composition, dependencies, evidence and adoption plan](/ontology/consent-gated-sessions)

## Avoid when

- Unique visitors must be counted without consent: below the analytics tier only requests are countable

## Docs

- [docs/blueprint/analytics/activation.md](/docs/blueprint/analytics/activation) ([GitHub](https://github.com/ApeDevil/v10r/blob/main/docs/blueprint/analytics/activation.md) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/docs/blueprint/analytics/activation.md))
- [docs/stack/capabilities/gdpr.md](/docs/stack/gdpr) ([GitHub](https://github.com/ApeDevil/v10r/blob/main/docs/stack/capabilities/gdpr.md) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/docs/stack/capabilities/gdpr.md))

## Code

- `src/lib/server/analytics/consent.ts` ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/analytics/consent.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/analytics/consent.ts))

## Evidence

_What each check covers and its current result (generated ledger; proven = every declared invariant is verified by applicable, current evidence; not mathematical proof and not a claim of universal correctness)._

- db-test `src/lib/server/analytics/analytics.pglite.test.ts` (5 selected test groups) — supports claims only (passed, current; covers no invariant) · claims: Without consent no session cookie, session row or event is written. A withdrawn consent deletes the stale session cookie on the next page view. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/analytics/analytics.pglite.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/analytics/analytics.pglite.test.ts))

## Proof

- [`/showcases/analytics/privacy`](/showcases/analytics/privacy)

## Relationships

**Builds on (must be available; the target’s own equivalent satisfies it)**

- [Consent & cookies](/docs/pattern-library/consent-cookies) — The session identifier switches on the consent tier the visitor chose.

**Assumes (platform conventions in scope)**

- [Multi-client core](/docs/pattern-library/multi-client-core) — Server-side records put their logic in a framework-free domain module behind thin adapters (UI, AI tools, REST, jobs); they assume this layering instead of rebuilding it.

**Built on by**

- [Pageview collector hook](/docs/pattern-library/pageview-collector)

**Referenced by**

- [Resource Entitlement](/docs/pattern-library/resource-entitlement)
- [Data Meaning Efficiency](/docs/pattern-library/data-meaning-efficiency)


---

_Machine-readable record: `consent-gated-sessions` in `pattern-library/registry.json`._
