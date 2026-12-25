---
title: "Data Movement Efficiency"
description: "Cost-Efficient Design read for the bytes that cross a boundary (browser and CDN, function and database, process and service, build and deployment): counted…"
category: "Architecture & Request Pipeline"
---

# Data Movement Efficiency

> Generated from `pattern-library/registry.json` — do not edit by hand; change the registry and run `bun run patterns:build`.

**Kind:** principle — apply it to the work; it builds nothing and is never a step to build first

**Category:** Architecture & Request Pipeline · **Tier:** deep · **Maturity (derived):** demonstrated · 0/5 invariants verified, 5 partial · **Risk:** low — a review lens with one census reader; the records it references carry the delivery code

Cost-Efficient Design read for the bytes that cross a boundary (browser and CDN, function and database, process and service, build and deployment): counted per useful operation, decoded and encoded apart, per class of bytes. Data moves only when the operation that uses it runs, is selected and limited where it lives, crosses once, and every class of bytes is held by a ceiling on the built output. Judged with Data Computation Efficiency on the whole operation: moving less often computes more.

**When to use:** Read before adding a resource to a page, a query or an API response, a parameter that carries a large value, or a cache in front of a transfer; and when a page view, a search or a tool call is measured for what it moves.

**Capabilities:** bytes per useful operation · transfer triggered by use · selection at the source · ceilings per class of bytes

[Explore its composition, dependencies, evidence and adoption plan](/ontology/data-movement-efficiency)

## Avoid when

- The bytes are a small share of an operation dominated by computation or by a person's wait: measure the whole operation first
- Moving less would need more work on a device that cannot afford it, such as a large decode in the browser of a low-end phone

## Alternatives

- **A size budget per file** — prefer when one artifact dominates every view and its size is the whole question
- **The provider's bandwidth report** — prefer when the question is what was billed, not what one operation moves

## Docs

- [docs/foundation/cost-efficient-design.md#data-movement-and-data-computation](/docs/foundation/cost-efficient-design) — The method both lenses share, the measured page view and the trade-offs ([GitHub](https://github.com/ApeDevil/v10r/blob/main/docs/foundation/cost-efficient-design.md) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/docs/foundation/cost-efficient-design.md))

## Code

- `src/lib/ced/movement-census.ts` — Reads a measured operation by class of bytes: moved before use, outside a ceiling, encodings unknown ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/ced/movement-census.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/ced/movement-census.ts))
- `src/lib/server/blog/queries.ts` — listPosts reads only the listed columns of one revision per post, at the source ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/blog/queries.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/blog/queries.ts))
- `src/lib/state/search.svelte.ts` — The search shard loads on the palette's first use, once per locale ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/state/search.svelte.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/state/search.svelte.ts))
- `src/lib/server/perf/served-file-class.ts` — Every served file in one class with a ceiling; an undeclared kind fails the snapshot ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/perf/served-file-class.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/perf/served-file-class.ts))

## Evidence

_What each check covers and its current result (generated ledger; proven = every declared invariant is verified by applicable, current evidence; not mathematical proof and not a claim of universal correctness)._

- unit-test `src/lib/ced/movement-census.test.ts` (1 selected test group) — partially verifies (passed, current) · covers moved-when-used (partly), every-class-bounded (partly) · claims: A census with a transfer needed by an interaction, and classes outside the declared ceilings, reports both; an unobserved encoding stays unknown and the encoded total is marked incomplete. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/ced/movement-census.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/ced/movement-census.test.ts))
- db-test `src/lib/server/blog/queries.pglite.test.ts` (1 selected test group) — partially verifies (passed, current) · covers selected-at-source (partly) · claims: The statement listPosts sends for the latest revisions selects no body column and returns over ten times fewer bytes than the same rows with every column. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/blog/queries.pglite.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/blog/queries.pglite.test.ts))
- unit-test `src/lib/state/search.svelte.test.ts` (1 selected test group) — partially verifies (passed, current) · covers moved-when-used (partly) · claims: Setting the locale, an empty query or a reset moves nothing; the first palette use loads the active locale's shard once, and a locale change aborts a pending one. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/state/search.svelte.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/state/search.svelte.test.ts))
- unit-test `src/lib/server/perf/served-file-class.test.ts` (1 selected test group) — partially verifies (passed, current) · covers every-class-bounded (partly) · claims: Every kind the built output serves falls in exactly one class, and a served kind no class declares fails rather than leaving bytes outside every ceiling. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/perf/served-file-class.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/perf/served-file-class.test.ts))
- db-test `src/lib/server/retrieval/tiers/graph.pglite.test.ts` (1 selected test group) — partially verifies (passed, current) · covers sent-once (partly) · claims: The seed statement carries the query vector once and returns the same seeds, order and distances as binding it twice. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/retrieval/tiers/graph.pglite.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/retrieval/tiers/graph.pglite.test.ts))
- unit-test `scripts/build/static-delivery-routes.test.ts` (1 selected test group) — partially verifies (passed, current) · covers declared-type (partly) ([GitHub](https://github.com/ApeDevil/v10r/blob/main/scripts/build/static-delivery-routes.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/scripts/build/static-delivery-routes.test.ts))
- db-test `src/lib/server/ai/eval/turn-history-read.pglite.test.ts` (2 selected test groups) — partially verifies (passed, current) · covers selected-at-source (partly) ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/ai/eval/turn-history-read.pglite.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/ai/eval/turn-history-read.pglite.test.ts))
- db-test `src/lib/server/retrieval/tiers/contextual.pglite.test.ts` (1 selected test group) — partially verifies (passed, current) · covers selected-at-source (partly) ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/retrieval/tiers/contextual.pglite.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/retrieval/tiers/contextual.pglite.test.ts))
- unit-test `src/lib/server/ai/trace/snapshot-frames.test.ts` (1 selected test group) — partially verifies (passed, current) · covers sent-once (partly) ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/ai/trace/snapshot-frames.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/ai/trace/snapshot-frames.test.ts))
- unit-test `src/lib/glyphs/upload-ranges.test.ts` (1 selected test group) — partially verifies (passed, current) · covers sent-once (partly) ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/glyphs/upload-ranges.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/glyphs/upload-ranges.test.ts))
- unit-test `src/lib/server/cache/concurrent-reads.test.ts` (1 selected test group) — partially verifies (passed, current) · covers sent-once (partly) ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/cache/concurrent-reads.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/cache/concurrent-reads.test.ts))

## Invariants

- `moved-when-used` [partially verified] Data crosses a boundary only when the operation that uses it runs: a view does not fetch what only an interaction needs, and a lazily loaded resource's first caller is that interaction.
- `selected-at-source` [partially verified] The source returns only the columns and rows the operation uses: projection and limit are applied where the data lives, before it moves, not after it arrives.
- `every-class-bounded` [partially verified] Every class of moved bytes (script, style, document, data, font, image, icon, model) is measured per useful operation on the built output and held by a ceiling; a class that no ceiling holds is reported, not assumed small.
- `sent-once` [partially verified] A large value (a vector, a document, a payload) crosses a boundary once per statement or request; a second use refers to the first instead of carrying the bytes again.
- `declared-type` [partially verified] Every file the build publishes declares a content type the delivery layer can compress; an extensionless file is declared, never left to a default such as application/octet-stream.

## Emulation notes

- Measure one useful operation on the built output, not files: list each transfer with its class, who needs it (the view or an interaction), decoded bytes and encoded bytes, and mark an encoding you estimated or could not observe. src/lib/ced/movement-census.ts reads such a list.
- Give every class of bytes a ceiling where the build measures it. A ratchet on scripts alone let a 407 KB favicon and a 287 KB search index on every page go unnoticed here; once both moved only when used (a 2 KB raster, the index on the palette's first use) a cold view moved a third fewer decoded bytes (1,949 to 1,288 KB on /ced).
- Count requests as well as bytes. After that third came off, a cold view still made about 130 requests, four in five of them script chunks, and a CDN that bills or caps by request is bound by the count, not the size. Grouping chunks by route created import cycles that crashed hydration (#239): check the chunk graph and the console, not only bytes.
- Declare a content type the delivery layer compresses for every prerendered non-HTML file; an extensionless file may be served as application/octet-stream and moved uncompressed.
- Choose the encoding by how often a body is encoded against how often it is served: the highest level once at build time for immutable files, a cheap level per request for dynamic bodies.

## Relationships

**Specializes (its invariants hold here; it is never built twice)**

- [Cost-Efficient Design](/docs/pattern-library/cost-efficient-design) — The seven questions read for one family of resources per unit, the bytes that cross a boundary; it keeps the principle's model, order and contracts and adds the rules of movement.

**References (context only, never a step)**

- [Data Computation Efficiency](/docs/pattern-library/data-computation-efficiency) — The complement: a design that moves less often computes more, so the two are judged together on the whole operation.
- [Performance budget and ratchet](/docs/pattern-library/performance-budget-ratchet) — Where a ceiling per class of bytes lives; since #120 it holds every class the built output serves.
- [Query budget and N+1 proof](/docs/pattern-library/query-budget) — Round trips per operation at the database boundary; this adds the bytes each one carries.
- [Asset delivery pipeline](/docs/pattern-library/asset-delivery-pipeline) — Delivery representations derived from canonical originals: the encoding and size of an asset chosen once, at build time.
- [Static delivery](/docs/pattern-library/static-delivery) — A file is moved by the CDN and cached by the client, with no function between; immutable hashed files are the cheapest reuse.
- [Hierarchical cache](/docs/pattern-library/hierarchical-cache) — Reuse of data already moved, where asking the cache costs less than moving it again.
- [Resource-consumption contract](/docs/pattern-library/resource-consumption-contract) — Unknown is not zero: an encoding nobody observed is unknown, and a total over the known lines is a lower bound.

**Assumes (platform conventions in scope)**

- [Multi-client core](/docs/pattern-library/multi-client-core) — Server-side records put their logic in a framework-free domain module behind thin adapters (UI, AI tools, REST, jobs); they assume this layering instead of rebuilding it.

**Referenced by**

- [Read aloud](/docs/pattern-library/read-aloud)
- [Adaptive feature supply](/docs/pattern-library/adaptive-feature-supply)
- [Data Computation Efficiency](/docs/pattern-library/data-computation-efficiency)
- [Data Meaning Efficiency](/docs/pattern-library/data-meaning-efficiency)
- [Scale-Appropriate Architecture](/docs/pattern-library/scale-appropriate-architecture)
- [Cost-Efficient Design](/docs/pattern-library/cost-efficient-design)


---

_Machine-readable record: `data-movement-efficiency` in `pattern-library/registry.json`._
