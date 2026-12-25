---
title: "Agent experience surfaces"
description: "Five derived surfaces make the repo consumable by coding agents: a root AGENTS.md contract, raw-markdown doc variants with Accept negotiation, an /llms.txt…"
category: "Docs & Agent Experience"
---

# Agent experience surfaces

> Generated from `pattern-library/registry.json` — do not edit by hand; change the registry and run `bun run patterns:build`.

**Kind:** pattern — build it in the target project

**Category:** Docs & Agent Experience · **Tier:** deep · **Maturity (derived):** demonstrated (health: 1 unverified-showcase) · 0/6 invariants verified, 6 partial · **Risk:** low — read-only derived surfaces; no new state

Five derived surfaces make the repo consumable by coding agents: a root AGENTS.md contract, raw-markdown doc variants with Accept negotiation, an /llms.txt URL map with in-band prior corrections, MCP tool errors that carry machine-actionable recovery steps, and a generated pattern library (README index + per-pattern docs pages) rendered from the pattern registry.

**When to use:** Adopt when a repo's primary consumers are AI agents: it turns passive docs into addressable, self-correcting surfaces without any hand-maintained duplicate content.

**Capabilities:** agent experience · llms.txt · markdown content negotiation · agent onboarding · self-correcting errors · snippet validation

[Explore its composition, dependencies, evidence and adoption plan](/ontology/agent-experience)

## Avoid when

- Docs read only by humans or crawlers — Search ignores llms.txt; these surfaces serve agents already fetching the repo
- No single source of truth to derive from — a hand-synced llms.txt or markdown corpus drifts (Astro removed its llms.txt over that)
- Docs not served over HTTP — the .md layer, Accept negotiation and /llms.txt need a published docs site; AGENTS.md covers a clone

## Alternatives

- **AGENTS.md plus an advertised /llms.txt only** — prefer when there is no MCP surface yet — they are the standards that won adoption and the cheapest start
- **An llms-full.txt size ladder** — prefer when a framework with millions of consumers can afford to maintain a second, full-text corpus

## Docs

- [docs/blueprint/architecture/agent-experience.md](/docs/blueprint/architecture/agent-experience) — The full AX layer: surfaces, derivation map, negotiation contract ([GitHub](https://github.com/ApeDevil/v10r/blob/main/docs/blueprint/architecture/agent-experience.md) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/docs/blueprint/architecture/agent-experience.md))
- [docs/blueprint/architecture/hosted-mcp.md](/docs/blueprint/architecture/hosted-mcp) — The hosted MCP surface the Next-actions convention lives on ([GitHub](https://github.com/ApeDevil/v10r/blob/main/docs/blueprint/architecture/hosted-mcp.md) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/docs/blueprint/architecture/hosted-mcp.md))
- [docs/blueprint/architecture/agent-experience.md#links-and-routing-stay-resolvable](/docs/blueprint/architecture/agent-experience) — Routing and anchor gates ([GitHub](https://github.com/ApeDevil/v10r/blob/main/docs/blueprint/architecture/agent-experience.md) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/docs/blueprint/architecture/agent-experience.md))

## Code

- `AGENTS.md` — Universal agent contract at the repo root ([GitHub](https://github.com/ApeDevil/v10r/blob/main/AGENTS.md) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/AGENTS.md))
- `src/lib/server/docs/markdown.hook.ts` — The .md layer + Accept: text/markdown negotiation (303 + Vary + no-store) ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/docs/markdown.hook.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/docs/markdown.hook.ts))
- `src/lib/server/docs/llms-txt.ts` — /llms.txt built from the docs manifest, prerendered at deploy ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/docs/llms-txt.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/docs/llms-txt.ts))
- `src/lib/server/mcp/snippet/engine.ts` — validate_snippet rule engine (findings are a success; input never echoed) ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/mcp/snippet/engine.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/mcp/snippet/engine.ts))
- `scripts/patterns/build-derived.ts` — Pattern-library generator (README region + per-pattern pages) ([GitHub](https://github.com/ApeDevil/v10r/blob/main/scripts/patterns/build-derived.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/scripts/patterns/build-derived.ts))
- `src/lib/docs/heading-anchors.server.ts` — The one heading slugger: validator, README TOC and rendered page agree ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/docs/heading-anchors.server.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/docs/heading-anchors.server.ts))

## Evidence

_What each check covers and its current result (generated ledger; proven = every declared invariant is verified by applicable, current evidence; not mathematical proof and not a claim of universal correctness)._

- unit-test `src/lib/server/docs/llms-txt.test.ts` (1 selected test group) — partially verifies (passed, current) · covers surfaces-derived (partly) · claims: buildLlmsTxt(getManifest()) starts with the H1 and a blockquote, carries every required section with Pattern Library first, links each root doc, and is deterministic. Every link line is well-formed against https://www.v10r.dev, every emitted /docs/*.md URL resolves through resolveMarkdownRequest, and no blocked doc or README URL appears. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/docs/llms-txt.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/docs/llms-txt.test.ts))
- unit-test `src/lib/server/mcp/next-actions.gate.test.ts` (1 selected test group) — partially verifies (passed, current) · covers errors-carry-recovery (partly) · claims: A static scan finds more than three fail( calls in mcp/tools.ts, each passing an actions array or .next; NEXT_ACTIONS_HEADING is declared once in pattern-library/query-contract.ts and imported by stdio; mcp/tool-server.ts stays bare; why-strings are at most 120 characters. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/mcp/next-actions.gate.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/mcp/next-actions.gate.test.ts))
- unit-test `src/lib/agent-instructions.gate.test.ts` (1 selected test group) — partially verifies (passed, current) · covers instruction-files-clean (partly) · claims: AGENTS.md, CLAUDE.md and .claude/skills/**/*.md contain no zero-width, bidi-override or Unicode tag characters, and the detector recognises U+202E and U+E0041. Every backticked path-shaped token in those files resolves to an existing file or directory, and each ABSENT_ON_PURPOSE allowance must still be mentioned and still be absent. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/agent-instructions.gate.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/agent-instructions.gate.test.ts))
- unit-test `src/lib/docs/heading-anchors.test.ts` (1 selected test group) — partially verifies (passed, current) · covers fragments-resolve (partly) · claims: headingAnchors returns rehype-slug ids for headings (including punctuation, code spans, accents and duplicates) and ignores headings inside fenced code. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/docs/heading-anchors.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/docs/heading-anchors.test.ts))
- unit-test `src/lib/server/docs/markdown-hook.test.ts` (1 selected test group) — partially verifies (passed, current) · covers negotiation-303-vary (partly) · claims: Published docs answer as markdown with the contract headers, blocked docs are 404, and browser navigations and data requests pass through. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/docs/markdown-hook.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/docs/markdown-hook.test.ts))
- unit-test `src/lib/server/mcp/diag.test.ts` (2 selected test groups) — partially verifies (passed, current) · covers errors-carry-recovery (partly) · claims: A success carries neither a diag code nor a recovery block. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/mcp/diag.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/mcp/diag.test.ts))
- unit-test `src/lib/server/patterns/excerpt.test.ts` (1 selected test group) — partially verifies (passed, current) · covers fragments-resolve (partly) ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/patterns/excerpt.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/patterns/excerpt.test.ts))
- unit-test `mcp/server.test.ts` (1 selected test group) — partially verifies (passed, current) · covers text-only-bounded-echo (partly) ([GitHub](https://github.com/ApeDevil/v10r/blob/main/mcp/server.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/mcp/server.test.ts))

## Proof

- [`/showcases/ax`](/showcases/ax)

## Invariants

- `surfaces-derived` [partially verified] Every surface is derived — llms.txt from the docs manifest, .md bodies from the published registry, tool cards from shared JSON, the README Pattern Index and /docs/pattern-library pages from the pattern registry; none is hand-maintained.
- `errors-carry-recovery` [partially verified] Every registry-produced MCP error carries a required diag code AND a Next-actions recovery trailer — a new error branch without them is a compile error.
- `negotiation-303-vary` [partially verified] Content negotiation is 303 + Vary: Accept + no-store; each cacheable artifact lives at exactly one URL.
- `text-only-bounded-echo` [partially verified] Tool results are text-only; caller input comes back only as a bounded quotation of the request, never the submitted snippet or a raw argument object.
- `instruction-files-clean` [partially verified] Instruction files route only to paths that exist and carry no hidden bidi or zero-width characters — a gate, not a review habit; a path named as absent on purpose is an allowance that fails when it goes stale.
- `fragments-resolve` [partially verified] Every registry #fragment resolves to a heading the page renders, checked through the renderer's own slugger.

## Emulation notes

- Start with AGENTS.md and llms.txt — the standards that won adoption — and advertise them in-page/headers; an unadvertised llms.txt is dead weight.
- Make recovery hints structural (a required parameter on the error constructor), not a style guideline reviewers must remember.
- Excerpts save an agent reading but can hide a second place that needs the same change: name the related files beside them.

## Relationships

**Composes (constituents of its solution)**

- [Pattern Index](/docs/pattern-library/pattern-index) — required: The generated pattern library (README index and per-pattern pages) is one of its five surfaces.

**References (context only, never a step)**

- [Docs navigation hubs](/docs/pattern-library/docs-nav-hubs) — AGENTS.md and llms.txt route agents into the docs tree, which hub READMEs make navigable; the surfaces work over any addressable docs tree.

**Assumes (platform conventions in scope)**

- [Multi-client core](/docs/pattern-library/multi-client-core) — Server-side records put their logic in a framework-free domain module behind thin adapters (UI, AI tools, REST, jobs); they assume this layering instead of rebuilding it.


---

_Machine-readable record: `agent-experience` in `pattern-library/registry.json`._
