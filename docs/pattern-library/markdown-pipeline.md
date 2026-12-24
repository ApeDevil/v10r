---
title: "Markdown pipeline and custom syntax"
description: "A remark/rehype-based markdown rendering pipeline that sanitizes its output and adds custom directive syntax for embeds."
category: "Content & Blog"
---

# Markdown pipeline and custom syntax

> Generated from `pattern-library/registry.json` — do not edit by hand; change the registry and run `bun run patterns:build`.

_Index card — the docs below are the canonical explanation; deep-tier pattern pages additionally carry invariants and emulation notes._

**Kind:** pattern — build it in the target project

**Category:** Content & Blog · **Tier:** light · **Maturity (derived):** demonstrated · **Risk:** low — parsing/rendering pipeline, no db writes

A remark/rehype-based markdown rendering pipeline that sanitizes its output and adds custom directive syntax for embeds.

**When to use:** Use when rendering blog/content markdown that needs project-specific directive syntax beyond plain CommonMark.

**Capabilities:** directive syntax · markdown ast processing

[Explore its composition, dependencies, evidence and adoption plan](/ontology/markdown-pipeline)

**Needs:** v10r's implementation uses object-storage, relational-db

## Docs

- `docs/blueprint/blog.md` ([GitHub](https://github.com/ApeDevil/v10r/blob/main/docs/blueprint/blog.md) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/docs/blueprint/blog.md))

## Code

- `src/lib/server/content/` ([GitHub](https://github.com/ApeDevil/v10r/tree/main/src/lib/server/content) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/tree/main/src/lib/server/content))
- `src/lib/content-syntax/` ([GitHub](https://github.com/ApeDevil/v10r/tree/main/src/lib/content-syntax) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/tree/main/src/lib/content-syntax))
- `src/lib/server/blog/pipeline.ts` ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/blog/pipeline.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/blog/pipeline.ts))
- `src/lib/server/blog/sanitize-schema.ts` ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/blog/sanitize-schema.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/blog/sanitize-schema.ts))

## Evidence

_What each check covers and its current result (generated ledger; proven = every declared invariant is verified by applicable, current evidence; not mathematical proof and not a claim of universal correctness)._

- unit-test `src/lib/server/blog/pipeline.test.ts` (1 selected test group) — supports claims only (passed, current; covers no invariant) · claims: renderBlogPost emits heading ids that equal the extracted TOC ids (depth >= 2, non-empty text), never prefixes them with user-content-, and slugs punctuation-heavy headings to the expected ids. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/blog/pipeline.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/blog/pipeline.test.ts))
- unit-test `src/lib/server/blog/hostile-markdown.test.ts` — supports claims only (passed, current; covers no invariant) · claims: Seventeen hostile inputs (script, event handlers, svg, encoded and reference javascript: links, code languages, directive attributes, footnotes) leave no running tag, handler, unsafe address or style in the output. A failed highlighter start marks that render as failed and is retried by the next one. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/blog/hostile-markdown.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/blog/hostile-markdown.test.ts))

## Relationships

**Assumes (platform conventions in scope)**

- [Multi-client core](/docs/pattern-library/multi-client-core) — Server-side records put their logic in a framework-free domain module behind thin adapters (UI, AI tools, REST, jobs); they assume this layering instead of rebuilding it.

**Part of**

- [Blog engine](/docs/pattern-library/blog-engine) (required)

**Built on by**

- [Markdown editor](/docs/pattern-library/markdown-editor)
- [Prerendered docs site](/docs/pattern-library/prerendered-docs-site)


---

_Machine-readable record: `markdown-pipeline` in `pattern-library/registry.json`._
