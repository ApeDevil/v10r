---
title: "Multi-client core"
description: "One backend operations layer (#lib/server/[domain]/) serves four clients — human UI, AI tools, REST API, background jobs — via thin wrappers, with zero…"
category: "Architecture & Request Pipeline"
---

# Multi-client core

> Generated from `pattern-library/registry.json` — change it there and run `bun run patterns:build`.

**Kind:** pattern — build it in the target project

**Category:** Architecture & Request Pipeline · **Tier:** deep · **Maturity (derived):** demonstrated (health: 3 unverified-showcase) · 1/4 invariants verified, 3 partial · **Risk:** low — structural pattern, no external services

One backend operations layer (#lib/server/[domain]/) serves four clients — human UI, AI tools, REST API, background jobs — via thin wrappers, with zero duplicated business logic.

**When to use:** Reach for this whenever a backend capability must be reachable from more than one entry point (page action, API route, AI tool, cron job). It is the foundation nearly every other v10r pattern builds on.

**Capabilities:** domain modules · hexagonal architecture · backend structure · multi-client backend · service layer · business logic · layered architecture

[Explore its composition, dependencies, evidence and adoption plan](/ontology/multi-client-core)

**Needs:** v10r's implementation uses llm-provider, relational-db

## Avoid when

- An operation with one consumer that is a single data call — the extraction rules keep it in the route, unwrapped
- Extracting a domain service for a hypothetical second client — extract only when two concrete consumers share a multi-step workflow
- Reaching for DI containers, command buses or one-implementation interfaces — the pattern is plain module imports, not hexagonal ceremony

## Alternatives

- **Call the data function directly from the +page.server.ts or +server.ts adapter** — prefer when the operation is one query or mutation with a single concrete consumer
- **Class-based DI containers with formal port interfaces** — prefer when the runtime is a long-lived server with no serverless cold-start cost and a port has more than one real implementation

## Docs

- [docs/blueprint/architecture/multi-client-core.md](/docs/blueprint/architecture/multi-client-core) — The full pattern: canonical module shape, client wiring, error contract ([GitHub](https://github.com/ApeDevil/v10r/blob/main/docs/blueprint/architecture/multi-client-core.md) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/docs/blueprint/architecture/multi-client-core.md))
- [docs/system-abstraction.md](/docs/system-abstraction) — Runtime 7-layer view showing where domain modules sit ([GitHub](https://github.com/ApeDevil/v10r/blob/main/docs/system-abstraction.md) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/docs/system-abstraction.md))
- [docs/codebase-organization.md](/docs/codebase-organization) — Where each piece lives; import direction rules ([GitHub](https://github.com/ApeDevil/v10r/blob/main/docs/codebase-organization.md) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/docs/codebase-organization.md))

## Code

- `src/lib/server/` — Per-domain modules; canonical shape is [domain]/queries.ts + mutations.ts, plus a module named for its operation (send.ts) when a call spans several infrastructure calls ([GitHub](https://github.com/ApeDevil/v10r/tree/main/src/lib/server) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/tree/main/src/lib/server))
- `src/hooks.server.ts` — Runtime layers and request flow — Documents v10r's seven-layer abstraction hierarchy, from tech stack down to code, anchored by the hooks.server.ts composition root and the hexagonal domain core. Reach for it when orienting a new contributor or agent to how a request moves through the system and which layer a given file belongs to. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/hooks.server.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/hooks.server.ts))
- `src/` — Codebase map — Provides a spatial quick-reference table mapping each kind of code (business logic, route adapters, schemas, components, state) to its canonical directory. Reach for it when deciding where a new file should live or trying to locate an existing concern in the repo. ([GitHub](https://github.com/ApeDevil/v10r/tree/main/src) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/tree/main/src))
- `src/lib/server/showcases/cycle/` — Request-cycle visualizer — An interactive showcase that visualizes the full form, REST API, and AI request cycles as they pass through the hooks chain and domain layers. Reach for it when you need a live, didactic demonstration of how a form submission, API call, or AI request actually traverses the stack. ([GitHub](https://github.com/ApeDevil/v10r/tree/main/src/lib/server/showcases/cycle) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/tree/main/src/lib/server/showcases/cycle))
- `src/lib/components/showcases/cycle/` — Request-cycle visualizer ([GitHub](https://github.com/ApeDevil/v10r/tree/main/src/lib/components/showcases/cycle) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/tree/main/src/lib/components/showcases/cycle))

## Evidence

_What each check covers and its current result (generated ledger)._

- unit-test `src/lib/server/security/handle-chain.gate.test.ts` — supports claims only (passed, current; covers no invariant) · claims: The sequence() call in src/hooks.server.ts lists exactly the twenty reviewed handlers in the reviewed order. Only requestTiming, requestDeadline and queryCensus sit above securityHeaders, requestTiming is first, requestDeadline precedes securityHeaders, and queryCensus precedes authHandler and sessionPopulate. sessionPopulate precedes devRouteGuard and analyticsCollector, and docsMarkdown precedes loadStyle and i18n. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/security/handle-chain.gate.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/security/handle-chain.gate.test.ts))
- unit-test `src/lib/api.gate.test.ts` — supports claims only (passed, current; covers no invariant) · claims: No client-reachable source calls a mutating, non-exempt /api/ route with a string-literal bare fetch lacking X-Requested-With or the CSRF_HEADER constant, and the matcher is shown to fire, skip apiFetch, skip GETs and accept header constants. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/api.gate.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/api.gate.test.ts))
- unit-test `src/lib/architecture.gate.test.ts` (1 selected test group) — partially verifies (passed, current) · covers domains-framework-free (partly) ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/architecture.gate.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/architecture.gate.test.ts))
- unit-test `src/lib/server/ai/profile/profile.test.ts` (1 selected test group) — partially verifies (passed, current) · covers manifest-fail-closed (partly) ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/ai/profile/profile.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/ai/profile/profile.test.ts))
- unit-test `src/lib/server/multi-client-core.test.ts` (1 selected test group) — verifies (passed, current) · covers tools-return-errors (partly), userid-by-closure (partly) · claims: Each manifest tool is either run against a failing domain or named as calling none. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/multi-client-core.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/multi-client-core.test.ts))
- db-test `src/routes/api/ai/approval-authority.pglite.test.ts` (1 selected test group) — verifies (passed, current) · covers userid-by-closure (partly) ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/routes/api/ai/approval-authority.pglite.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/routes/api/ai/approval-authority.pglite.test.ts))

## Proof

- [`/showcases/cycle/form`](/showcases/cycle/form) — Request-cycle visualizer
- [`/showcases/cycle/api`](/showcases/cycle/api) — Request-cycle visualizer
- [`/showcases/cycle/ai`](/showcases/cycle/ai) — Request-cycle visualizer

## Invariants

- `domains-framework-free` [partially verified] Domain functions must not import from @sveltejs/kit or $app/ — binding to the request cycle breaks tool and job reuse.
- `tools-return-errors` [partially verified] AI tools RETURN structured errors — never throw.
- `manifest-fail-closed` [partially verified] The tool manifest is fail-closed: if a tool is not in the manifest, the AI cannot call it; AI tools get a narrower permission set than the human UI.
- `userid-by-closure` [verified] Tools capture userId by closure — a tool never sees an unauthenticated call.

## Emulation notes

- Start every new project with this shape even if only one client exists yet — the second client (AI tool or cron) always arrives.
- Keep adapters thin: a +page.server.ts action or +server.ts route should validate input, call one domain function, map the result.

## Relationships

**Applies (principles to review the work against)**

- [Design philosophy & three-tier theming](/docs/pattern-library/design-philosophy) — Visual design decisions and new tokens in these records follow its content-first, accessibility-driven principles and the three-tier token layering.

**Assumes (platform conventions in scope)**

- [Component-first UI system](/docs/pattern-library/component-system) — UI records are built from the layered component system (component-first).


---

_Machine-readable record: `multi-client-core` in `pattern-library/registry.json`._
