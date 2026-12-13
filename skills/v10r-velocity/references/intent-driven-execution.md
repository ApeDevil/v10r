# Intent-Driven Execution

> Generated from `pattern-library/registry.json` by `scripts/agent-skills/build.ts` — do not edit; change the registry and run `bun run skills:build`.

**Kind:** principle — apply it to the work; it builds nothing and is never a step to build first

**Category:** Interaction Velocity · **Tier:** deep · **Maturity (derived):** demonstrated · 0/8 invariants verified, 3 partial · **Risk:** low — a click into a rendered page waits for its render instead of overlapping a hover; nothing is refused

Data Computation Efficiency read for when work starts. Work a reader may never need waits for the sign that they need it (a committed navigation, an explicit start, a remembered sign-in, the first scroll); a guess may cost transfer from a file, never a function run; and work started on intent bounds itself and ends without the reader.

**When to use:** Read before adding a preload, a prefetch, a background request on page load, a stream or a poll, and before making a per-visitor request on a page served as a file.

**Capabilities:** no function run on a guess · request only on a signal · work that ends itself

[Explore its composition, dependencies, evidence and adoption plan](https://www.v10r.dev/ontology/intent-driven-execution)

## Avoid when

- The work is a file: preloading it costs transfer the CDN serves anyway, and waiting only adds latency
- The work is the page's purpose and every reader needs it at once: start it with the page

## Alternatives

- **Preload on hover everywhere** — prefer when every address behind a link is a file, so a guess costs no run
- **Preparation at idle** — prefer when the work is cheap, local to the browser and likely to be needed soon

## Docs

- `docs/foundation/cost-efficient-design.md#intent-driven-execution` — The work that waits, what it waits for and what was measured ([GitHub](https://github.com/ApeDevil/v10r/blob/main/docs/foundation/cost-efficient-design.md) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/docs/foundation/cost-efficient-design.md))
- `docs/blueprint/velocity/interaction.md#intent-based-preloading` — The delivery-aware preload policy and its measurements ([GitHub](https://github.com/ApeDevil/v10r/blob/main/docs/blueprint/velocity/interaction.md) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/docs/blueprint/velocity/interaction.md))

## Code

- `src/lib/nav/preload-policy.ts` — Turns data preload off before SvelteKit reads a link whose data a function would answer ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/nav/preload-policy.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/nav/preload-policy.ts))
- `src/lib/state/account-shell.svelte.ts` — Asks the private account endpoint once per document, only with a remembered or pending sign-in ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/state/account-shell.svelte.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/state/account-shell.svelte.ts))
- `src/lib/server/showcases/live-analytics/stream.ts` — The demo stream: started by the reader, ends itself with an end frame, bounded per instance ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/showcases/live-analytics/stream.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/showcases/live-analytics/stream.ts))

## Evidence

_What each check covers and its current result (generated ledger; proven = every declared invariant is verified by applicable, current evidence; not mathematical proof and not a claim of universal correctness)._

- unit-test `src/lib/nav/preload-policy.test.ts` (1 selected test group) — partially verifies (passed, current) · covers no-run-on-guess (partly) · claims: Data of pages served as files is preloaded; data a function would answer, including file pages carrying server-only request state, is held back. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/nav/preload-policy.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/nav/preload-policy.test.ts))
- unit-test `src/lib/state/account-shell.svelte.test.ts` (1 selected test group) — partially verifies (passed, current) · covers request-on-signal (partly) · claims: A file page asks the account endpoint only with a remembered or pending sign-in, once per document, and forgets a sign-in the server refuses. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/state/account-shell.svelte.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/state/account-shell.svelte.test.ts))
- unit-test `src/lib/server/showcases/live-analytics/stream.test.ts` (1 selected test group) — partially verifies (passed, current) · covers work-ends-itself (partly) · claims: The demo stream ends itself before the function limit, releases its slot on leave and refuses past its per-instance ceiling with a retry hint. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/showcases/live-analytics/stream.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/showcases/live-analytics/stream.test.ts))

## Invariants

- `no-run-on-guess` [partially verified] A speculative load (hover, press, viewport) never starts a function run: data a function would answer loads only on the committed navigation, and links to files keep their preload.
- `request-on-signal` [partially verified] A per-visitor request from a page served as a file is made only when a signal kept in the browser says it can answer something; without the signal the page asks nothing.
- `work-ends-itself` [partially verified] Long work started on intent is bounded per instance and ends by itself before the platform's limit, releasing its slot when the reader leaves; resuming is the reader's act.

Inherited from [Data Computation Efficiency](https://github.com/ApeDevil/v10r/blob/main/docs/pattern-library/data-computation-efficiency.md) (specializes); the status is this record's own verification:

- `expensive-output-after-limit` [not verified] Expensive per-row output (highlighting, formatting, serialization) is computed for the rows an operation returns, not the rows it matched: after the sort and the limit.
- `plan-before-rewrite` [not verified] A computation is rewritten for cost only after its plan or profile shows the cost where the rewrite would remove it, and the rewritten output is shown equal; a planner, compiler or browser may already do the work.
- `dominant-cost-first` [not verified] The whole operation is measured in each layer's unit (script, style, layout, function, statement), and the largest measured cost is worked on first; a smaller layer is not optimized because it is easier to see.
- `floor-stated` [not verified] Every delivery mode states the computation that remains per operation when nothing else runs; a page served as a file still costs the work that records its view.
- `still-when-unchanged` [not verified] Work repeated per frame or tick runs only while it can change the output; a loop that draws nothing stops, and the input that can change the output wakes it.

## Emulation notes

- Classify addresses once by delivery (file or function) and let the preload policy read that list; a test holding the list equal to the server's declarations keeps the browser from guessing.
- Keep the app-wide hover default for files: a guess there costs CDN transfer, and removing it slows every file navigation for no saving.
- Remember a sign-in in the browser with an expiry, and let a file page ask for the account only when that memory says so; the server stores nothing per reader.
- Give every stream or poll a built-in end and a per-instance ceiling, and let the reader restart it; a hidden tab closes it.
- Measure on the production build with the function counter of a local output server: hover the links and count runs before and after.

## Relationships

**Specializes (its invariants hold here; it is never built twice)**

- [Data Computation Efficiency](https://github.com/ApeDevil/v10r/blob/main/docs/pattern-library/data-computation-efficiency.md) — The computation lens read for the moment work starts: it keeps the lens's unit per useful operation and its measured layers, and adds when a computation may begin and how it ends.

**References (context only, never a step)**

- [Intent-based preloading](intent-preloading.md) — The browser's preload on hover, kept for files and narrowed to the committed navigation where a function would answer.
- [Static delivery](https://github.com/ApeDevil/v10r/blob/main/docs/pattern-library/static-delivery.md) — Decides which addresses are files: the guess on a file costs transfer only, on a rendered address a run.
- [Idle and speculative work](https://github.com/ApeDevil/v10r/blob/main/docs/pattern-library/idle-work.md) — Local preparation that needs no server: what may run before intent because it spends nothing shared.
- [Resource-Adaptive Architecture](https://github.com/ApeDevil/v10r/blob/main/docs/pattern-library/resource-adaptive-architecture.md) — Once work runs it is bounded in layers; intent decides whether it runs at all.

**Assumes (platform conventions in scope)**

- [Multi-client core](https://github.com/ApeDevil/v10r/blob/main/docs/pattern-library/multi-client-core.md) — Server-side records put their logic in a framework-free domain module behind thin adapters (UI, AI tools, REST, jobs); they assume this layering instead of rebuilding it.

**Referenced by**

- [Resource-Adaptive Architecture](https://github.com/ApeDevil/v10r/blob/main/docs/pattern-library/resource-adaptive-architecture.md)
- [Cost-Efficient Design](https://github.com/ApeDevil/v10r/blob/main/docs/pattern-library/cost-efficient-design.md)


---

_Machine-readable record: `intent-driven-execution` in `pattern-library/registry.json`._
