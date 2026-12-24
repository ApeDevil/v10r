---
title: "Prerendered docs site"
description: "A documentation site prerendered from the repository's own markdown, which lists only published files and stops the build when a page does not render."
category: "Content & Blog"
---

# Prerendered docs site

> Generated from `pattern-library/registry.json` — do not edit by hand; change the registry and run `bun run patterns:build`.

_Index card — the docs below are the canonical explanation; deep-tier pattern pages additionally carry invariants and emulation notes._

**Kind:** pattern — build it in the target project

**Category:** Content & Blog · **Tier:** light · **Maturity (derived):** demonstrated (health: 1 unverified-showcase) · **Risk:** low — prerendered, no runtime db dependency

A documentation site prerendered from the repository's own markdown, which lists only published files and stops the build when a page does not render.

**When to use:** Use when a repository's markdown docs should also be readable, linkable pages without a runtime cost.

**Capabilities:** prerendered docs · docs manifest

[Explore its composition, dependencies, evidence and adoption plan](/ontology/prerendered-docs-site)

## Docs

- [docs/blueprint/pages.md](/docs/blueprint/pages) ([GitHub](https://github.com/ApeDevil/v10r/blob/main/docs/blueprint/pages.md) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/docs/blueprint/pages.md))

## Code

- `src/lib/server/docs/` ([GitHub](https://github.com/ApeDevil/v10r/tree/main/src/lib/server/docs) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/tree/main/src/lib/server/docs))

## Evidence

_What each check covers and its current result (generated ledger; proven = every declared invariant is verified by applicable, current evidence; not mathematical proof and not a claim of universal correctness)._

- unit-test `src/lib/server/docs/published-docs.test.ts` (1 selected test group) — supports claims only (passed, current; covers no invariant) · claims: Hub, blocked and unlisted files have no page, and a page that fails to render throws instead of being prerendered. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/docs/published-docs.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/docs/published-docs.test.ts))

## Proof

- [`/docs`](/docs) (app route, no showcase)

## Relationships

**Builds on (must be available; the target’s own equivalent satisfies it)**

- [Markdown pipeline and custom syntax](/docs/pattern-library/markdown-pipeline) — Each page renders through the markdown pipeline; any renderer that reports failure satisfies it.

**Assumes (platform conventions in scope)**

- [Multi-client core](/docs/pattern-library/multi-client-core) — Server-side records put their logic in a framework-free domain module behind thin adapters (UI, AI tools, REST, jobs); they assume this layering instead of rebuilding it.

**Referenced by**

- [Static delivery](/docs/pattern-library/static-delivery)


---

_Machine-readable record: `prerendered-docs-site` in `pattern-library/registry.json`._
