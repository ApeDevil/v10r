---
title: "Neo4j connection"
description: "Connects the app to a graph database, which stores how things are linked."
category: "Databases & Storage"
---

# Neo4j connection

> Generated from `pattern-library/registry.json` — change it there and run `bun run patterns:build`.

_Index card — the docs below are the canonical explanation._

**Kind:** pattern — build it in the target project

**Category:** Databases & Storage · **Tier:** light · **Maturity (derived):** demonstrated (health: 1 unverified-showcase) · **Risk:** medium — external managed service (Neo4j Aura)

Connects to a managed Neo4j Aura database over its HTTP Query API via fetch, with no driver, session, or connection pool.

**When to use:** Reach for it when server code needs to execute Cypher queries against the graph store.

**Capabilities:** db connection · http query api

[Explore its composition, dependencies, evidence and adoption plan](/ontology/neo4j-connection)

**Needs:** required graph-db (pinned: neo4j)

## Alternatives

- **The official Neo4j driver over Bolt** — prefer when the runtime has a supported driver and needs multi-statement transactions, causal bookmarks or high throughput

## Docs

- [docs/blueprint/db/graph.md](/docs/blueprint/db/graph) ([GitHub](https://github.com/ApeDevil/v10r/blob/main/docs/blueprint/db/graph.md) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/docs/blueprint/db/graph.md))
- [docs/stack/data/neo4j.md](/docs/stack/neo4j) ([GitHub](https://github.com/ApeDevil/v10r/blob/main/docs/stack/data/neo4j.md) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/docs/stack/data/neo4j.md))

## Code

- `src/lib/server/graph/index.ts` — cypher(): sends maxExecutionTime and never sends twice; after a lost answer the outcome is unknown ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/graph/index.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/graph/index.ts))
- `src/lib/server/graph/errors.ts` ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/graph/errors.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/graph/errors.ts))
- `src/lib/server/graph/config.ts` ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/graph/config.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/graph/config.ts))

## Evidence

_What each check covers and its current result (generated ledger)._

- unit-test `src/lib/server/graph/index.test.ts` — supports claims only (passed, current; covers no invariant) · claims: Every request carries a server-side execution bound and is never resent without it. With a stubbed fetch, a body cut off after the headers is reported as unanswered, so the caller treats a write as uncertain; a complete body that is not JSON is malformed. Credentials never appear in a raised error. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/graph/index.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/graph/index.test.ts))

## Proof

- [`/showcases/db/graph/connection`](/showcases/db/graph/connection)

## Relationships

**References (context only, never a step)**

- [Crossing contract](/docs/pattern-library/crossing-contract) — Its crossing: a store reached over HTTP with one password, answered question by question.

**Applies (principles to review the work against)**

- [Secure by Design](/docs/pattern-library/secure-by-design) — Records that add a connection, a secret, an endpoint or stored personal data answer its seven questions in order, and write down an answer that does not hold.

**Assumes (platform conventions in scope)**

- [Multi-client core](/docs/pattern-library/multi-client-core) — Server-side records put their logic in a framework-free domain module behind thin adapters (UI, AI tools, REST, jobs).

**Referenced by**

- [Graph traversal](/docs/pattern-library/graph-traversal)


---

_Machine-readable record: `neo4j-connection` in `pattern-library/registry.json`._
