---
title: "Prerendered docs site"
description: "A prerendered documentation site where each page both explains and demonstrates the feature it documents."
category: "Content & Blog"
---

# Prerendered docs site

> Generated from `pattern-library/registry.json` — do not edit by hand; change the registry and run `bun run patterns:build`.

_Index card — the docs below are the canonical explanation; deep-tier pattern pages additionally carry invariants and emulation notes._

**Kind:** pattern — build it in the target project

**Category:** Content & Blog · **Tier:** light · **Maturity (derived):** implemented (health: 1 unverified-showcase) · **Risk:** low — prerendered, no runtime db dependency

A prerendered documentation site where each page both explains and demonstrates the feature it documents.

**When to use:** Use when publishing static, self-verifying documentation pages alongside the live app.

**Capabilities:** prerendered docs · self-documenting pages

[Explore its composition, dependencies, evidence and adoption plan](/ontology/prerendered-docs-site)

## Docs

- [docs/blueprint/pages.md](/docs/blueprint/pages) ([GitHub](https://github.com/ApeDevil/v10r/blob/main/docs/blueprint/pages.md) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/docs/blueprint/pages.md))

## Code

- `src/lib/server/docs/` ([GitHub](https://github.com/ApeDevil/v10r/tree/main/src/lib/server/docs) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/tree/main/src/lib/server/docs))

## Proof

- [`/docs`](/docs) (app route, no showcase)

## Relationships

**Assumes (platform conventions in scope)**

- [Multi-client core](/docs/pattern-library/multi-client-core) — Server-side records put their logic in a framework-free domain module behind thin adapters (UI, AI tools, REST, jobs); they assume this layering instead of rebuilding it.

**Referenced by**

- [Static delivery](/docs/pattern-library/static-delivery)


---

_Machine-readable record: `prerendered-docs-site` in `pattern-library/registry.json`._
