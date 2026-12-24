# Data Computation Efficiency

> Generated from `pattern-library/registry.json` by `scripts/agent-skills/build.ts` — do not edit; change the registry and run `bun run skills:build`.

**Kind:** principle — apply it to the work; it builds nothing and is never a step to build first

**Category:** Architecture & Request Pipeline · **Tier:** deep · **Maturity (derived):** demonstrated · 0/5 invariants verified, 3 partial · **Risk:** low — a review lens; the records it references carry the code

Cost-Efficient Design read for the work done on data (in the browser, the build, a function, the database), measured per useful operation in each layer's own unit. Expensive per-row output is computed for the rows returned, a rewrite waits for the plan or profile that shows the cost it removes and an equal output, the largest measured layer is worked on first, and every delivery mode states the work left when nothing else runs. Reuse and placement are held by the records it references; judged with Data Movement Efficiency on the whole operation.

**When to use:** Read before adding a computation to a request path, a render or a query, before rewriting one for speed or cost, and before choosing whether work runs in the browser, the build, a function or the database.

**Capabilities:** computation per useful operation · expensive output after the limit · plan before rewrite · runtime floor per delivery mode

[Explore its composition, dependencies, evidence and adoption plan](https://www.v10r.dev/ontology/data-computation-efficiency)

## Avoid when

- The work runs once per change in the build and nobody waits for it: the saving is a developer's minute, not a cost per use
- Doing less would change the output, and the output is the product: that is a product decision, not an efficiency

## Alternatives

- **Profiling on demand** — prefer when one slow operation is known and its cause is the only question
- **Caching the result** — prefer when the computation is pure, its inputs change rarely and recomputing costs more than asking the cache

## Docs

- `docs/foundation/cost-efficient-design.md#data-movement-and-data-computation` — The method both lenses share, the measured readings and the trade-offs ([GitHub](https://github.com/ApeDevil/v10r/blob/main/docs/foundation/cost-efficient-design.md) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/docs/foundation/cost-efficient-design.md))

## Code

- `src/lib/server/blog/queries.ts` — searchPublishedRevisions: ts_headline asked for in the select list, evaluated by the planner after the limit ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/blog/queries.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/blog/queries.ts))
- `src/lib/server/search/adapters/docs.ts` — The docs lane derives its lowercase match text once and scores only documents holding every query token ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/search/adapters/docs.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/search/adapters/docs.ts))
- `src/lib/showcases/3d/static-scene/frame-loop-sleep.ts` — A frame loop that stops after still frames and wakes on input, resize or new content; every 3D canvas runs it through DemandCanvas ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/showcases/3d/static-scene/frame-loop-sleep.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/showcases/3d/static-scene/frame-loop-sleep.ts))

## Evidence

_What each check covers and its current result (generated ledger; proven = every declared invariant is verified by applicable, current evidence; not mathematical proof and not a claim of universal correctness)._

- db-test `src/lib/server/blog/queries.pglite.test.ts` (1 selected test group) — partially verifies (passed, current) · covers expensive-output-after-limit (partly), plan-before-rewrite (partly) · claims: On a fixture matching more rows than the limit, the ranked search computes ts_headline above its sort, and a CTE that moves the headline after the limit returns identical rows. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/blog/queries.pglite.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/blog/queries.pglite.test.ts))
- unit-test `src/lib/server/search/adapters/docs.test.ts` (2 selected test groups) — partially verifies (passed, current) · covers plan-before-rewrite (partly) · claims: Scoring only the documents that contain every query token returns the same results, badges and scores as scoring the whole corpus. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/search/adapters/docs.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/search/adapters/docs.test.ts))
- unit-test `src/lib/showcases/3d/static-scene/frame-loop-sleep.test.ts` (1 selected test group) — partially verifies (passed, current) · covers still-when-unchanged (partly) · claims: The loop stops after a run of frames that draw nothing, once the frame is over, and a wake restarts the same loop. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/showcases/3d/static-scene/frame-loop-sleep.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/showcases/3d/static-scene/frame-loop-sleep.test.ts))
- db-test `src/lib/server/blog/queries.pglite.test.ts` (1 selected test group) — partially verifies (passed, current) · covers plan-before-rewrite (partly) ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/blog/queries.pglite.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/blog/queries.pglite.test.ts))

## Invariants

- `expensive-output-after-limit` [partially verified] Expensive per-row output (highlighting, formatting, serialization) is computed for the rows an operation returns, not the rows it matched: after the sort and the limit.
- `plan-before-rewrite` [partially verified] A computation is rewritten for cost only after its plan or profile shows the cost where the rewrite would remove it, and the rewritten output is shown equal; a planner, compiler or browser may already do the work.
- `dominant-cost-first` [not verified] The whole operation is measured in each layer's unit (script, style, layout, function, statement), and the largest measured cost is worked on first; a smaller layer is not optimized because it is easier to see.
- `floor-stated` [not verified] Every delivery mode states the computation that remains per operation when nothing else runs; a page served as a file still costs the work that records its view.
- `still-when-unchanged` [partially verified] Work repeated per frame or tick runs only while it can change the output; a loop that draws nothing stops, and the input that can change the output wakes it.

## Emulation notes

- Measure the browser in its layers, not as one number, and trace before you choose: on this repository's file pages style and layout outweighed script (97 and 46 ms against 40 ms on /ced), and the largest removable piece on /ontology was neither the page nor the stylesheet but a shell transition running on hydration (about 230 ms of main thread, #108; removed in #236). Containment and content-visibility gained nothing there.
- A loop that renders on demand can still tick: the static scene drew nothing at rest but its frame loop ran 60 times a second (19 ms CPU per second); stopping it after still frames brought that to 0.2 ms with identical pictures (#110), and a still model in the viewer from about 1,000 ms (#233). Stop it after the frame callback returns, since the renderer requests the next frame afterwards.
- Read the plan before moving work in a query: EXPLAIN (VERBOSE) shows on which node an expression is computed. PostgreSQL (since 9.6) evaluates output expressions after the sort and the limit unless ORDER BY, GROUP BY or DISTINCT refers to them: a hand-written CTE gained nothing for the headline, while the rank, which orders the rows, was computed twice until the query was rewritten.
- State the floor: a page served as a file here still runs one function per view, the landing ping that records it (4–15 ms CPU locally). Zero render is not zero work.
- Assert plan shapes and bytes in tests, not timings: an in-memory database's times say nothing about a networked one, while its plan shapes carry over.

## Relationships

**Specializes (its invariants hold here; it is never built twice)**

- [Cost-Efficient Design](https://github.com/ApeDevil/v10r/blob/main/docs/pattern-library/cost-efficient-design.md) — The seven questions read for one family of resources per unit, the work done on data; it keeps the principle's model, order and contracts and adds the rules of computation.

**References (context only, never a step)**

- [Data Movement Efficiency](data-movement-efficiency.md) — The complement: computing less often moves more, so the two are judged together on the whole operation.
- [Static delivery](static-delivery.md) — Elimination: a page the same for every visitor is computed once, in the build; what remains per view is its floor.
- [Derivation key](https://github.com/ApeDevil/v10r/blob/main/docs/pattern-library/derivation-key.md) — Reuse: a result keyed by every input that changes it is computed once per change, never per request.
- [Hierarchical cache](https://github.com/ApeDevil/v10r/blob/main/docs/pattern-library/hierarchical-cache.md) — Reuse where recomputing costs more than asking the cache.
- [Bounded work coalescing](https://github.com/ApeDevil/v10r/blob/main/docs/pattern-library/bounded-work-coalescing.md) — Equal expensive work joined into one run; distinct work admitted within a budget.
- [Compute and data locality](https://github.com/ApeDevil/v10r/blob/main/docs/pattern-library/compute-locality.md) — Placement: computation runs where its inputs are and its output is smallest to move.
- [Main-thread budget](https://github.com/ApeDevil/v10r/blob/main/docs/pattern-library/main-thread-budget.md) — The browser's layer: script, style and layout share one thread, and on file pages here style and layout cost more than script.
- [Query budget and N+1 proof](https://github.com/ApeDevil/v10r/blob/main/docs/pattern-library/query-budget.md) — The database layer counted in statements per operation; this adds where in the plan the work is done.

**Assumes (platform conventions in scope)**

- [Multi-client core](multi-client-core.md) — Server-side records put their logic in a framework-free domain module behind thin adapters (UI, AI tools, REST, jobs); they assume this layering instead of rebuilding it.

**Specialized by**

- [Intent-Driven Execution](https://github.com/ApeDevil/v10r/blob/main/docs/pattern-library/intent-driven-execution.md)

**Referenced by**

- [Read aloud](read-aloud.md)
- [Data Movement Efficiency](data-movement-efficiency.md)
- [Scale-Appropriate Architecture](scale-appropriate-architecture.md)
- [Cost-Efficient Design](https://github.com/ApeDevil/v10r/blob/main/docs/pattern-library/cost-efficient-design.md)


---

_Machine-readable record: `data-computation-efficiency` in `pattern-library/registry.json`._
