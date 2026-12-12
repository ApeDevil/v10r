---
title: "Consent-gated sessions"
description: "Session identification switches between a cookie-based id under the analytics consent tier and a cookieless hash(visitorId + UTC day) id under the necessary…"
category: "Analytics"
---

# Consent-gated sessions

> Generated from `pattern-library/registry.json` — do not edit by hand; change the registry and run `bun run patterns:build`.

_Index card — the docs below are the canonical explanation; deep-tier pattern pages additionally carry invariants and emulation notes._

**Kind:** pattern — build it in the target project

**Category:** Analytics · **Tier:** light · **Maturity (derived):** implemented (health: 1 unverified-showcase) · **Risk:** low — reads a consent cookie only, no external service

Session identification switches between a cookie-based id under the analytics consent tier and a cookieless hash(visitorId + UTC day) id under the necessary tier, so both tiers still produce a countable session.

**When to use:** Use when session tracking must stay legally gated by consent tier (TDDDG/ePrivacy) while still counting unique sessions at the lowest tier.

**Capabilities:** consent management · cookieless sessions

[Explore its composition, dependencies, evidence and adoption plan](/ontology/consent-gated-sessions)

## Docs

- [docs/blueprint/analytics/activation.md](/docs/blueprint/analytics/activation) ([GitHub](https://github.com/ApeDevil/v10r/blob/main/docs/blueprint/analytics/activation.md) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/docs/blueprint/analytics/activation.md))
- [docs/stack/capabilities/gdpr.md](/docs/stack/gdpr) ([GitHub](https://github.com/ApeDevil/v10r/blob/main/docs/stack/capabilities/gdpr.md) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/docs/stack/capabilities/gdpr.md))

## Code

- `src/lib/server/analytics/consent.ts` ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/analytics/consent.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/analytics/consent.ts))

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
