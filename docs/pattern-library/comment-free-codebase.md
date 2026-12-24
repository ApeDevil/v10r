---
title: "Comment-Free Codebase"
description: "Source code carries no comments by default: names, structure, types, schemas, constraints, tests and owning documents carry the meaning, and a comment stays…"
category: "Docs & Agent Experience"
---

# Comment-Free Codebase

> Generated from `pattern-library/registry.json` — do not edit by hand; change the registry and run `bun run patterns:build`.

**Kind:** principle — apply it to the work; it builds nothing and is never a step to build first

**Category:** Docs & Agent Experience · **Tier:** deep · **Maturity (derived):** planned · 0/6 invariants verified · **Risk:** low — a review discipline; a careless strip can delete a directive or an external constraint, which the behaviour check and the exception table guard against

Source code carries no comments by default: names, structure, types, schemas, constraints, tests and owning documents carry the meaning, and a comment stays only as an essential exception (a tool directive, a required legal notice, interface metadata a consumer reads, a local external constraint nothing nearer can hold). An existing codebase is cultivated by evidence-led pruning that preserves behaviour and essential knowledge; review holds the rule, and no count is a target.

**When to use:** Read before writing or keeping a comment, before a pruning pass over an existing codebase, and when writing the rules an agent follows in a codebase that agents or newcomers learn from the source alone.

**Capabilities:** comment-free default · essential comment exceptions · knowledge placement by owner · evidence-led pruning · behaviour-preserving comment removal

[Explore its composition, dependencies, evidence and adoption plan](/ontology/comment-free-codebase)

## Avoid when

- Generated or vendored code: its generator or upstream owns the text
- Teaching material whose purpose is narration, such as a tutorial listing or a kata
- A project with no vocabulary, schema, tests or documents to receive what comments carry: build those owners first, or deleting a comment deletes the only copy

## Alternatives

- **A documented commenting convention (explain the why, not the what)** — prefer when a team has no owners for rationale besides the source and accepts comments as its record of decisions, or its models measurably work better with implementation comments
- **Literate programming** — prefer when the program is itself an explanation read in order, such as a published algorithm or a teaching text

## Docs

- [docs/foundation/self-expressive-project.md#comment-discipline](/docs/foundation/self-expressive-project) — The rule: alternatives in order, what never belongs, the essential exceptions ([GitHub](https://github.com/ApeDevil/v10r/blob/main/docs/foundation/self-expressive-project.md) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/docs/foundation/self-expressive-project.md))
- [docs/foundation/comment-free-codebase-adoption.md](/docs/foundation/comment-free-codebase-adoption) — Adoption order, protecting essential knowledge, counterexamples, the evidence from this repository and its limits ([GitHub](https://github.com/ApeDevil/v10r/blob/main/docs/foundation/comment-free-codebase-adoption.md) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/docs/foundation/comment-free-codebase-adoption.md))

## Code

- `src/lib/generative-ui/policy.ts` — A retained directive: biome-ignore with its reason in one clause ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/generative-ui/policy.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/generative-ui/policy.ts))
- `src/lib/server/analytics/enrich.ts` — A retained external constraint: a vendor behaviour no test can observe ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/analytics/enrich.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/analytics/enrich.ts))

## Invariants

- `absent-by-default` [not verified] Source carries no comment unless it is an essential exception: a directive a tool reads, a required legal notice, interface metadata a consumer reads with no other source, or a local external constraint the code cannot express or test cheaply.
- `alternatives-first` [not verified] A comment is kept only after a canonical name, a smaller function or clearer structure, a type, a schema or constraint, a test or gate, and the owning document have each failed to carry its knowledge, in that order.
- `never-narrate-or-remember` [not verified] No comment narrates what the code does, restates a rationale owned elsewhere, records history, provenance or a to-do, or holds commented-out code.
- `knowledge-preserved` [not verified] Pruning loses no essential knowledge: an indispensable comment stays, trimmed of history; a rationale in doubt stays until its owner is found; a comment a gate reads changes only with that gate.
- `behaviour-preserved` [not verified] A pruning change is comment-only, shown for each changed file by an identical syntax tree with comments stripped; compiled output alone hides a changed type.
- `no-count-target` [not verified] No comment count is an objective: neither a removal share nor a remaining total; comprehension or token gains are claimed only when measured.

## Emulation notes

- State the rule once, in one doctrine section with the two tables, and make the agent instructions file point to it in one line; a second copy of the tables drifts like any comment.
- Give every kind of knowledge an owner before pruning: vocabulary for names, declarations for domain facts, tests for rules, hub-routed documents for decisions.
- Count comments with the language's parser and exclude generated, vendored, checksum-pinned and separately authorized files before the pass, each with its reason.
- Judge unit by unit, by area, and record removed, trimmed, transferred and retained; prove each changed file comment-only by comparing its syntax tree with comments stripped, and re-run the type check and linter for directives.
- Hold the rule in review against the tables; add a gate only where a measurement shows it separates narration from the exceptions. Here a to-do gate would have guarded zero occurrences and a history-note match mixed provenance with protocol versions.
- Report findings the pass uncovers (a comment that contradicts the code) instead of deleting them.
- A project that wants a machine check can make each exception declare itself with a marker (`why:`, a licence, a directive) and refuse every other comment by parser. That proves a comment was declared, not that it is worth keeping: review still judges it. v10r does not run such a gate.

## Relationships

**References (context only, never a step)**

- [Source-of-truth gate](/docs/pattern-library/source-of-truth-gate) — A comment that restates a rationale a name, test or document owns is a second copy of one fact; the same one-owner rule decides it.
- [Docs navigation hubs](/docs/pattern-library/docs-nav-hubs) — Where decisions go instead: documents reached through hubs, so the why has an owner an agent can find.
- [Software Assurance](/docs/pattern-library/software-assurance) — Claims about the pass stay scoped: counts and the behaviour check are evidence, comprehension or token savings are unassessed until measured.

**Assumes (platform conventions in scope)**

- [Multi-client core](/docs/pattern-library/multi-client-core) — Server-side records put their logic in a framework-free domain module behind thin adapters (UI, AI tools, REST, jobs); they assume this layering instead of rebuilding it.

**Referenced by**

- [Self-Expressive Refactoring](/docs/pattern-library/self-expressive-refactoring)


---

_Machine-readable record: `comment-free-codebase` in `pattern-library/registry.json`._
