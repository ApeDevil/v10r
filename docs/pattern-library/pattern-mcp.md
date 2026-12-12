---
title: "Pattern MCP"
description: "A read-only local stdio MCP server that exposes v10r's curated pattern registry (docs, code, tests, invariants) to coding agents so they can emulate patterns…"
category: "Architecture & Request Pipeline"
---

# Pattern MCP

> Generated from `pattern-library/registry.json` — do not edit by hand; change the registry and run `bun run patterns:build`.

_Index card — the docs below are the canonical explanation; deep-tier pattern pages additionally carry invariants and emulation notes._

**Kind:** pattern — build it in the target project

**Category:** Architecture & Request Pipeline · **Tier:** light · **Maturity (derived):** implemented (health: 1 unverified-showcase) · **Risk:** low — read-only, network-isolated container

A read-only local stdio MCP server that exposes v10r's curated pattern registry (docs, code, tests, invariants) to coding agents so they can emulate patterns instead of grepping.

**When to use:** Reach for it when an agent needs to query or emulate an existing v10r pattern from outside the repo, or when adding a new pattern record.

**Capabilities:** pattern registry · agent tooling · pattern registry mcp server

[Explore its composition, dependencies, evidence and adoption plan](/ontology/pattern-mcp)

## Docs

- [docs/blueprint/architecture/pattern-mcp.md](/docs/blueprint/architecture/pattern-mcp) ([GitHub](https://github.com/ApeDevil/v10r/blob/main/docs/blueprint/architecture/pattern-mcp.md) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/docs/blueprint/architecture/pattern-mcp.md))

## Code

- `mcp/` ([GitHub](https://github.com/ApeDevil/v10r/tree/main/mcp) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/tree/main/mcp))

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
