---
title: "Bot decision & abuse audit"
description: "A shared Decision type and audit trail that lets the anti-abuse layers (captcha, honeypot, rate limits) record and explain their bot/allow decisions…"
category: "Anti-Abuse"
---

# Bot decision & abuse audit

> Generated from `pattern-library/registry.json` — do not edit by hand; change the registry and run `bun run patterns:build`.

_Index card — the docs below are the canonical explanation; deep-tier pattern pages additionally carry invariants and emulation notes._

**Kind:** pattern — build it in the target project

**Category:** Anti-Abuse · **Tier:** light · **Maturity (derived):** implemented (health: 1 unverified-showcase) · **Risk:** medium — central point for abuse-signal correctness and auditability

A shared Decision type and audit trail that lets the anti-abuse layers (captcha, honeypot, rate limits) record and explain their bot/allow decisions consistently.

**When to use:** Use when a new abuse-detection signal needs to plug into the shared decision and audit-logging pipeline.

**Capabilities:** decision aggregation · audit logging

[Explore its composition, dependencies, evidence and adoption plan](/docs/pattern-library/explorer?id=bot-decision-audit)

## Docs

- `docs/blueprint/abuse/README.md` ([GitHub](https://github.com/ApeDevil/v10r/blob/main/docs/blueprint/abuse/README.md) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/docs/blueprint/abuse/README.md))

## Code

- `src/lib/server/abuse/decision.ts` ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/abuse/decision.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/abuse/decision.ts))
- `src/lib/server/abuse/audit.ts` ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/abuse/audit.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/abuse/audit.ts))

## Proof

- [`/showcases/abuse`](/showcases/abuse)

## Relationships

**References (context only, never a step)**

- [ALTCHA proof-of-work captcha](/docs/pattern-library/proof-of-work-captcha) — One of the anti-abuse layers whose decisions it records.
- [Honeypot](/docs/pattern-library/honeypot) — One of the anti-abuse layers whose decisions it records.
- [Rate limiting](/docs/pattern-library/rate-limiting) — One of the anti-abuse layers whose decisions it records.

**Assumes (platform conventions in scope)**

- [Multi-client core](/docs/pattern-library/multi-client-core) — Server-side records put their logic in a framework-free domain module behind thin adapters (UI, AI tools, REST, jobs); they assume this layering instead of rebuilding it.


---

_Machine-readable record: `bot-decision-audit` in `pattern-library/registry.json`._
