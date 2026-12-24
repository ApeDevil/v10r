---
title: "Hosted MCP"
description: "Serves the pattern registry and a separate demo-state service over HTTP through distinct trust boundaries — an unauthenticated public endpoint, a bearer-gated…"
category: "Architecture & Request Pipeline"
---

# Hosted MCP

> Generated from `pattern-library/registry.json` — do not edit by hand; change the registry and run `bun run patterns:build`.

_Index card — the docs below are the canonical explanation; deep-tier pattern pages additionally carry invariants and emulation notes._

**Kind:** pattern — build it in the target project

**Category:** Architecture & Request Pipeline · **Tier:** light · **Maturity (derived):** demonstrated (health: 2 unverified-showcase) · **Risk:** low — structural pattern, no external services

Serves the pattern registry and a separate demo-state service over HTTP through distinct trust boundaries — an unauthenticated public endpoint, a bearer-gated private pattern endpoint and a bearer-gated admin endpoint, plus the protected admin page.

**When to use:** Reach for it when exposing an MCP tool registry over HTTP with differing authentication and telemetry requirements per surface.

**Capabilities:** hosted mcp · bearer auth · trust boundaries

[Explore its composition, dependencies, evidence and adoption plan](/ontology/hosted-mcp)

**Needs:** conditional key-value-store (when more than one instance serves and each cap must hold globally: only the shared store counts a key across instances; the in-process fallback bounds it per instance, so a caller spread over N instances can get up to N × max per window; via rate-limiting) · v10r's implementation uses relational-db

## Avoid when

- Every consumer has the repository cloned — the stdio server needs no endpoint, limiter or token
- A tool mutates state on behalf of an individual person — a shared bearer identifies nobody; use OAuth (mcp-authorization)

## Alternatives

- **A local stdio server over the same registry (pattern-mcp)** — prefer when consumers can run a process beside the repository
- **OAuth-protected MCP services (mcp-authorization)** — prefer when access is granted per person or per application and must be revocable

## Docs

- [docs/blueprint/architecture/hosted-mcp.md](/docs/blueprint/architecture/hosted-mcp) ([GitHub](https://github.com/ApeDevil/v10r/blob/main/docs/blueprint/architecture/hosted-mcp.md) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/docs/blueprint/architecture/hosted-mcp.md))

## Code

- `src/lib/server/mcp/` ([GitHub](https://github.com/ApeDevil/v10r/tree/main/src/lib/server/mcp) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/tree/main/src/lib/server/mcp))
- `src/routes/api/mcp/` ([GitHub](https://github.com/ApeDevil/v10r/tree/main/src/routes/api/mcp) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/tree/main/src/routes/api/mcp))

## Evidence

_What each check covers and its current result (generated ledger; proven = every declared invariant is verified by applicable, current evidence; not mathematical proof and not a claim of universal correctness)._

- unit-test `src/lib/server/mcp/auth.test.ts` (4 selected test groups) — supports claims only (passed, current; covers no invariant) · claims: A missing or wrong bearer is 401, an unconfigured realm is 503 and never falls through, and an admin token never authenticates the private surface. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/mcp/auth.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/mcp/auth.test.ts))
- unit-test `src/routes/api/mcp/public/server.test.ts` (2 selected test groups) — supports claims only (passed, current; covers no invariant) · claims: The public endpoint refuses an admin tool, a cross-origin browser request and an unsupported protocol header, and a rate-limited request records no telemetry. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/routes/api/mcp/public/server.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/routes/api/mcp/public/server.test.ts))
- unit-test `src/lib/server/mcp/patterns/parity.test.ts` (1 selected test group) — supports claims only (passed, current; covers no invariant) · claims: Hosted and stdio advertise byte-identical tool definitions and answer the benchmark queries, cards, plans and allowlisted excerpts identically. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/mcp/patterns/parity.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/mcp/patterns/parity.test.ts))

## Proof

- [`/api/mcp/public`](/api/mcp/public) (app route, no showcase) — POST
- [`/admin/mcp`](/admin/mcp) (app route, no showcase)

## Relationships

**Builds on (must be available; the target’s own equivalent satisfies it)**

- [Rate limiting](/docs/pattern-library/rate-limiting) — The unauthenticated public endpoint runs a limiter before any tool; the target's own limiter satisfies it.

**References (context only, never a step)**

- [Pattern MCP](/docs/pattern-library/pattern-mcp) — The same registry tools served locally over stdio to a coding agent; neither surface needs the other.

**Assumes (platform conventions in scope)**

- [Multi-client core](/docs/pattern-library/multi-client-core) — Server-side records put their logic in a framework-free domain module behind thin adapters (UI, AI tools, REST, jobs); they assume this layering instead of rebuilding it.

**Part of**

- [Asset production pipeline](/docs/pattern-library/asset-production-pipeline) (conditional)

**Built on by**

- [MCP protocol evolution](/docs/pattern-library/mcp-protocol-evolution)
- [MCP authorization](/docs/pattern-library/mcp-authorization)
- [Agentic parametric modeling](/docs/pattern-library/agentic-parametric-modeling)
- [MCP App provider](/docs/pattern-library/mcp-app-provider)


---

_Machine-readable record: `hosted-mcp` in `pattern-library/registry.json`._
