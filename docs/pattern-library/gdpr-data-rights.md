---
title: "GDPR data rights"
description: "One report of the personal data the app holds about a user, and erasure of the account across Postgres, the graph and object storage. A gate fails when a…"
category: "Admin & Privacy"
---

# GDPR data rights

> Generated from `pattern-library/registry.json` — do not edit by hand; change the registry and run `bun run patterns:build`.

_Index card — the docs below are the canonical explanation; deep-tier pattern pages additionally carry invariants and emulation notes._

**Kind:** pattern — build it in the target project

**Category:** Admin & Privacy · **Tier:** light · **Maturity (derived):** demonstrated (health: 4 unverified-showcase) · **Risk:** medium — legal-compliance surface; incomplete data collection breaches GDPR obligations

One report of the personal data the app holds about a user, and erasure of the account across Postgres, the graph and object storage. A gate fails when a table with a user_id column, or an owning foreign key to the user, is neither read by the report nor registered with the reason; the register also names the known gaps. Erasure removes outside copies first and the account row last, so a store that cannot confirm deletion stops it and it can run again. A visitor page shows cookie state, live request metadata and the same report.

**When to use:** Use whenever a new domain stores personal data and must be reflected in access, portability or erasure requests, and when visitors should see what analytics has captured about them.

**Capabilities:** data aggregation · export · erasure · gdpr transparency · data access request

[Explore its composition, dependencies, evidence and adoption plan](/ontology/gdpr-data-rights)

**Needs:** required relational-db · conditional graph-db (when user content is also projected into a graph store that erasure must reach), object-storage (when users own stored files (avatars, uploads) that export and erasure must reach) · v10r's implementation uses key-value-store

## Avoid when

- Personal data sits in tables keyed only by an email or a session — the coverage gate recognises user_id columns and foreign keys to the user, so classify those tables by hand

## Docs

- [docs/blueprint/app-shell/user-account.md](/docs/blueprint/app-shell/user-account) ([GitHub](https://github.com/ApeDevil/v10r/blob/main/docs/blueprint/app-shell/user-account.md) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/docs/blueprint/app-shell/user-account.md))
- [docs/stack/capabilities/gdpr.md](/docs/stack/gdpr) ([GitHub](https://github.com/ApeDevil/v10r/blob/main/docs/stack/capabilities/gdpr.md) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/docs/stack/capabilities/gdpr.md))

## Code

- `src/lib/server/privacy/` ([GitHub](https://github.com/ApeDevil/v10r/tree/main/src/lib/server/privacy) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/tree/main/src/lib/server/privacy))
- `src/lib/server/privacy/mutations.ts` — Erasure: list, delete outside copies, lock the account and look again, account last ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/privacy/mutations.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/privacy/mutations.ts))
- `src/lib/server/privacy/report.ts` — The report ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/privacy/report.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/privacy/report.ts))
- `src/routes/api/account/` ([GitHub](https://github.com/ApeDevil/v10r/tree/main/src/routes/api/account) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/tree/main/src/routes/api/account))
- `src/lib/server/db/user/` — User management — User account routes and server-side data access covering profile, settings, notifications, security, and GDPR data export. Use when building or modifying the account area where users manage their own identity, security factors, and personal data. ([GitHub](https://github.com/ApeDevil/v10r/tree/main/src/lib/server/db/user) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/tree/main/src/lib/server/db/user))
- `src/lib/server/analytics/` — Visitor "my data" transparency — An authenticated "Your data" page streams cookie state, live request metadata, and a full collectUserData report so a visitor can see what analytics has captured about them. Use when a product needs a self-service transparency/export view satisfying a GDPR Art. 15 access request. ([GitHub](https://github.com/ApeDevil/v10r/tree/main/src/lib/server/analytics) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/tree/main/src/lib/server/analytics))

## Evidence

_What each check covers and its current result (generated ledger; proven = every declared invariant is verified by applicable, current evidence; not mathematical proof and not a claim of universal correctness)._

- db-test `src/lib/server/privacy/privacy.pglite.test.ts` (3 selected test groups) — supports claims only (passed, current; covers no invariant) · claims: The report carries no token values or earlier full addresses and no other user's events. Deleting the user removes sessions, accounts and the signed-in behaviour rows, and can be repeated. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/privacy/privacy.pglite.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/privacy/privacy.pglite.test.ts))
- db-test `src/lib/server/privacy/report-coverage.gate.pglite.test.ts` (1 selected test group) — supports claims only (passed, current; covers no invariant) · claims: Every user-owned table is read by the report or listed with the reason it is not; a new unlisted table fails the gate. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/privacy/report-coverage.gate.pglite.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/privacy/report-coverage.gate.pglite.test.ts))
- db-test `src/lib/server/privacy/erasure-fence.pglite.test.ts` (2 selected test groups) — supports claims only (passed, current; covers no invariant) · claims: Erasure stops with the account intact when the graph or object store cannot confirm deletion, and a retry completes it. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/privacy/erasure-fence.pglite.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/privacy/erasure-fence.pglite.test.ts))
- db-test `src/lib/server/privacy/mutations.pglite.test.ts` (2 selected test groups) — supports claims only (passed, current; covers no invariant) · claims: Erasure deletes what belongs to the user alone and clears their name from records that stay. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/privacy/mutations.pglite.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/privacy/mutations.pglite.test.ts))
- db-test `src/lib/server/privacy/analytics-session.pglite.test.ts` (2 selected test groups) — supports claims only (passed, current; covers no invariant) · claims: A visitor reads and erases only the session their cookie names, never a colliding visitor's. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/privacy/analytics-session.pglite.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/privacy/analytics-session.pglite.test.ts))

## Proof

- [`/showcases/privacy/data`](/showcases/privacy/data)
- [`/showcases/privacy/rights`](/showcases/privacy/rights)
- [`/showcases/auth/users`](/showcases/auth/users) — User management
- [`/showcases/analytics/my-data`](/showcases/analytics/my-data) — Visitor "my data" transparency

## Relationships

**Assumes (platform conventions in scope)**

- [Multi-client core](/docs/pattern-library/multi-client-core) — Server-side records put their logic in a framework-free domain module behind thin adapters (UI, AI tools, REST, jobs); they assume this layering instead of rebuilding it.


---

_Machine-readable record: `gdpr-data-rights` in `pattern-library/registry.json`._
