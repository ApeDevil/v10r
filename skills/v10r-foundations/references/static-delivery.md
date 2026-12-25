# Static delivery

> Generated from `pattern-library/registry.json` by `scripts/agent-skills/build.ts` — do not edit; change the registry and run `bun run skills:build`.

**Kind:** pattern — build it in the target project

**Category:** Architecture & Request Pipeline · **Tier:** deep · **Maturity (derived):** demonstrated · 1/4 invariants verified, 3 partial · **Risk:** medium — a page that reads the request but is not declared serves a stale or generic file; the gates exist to catch that

Every public page is a file on the CDN unless a typed declaration says why it must be rendered, with what request state, and under which render budget. A request that carries only what the file can answer never reaches a function; what still renders is bounded per instance.

**When to use:** Use on any site hosted where a function invocation is billed per request, as soon as most public pages are the same for every anonymous visitor.

**Capabilities:** prerendered public pages · declared dynamic routes · request-state routing · render budget

[Explore its composition, dependencies, evidence and adoption plan](https://www.v10r.dev/ontology/static-delivery)

## Avoid when

- Every page is personal (behind sign-in) — there is nothing to serve as a file
- The host bills nothing per request and has a hard cap — the saving is real but not a safety concern

## Alternatives

- **A CDN cache in front of server renders (s-maxage)** — prefer when pages change per minute and cannot be rebuilt; it still renders once per cache key per region and leaks personal shells unless every cookie varies the key
- **Incremental static regeneration** — prefer when the host supports it and pages change between deploys

## Docs

- `docs/stack/ops/cost-safety.md` — Rule 2, static first ([GitHub](https://github.com/ApeDevil/v10r/blob/main/docs/stack/ops/cost-safety.md) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/docs/stack/ops/cost-safety.md))
- `docs/foundation/cost-efficient-design.md` ([GitHub](https://github.com/ApeDevil/v10r/blob/main/docs/foundation/cost-efficient-design.md) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/docs/foundation/cost-efficient-design.md))

## Code

- `src/lib/server/http/static-delivery.ts` — DYNAMIC_PUBLIC_ROUTES, REQUEST_STATE, FORM_PAGE_FILES, SIGN_IN_FIRST_PAGES ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/http/static-delivery.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/http/static-delivery.ts))
- `src/lib/server/http/render-budget.ts` — RENDER_BUDGET for request state, DYNAMIC_RENDER_BUDGET for dynamic pages ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/http/render-budget.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/http/render-budget.ts))
- `src/lib/server/http/render-budget.hook.ts` ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/http/render-budget.hook.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/http/render-budget.hook.ts))
- `scripts/build/static-delivery-routes.ts` — Writes the declarations into the deployment routing table ([GitHub](https://github.com/ApeDevil/v10r/blob/main/scripts/build/static-delivery-routes.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/scripts/build/static-delivery-routes.ts))
- `scripts/build/form-page-files.ts` — Writes the blank form of a page with actions as a file ([GitHub](https://github.com/ApeDevil/v10r/blob/main/scripts/build/form-page-files.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/scripts/build/form-page-files.ts))
- `scripts/cost/delivery-architectures/README.md` — Function runs and bytes of the delivery choices, replayed over every address ([GitHub](https://github.com/ApeDevil/v10r/blob/main/scripts/cost/delivery-architectures/README.md) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/scripts/cost/delivery-architectures/README.md))

## Evidence

_What each check covers and its current result (generated ledger; proven = every declared invariant is verified by applicable, current evidence; not mathematical proof and not a claim of universal correctness)._

- unit-test `src/lib/server/http/static-delivery.gate.test.ts` — partially verifies (passed, current) · covers file-unless-declared (partly), request-state-budgeted (partly) ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/http/static-delivery.gate.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/http/static-delivery.gate.test.ts))
- unit-test `scripts/build/static-delivery-routes.test.ts` — partially verifies (passed, current) · covers declared-state-only (partly) ([GitHub](https://github.com/ApeDevil/v10r/blob/main/scripts/build/static-delivery-routes.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/scripts/build/static-delivery-routes.test.ts))
- unit-test `src/lib/server/http/render-budget.test.ts` — verifies (passed, current) · covers request-state-budgeted, dynamic-render-budgeted (partly) ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/http/render-budget.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/http/render-budget.test.ts))
- unit-test `src/lib/server/http/render-budget.hook.test.ts` — partially verifies (passed, current) · covers dynamic-render-budgeted (partly) ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/http/render-budget.hook.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/http/render-budget.hook.test.ts))

## Invariants

- `file-unless-declared` [partially verified] A public page is a file unless it is declared dynamic with a reason; a page cannot become a server render silently.
- `declared-state-only` [partially verified] Only the request state a file-delivered route declares sends its requests to a function; everything else is answered by the file.
- `request-state-budgeted` [verified] A render for request state spends a per-instance budget; past it the request is sent to the file, or refused when the file would have answered it.
- `dynamic-render-budgeted` [partially verified] A declared dynamic page renders at most a fixed number of times per minute per instance for all visitors without an account together, and as often for each account; past that it is refused before its load runs.

## Emulation notes

- Make the file the default and the render the declared exception, with a gate on both directions; a list of static pages drifts the other way.
- Apply what differs per visitor (theme, style, sign-in state in the shell) in the browser, or the page cannot be a file.
- A budget counted in the process is per instance: it bounds work per instance, not requests, and never needs a metered shared counter.
- Two adopting projects moved invariant pages and robots.txt to files independently and removed every function run for them; what stayed dynamic was declared with its reason. Security headers and personalized data must survive the move, and a redirect is still an invocation.
- A file saves a signed-in reader a function run on client navigations, not on full page loads.

## Relationships

**References (context only, never a step)**

- [Prerendered docs site](https://github.com/ApeDevil/v10r/blob/main/docs/pattern-library/prerendered-docs-site.md) — The documentation pages were the first files; this widens the rule from docs to every public page.
- [Bounded address space](bounded-address-space.md) — A file answers any address; what still renders must have a finite address space.
- [Cost-Efficient Design](https://github.com/ApeDevil/v10r/blob/main/docs/pattern-library/cost-efficient-design.md) — Elimination, the first of its seven questions.

**Assumes (platform conventions in scope)**

- [Multi-client core](multi-client-core.md) — Server-side records put their logic in a framework-free domain module behind thin adapters (UI, AI tools, REST, jobs); they assume this layering instead of rebuilding it.

**Referenced by**

- [Read aloud](read-aloud.md)
- [Scroll-driven spatial transformation](https://github.com/ApeDevil/v10r/blob/main/docs/pattern-library/scroll-driven-spatial-transformation.md)
- [Intent-Driven Execution](https://github.com/ApeDevil/v10r/blob/main/docs/pattern-library/intent-driven-execution.md)
- [Data Movement Efficiency](data-movement-efficiency.md)
- [Data Computation Efficiency](data-computation-efficiency.md)
- [Resource Entitlement](https://github.com/ApeDevil/v10r/blob/main/docs/pattern-library/resource-entitlement.md)
- [Resource-Adaptive Architecture](https://github.com/ApeDevil/v10r/blob/main/docs/pattern-library/resource-adaptive-architecture.md)
- [Scale-Appropriate Architecture](scale-appropriate-architecture.md)
- [Cost-Efficient Design](https://github.com/ApeDevil/v10r/blob/main/docs/pattern-library/cost-efficient-design.md)
- [Bounded address space](bounded-address-space.md)
- [Resource-consumption contract](resource-consumption-contract.md)


---

_Machine-readable record: `static-delivery` in `pattern-library/registry.json`._
