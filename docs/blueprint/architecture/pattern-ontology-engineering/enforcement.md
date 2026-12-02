# Future development and enforcement

The goal: correct work is what the gate accepts, so nobody has to remember a long instruction list.

## Gates (✓ = exists; Slice 7 inventory: [enforcement-inventory.md](./enforcement-inventory.md))

| Gate | What it checks | Deterministic? | Slice |
|---|---|---|---|
| ✓ Structural schema | shape, kebab ids, enums, per-tier depth | yes | — |
| ✓ Referential integrity | refs exist, anchors render, showcase hrefs registered, decision/node-kind/lab ids resolve | yes | — |
| ✓ Derived freshness | pages, skills, excerpts, stdio bundle, App views (`*:check`) | yes | — |
| ✓ Relationship validity | typed targets exist, no self, one type per pair, `specializes` ≤ 1, optional ⇒ `when`, principle never a step target, baseline never a target | yes | 2 |
| ✓ Union acyclicity | `builds_on ∪ composes ∪ specializes` | yes | 2 |
| ✓ Contradictions | alternative id ≠ constituent/prerequisite of the same record | yes | 2 |
| ✓ Needs evidence (import scan) | code refs importing infra adapters ⇒ declared or inherited need; allow-list with reason | yes | 1 |
| ✓ AE consistency | node-kind needs ⊆ transitive needs of its patterns | yes | 1 |
| Anatomy per kind/tier | §C.6 table | yes | 2/6 |
| ✓ Evidence | test refs inside a vitest project; maturity derived, never authored | yes | 4 |
| ✓ Volatile facts | no numerals in titles (allow-list); counts in prose bound or removed | yes | 1/7 |
| ✓ Single graph implementation | architecture test: closure/inverse code only in `pattern-graph.ts` | yes | 2 |
| ✓ Cross-surface consistency | catalog, explorer, `/showcases/mcp`, skills report the same counts | yes | 6 |
| ✓ Cross-transport parity | 9 tools on stdio and hosted, same text | yes | 3 |
| Bench freshness | bench results carry the registry digest they ran on; nothing fails when it is stale (a reader compares it) | partial | 1 |
| ✓ Retired terms | read from `docs/naming.md` "Retired terms the gate enforces" (a dedicated table: the Retired column names words retired for one concept, so it is not matchable); stale exemptions fail; the exemption count is stated | yes | 7 |
| ✓ Overlap report | capability collisions, near-duplicates, shared code, combined responsibilities, isolation, repeated constituents, applicability (`bun run patterns:overlap`) | advisory, never a gate | 7 |
| ✓ Projection correspondence | `attach.ts`: own and inherited invariant ids, evidence ids and kinds, recognized states, summary counts | yes | 7 |
| ✓ Workflow page references | known non-principle targets, one relationship per page and record, constituent rules, every page declared | yes | 7 |
| Edge type, kind, merge choices, golden sets | — | **human judgement** (review checkpoint) | — |

## Procedures

Moved, so there is one: the authoring lifecycle is [`pattern-library/README.md` → Authoring](../../../../pattern-library/README.md#authoring) (Slice 7), with executable examples in `pattern-library/authoring.test.ts`.
