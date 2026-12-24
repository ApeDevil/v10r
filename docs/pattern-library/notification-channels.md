---
title: "Channel providers"
description: "Email (Resend), Telegram (bot API), Discord (bot DMs after an OAuth2 link) and Web Push each implement one method, send(), which is cut off after five seconds…"
category: "Notifications"
---

# Channel providers

> Generated from `pattern-library/registry.json` — do not edit by hand; change the registry and run `bun run patterns:build`.

_Index card — the docs below are the canonical explanation; deep-tier pattern pages additionally carry invariants and emulation notes._

**Kind:** pattern — build it in the target project

**Category:** Notifications · **Tier:** light · **Maturity (derived):** demonstrated (health: 1 unverified-showcase) · **Risk:** medium — sends to third parties: a timed-out send that was accepted can arrive twice on Telegram, which offers no deduplication; bot tokens live in the environment, only recipient ids are stored

Email (Resend), Telegram (bot API), Discord (bot DMs after an OAuth2 link) and Web Push each implement one method, send(), which is cut off after five seconds and answers success or an error marked retryable or final.

**When to use:** Use when adding or maintaining an outbound notification channel that must plug into the shared router and outbox.

**Capabilities:** channel providers · oauth2 connection

[Explore its composition, dependencies, evidence and adoption plan](/ontology/notification-channels)

**Needs:** required relational-db · conditional email-delivery (when the email channel is enabled), external-api (when chat channels are enabled (Telegram bot API, Discord))

## Alternatives

- **A hosted notification service (Novu, Knock, Courier)** — prefer when several products share many channels and templates, and another processor of recipient data is acceptable

## Docs

- [docs/blueprint/notifications/channels.md](/docs/blueprint/notifications/channels) ([GitHub](https://github.com/ApeDevil/v10r/blob/main/docs/blueprint/notifications/channels.md) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/docs/blueprint/notifications/channels.md))
- `docs/stack/notifications/` ([GitHub](https://github.com/ApeDevil/v10r/tree/main/docs/stack/notifications) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/tree/main/docs/stack/notifications))

## Code

- `src/lib/server/notifications/channels/` ([GitHub](https://github.com/ApeDevil/v10r/tree/main/src/lib/server/notifications/channels) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/tree/main/src/lib/server/notifications/channels))

## Evidence

_What each check covers and its current result (generated ledger; proven = every declared invariant is verified by applicable, current evidence; not mathematical proof and not a claim of universal correctness)._

- unit-test `src/lib/server/notifications/channels/outbound-channels.test.ts` — supports claims only (passed, current; covers no invariant) · claims: Without its credential each of email, Telegram and Discord fails for good and calls nobody; a refused recipient is final, an outage or timeout is retryable. Email repeats the delivery id as Idempotency-Key and Discord as an enforced nonce; a full batch of timed-out sends ends inside the claim lease and the sweep's function limit. The email body is HTML-escaped. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/notifications/channels/outbound-channels.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/notifications/channels/outbound-channels.test.ts))

## Proof

- [`/showcases/notifications/channels`](/showcases/notifications/channels)

## Relationships

**Assumes (platform conventions in scope)**

- [Multi-client core](/docs/pattern-library/multi-client-core) — Server-side records put their logic in a framework-free domain module behind thin adapters (UI, AI tools, REST, jobs); they assume this layering instead of rebuilding it.

**Part of**

- [Notification router, outbox and delivery worker](/docs/pattern-library/notification-outbox) (required)


---

_Machine-readable record: `notification-channels` in `pattern-library/registry.json`._
