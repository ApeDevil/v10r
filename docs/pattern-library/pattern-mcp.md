---
title: "Pattern MCP"
description: "A read-only local stdio MCP server that exposes v10r's curated pattern registry (docs, code, tests, invariants) to coding agents so they can emulate patterns…"
category: "Architecture & Request Pipeline"
---

# Pattern MCP

> Generated from `pattern-library/registry.json` — do not edit by hand; change the registry and run `bun run patterns:build`.

_Index card — the docs below are the canonical explanation; deep-tier pattern pages additionally carry invariants and emulation notes._

**Kind:** pattern — build it in the target project

**Category:** Architecture & Request Pipeline · **Tier:** light · **Maturity (derived):** demonstrated (health: 1 unverified-showcase) · **Risk:** low — read-only, network-isolated container

A read-only local stdio MCP server that exposes v10r's curated pattern registry (docs, code, tests, invariants) to coding agents so they can emulate patterns instead of grepping. It serves only listed files, in bounded slices, and a refusal names what can be asked instead.

**When to use:** Reach for it when coding agents outside a repository should search and read a curated body of text, such as guidelines or patterns; also when adding a pattern record.

**Capabilities:** pattern registry · agent tooling · pattern registry mcp server

[Explore its composition, dependencies, evidence and adoption plan](/ontology/pattern-mcp)

## Avoid when

- The agent already works inside the repository and its docs hubs route it — a server adds a process and a tool list for what a file read answers
- The library is a handful of patterns — Agent Skills or one index file carry it without a running server

## Alternatives

- **Agent Skills generated from the same registry (agent-skills)** — prefer when consumers load skills and need no search, plan or live code excerpt
- **The same tools served over HTTP (hosted-mcp)** — prefer when consumers have no clone of the repository

## Docs

- [docs/blueprint/architecture/pattern-mcp.md](/docs/blueprint/architecture/pattern-mcp) ([GitHub](https://github.com/ApeDevil/v10r/blob/main/docs/blueprint/architecture/pattern-mcp.md) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/docs/blueprint/architecture/pattern-mcp.md))

## Code

- `mcp/` ([GitHub](https://github.com/ApeDevil/v10r/tree/main/mcp) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/tree/main/mcp))
- `mcp/tools.ts` — The tools: argument schemas and dispatch over the shared query layer ([GitHub](https://github.com/ApeDevil/v10r/blob/main/mcp/tools.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/mcp/tools.ts))
- `pattern-library/query.ts` — The answers, shared with the hosted transport ([GitHub](https://github.com/ApeDevil/v10r/blob/main/pattern-library/query.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/pattern-library/query.ts))

## Evidence

_What each check covers and its current result (generated ledger; proven = every declared invariant is verified by applicable, current evidence; not mathematical proof and not a claim of universal correctness)._

- unit-test `mcp/server.test.ts` (3 selected test groups) — supports claims only (passed, current; covers no invariant) · claims: Search, card, trace, plan and excerpt answers are text-only, an unknown id lists valid ids, and a registry load failure degrades to an in-band error. File excerpts refuse absolute, traversal and denylisted paths and stay bounded. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/mcp/server.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/mcp/server.test.ts))

## Proof

- [`/showcases/mcp`](/showcases/mcp)

## Relationships

**Referenced by**

- [Hosted MCP](/docs/pattern-library/hosted-mcp)
- [Architecture Engineering](/docs/pattern-library/architecture-engineering)
- [Domain Lexicon](/docs/pattern-library/domain-lexicon)
- [Scale-Appropriate Architecture](/docs/pattern-library/scale-appropriate-architecture)


---

_Machine-readable record: `pattern-mcp` in `pattern-library/registry.json`._
