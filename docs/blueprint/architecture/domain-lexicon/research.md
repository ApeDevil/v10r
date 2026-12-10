# Research — SKOS, OntoLex-Lemon and lightweight alternatives

Sources checked 2026-12-10: [SKOS Reference](https://www.w3.org/TR/skos-reference/) (W3C
Recommendation, 2009), [SKOS-XL](https://www.w3.org/TR/skos-reference/skos-xl.html),
[OntoLex-Lemon](https://www.w3.org/2016/05/ontolex/) (W3C Community Group report, 2016) and the
[OntoLex community group](https://www.w3.org/community/ontolex/wiki/Main_Page), which still develops
modules (morphology, frequency/attestation); the 2016 core is unchanged.

## 1. SKOS

A **concept** (`skos:Concept`) in a **concept scheme** carries lexical labels with a language tag:

- `prefLabel`: the preferred label, **at most one per language** (integrity condition S14).
- `altLabel`: other labels for the same concept (synonyms, acronyms, variants).
- `hiddenLabel`: forms a text search should find but a display should never show (misspellings,
  compact forms).
- `prefLabel`, `altLabel` and `hiddenLabel` are **pairwise disjoint** for one concept (S13).
- `notation`: a code that identifies the concept inside a scheme; not a label.
- Semantic relations between concepts: `broader`, `narrower` (hierarchy), `related` (association,
  disjoint from the hierarchy, S27).
- Mapping relations to concepts of other schemes: `exactMatch`, `closeMatch`, `broadMatch`,
  `narrowMatch`, `relatedMatch`.

SKOS-XL turns a label into a resource (`skosxl:Label` with `literalForm`) so a label can carry its own
provenance and relations. It is the shape a per-label evidence record needs, without RDF.

## 2. OntoLex-Lemon

OntoLex separates the **word** from the **meaning**: a `LexicalEntry` (with a `canonicalForm` and
`otherForm`s, written representations per language) has `LexicalSense`s, and each sense points with
`reference` at an ontology entity it does not define. One entry with two senses is a polysemous word;
two entries pointing at one entity are synonyms. The `vartrans` module adds lexical and sense
relations, including `translation`. The key idea for Velociraptor: **the lexicon refers to the
ontology; it never extends it.**

## 3. Lightweight alternatives

| Option | What it offers | Fit |
|---|---|---|
| Search-engine synonym files (Solr/Elasticsearch: `a, b, c` equivalence and `a => b` one-way mapping) | Phrase-level equivalence and directional expansion | Already the shape of `synonyms.json`; lacks languages, label kinds and targets |
| schema.org `DefinedTerm` / `alternateName` | Term with a code and alternates, JSON-LD friendly | Useful as an export vocabulary for agents, not as the working model |
| Wikidata labels and aliases | Label + aliases per language per item | Same model as `prefLabel`/`altLabel`; confirms the per-language rule |
| Unicode normalization (UAX #15 NFKC) and default case folding | Comparable forms across scripts and compatibility characters | Required: the ASCII tokenizer is defect D1 |
| Snowball stemmers (de, ru) | Linguistic suffix folding | Rejected for now: adds a dependency and over-merges short technical terms; listed inflections are bounded and reviewable |
| Embeddings | Meaning similarity | Already the optional semantic lane; out of scope for the lexicon (program constraint: no mandatory embeddings) |

## 4. What Velociraptor takes

| Take | From | As |
|---|---|---|
| Lexicon refers, ontology defines | OntoLex `reference` | every entry targets a canonical reference that must resolve in the registry |
| One preferred label per language; disjoint label kinds | SKOS S13, S14 | integrity gates in LE-1 |
| Hidden labels | SKOS `hiddenLabel` | compact forms and misspellings (`signup`, `2fa`) recognized, never displayed |
| Hierarchy and association kept apart from equivalence | SKOS `broader`/`narrower`/`related` | contextual label kinds that yield candidates, never stand in for a term |
| Identifiers are not labels | SKOS `notation` | canonical ids stay exact lookup, never fuzzy, never aliased |
| Label as a record with provenance | SKOS-XL | evidence per resolution |

Rejected: RDF storage, a triple store, SPARQL, IRIs per label, and an RDF migration. The program
excludes them, and the registry is a JSON file read by an offline bundle. A JSON lexicon can export to
SKOS later if an external consumer asks; that is not planned.
