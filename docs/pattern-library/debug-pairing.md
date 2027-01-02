---
title: "Cross-device debug pairing"
description: "Links your phone to your computer for a short time to follow what the phone does."
category: "Admin & Privacy"
---

# Cross-device debug pairing

> Generated from `pattern-library/registry.json` — change it there and run `bun run patterns:build`.

_Index card — the docs below are the canonical explanation._

**Kind:** pattern — build it in the target project

**Category:** Admin & Privacy · **Tier:** light · **Maturity (derived):** demonstrated (health: 1 unverified-showcase) · **Risk:** medium — HMAC cookie and code claiming must resist forgery/replay

A short-lived, single-use pairing code and QR flow that attributes a phone's anonymous pageviews to an admin's identity via an HMAC-signed cookie, without logging the phone in.

**When to use:** Use when an admin needs to test the live site on a second device and see its activity attributed on the dashboard.

**Capabilities:** pairing code · hmac cookie · qr flow

[Explore its composition, dependencies, evidence and adoption plan](/ontology/debug-pairing)

**Needs:** required relational-db

## Avoid when

- The phone needs the admin's rights: the cookie attributes activity and grants nothing

## Docs

- [docs/blueprint/admin/pairing.md](/docs/blueprint/admin/pairing) ([GitHub](https://github.com/ApeDevil/v10r/blob/main/docs/blueprint/admin/pairing.md) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/docs/blueprint/admin/pairing.md))

## Code

- `src/lib/server/pairing/` ([GitHub](https://github.com/ApeDevil/v10r/tree/main/src/lib/server/pairing) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/tree/main/src/lib/server/pairing))

## Evidence

_What each check covers and its current result (generated ledger)._

- unit-test `src/lib/server/pairing/cookie.test.ts` — supports claims only (passed, current; covers no invariant) · claims: verifyOwnerCookie round-trips a freshly signed cookie, including an admin id containing dots. It returns null for a tampered payload, a flipped signature character, an expired cookie, a cookie signed before PAIRING_SECRET rotated, and a ticket signed for another subkey purpose. Malformed input returns null rather than a partial payload. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/pairing/cookie.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/pairing/cookie.test.ts))
- db-test `src/lib/server/pairing/codes.pglite.test.ts` — supports claims only (passed, current; covers no invariant) · claims: One of two simultaneous claims wins; expired, spent, unknown and misshapen codes are refused with a reason however often retried; revoking kills an unclaimed code and untags a phone that already claimed it, for its own admin only. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/pairing/codes.pglite.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/pairing/codes.pglite.test.ts))

## Proof

- `/pair/[code]` (app route, outside the showcase catalog)

## Relationships

**Applies (principles to review the work against)**

- [Secure by Design](/docs/pattern-library/secure-by-design) — Records that add a connection, a secret, an endpoint or stored personal data answer its seven questions in order, and write down an answer that does not hold.

**Assumes (platform conventions in scope)**

- [Multi-client core](/docs/pattern-library/multi-client-core) — Server-side records put their logic in a framework-free domain module behind thin adapters (UI, AI tools, REST, jobs).


---

_Machine-readable record: `debug-pairing` in `pattern-library/registry.json`._
