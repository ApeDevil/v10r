---
title: "Web push channel"
description: "Web push uses one Declarative Web Push JSON payload carrying no PII (brand title, generic body, same-origin navigate path) so real content only loads after…"
category: "PWA"
---

# Web push channel

> Generated from `pattern-library/registry.json` — do not edit by hand; change the registry and run `bun run patterns:build`.

_Index card — the docs below are the canonical explanation; deep-tier pattern pages additionally carry invariants and emulation notes._

**Kind:** pattern — build it in the target project

**Category:** PWA · **Tier:** light · **Maturity (derived):** implemented · **Risk:** low — no PII in payload, subscriptions capped and pruned per user

Web push uses one Declarative Web Push JSON payload carrying no PII (brand title, generic body, same-origin navigate path) so real content only loads after tap-through session auth, delivered synchronously and bypassing the outbox.

**When to use:** Use when adding browser push notifications that must render on iOS Safari without SW code while staying privacy-safe on lock screens.

**Capabilities:** web push · declarative push

[Explore its composition, dependencies, evidence and adoption plan](/docs/pattern-library/explorer?id=web-push)

**Needs:** required relational-db, service-worker · v10r's implementation uses email-delivery

## Docs

- [docs/blueprint/pwa.md](/docs/blueprint/pwa) ([GitHub](https://github.com/ApeDevil/v10r/blob/main/docs/blueprint/pwa.md) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/docs/blueprint/pwa.md))

## Code

- `src/lib/server/notifications/channels/` ([GitHub](https://github.com/ApeDevil/v10r/tree/main/src/lib/server/notifications/channels) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/tree/main/src/lib/server/notifications/channels))

## Relationships

**Builds on (must be available; the target’s own equivalent satisfies it)**

- [Service-worker caching contract](/docs/pattern-library/service-worker-caching) — Push payloads are handled by the installed service worker.

**Assumes (platform conventions in scope)**

- [Multi-client core](/docs/pattern-library/multi-client-core) — Server-side records put their logic in a framework-free domain module behind thin adapters (UI, AI tools, REST, jobs); they assume this layering instead of rebuilding it.


---

_Machine-readable record: `web-push` in `pattern-library/registry.json`._
