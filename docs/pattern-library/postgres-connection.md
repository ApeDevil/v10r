---
title: "Postgres client and connection"
description: "Connects the app to its main database."
category: "Databases & Storage"
---

# Postgres client and connection

> Generated from `pattern-library/registry.json` — change it there and run `bun run patterns:build`.

_Index card — the docs below are the canonical explanation._

**Kind:** pattern — build it in the target project

**Category:** Databases & Storage · **Tier:** light · **Maturity (derived):** implemented (health: 1 unverified-showcase) · **Risk:** medium — external managed service (Neon Postgres)

Sets up the Drizzle client for PostgreSQL using the Neon serverless driver as the app's single database connection entrypoint.

**When to use:** Reach for it whenever server-side code needs a database handle to run Drizzle queries.

**Capabilities:** db connection · serverless driver

[Explore its composition, dependencies, evidence and adoption plan](/ontology/postgres-connection)

**Needs:** required relational-db (pinned: postgres)

## Avoid when

- An edge runtime that forbids sockets outliving a request — open and close the pool inside each request instead

## Alternatives

- **A TCP driver (pg, postgres.js) with an ordinary pool** — prefer when the server is long-lived, or the database is not Neon

## Docs

- [docs/blueprint/db/relational.md](/docs/blueprint/db/relational) ([GitHub](https://github.com/ApeDevil/v10r/blob/main/docs/blueprint/db/relational.md) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/docs/blueprint/db/relational.md))
- [docs/stack/data/postgres.md](/docs/stack/postgres) ([GitHub](https://github.com/ApeDevil/v10r/blob/main/docs/stack/data/postgres.md) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/docs/stack/data/postgres.md))

## Code

- `src/lib/server/db/index.ts` ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/db/index.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/db/index.ts))

## Proof

- [`/showcases/db/relational/connection`](/showcases/db/relational/connection)

## Relationships

**References (context only, never a step)**

- [Crossing contract](/docs/pattern-library/crossing-contract) — Its crossing: what the database connection carries, who may open it, and what stays weak.

**Applies (principles to review the work against)**

- [Secure by Design](/docs/pattern-library/secure-by-design) — Records that add a connection, a secret, an endpoint or stored personal data answer its seven questions in order, and write down an answer that does not hold.

**Assumes (platform conventions in scope)**

- [Multi-client core](/docs/pattern-library/multi-client-core) — Server-side records put their logic in a framework-free domain module behind thin adapters (UI, AI tools, REST, jobs).


---

_Machine-readable record: `postgres-connection` in `pattern-library/registry.json`._
