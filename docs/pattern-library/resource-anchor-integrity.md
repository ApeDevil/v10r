---
title: "Resource anchor integrity"
description: "Every #fragment a registry doc ref names must be a heading the page renders, checked through the renderer's own slugger, and every path an agent instruction…"
category: "Truth & Evidence"
---

# Resource anchor integrity

> Generated from `pattern-library/registry.json` — do not edit by hand; change the registry and run `bun run patterns:build`.

_Index card — the docs below are the canonical explanation; deep-tier pattern pages additionally carry invariants and emulation notes._

**Kind:** pattern — build it in the target project

**Category:** Truth & Evidence · **Tier:** light · **Maturity (derived):** demonstrated · 0/5 invariants verified · **Risk:** low — build-time only

Every #fragment a registry doc ref names must be a heading the page renders, checked through the renderer's own slugger, and every path an agent instruction file routes to must exist — a narrow, build-time slice of W3C-style resource anchoring.

**When to use:** Use when docs, registries or agent context files deep-link into headings or route agents to repo paths that refactors can move.

**Capabilities:** anchor validation · link integrity · stale reference detection · hidden character scan

[Explore its composition, dependencies, evidence and adoption plan](/ontology/resource-anchor-integrity)

## Avoid when

- Links are generated from the same source as their targets — they cannot drift

## Docs

- [docs/blueprint/architecture/agent-experience.md#links-and-routing-stay-resolvable](/docs/blueprint/architecture/agent-experience) — What is gated, and what (chat citation anchors) is not ([GitHub](https://github.com/ApeDevil/v10r/blob/main/docs/blueprint/architecture/agent-experience.md) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/docs/blueprint/architecture/agent-experience.md))

## Code

- `src/lib/docs/heading-anchors.server.ts` ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/docs/heading-anchors.server.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/docs/heading-anchors.server.ts))
- `pattern-library/validate.ts` — Fragment check in checkRef ([GitHub](https://github.com/ApeDevil/v10r/blob/main/pattern-library/validate.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/pattern-library/validate.ts))

## Evidence

_What each check covers and its current result (generated ledger; proven = every declared invariant is verified by applicable, current evidence; not mathematical proof and not a claim of universal correctness)._

- unit-test `src/lib/docs/heading-anchors.test.ts` — supports claims only (passed, current; covers no invariant) · claims: headingAnchors returns github-slugger ids for one fixture, including underscores, non-ASCII letters, slash runs, -1 de-duplication, and skipping a heading inside a code fence; every registry fragment names a heading left once the page moves its title line to the header, and a renamed heading or a link to the title is reported. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/docs/heading-anchors.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/docs/heading-anchors.test.ts))
- unit-test `src/lib/agent-instructions.gate.test.ts` — supports claims only (passed, current; covers no invariant) · claims: Every backticked repo path in AGENTS.md, CLAUDE.md and .claude/skills markdown resolves to an existing file or directory, after a non-empty-scan control of at least 3 files and more than 50 mentions. The instruction files carry no zero-width, bidi-override or Unicode tag characters, and the detector is shown to flag U+202E and U+E0041. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/agent-instructions.gate.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/agent-instructions.gate.test.ts))
- unit-test `src/lib/server/blog/pipeline.test.ts` (1 selected test group) — supports claims only (passed, current; covers no invariant) · claims: The page renderer gives headings the ids headingAnchors computes, on one fixture with punctuation, non-ASCII letters, links, duplicates and a code fence. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/blog/pipeline.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/blog/pipeline.test.ts))

## Invariants


Inherited from [Source-of-truth gate](/docs/pattern-library/source-of-truth-gate) (specializes); the status is this record's own verification:

- `one-fact-one-owner` [not verified] One fact, one owner. A second writable copy is a defect, not a configuration option.
- `four-copy-kinds` [not verified] Every non-owner copy is typed, imported, generated with a check, or drift-tested — there is no fifth kind.
- `non-empty-scan` [not verified] A drift test asserts its own scan was non-empty; an empty list must not pass vacuously.
- `exemptions-shrink` [not verified] Exemption lists fail when an entry no longer applies, so allowances only shrink.
- `owner-read-loud` [not verified] Reading the owner succeeds or fails loudly; it never silently substitutes another source.

## Relationships

**Specializes (its invariants hold here; it is never built twice)**

- [Source-of-truth gate](/docs/pattern-library/source-of-truth-gate) — Each fragment and routed path has one owner (the rendered heading, the file) and a gate checks every copy against it.


---

_Machine-readable record: `resource-anchor-integrity` in `pattern-library/registry.json`._
