# Domain Lexicon — LE-0 doctrine package

Lexicon Engineering (program #95) connects the words people and agents use with the registry's
canonical concepts. This directory is LE-0 (#97): what exists today, what the standards offer,
the doctrine later pieces follow, the measured baseline and a blind evaluation design.
**LE-0 is documentation only.** LE-1 (#98) built the lexicon itself: [registry.md](./registry.md); LE-2 (#99) built the resolver: [resolver.md](./resolver.md); LE-3 (#100) put it into pattern discovery: [discovery.md](./discovery.md); LE-4 (#101) into the shared MCP tools: [mcp.md](./mcp.md); LE-5a (#102) into the Ontology Atlas: [atlas.md](./atlas.md); LE-5b (#104) into an interactive showcase: [showcase.md](./showcase.md); LE-6 (#106) made it the reusable pattern record `domain-lexicon`: [pattern.md](./pattern.md).

Measured on `main` at `72c2e51`, registry digest `9f4b9097e42da924` (185 records), 2026-12-10.

## Files

| File | What it answers |
|---|---|
| [inventory.md](./inventory.md) | Every existing terminology mechanism, its authority, its consumers, and the defects found by probing it |
| [research.md](./research.md) | SKOS, SKOS-XL, OntoLex-Lemon and lightweight alternatives; what Velociraptor adopts, adapts and rejects |
| [doctrine.md](./doctrine.md) | The bounded doctrine: label kinds, the canonical-reference adapter, resolution outcomes, evidence, normalization, security and resource bounds |
| [evaluation.md](./evaluation.md) | The captured benchmark baseline and the fresh blind holdout design |
| [plan.md](./plan.md) | Integration sequence for LE-1 to LE-6, risks, and the decisions left for ApeDevil |
| [registry.md](./registry.md) | LE-1 (#98): the lexicon as built — model, gates, migration from `synonyms.json`, measured search parity |
| [resolver.md](./resolver.md) | LE-2 (#99): the resolver as built — matching, span outcomes and request status, context ranking, evidence, bounds and measured cost |
| [discovery.md](./discovery.md) | LE-3 (#100): how pattern search and the planner read the resolver, what a lexicon match may and may not do, and the first blind-holdout score |
| [atlas.md](./atlas.md) | LE-5a (#102): the Lexicon section of Atlas Anatomy and the finder's lexical note — what is shown, how it is kept apart from relationships, what was verified |
| [pattern.md](./pattern.md) | LE-6 (#106): the reusable pattern — contract, why the boundary is where it is, lifecycle, migration from a synonym list, emulation in another stack, the portability proof, evidence, the second holdout score, limits |
| [showcase.md](./showcase.md) | LE-5b (#104): the interactive showcase at `/showcases/lexicon` — how the shared resolver runs in the browser from a published file, what a reading shows, what was verified |

## Outcome in short

- Five vocabularies already exist with five owners: technical synonyms (`synonyms.json`), contextual
  keywords and declared capabilities (the registry), the technology-to-need map (`schema.ts`), the
  naming vocabulary (`docs/naming.md`) and the translation term lock (`content/glossary.md`). A sixth,
  multilingual one hides in the Vely navigation capability. None is wrong; they are not described as
  one model, and the pattern search sees only the first three.
- Probing found concrete defects: pattern search drops every non-ASCII letter (a Russian request yields
  no tokens, `Übersetzung` becomes `bersetzung`), `signup` finds nothing, `sign up` and `sign in`
  collapse to the same term, and `two-factor authentication` ranks the wrong records because `two` is a
  stopword. 27 of the 218 synonym phrases lose a word to the stopword list.
- The doctrine keeps the registry the only authority over concepts. The lexicon only says which
  words point at which canonical reference, with which kind of label, in which language, and the
  resolver returns one of six explicit outcomes with evidence. Lexical evidence never adopts a
  pattern on its own; selection rules stay as Slice 4.1 set them.
- The baseline drifted since Slice 4.1 as the registry grew: blind-set discovery Recall@5 is 88.2
  (91.2 then). The new holdout must be frozen before any vocabulary work starts in LE-1.
