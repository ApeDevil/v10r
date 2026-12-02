---
title: "Error handling"
description: "Classifies errors into expected, unexpected, form, and API categories, each handled by a distinct SvelteKit mechanism (error(), handleError, fail()…"
category: "Architecture & Request Pipeline"
---

# Error handling

> Generated from `pattern-library/registry.json` — do not edit by hand; change the registry and run `bun run patterns:build`.

_Index card — the docs below are the canonical explanation; deep-tier pattern pages additionally carry invariants and emulation notes._

**Kind:** pattern — build it in the target project

**Category:** Architecture & Request Pipeline · **Tier:** light · **Maturity (derived):** implemented (health: 1 unverified-showcase) · **Risk:** low — structural pattern, no external services

Classifies errors into expected, unexpected, form, and API categories, each handled by a distinct SvelteKit mechanism (error(), handleError, fail(), Response.json()).

**When to use:** Reach for it when deciding how to surface a failure from a load function, form action, or API endpoint.

**Capabilities:** error classification · error handling

[Explore its composition, dependencies, evidence and adoption plan](/docs/pattern-library/explorer?id=error-handling)

## Docs

- [docs/blueprint/error-handling.md](/docs/blueprint/error-handling) ([GitHub](https://github.com/ApeDevil/v10r/blob/main/docs/blueprint/error-handling.md) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/docs/blueprint/error-handling.md))

## Code

- `src/lib/server/errors/` ([GitHub](https://github.com/ApeDevil/v10r/tree/main/src/lib/server/errors) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/tree/main/src/lib/server/errors))
- `src/lib/errors/` ([GitHub](https://github.com/ApeDevil/v10r/tree/main/src/lib/errors) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/tree/main/src/lib/errors))

## Proof

- [`/showcases/shell/errors`](/showcases/shell/errors)

## Relationships

**Assumes (platform conventions in scope)**

- [Multi-client core](/docs/pattern-library/multi-client-core) — Server-side records put their logic in a framework-free domain module behind thin adapters (UI, AI tools, REST, jobs); they assume this layering instead of rebuilding it.


---

_Machine-readable record: `error-handling` in `pattern-library/registry.json`._
