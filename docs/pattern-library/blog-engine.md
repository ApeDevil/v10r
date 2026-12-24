---
title: "Blog engine"
description: "A DB-backed blog system with posts, immutable revisions, and locale-aware publishing supporting multiple authors."
category: "Content & Blog"
---

# Blog engine

> Generated from `pattern-library/registry.json` — do not edit by hand; change the registry and run `bun run patterns:build`.

_Index card — the docs below are the canonical explanation; deep-tier pattern pages additionally carry invariants and emulation notes._

**Kind:** pattern — build it in the target project

**Category:** Content & Blog · **Tier:** light · **Maturity (derived):** demonstrated (health: 1 unverified-showcase) · **Risk:** medium — persists content revisions across locales, multi-author permissions

A DB-backed blog system with posts, immutable revisions, and locale-aware publishing supporting multiple authors.

**When to use:** Use when building a real content/blog section that needs draft/publish workflows and per-locale revisions.

**Capabilities:** post revisions · locale-aware publishing · multi-author drafts

[Explore its composition, dependencies, evidence and adoption plan](/ontology/blog-engine)

**Needs:** required relational-db · conditional object-storage (when posts carry uploaded images) · optional key-value-store (via rate-limiting)

## Docs

- `docs/blueprint/blog.md` ([GitHub](https://github.com/ApeDevil/v10r/blob/main/docs/blueprint/blog.md) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/docs/blueprint/blog.md))

## Code

- `src/lib/server/blog/` ([GitHub](https://github.com/ApeDevil/v10r/tree/main/src/lib/server/blog) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/tree/main/src/lib/server/blog))
- `src/lib/components/blog/` ([GitHub](https://github.com/ApeDevil/v10r/tree/main/src/lib/components/blog) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/tree/main/src/lib/components/blog))

## Evidence

_What each check covers and its current result (generated ledger; proven = every declared invariant is verified by applicable, current evidence; not mathematical proof and not a claim of universal correctness)._

- db-test `src/lib/server/blog/publication.pglite.test.ts` (3 selected test groups) — supports claims only (passed, current; covers no invariant) · claims: Readers get the published revision of their locale; a later draft stays out of the post page. A revision that could not be rendered is refused, publishing makes the post's own images public and no other author's, and a commented post can be unpublished. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/blog/publication.pglite.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/blog/publication.pglite.test.ts))

## Proof

- [`/blog`](/blog) (app route, no showcase)

## Relationships

**Composes (constituents of its solution)**

- [Markdown pipeline and custom syntax](/docs/pattern-library/markdown-pipeline) — required: Post bodies render through the markdown pipeline.
- [Comments](/docs/pattern-library/comments) — optional when readers should discuss posts: Comments are an enhancement of a post page; publishing works without them.

**Applies (principles to review the work against)**

- [Design philosophy & three-tier theming](/docs/pattern-library/design-philosophy) — Visual design decisions and new tokens in these records follow its content-first, accessibility-driven principles and the three-tier token layering.

**Assumes (platform conventions in scope)**

- [Multi-client core](/docs/pattern-library/multi-client-core) — Server-side records put their logic in a framework-free domain module behind thin adapters (UI, AI tools, REST, jobs); they assume this layering instead of rebuilding it.
- [Component-first UI system](/docs/pattern-library/component-system) — UI records are built from the layered component system (component-first); they assume it rather than build it.


---

_Machine-readable record: `blog-engine` in `pattern-library/registry.json`._
