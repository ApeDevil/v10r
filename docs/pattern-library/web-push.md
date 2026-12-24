---
title: "Web push channel"
description: "Web push uses one Declarative Web Push JSON payload carrying no PII (brand title, generic body, same-origin navigate path) so real content only loads after…"
category: "PWA"
---

# Web push channel

> Generated from `pattern-library/registry.json` — do not edit by hand; change the registry and run `bun run patterns:build`.

_Index card — the docs below are the canonical explanation; deep-tier pattern pages additionally carry invariants and emulation notes._

**Kind:** pattern — build it in the target project

**Category:** PWA · **Tier:** light · **Maturity (derived):** demonstrated · **Risk:** medium — no PII in the payload and subscriptions are capped and pruned, but the server posts to an endpoint the browser supplied, so check its host before storing it

Web push uses one Declarative Web Push JSON payload carrying no PII (brand title, generic body, same-origin navigate path) so real content only loads after tap-through session auth, delivered synchronously and bypassing the outbox.

**When to use:** Use when adding browser push notifications that must render on iOS Safari without SW code while staying privacy-safe on lock screens.

**Capabilities:** web push · declarative push

[Explore its composition, dependencies, evidence and adoption plan](/ontology/web-push)

**Needs:** required relational-db, service-worker

## Avoid when

- The message must arrive — a push is sent once, without retry, and the browser may drop the subscription

## Docs

- [docs/blueprint/pwa.md](/docs/blueprint/pwa) ([GitHub](https://github.com/ApeDevil/v10r/blob/main/docs/blueprint/pwa.md) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/docs/blueprint/pwa.md))

## Code

- `src/lib/server/notifications/channels/web-push.ts` — Fan-out per device; 404/410 removes the subscription ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/notifications/channels/web-push.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/notifications/channels/web-push.ts))
- `src/lib/pwa/push.ts` — Subscribe and unsubscribe this device ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/pwa/push.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/pwa/push.ts))

## Evidence

_What each check covers and its current result (generated ledger; proven = every declared invariant is verified by applicable, current evidence; not mathematical proof and not a claim of universal correctness)._

- unit-test `src/lib/server/notifications/channels/web-push.test.ts` — supports claims only (passed, current; covers no invariant) · claims: The payload is the declarative shape with nothing beyond the generic line. A send reaches every device of the user; 404 and 410 remove the subscription before the send answers, and a passing failure keeps it. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/notifications/channels/web-push.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/notifications/channels/web-push.test.ts))
- unit-test `src/lib/pwa/service-worker.test.ts` (1 selected test group) — supports claims only (passed, current; covers no invariant) · claims: The worker always shows a notification, even for a payload it cannot read; a tap reuses a tab it controls and otherwise opens a window. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/pwa/service-worker.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/pwa/service-worker.test.ts))

## Relationships

**Builds on (must be available; the target’s own equivalent satisfies it)**

- [Service-worker caching contract](/docs/pattern-library/service-worker-caching) — Push payloads are handled by the installed service worker.

**Assumes (platform conventions in scope)**

- [Multi-client core](/docs/pattern-library/multi-client-core) — Server-side records put their logic in a framework-free domain module behind thin adapters (UI, AI tools, REST, jobs); they assume this layering instead of rebuilding it.


---

_Machine-readable record: `web-push` in `pattern-library/registry.json`._
