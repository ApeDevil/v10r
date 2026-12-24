---
title: "Bot decision & abuse audit"
description: "A shared Decision type for the anti-abuse layers (captcha, honeypot, rate limits), one place that turns a denial into a response, and one structured log line…"
category: "Anti-Abuse"
---

# Bot decision & abuse audit

> Generated from `pattern-library/registry.json` — do not edit by hand; change the registry and run `bun run patterns:build`.

_Index card — the docs below are the canonical explanation; deep-tier pattern pages additionally carry invariants and emulation notes._

**Kind:** pattern — build it in the target project

**Category:** Anti-Abuse · **Tier:** light · **Maturity (derived):** demonstrated (health: 1 unverified-showcase) · **Risk:** medium — central point for abuse-signal correctness and auditability

A shared Decision type for the anti-abuse layers (captcha, honeypot, rate limits), one place that turns a denial into a response, and one structured log line per blocked request.

**When to use:** Use when a new abuse-detection signal needs to plug into the shared decision and audit-logging pipeline.

**Capabilities:** decision aggregation · audit logging

[Explore its composition, dependencies, evidence and adoption plan](/ontology/bot-decision-audit)

## Avoid when

- Blocks must be queryable or retained: the line goes to the platform log only, and only where a caller logs it

## Docs

- `docs/blueprint/abuse/README.md` ([GitHub](https://github.com/ApeDevil/v10r/blob/main/docs/blueprint/abuse/README.md) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/docs/blueprint/abuse/README.md))

## Code

- `src/lib/server/abuse/decision.ts` ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/abuse/decision.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/abuse/decision.ts))
- `src/lib/server/abuse/audit.ts` ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/abuse/audit.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/abuse/audit.ts))

## Evidence

_What each check covers and its current result (generated ledger; proven = every declared invariant is verified by applicable, current evidence; not mathematical proof and not a claim of universal correctness)._

- unit-test `src/lib/server/abuse/audit.test.ts` (1 selected test group) — supports claims only (passed, current; covers no invariant) · claims: A denial from the captcha, honeypot or rate limit writes one parseable structured log line; an allowed request writes nothing. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/abuse/audit.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/abuse/audit.test.ts))
- unit-test `src/lib/server/abuse/decision.test.ts` (2 selected test groups) — supports claims only (passed, current; covers no invariant) · claims: A denial becomes an API or auth-client error response with its status and retry time; answering an allowed decision throws. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/abuse/decision.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/abuse/decision.test.ts))

## Proof

- [`/showcases/abuse`](/showcases/abuse)

## Relationships

**References (context only, never a step)**

- [ALTCHA proof-of-work captcha](/docs/pattern-library/proof-of-work-captcha) — Returns this Decision type; the auth gate logs its denials.
- [Honeypot](/docs/pattern-library/honeypot) — Returns this Decision type; the feedback form does not log its denials.
- [Rate limiting](/docs/pattern-library/rate-limiting) — Returns this Decision type; the auth gate logs its denials.

**Assumes (platform conventions in scope)**

- [Multi-client core](/docs/pattern-library/multi-client-core) — Server-side records put their logic in a framework-free domain module behind thin adapters (UI, AI tools, REST, jobs); they assume this layering instead of rebuilding it.


---

_Machine-readable record: `bot-decision-audit` in `pattern-library/registry.json`._
