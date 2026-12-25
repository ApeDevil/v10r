---
title: "Markdown editor"
description: "A plain-text markdown editor panel with immutable saves, a publish confirmation and a live server-rendered preview."
category: "Content & Blog"
---

# Markdown editor

> Generated from `pattern-library/registry.json` — do not edit by hand; change the registry and run `bun run patterns:build`.

_Index card — the docs below are the canonical explanation; deep-tier pattern pages additionally carry invariants and emulation notes._

**Kind:** pattern — build it in the target project

**Category:** Content & Blog · **Tier:** light · **Maturity (derived):** demonstrated (health: 1 unverified-showcase) · **Risk:** low — frontend only

A plain-text markdown editor panel with immutable saves, a publish confirmation and a live server-rendered preview.

**When to use:** Use when authors edit markdown posts inside the desk and need to see the published rendering.

**Capabilities:** source editing · live preview

[Explore its composition, dependencies, evidence and adoption plan](/ontology/markdown-editor)

## Avoid when

- You need syntax highlighting or completion.

## Docs

- `docs/blueprint/blog.md` ([GitHub](https://github.com/ApeDevil/v10r/blob/main/docs/blueprint/blog.md) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/docs/blueprint/blog.md))

## Code

- `src/lib/components/desk/panels/editor/` ([GitHub](https://github.com/ApeDevil/v10r/tree/main/src/lib/components/desk/panels/editor) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/tree/main/src/lib/components/desk/panels/editor))
- `src/lib/components/desk/panels/preview/PreviewPanel.svelte` — The preview ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/components/desk/panels/preview/PreviewPanel.svelte) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/components/desk/panels/preview/PreviewPanel.svelte))
- `src/routes/api/blog/preview/+server.ts` — Renders it on the server ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/routes/api/blog/preview/+server.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/routes/api/blog/preview/+server.ts))
- `src/lib/server/blog/pipeline.ts` — The shared pipeline; bound the text, parsing can grow with its square ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/blog/pipeline.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/blog/pipeline.ts))

## Evidence

_What each check covers and its current result (generated ledger; proven = every declared invariant is verified by applicable, current evidence; not mathematical proof and not a claim of universal correctness)._

- unit-test `src/lib/components/desk/read-api-data.test.ts` (1 selected test group) — supports claims only (passed, current; covers no invariant) · claims: The panels' reader unwraps the API's data envelope and shows the server's message for a refusal. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/components/desk/read-api-data.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/components/desk/read-api-data.test.ts))

## Proof

- [`/showcases/desk`](/showcases/desk) — EditorPanel in the desk workspace

## Relationships

**Builds on (must be available; the target’s own equivalent satisfies it)**

- [Markdown pipeline and custom syntax](/docs/pattern-library/markdown-pipeline) — The preview renders through the same pipeline as the published post.

**Applies (principles to review the work against)**

- [Design philosophy & three-tier theming](/docs/pattern-library/design-philosophy) — Visual design decisions and new tokens in these records follow its content-first, accessibility-driven principles and the three-tier token layering.

**Assumes (platform conventions in scope)**

- [Multi-client core](/docs/pattern-library/multi-client-core) — Server-side records put their logic in a framework-free domain module behind thin adapters (UI, AI tools, REST, jobs); they assume this layering instead of rebuilding it.
- [Component-first UI system](/docs/pattern-library/component-system) — UI records are built from the layered component system (component-first); they assume it rather than build it.


---

_Machine-readable record: `markdown-editor` in `pattern-library/registry.json`._
