---
description: "What the Domain Lexicon promises as a pattern, the evidence behind it and how another project adopts it."
---

# Pattern — the Domain Lexicon as a reusable pattern (LE-6)

LE-6 (#106) turns what LE-0 to LE-5b built into the registry record `domain-lexicon`: the promises
(its keyed invariants), the evidence that checks them, and how another project emulates the pattern
without Velociraptor. The record is the authority for the invariants and the evidence; this page
explains why they hold and how to carry them elsewhere.

## The problem it solves

People and agents name concepts in their own words, abbreviations and languages: `throttling`, `2fa`,
`Ratenbegrenzung`, `ограничение скорости`. A catalogue that only matches its own titles misses them,
and a catalogue that maps words to concepts loosely starts guessing: an ambiguous word quietly picks
one sense, a related word is treated as the concept, and a match turns into a decision. The Domain
Lexicon finds the concept a word points at and says why, without ever owning a concept or deciding
anything on its own.

## The contract

| Part | What it is | Where in Velociraptor |
|---|---|---|
| Canonical references | Every entry names a target the registry already owns: a record, a declared capability, an infrastructure need or a technology word | `LexiconTarget`, `resolveTarget` in `pattern-library/lexicon.ts` |
| Canonical-reference adapter | The one function that knows the registry's shape; the resolver and the gates see only the view it builds (ids, titles, categories, capabilities) | `LexiconRegistryView`, `resolveTarget` |
| Typed lexical mapping | Labels with a language and one kind: `identifier`, `preferred`, `equivalent`, `hidden` stand in for a concept; `broader`, `narrower`, `related`, `technology` only point near it | `pattern-library/lexicon.json`, [doctrine.md](./doctrine.md) §4 |
| Declared ambiguity | A word that stands in for several concepts is declared with all of them; an undeclared collision fails the gate | `ambiguities` in `lexicon.json` |
| Contextual resolution | One status per request and one outcome per span, with evidence; context (the request's own resolved concepts and the caller's scopes) orders candidates but never resolves an ambiguity | `resolveTerms` in `pattern-library/lexicon-resolver.ts`, [resolver.md](./resolver.md) |
| Safe execution boundary | A match widens discovery and explains it; selection still needs a name, a declared capability or a keyword said in full; nothing is permitted or run because of a word | `lexicalExpansion` in `search.ts`, the planner's selection rules, [discovery.md](./discovery.md) |
| Bounds | 512 characters, 64 tokens, spans of 6 words, 10 candidates per span, 32 spans, 5,000 labels; the omitted counts are reported | `RESOLUTION_BOUNDS`, `LEXICON_BOUNDS` |

Every surface that shows a reading takes it from the same resolver: the shared MCP tools
([mcp.md](./mcp.md)), the Atlas Anatomy ([atlas.md](./atlas.md)) and the showcase
([showcase.md](./showcase.md)).

## Why the boundary is where it is

- **The registry owns concepts.** A lexicon that may define a concept becomes a second registry that
  drifts. So every target must resolve through the adapter, ids and titles are derived, and a retired
  id is simply not current: it is refused, never aliased.
- **An ambiguity is an answer.** Picking the higher-scoring sense of `world` or `object storage` hides
  a question the caller should see. Listing every sense with its evidence costs one line and keeps the
  choice with the caller; context may order the list, never shorten it.
- **A relation is not the concept.** `multiverse` is broader than `universe`; `face id` is narrower than
  passkeys. Treating either as the concept adopts the wrong thing. Relations are offered with the
  concept they refer to and never own a record.
- **Words do not authorize.** A lexical match is evidence that a request mentions a concept. Adoption,
  permission and execution stay with the code that owned them before the lexicon existed.

## Lifecycle

1. **Author** a label by a reviewed commit, with its language, kind and, for a relation, the concept it
   refers to. `status: provisional` marks a best fit to revisit; `reviewed` a checked classification.
2. **Gate** it: `bun run patterns:validate` and `lexicon.test.ts` refuse dangling, retired or
   title-named targets, duplicates, conflicting kinds, a second preferred label, an undeclared or stale
   ambiguity, an aliased id, a retired naming term, a broken translation lock and an oversized lexicon.
3. **Follow the registry.** A rename, split, merge or retirement changes the registry and the
   reconciliation manifest; any lexicon entry still naming the former id then fails the gate and is
   moved in the same change. Derived labels follow on their own.
4. **Remove** a phrase only into `removed`, with its reason, so every former word stays accounted for.
5. **Measure** changes that widen discovery against the exposed benches and the blind holdout
   ([evaluation.md](./evaluation.md)); never learn labels from queries.

## Migrating from a synonym list

Velociraptor did this once (LE-1, [registry.md](./registry.md)): `synonyms.json` became
`lexicon.json` in one change, with no competing file left behind.

1. Freeze a blind holdout before the first vocabulary edit, digest-pinned, unread by vocabulary authors.
2. Convert each synonym group into an entry with one canonical target; split a group that mixes
   concepts; classify each phrase by kind instead of treating all as equivalents.
3. Account for every former phrase: migrated as a label or listed in `removed` with a reason.
4. First keep search byte-identical (read only the migrated labels), then widen through the resolver
   in a separate, measured step (LE-3).

## Emulating it in another stack

Nothing here needs SvelteKit, a database or a model. Another project carries five things:

1. **The adapter.** A function from its canonical store to a view of ids, titles, scopes and declared
   phrases. This is the only part that knows the store.
2. **The vocabulary file.** Entries `{target, context, status, labels[]}`, labels
   `{text, lang, kind, refers?}`, and `ambiguities[]`. JSON or any format the project already gates;
   SKOS terms map one to one ([research.md](./research.md)) if an export is ever needed.
3. **The gates.** The integrity rules above, run where the project runs its other checks.
4. **The resolver.** Normalize (NFKC, lower case, letters and digits, marks folded for matching only),
   look up spans of up to six words, longest first, against precomputed phrase keys; compute the span
   outcome from the stand-in labels; mark spans after a negation cue; rank candidates by context support
   and a fixed order; return the status, the targets of positive exact and resolved spans only, and the
   evidence. In TypeScript the files can be copied; Velociraptor's resolver is about 460 lines.
5. **The boundary.** Feed the outcome into discovery, never into a decision.

Two parts of Velociraptor's adapter are its own and do not travel: the `need` and `technology` target
kinds read `INFRASTRUCTURE_NEEDS` and `TECHNOLOGY_NEED` from `schema.ts`, and the provenance values
(`synonyms-4.1`, `le-1`) name its own history. A project without infrastructure needs drops both kinds
and names its own provenance.

## Portability proof

`pattern-library/lexicon-portability.test.ts` runs a vocabulary from another domain through Velociraptor's
resolver and gates, unchanged. Its canon (`lexicon-portability.fixtures.ts`) has three scopes (cosmos,
geography, story) and five concepts (universe, planet, location, region, story-setting), with labels in
English, German and Russian. Its adapter, `canonRegistryView`, is the only code it adds, and the
fixture imports nothing but the lexicon's types.

What it shows: the vocabulary passes every gate; `place`, `Ort` and `место` resolve to `location`;
`world`, `Welt` and `мир` stay ambiguous between planet and story setting in every language, ordered by
a `story` or `cosmos` context and by a resolved `universe` in the same request, never resolved;
`multiverse` and `landmark` are context only; a negated span takes no target; `dragon` and `дракон` are
unmatched; a retired key matches no identifier; Velociraptor's own words find nothing; the answer is
the same in any entry order; and a retired or title-named target, a relation or declared ambiguity naming a
retired key, an undeclared ambiguity, an aliased key, a retired term and a broken translation lock
each fail the gate.

Observed while writing it: a request that contains a single-word id inside a longer title ("Story
setting" when the key was `setting`) is read as that id, because identifiers are matched before longer
phrases. The fixture now uses the key `story-setting`; a project whose ids are single common words
should expect this and prefer compound keys.

## Evidence and maturity

The record declares seven checks: the integrity gates (`lexicon.test.ts`), the resolver
(`lexicon-resolver.test.ts`), discovery through the planner (`lexical-discovery.test.ts`), the MCP
rendering (`lexical-evidence.test.ts`), the portability fixture, the showcase browser spec
(`tests/browser/lexicon-showcase.spec.ts`) and the showcase itself, which counts only through that
spec. Maturity is derived from these, never stated; the generated pattern page shows the current
derivation and each invariant's status.

**Second holdout score** (cloud container, 2026-12-12, 190 records, rows in
`pattern-library/bench/lexicon-holdout-le6.json`). Every stratum is unchanged from LE-3: all 60
requests Acc@1 54.7, Recall@3 51.8, Recall@5 55.4, 12 without candidates, 14 selected, 5 wrong
selections, 7/7 unknown requests abstained, resolver outcome accuracy 28.3. Three English paraphrase
requests lost one or two ranks below the top 5 (16 → 15, 9 → 11, 20 → 21) from the new record's text,
and one unknown request (a GraphQL resolvers question) now ranks `domain-lexicon` first through the word
`resolver`; it is still not selected. The holdout has been exposed since LE-3, so this is a regression
check, not independent evidence. `mcp:bench` and `patterns:bench` (both sets) keep every relevance and
composition metric of `main`.

## Limits

- The vocabulary is Velociraptor's: 65 entries in en, de and ru. German compounds and Russian
  inflections are listed labels, not a stemmer.
- Evaluation §2's hard gate (no ambiguous or unknown adoptions) still fails on literal selection, as it
  did on `main` before LE-1 ([discovery.md](./discovery.md)).
- The blind evaluator shared the authors' model family; the holdout is exposed.
- The portability proof is a synthetic fixture in this repository. No other project has adopted the
  pattern yet; an adoption is a separate goal and comes back through the record
  (`pattern-library/README.md`, "Evolving a record from applied evidence").

## Recommendations for a first adopting project

For a separate, approved goal in the adopting project's own repository:

1. Start from its canonical store: list the concepts with stable keys and their scopes, and write the
   adapter first. If concepts have no stable keys yet, that is the first goal, not a lexicon.
2. Collect the words its users already use (support questions, search terms written by people, its own
   docs), but only as reviewed labels: no automatic learning.
3. Declare its known ambiguities before anything widens search, and freeze a small blind holdout first.
4. Wire the resolver into discovery only, with the evidence visible to the reader; keep every decision
   where it is.
5. Report the measured result back as evidence for this record, without private figures.
