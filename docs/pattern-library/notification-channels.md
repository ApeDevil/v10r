---
title: "Channel providers"
description: "Sends the same message by email, Telegram, Discord or push."
category: "Notifications"
---

# Channel providers

> Generated from `pattern-library/registry.json` — change it there and run `bun run patterns:build`.

_Index card — the docs below are the canonical explanation._

**Kind:** pattern — build it in the target project

**Category:** Notifications · **Tier:** light · **Maturity (derived):** demonstrated (health: 1 unverified-showcase) · **Risk:** medium — sends to third parties: a timed-out send that was accepted can arrive twice on Telegram, which offers no deduplication; bot tokens live in the environment, only recipient ids are stored; the notice about a removed channel must go out before the link does, or a thief can silence it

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
- `src/lib/server/notifications/channel-linking.ts` — Linking and unlinking, each a security event for the channels connected before it ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/notifications/channel-linking.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/notifications/channel-linking.ts))

## Evidence

_What each check covers and its current result (generated ledger)._

- unit-test `src/lib/server/notifications/channels/outbound-channels.test.ts` — supports claims only (passed, current; covers no invariant) · claims: Without its credential each of email, Telegram and Discord fails for good and calls nobody; a refused recipient is final, an outage or timeout is retryable. Email repeats the delivery id as Idempotency-Key and Discord as an enforced nonce; a full batch of timed-out sends ends inside the claim lease and the sweep's function limit. The email body is HTML-escaped. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/notifications/channels/outbound-channels.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/notifications/channels/outbound-channels.test.ts))
- db-test `src/lib/server/notifications/channel-linking.pglite.test.ts` — supports claims only (passed, current; covers no invariant) · claims: Linking, unlinking or adding a push device alerts every channel connected before the change; an unlinked channel is told before its link is removed. One chat or Discord account belongs to one user, and a working link is never replaced by a new one. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/notifications/channel-linking.pglite.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/notifications/channel-linking.pglite.test.ts))

## Proof

- [`/showcases/notifications/channels`](/showcases/notifications/channels)

## Relationships

**References (context only, never a step)**

- [Crossing contract](/docs/pattern-library/crossing-contract) — One crossing per channel: each provider has its own secret, limit and gap.

**Applies (principles to review the work against)**

- [Secure by Design](/docs/pattern-library/secure-by-design) — Records that add a connection, a secret, an endpoint or stored personal data answer its seven questions in order, and write down an answer that does not hold.

**Assumes (platform conventions in scope)**

- [Multi-client core](/docs/pattern-library/multi-client-core) — Server-side records put their logic in a framework-free domain module behind thin adapters (UI, AI tools, REST, jobs).

**Part of**

- [Account setup as a small game](/docs/pattern-library/account-setup) (conditional)
- [Notification router, outbox and delivery worker](/docs/pattern-library/notification-outbox) (required)


---

_Machine-readable record: `notification-channels` in `pattern-library/registry.json`._
