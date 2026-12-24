---
title: "TOON token-efficient context format"
description: "TOON writes uniform rows as one field list plus values, so field names are not repeated in a prompt. Evaluated and not adopted here: the prompt context is…"
category: "AI"
---

# TOON token-efficient context format

> Generated from `pattern-library/registry.json` — do not edit by hand; change the registry and run `bun run patterns:build`.

_Index card — the docs below are the canonical explanation; deep-tier pattern pages additionally carry invariants and emulation notes._

**Kind:** pattern — build it in the target project

**Category:** AI · **Tier:** light · **Maturity (derived):** planned · **Risk:** low — a prompt format; the main risk is adopting it for a saving the data does not give

TOON writes uniform rows as one field list plus values, so field names are not repeated in a prompt. Evaluated and not adopted here: the prompt context is prose, where it saves almost nothing.

**When to use:** Consider it when a prompt carries many rows with the same short fields and the declared row count or nesting rules out CSV.

**Capabilities:** prompt compaction · context formatting

[Explore its composition, dependencies, evidence and adoption plan](/ontology/toon-context-format)

## Avoid when

- Items are mostly prose, or nested and irregular: 2% smaller than compact JSON in our measurement

## Alternatives

- **Compact JSON** — prefer when the data is irregular or nested
- **CSV** — prefer when the data is one flat table; it is smaller than TOON

## Docs

- [docs/blueprint/ai/toon.md](/docs/blueprint/ai/toon) ([GitHub](https://github.com/ApeDevil/v10r/blob/main/docs/blueprint/ai/toon.md) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/docs/blueprint/ai/toon.md))

---

_Machine-readable record: `toon-context-format` in `pattern-library/registry.json`._
