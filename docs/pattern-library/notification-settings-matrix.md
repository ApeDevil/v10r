---
title: "Settings matrix"
description: "Lets people choose which messages reach them, and where."
category: "Notifications"
---

# Settings matrix

> Generated from `pattern-library/registry.json` — change it there and run `bun run patterns:build`.

_Index card — the docs below are the canonical explanation._

**Kind:** pattern — build it in the target project

**Category:** Notifications · **Tier:** light · **Maturity (derived):** demonstrated (health: 1 unverified-showcase) · **Risk:** low — user-scoped preference writes only

The settings UI renders a channel-by-notification-type matrix backed by a form schema, letting a user toggle which channels receive which notification types. Push starts on, chat and email start off, and security notices have no switch.

**When to use:** Use when users need granular per-channel, per-type control over which notifications they receive.

**Capabilities:** settings matrix · channel preferences

[Explore its composition, dependencies, evidence and adoption plan](/ontology/notification-settings-matrix)

**Needs:** required relational-db

## Alternatives

- **A row per user, type and channel** — prefer when types or channels are added at run time, so a column per cell would mean a migration each time

## Docs

- [docs/blueprint/notifications/settings.md](/docs/blueprint/notifications/settings) ([GitHub](https://github.com/ApeDevil/v10r/blob/main/docs/blueprint/notifications/settings.md) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/docs/blueprint/notifications/settings.md))

## Code

- `src/lib/schemas/app/notification-settings.ts` — The form's cells ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/schemas/app/notification-settings.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/schemas/app/notification-settings.ts))
- `src/lib/server/db/schema/notifications/notification-settings.ts` — One row per user, one column per cell ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/db/schema/notifications/notification-settings.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/db/schema/notifications/notification-settings.ts))
- `src/lib/server/notifications/router.ts` — channelsForSettings: the matrix as the sender reads it ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/notifications/router.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/notifications/router.ts))

## Evidence

_What each check covers and its current result (generated ledger)._

- unit-test `src/lib/server/notifications/settings-matrix.test.ts` — supports claims only (passed, current; covers no invariant) · claims: Form, stored row and router describe the same cells except security, which has no switch, and each toggle switches exactly its own channel for its own type. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/notifications/settings-matrix.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/notifications/settings-matrix.test.ts))
- unit-test `src/lib/server/notifications/router.test.ts` — supports claims only (passed, current; covers no invariant) · claims: Security alerts route to every channel, through a global mute and the never digest as well; types without a push column never route to push. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/notifications/router.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/notifications/router.test.ts))
- db-test `src/lib/server/notifications/new-account-emails.pglite.test.ts` — supports claims only (passed, current; covers no invariant) · claims: A new account that signs in with Google, GitHub or a passkey and receives a notice of every type is sent an email for the security notice only. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/notifications/new-account-emails.pglite.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/notifications/new-account-emails.pglite.test.ts))

## Proof

- `/account/notifications/settings` (app route, outside the showcase catalog)

## Relationships

**Assumes (platform conventions in scope)**

- [Multi-client core](/docs/pattern-library/multi-client-core) — Server-side records put their logic in a framework-free domain module behind thin adapters (UI, AI tools, REST, jobs).

**Part of**

- [Notification router, outbox and delivery worker](/docs/pattern-library/notification-outbox) (required)


---

_Machine-readable record: `notification-settings-matrix` in `pattern-library/registry.json`._
