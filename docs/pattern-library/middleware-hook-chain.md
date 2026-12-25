---
title: "Middleware hook chain"
description: "The ordered SvelteKit hook chain in src/hooks.server.ts (recorders, security headers, cheap refusals, i18n, auth, CSRF, session, consent, guards) is the…"
category: "Architecture & Request Pipeline"
---

# Middleware hook chain

> Generated from `pattern-library/registry.json` — do not edit by hand; change the registry and run `bun run patterns:build`.

_Index card — the docs below are the canonical explanation; deep-tier pattern pages additionally carry invariants and emulation notes._

**Kind:** pattern — build it in the target project

**Category:** Architecture & Request Pipeline · **Tier:** light · **Maturity (derived):** demonstrated (health: 1 stale · 1 not-run) · **Risk:** low — structural pattern, no external services

The ordered SvelteKit hook chain in src/hooks.server.ts (recorders, security headers, cheap refusals, i18n, auth, CSRF, session, consent, guards) is the single source of truth for request interception. A hook answers by returning a Response: a throw leaves the chain and loses the outer hooks' headers.

**When to use:** Reach for it when adding or reordering cross-cutting request handling such as auth, CSRF, or security headers.

**Capabilities:** request interception · cross-cutting concerns

[Explore its composition, dependencies, evidence and adoption plan](/ontology/middleware-hook-chain)

## Avoid when

- Only one route needs the check: put it in that load or endpoint, where error() and redirect() work as intended
- The chain must see everything: SvelteKit's own form check answers before any hook, and a file on the CDN never reaches one

## Docs

- [docs/blueprint/middleware.md](/docs/blueprint/middleware) ([GitHub](https://github.com/ApeDevil/v10r/blob/main/docs/blueprint/middleware.md) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/docs/blueprint/middleware.md))

## Code

- `src/hooks.server.ts` ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/hooks.server.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/hooks.server.ts))
- `src/lib/server/security/` ([GitHub](https://github.com/ApeDevil/v10r/tree/main/src/lib/server/security) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/tree/main/src/lib/server/security))

## Evidence

_What each check covers and its current result (generated ledger; proven = every declared invariant is verified by applicable, current evidence; not mathematical proof and not a claim of universal correctness)._

- unit-test `src/lib/server/security/handle-chain.gate.test.ts` — stale · claims: The sequence() call in src/hooks.server.ts lists exactly the twenty reviewed handlers in the reviewed order. Only requestTiming, requestDeadline and queryCensus sit above securityHeaders, requestTiming is first, requestDeadline precedes securityHeaders, and queryCensus precedes authHandler and sessionPopulate. sessionPopulate precedes devRouteGuard and analyticsCollector, and docsMarkdown precedes loadStyle and i18n. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/security/handle-chain.gate.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/security/handle-chain.gate.test.ts))
- unit-test `src/lib/server/security/handle-chain.gate.test.ts` (1 selected test group) — supports claims only (passed, current; covers no invariant) · claims: No hook file (hooks.server.ts, *.hook.ts) imports error, redirect or fail from @sveltejs/kit; the matcher is shown to fire and to spare apiError. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/security/handle-chain.gate.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/security/handle-chain.gate.test.ts))
- db-test `src/lib/server/auth/authorization-boundary.pglite.test.ts` (1 selected test group) — not executed · claims: A write to an API route needs the request header however its address is percent-encoded, and its answer is never stored by a shared cache: the hooks read the matched route. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/auth/authorization-boundary.pglite.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/auth/authorization-boundary.pglite.test.ts))

## Relationships

**Assumes (platform conventions in scope)**

- [Multi-client core](/docs/pattern-library/multi-client-core) — Server-side records put their logic in a framework-free domain module behind thin adapters (UI, AI tools, REST, jobs); they assume this layering instead of rebuilding it.


---

_Machine-readable record: `middleware-hook-chain` in `pattern-library/registry.json`._
