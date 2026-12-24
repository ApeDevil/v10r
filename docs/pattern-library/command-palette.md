---
title: "Quick search command palette"
description: "A universal search combining an instant client-side lane with a debounced server-side full-text-search lane, surfaced via a Cmd+K command palette and a…"
category: "App Shell & Navigation"
---

# Quick search command palette

> Generated from `pattern-library/registry.json` — do not edit by hand; change the registry and run `bun run patterns:build`.

_Index card — the docs below are the canonical explanation; deep-tier pattern pages additionally carry invariants and emulation notes._

**Kind:** pattern — build it in the target project

**Category:** App Shell & Navigation · **Tier:** light · **Maturity (derived):** demonstrated (health: 2 unverified-showcase) · **Risk:** low — structural pattern, no external services

A universal search combining an instant client-side lane with a debounced server-side full-text-search lane, surfaced via a Cmd+K command palette and a dedicated /search page.

**When to use:** Reach for it when adding a new searchable surface (page, doc, showcase) or extending the command palette's result grouping.

**Capabilities:** command palette · full-text search · two-lane search

[Explore its composition, dependencies, evidence and adoption plan](/ontology/command-palette)

**Needs:** v10r's implementation uses relational-db

## Avoid when

- A small site whose navigation already shows every destination

## Docs

- [docs/blueprint/quick-search/architecture.md](/docs/blueprint/quick-search/architecture) ([GitHub](https://github.com/ApeDevil/v10r/blob/main/docs/blueprint/quick-search/architecture.md) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/docs/blueprint/quick-search/architecture.md))

## Code

- `src/lib/components/composites/command-palette/` ([GitHub](https://github.com/ApeDevil/v10r/tree/main/src/lib/components/composites/command-palette) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/tree/main/src/lib/components/composites/command-palette))
- `src/lib/server/search/` ([GitHub](https://github.com/ApeDevil/v10r/tree/main/src/lib/server/search) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/tree/main/src/lib/server/search))
- `src/lib/state/search.svelte.ts` ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/state/search.svelte.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/state/search.svelte.ts))
- `src/lib/search/` ([GitHub](https://github.com/ApeDevil/v10r/tree/main/src/lib/search) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/tree/main/src/lib/search))

## Evidence

_What each check covers and its current result (generated ledger; proven = every declared invariant is verified by applicable, current evidence; not mathematical proof and not a claim of universal correctness)._

- unit-test `src/lib/state/search.svelte.test.ts` (1 selected test group) — supports claims only (passed, current; covers no invariant) · claims: The index loads on first use, and a failure is told apart from an empty answer ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/state/search.svelte.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/state/search.svelte.test.ts))
- unit-test `src/lib/server/search/adapters/docs.test.ts` (1 selected test group) — supports claims only (passed, current; covers no invariant) · claims: The token filter returns what scoring the whole corpus returns ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/search/adapters/docs.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/search/adapters/docs.test.ts))

## Proof

- [`/search`](/search) (app route, no showcase)
- [`/api/search`](/api/search) (app route, no showcase) — GET

## Relationships

**Applies (principles to review the work against)**

- [Design philosophy & three-tier theming](/docs/pattern-library/design-philosophy) — Visual design decisions and new tokens in these records follow its content-first, accessibility-driven principles and the three-tier token layering.
- [Explosive Discovery — nested depth for dense menus and pages](/docs/pattern-library/explosive-discovery) — Menus, toolbars and command surfaces that offer many actions are reviewed against it (directions that narrow intent, an expert path beside every discovery path); latent cards apply it at the scale of one card.

**Assumes (platform conventions in scope)**

- [Multi-client core](/docs/pattern-library/multi-client-core) — Server-side records put their logic in a framework-free domain module behind thin adapters (UI, AI tools, REST, jobs); they assume this layering instead of rebuilding it.
- [Component-first UI system](/docs/pattern-library/component-system) — UI records are built from the layered component system (component-first); they assume it rather than build it.


---

_Machine-readable record: `command-palette` in `pattern-library/registry.json`._
