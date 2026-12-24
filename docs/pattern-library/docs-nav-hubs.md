---
title: "Docs navigation hubs"
description: "An AI-optimized docs tree where every directory's README.md is a navigation hub with topic tables, so agents read index → target file, never everything."
category: "Docs & Agent Experience"
---

# Docs navigation hubs

> Generated from `pattern-library/registry.json` — do not edit by hand; change the registry and run `bun run patterns:build`.

**Kind:** pattern — build it in the target project

**Category:** Docs & Agent Experience · **Tier:** deep · **Maturity (derived):** demonstrated · 0/2 invariants verified, 2 partial · **Risk:** low — documentation convention only

An AI-optimized docs tree where every directory's README.md is a navigation hub with topic tables, so agents read index → target file, never everything.

**When to use:** Adopt in any repo meant to be read by AI agents: it turns documentation from a pile of files into an addressable index.

**Capabilities:** docs navigation · ai-readable docs · documentation structure · docs index

[Explore its composition, dependencies, evidence and adoption plan](/ontology/docs-nav-hubs)

## Avoid when

- A doc set small enough for one README — a hub per directory adds an index with nothing to route
- Hubs that would restate their files — a hub routes, never summarizes; a summary hub is a second source of truth that drifts
- Agent instruction files that repeat the hubs as an overview — keep those to non-standard practices and a pointer to the root hub

## Alternatives

- **A single README or one flat docs folder** — prefer when the whole doc set is a handful of files an agent can list and pick from directly
- **An index generated from a docs manifest (as /llms.txt is built from getManifest())** — prefer when doc metadata already lives in a machine-readable manifest, so a hand-written topic table would be a second copy

## Docs

- `docs/README.md` — Root hub — the entry point of the whole convention ([GitHub](https://github.com/ApeDevil/v10r/blob/main/docs/README.md) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/docs/README.md))
- `docs/blueprint/README.md` — Example directory hub with topic tables ([GitHub](https://github.com/ApeDevil/v10r/blob/main/docs/blueprint/README.md) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/docs/blueprint/README.md))
- `docs/blueprint/ai/README.md` — Second example hub (AI subsystem) ([GitHub](https://github.com/ApeDevil/v10r/blob/main/docs/blueprint/ai/README.md) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/docs/blueprint/ai/README.md))

## Code

- `src/lib/server/docs/directory-hubs.gate.test.ts` — The gate that keeps the convention: hub per directory, intro and table, every published file routed ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/docs/directory-hubs.gate.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/docs/directory-hubs.gate.test.ts))

## Evidence

_What each check covers and its current result (generated ledger; proven = every declared invariant is verified by applicable, current evidence; not mathematical proof and not a claim of universal correctness)._

- unit-test `src/lib/server/docs/markdown-urls.test.ts` — supports claims only (passed, current; covers no invariant) · claims: resolveMarkdownRequest round-trips the first manifest entry of each section (including a slashed blueprint slug) and the root architecture docs, and returns null for blocked docs, every README.md tried, traversal and malformed paths. ROOT_DOCS titles match their files' H1s, markdownBodyFor keeps the H1, and toMarkdownPath maps only clean published URLs. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/docs/markdown-urls.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/docs/markdown-urls.test.ts))
- unit-test `src/lib/showcases/catalog/docs-mapping.gate.test.ts` — supports claims only (passed, current; covers no invariant) · claims: Every showcase docs href starts with /docs/ and resolves to a published manifest entry, labels are 1-3 words, and every leaf showcase route resolves at least one doc link. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/showcases/catalog/docs-mapping.gate.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/showcases/catalog/docs-mapping.gate.test.ts))
- unit-test `src/lib/server/docs/directory-hubs.gate.test.ts` (1 selected test group) — partially verifies (passed, current) · covers readme-hub-per-dir (partly), drill-down-navigation (partly) · claims: A docs file or directory added without a link from its hub fails the gate, and so does a pinned gap that has been fixed. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/docs/directory-hubs.gate.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/docs/directory-hubs.gate.test.ts))

## Invariants

- `readme-hub-per-dir` [partially verified] Each documentation directory has a README.md acting as a navigation hub: a 2-3 sentence intro plus a topic table showing which file covers what.
- `drill-down-navigation` [partially verified] Navigation rule: start at docs/README.md and drill down through directory READMEs — read index, then target file, never everything.

## Emulation notes

- This is a convention, not code — emulate by writing the hubs, not by copying files.
- Keep hub intros to 2-3 sentences; the topic table is the payload.
- Gate it: a directory without a hub, or a file its hub does not link, should fail a test — here the convention alone had left four published targets unrouted.

## Relationships

**Assumes (platform conventions in scope)**

- [Multi-client core](/docs/pattern-library/multi-client-core) — Server-side records put their logic in a framework-free domain module behind thin adapters (UI, AI tools, REST, jobs); they assume this layering instead of rebuilding it.

**Referenced by**

- [Agent experience surfaces](/docs/pattern-library/agent-experience)
- [Comment-Free Codebase](/docs/pattern-library/comment-free-codebase)
- [Self-Expressive Refactoring](/docs/pattern-library/self-expressive-refactoring)


---

_Machine-readable record: `docs-nav-hubs` in `pattern-library/registry.json`._
