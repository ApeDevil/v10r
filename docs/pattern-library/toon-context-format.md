---
title: "TOON token-efficient context format"
description: "A compact, TOON-style serialization packs structured context data for LLM prompts more densely than JSON, currently implemented as a hand-rolled layout rather…"
category: "AI"
---

# TOON token-efficient context format

> Generated from `pattern-library/registry.json` — do not edit by hand; change the registry and run `bun run patterns:build`.

_Index card — the docs below are the canonical explanation; deep-tier pattern pages additionally carry invariants and emulation notes._

**Kind:** pattern — build it in the target project

**Category:** AI · **Tier:** light · **Maturity (derived):** implemented · **Risk:** medium — external LLM providers with quota limits

A compact, TOON-style serialization packs structured context data for LLM prompts more densely than JSON, currently implemented as a hand-rolled layout rather than the external @toon-format/toon library.

**When to use:** Use when prompt context is large structured/tabular data and token budget for the call is tight.

**Capabilities:** prompt compaction · context formatting

[Explore its composition, dependencies, evidence and adoption plan](/docs/pattern-library/explorer?id=toon-context-format)

## Docs

- [docs/blueprint/ai/toon.md](/docs/blueprint/ai/toon) ([GitHub](https://github.com/ApeDevil/v10r/blob/main/docs/blueprint/ai/toon.md) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/docs/blueprint/ai/toon.md))

## Code

- `src/lib/server/ai/context/` ([GitHub](https://github.com/ApeDevil/v10r/tree/main/src/lib/server/ai/context) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/tree/main/src/lib/server/ai/context))

## Relationships

**Assumes (platform conventions in scope)**

- [Multi-client core](/docs/pattern-library/multi-client-core) — Server-side records put their logic in a framework-free domain module behind thin adapters (UI, AI tools, REST, jobs); they assume this layering instead of rebuilding it.


---

_Machine-readable record: `toon-context-format` in `pattern-library/registry.json`._
