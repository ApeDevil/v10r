---
title: "Domain Lexicon"
description: "One reviewed file says which words, in which language and as which kind of label, point at the concepts a canonical registry already owns; a small…"
category: "AI"
---

# Domain Lexicon

> Generated from `pattern-library/registry.json` — do not edit by hand; change the registry and run `bun run patterns:build`.

**Kind:** pattern — build it in the target project

**Category:** AI · **Tier:** deep · **Maturity (derived):** proven · 8/8 invariants verified · **Risk:** low — read-only and deterministic; a wrong label widens discovery but cannot select, permit or run anything, and the gates refuse a dangling or undeclared-ambiguous vocabulary

One reviewed file says which words, in which language and as which kind of label, point at the concepts a canonical registry already owns; a small deterministic resolver reads a request against it and answers with an explicit outcome and its evidence. The registry stays the only authority over concepts: the lexicon never defines one, an ambiguous word lists every sense and names none, a broader or related word is offered as context and never as the concept, and a match only finds and explains candidates, never selects, permits or runs anything. No database, embedding, model or service: a lookup over precomputed phrase keys, bounded in input, spans and candidates, and portable to another vocabulary by replacing one adapter.

**When to use:** Use when people and agents name a registry's concepts in their own words, abbreviations or languages and discovery must find the concept without guessing: a pattern catalogue, a product taxonomy, a world canon or any vocabulary with stable ids, where an ambiguous word must stay ambiguous and every match must say why it matched.

**Capabilities:** domain lexicon · lexical resolution · declared ambiguity · multilingual concept discovery · lexical evidence · canonical reference adapter

[Explore its composition, dependencies, evidence and adoption plan](/ontology/domain-lexicon)

## Avoid when

- There is no canonical registry with stable ids to point at: a lexicon without an authority becomes a second, competing definition of the concepts
- Recall over free paraphrase matters more than explaining each match, and a model or vector index is acceptable: semantic retrieval fits better
- The vocabulary should learn from what users type: this pattern is authored by reviewed commits only and never learns from queries
- The concepts are few and their names are already the words people use: a lexicon is upkeep with nothing to resolve

## Alternatives

- **A flat synonym list expanded into the search query** — prefer when one language, a small vocabulary, no ambiguous words, and no need to say which concept a word pointed at
- **Semantic retrieval over embeddings** — prefer when paraphrase recall is the goal and an embedding model, index and their cost are acceptable
- **A SKOS or OntoLex-Lemon vocabulary in an RDF store** — prefer when the vocabulary must be exchanged with linked-data tools or other organisations, and a triple store is acceptable

## Docs

- [docs/blueprint/architecture/domain-lexicon/pattern.md](/docs/blueprint/architecture/domain-lexicon/pattern) — The reusable pattern: contract, canonical-reference adapter, typed labels, outcomes, safe boundary, lifecycle, migration from a synonym list, emulation in other stacks, the portability fixture, evidence and limits ([GitHub](https://github.com/ApeDevil/v10r/blob/main/docs/blueprint/architecture/domain-lexicon/pattern.md) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/docs/blueprint/architecture/domain-lexicon/pattern.md))
- [docs/blueprint/architecture/domain-lexicon/doctrine.md](/docs/blueprint/architecture/domain-lexicon/doctrine) — The binding doctrine: one authority per job, label kinds, outcomes, evidence, normalization and bounds ([GitHub](https://github.com/ApeDevil/v10r/blob/main/docs/blueprint/architecture/domain-lexicon/doctrine.md) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/docs/blueprint/architecture/domain-lexicon/doctrine.md))
- [docs/blueprint/architecture/domain-lexicon/resolver.md](/docs/blueprint/architecture/domain-lexicon/resolver) — The resolver as built: matching, span and request outcomes, context ranking, evidence, bounds and measured cost ([GitHub](https://github.com/ApeDevil/v10r/blob/main/docs/blueprint/architecture/domain-lexicon/resolver.md) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/docs/blueprint/architecture/domain-lexicon/resolver.md))

## Code

- `pattern-library/lexicon.json` — The reviewed vocabulary: entries per canonical target, typed labels in en, de and ru, declared ambiguities, removed phrases with reasons ([GitHub](https://github.com/ApeDevil/v10r/blob/main/pattern-library/lexicon.json) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/pattern-library/lexicon.json))
- `pattern-library/lexicon.ts` — The model, the canonical-reference adapter, derived labels and the integrity gates ([GitHub](https://github.com/ApeDevil/v10r/blob/main/pattern-library/lexicon.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/pattern-library/lexicon.ts))
- `pattern-library/lexicon-resolver.ts` — compileLexicon and resolveTerms: bounded, deterministic resolution with outcomes, context ranking and evidence ([GitHub](https://github.com/ApeDevil/v10r/blob/main/pattern-library/lexicon-resolver.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/pattern-library/lexicon-resolver.ts))
- `pattern-library/search.ts` — lexicalExpansion: discovery widened only within a resolved span's sense, contextual words at half weight and never ownership ([GitHub](https://github.com/ApeDevil/v10r/blob/main/pattern-library/search.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/pattern-library/search.ts))
- `pattern-library/lexical-evidence.ts` — The lexical evidence rendered by the shared MCP tools ([GitHub](https://github.com/ApeDevil/v10r/blob/main/pattern-library/lexical-evidence.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/pattern-library/lexical-evidence.ts))
- `pattern-library/lexicon-projection.ts` — A record's labels for the Ontology Atlas Anatomy, kept apart from its relationships ([GitHub](https://github.com/ApeDevil/v10r/blob/main/pattern-library/lexicon-projection.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/pattern-library/lexicon-projection.ts))
- `src/routes/[[locale=locale]]/(public)/showcases/lexicon/` — The interactive showcase: the shared resolver in the browser over the published lexicon ([GitHub](https://github.com/ApeDevil/v10r/tree/main/src/routes/[[locale=locale]]/(public)/showcases/lexicon) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/tree/main/src/routes/[[locale=locale]]/(public)/showcases/lexicon))

## Evidence

_What each check covers and its current result (generated ledger; proven = every declared invariant is verified by applicable, current evidence; not mathematical proof and not a claim of universal correctness)._

- unit-test `pattern-library/lexicon.test.ts` — verifies (passed, current) · covers registry-owns-concepts (partly), typed-labels, strict-identifiers (partly) ([GitHub](https://github.com/ApeDevil/v10r/blob/main/pattern-library/lexicon.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/pattern-library/lexicon.test.ts))
- unit-test `pattern-library/lexicon-resolver.test.ts` — verifies (passed, current) · covers explicit-outcomes, ambiguity-stays-open (partly), strict-identifiers (partly), bounded-deterministic · claims: Adversarial input at the bounds resolves in under 50 ms against the shipped lexicon. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/pattern-library/lexicon-resolver.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/pattern-library/lexicon-resolver.test.ts))
- unit-test `pattern-library/lexical-discovery.test.ts` — verifies (passed, current) · covers evidence-not-authority ([GitHub](https://github.com/ApeDevil/v10r/blob/main/pattern-library/lexical-discovery.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/pattern-library/lexical-discovery.test.ts))
- unit-test `pattern-library/lexical-evidence.test.ts` — supports claims only (passed, current; covers no invariant) · covers explicit-outcomes (partly) · claims: search_patterns, trace_capability and recommend_emulation_plan render the shared resolver's reading, bounded in spans and lines, and keep canonical ids a strict lookup. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/pattern-library/lexical-evidence.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/pattern-library/lexical-evidence.test.ts))
- unit-test `pattern-library/lexicon-portability.test.ts` — verifies (passed, current) · covers registry-owns-concepts (partly), portable-adapter, ambiguity-stays-open, explicit-outcomes (partly) ([GitHub](https://github.com/ApeDevil/v10r/blob/main/pattern-library/lexicon-portability.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/pattern-library/lexicon-portability.test.ts))
- browser-test `tests/browser/lexicon-showcase.spec.ts` — supports claims only (passed, current; covers no invariant) · covers ambiguity-stays-open (partly), explicit-outcomes (partly) · claims: The showcase runs the shared resolver in the browser from the published lexicon file, fetched only on first use; without script every example reading is in the document; the page fits a phone and a desktop without sideways scroll. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/tests/browser/lexicon-showcase.spec.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/tests/browser/lexicon-showcase.spec.ts))

## Proof

- [`/showcases/lexicon`](/showcases/lexicon)

## Invariants

- `registry-owns-concepts` [verified] Every lexicon entry, relation and declared ambiguity targets a current canonical reference through one adapter over the registry; a dangling or retired target, or a record named by its title, fails validation, and ids and titles are derived from the registry, never copied into the lexicon.
- `typed-labels` [verified] Every label carries a language and one kind per target; only identifier, preferred, equivalent and hidden labels may stand in for a concept, a target has at most one preferred label per language, and a form that stands in for two targets fails unless an ambiguity declares exactly those targets.
- `explicit-outcomes` [verified] Every request gets exactly one status (resolved, ambiguous, insufficient, unmatched or refused) and every recognized span one outcome (exact, resolved, ambiguous or contextual) with its evidence: the written text and its offsets, the normalized form, the normalization steps, and per candidate the matched label, its kind, language and origin.
- `ambiguity-stays-open` [verified] An ambiguous span lists every target and names none, the request then names no target, and context only orders the candidates: it never resolves an ambiguity.
- `evidence-not-authority` [verified] A lexical match never adopts a record by itself: a contextual label, or a lexicon word that is only part of a record's phrase, never selects one, a negated or ambiguous span widens nothing, and an unknown request is still answered with nothing.
- `strict-identifiers` [verified] A current canonical id matches exactly and is never aliased: no label may equal another target's id, and a former id from the reconciliation manifest matches no identifier.
- `bounded-deterministic` [verified] A request that is not text, or is over 512 characters or 64 tokens, is refused before any work; spans and candidates are capped and the omitted count is reported; the same lexicon, registry and request give the same answer whatever the entry order.
- `portable-adapter` [verified] Apart from the host's own need and technology target kinds, the resolver and the gates read concepts only through a registry view of ids, titles, categories and capabilities: a vocabulary from another domain resolves, ranks and is gated through its own adapter with both unchanged, and finds none of the host's concepts.

## Emulation notes

- Write the adapter first: a function from your canonical store to a view of ids, titles, scopes and declared phrases. The resolver and gates take that view and nothing else; never let the lexicon read the store directly.
- Author only what the registry does not already say: ids, titles and declared phrases are derived labels, so a rename in the registry can never leave a stale copy in the lexicon.
- Give every label a language and one kind, and keep relations (broader, narrower, related) out of the stand-in kinds: a relation is offered as context with its concept named, never as the answer.
- Declare every word that stands in for two concepts, with all of its targets; an undeclared collision fails the gate instead of picking a winner by score.
- Return an outcome, not a guess: resolved, ambiguous, insufficient, unmatched or refused, each with the written span, its form and the matched label, so a caller can show why a word pointed somewhere.
- Keep matching a lookup over precomputed phrase keys with fixed input, span and candidate bounds; build no regular expression from vocabulary data and call no model.
- Migrating from a synonym list: freeze a blind holdout before the first vocabulary edit, account for every old phrase (migrated or removed with a reason), and prove search parity before widening anything.

## Relationships

**References (context only, never a step)**

- [Source-of-truth gate](/docs/pattern-library/source-of-truth-gate) — The registry owns every concept; the lexicon is a typed view that may only point at current ids, and its gates refuse a dangling, retired or title-named target instead of keeping a second definition.
- [Pattern MCP](/docs/pattern-library/pattern-mcp) — The shared pattern tools read the resolver: search_patterns, trace_capability and recommend_emulation_plan carry the lexical evidence unchanged, over stdio and HTTP alike.
- [Translated messages](/docs/pattern-library/translated-messages) — Translation keeps its own authority: a lexicon label that is also a locked glossary term must use the locked translation, and the lexicon never translates UI text.


---

_Machine-readable record: `domain-lexicon` in `pattern-library/registry.json`._
