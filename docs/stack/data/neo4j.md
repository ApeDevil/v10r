# Neo4j

Graph database (nodes/relationships/Cypher), hosted on **Neo4j Aura**. Backs the Graph RAG retrieval pipeline. See the `db-graph` skill for Cypher patterns.

## Why was it chosen?

- 5+ level traversals stay linear where recursive SQL goes exponential — the RAG pipeline walks the entity graph deeply.

See [vendors.md](../vendors.md#neo4j-aura) for pricing, free tier limits, and provider alternatives.

## Known limitations

- No native horizontal sharding — vertical scaling only; single writer.
- Relationship-type limit: 65K maximum.
- Aura free tier: one instance.

## Aura free tier: auto-pause & resume

A free Aura instance pauses after a period of inactivity. The first query after a pause pays a resume cost on top of normal query latency:

| Tier | Latency | Meaning |
|------|---------|---------|
| Warm | < 200ms | Instance was already running |
| Waking | 200ms – 2s | Instance was resuming from pause |
| Cold start | > 2s | Instance was fully paused; full resume can take 10–30s |

Live at `/showcases/db/graph/connection` — click Re-test right after a cold start to watch the same instance settle into the Warm tier.

## Shared instance, tenant isolation

Aura free = **one database**, so a single instance holds two graphs at once:

- the public **"Tech Stack" demo graph** — labels `Layer`, `Technology`, `Concept`, `Showcase`
- the per-owner **retrieval graph** — `:Entity` / `:Chunk`, owned via an `ownerId` property

The full vocabulary is under [Vocabulary](#vocabulary).

A public, unauthenticated showcase visitor must never read another user's RAG data. Two guards enforce that:

- **Label-scoping.** Every public showcase query (`src/lib/server/showcases/graph/queries.ts`) is constrained to the demo labels `graph/schema.ts` declares — no `CALL db.labels()`, no unscoped `MATCH (n)`. A leaked `:Entity` id returns null.
- **Admin gating.** The arbitrary-Cypher REPL and the reseed action can't be label-constrained, so both are gated behind `isAdmin`.

RAG retrieval paths (`graph/retrieval/queries.ts` + the retrieval tiers) were already owner-scoped by `ownerId` — no change there.

**Don't copy this naively.** An emulating project must either run the demo graph on a **separate instance** or replicate the label-scoping. A shared instance with unscoped public queries leaks tenant data.

## Vocabulary

Declared once in `src/lib/server/graph/schema.ts`; setup (`db:neo4j-setup`, the demo reseed) derives
its constraints and indexes from it, the demo reads scope to its demo labels, and
`src/lib/server/graph/schema.gate.test.ts` fails when Cypher, this table or a write-only relationship
drifts from it. A name means one thing across both graphs.

| Name | Kind | Graph | Identity / meaning |
|---|---|---|---|
| `:Chunk` | label | retrieval | `pgId` (a `retrieval.chunk` row); scoped by `ownerId`; `documentId` names its document |
| `:Entity` | label | retrieval | `(name, ownerId)`; per-document contributions in `sourceDocumentIds` |
| `MENTIONS` | relationship | retrieval | `Chunk → Entity`; seeds tier-3 expansion |
| `RELATED_TO` | relationship | retrieval | `Entity → Entity`; identity includes its `type` property |
| `:Layer` | label | demo | `name` |
| `:Technology` | label | demo | `name` |
| `:Concept` | label | demo | `name` |
| `:Showcase` | label | demo | `name` |
| `BELONGS_TO` | relationship | demo | `Technology → Layer` |
| `DEPENDS_ON` | relationship | demo | `Technology → Technology` |
| `IMPLEMENTS` | relationship | demo | `Technology → Concept` |
| `INTEGRATES_WITH` | relationship | demo | `Technology → Technology` |
| `DEMONSTRATES` | relationship | demo | `Showcase → Technology` |
| `REQUIRES` | relationship | demo | `Concept → Concept` |

**Retired (Stage 8C, R-4/R-6).** `:Resource` and its `PART_OF` edges (the write-only catalog
projection), `HAS_CHILD` and `NEXT_CHUNK` between chunks (chunk hierarchy and order live in Postgres,
which tier 2 reads), the unused `entity_search` fulltext and `entity_type` indexes, and the
`resource_id` constraint. Nothing writes or creates them any more; removing what a live instance still
holds is a separately authorized graph operation (release checklist), never a side effect of a deploy.

## Related

- [postgres.md](./postgres.md) - Relational data
- [drizzle.md](./drizzle.md) - PostgreSQL ORM
- [../ai/ai-sdk.md](../ai/ai-sdk.md) - Graph RAG integration
