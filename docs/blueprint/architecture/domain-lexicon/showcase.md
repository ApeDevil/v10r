---
description: "The showcase lets a reader type a request and see which words point at which concept."
---

# Showcase — the Domain Lexicon at `/showcases/lexicon` (LE-5b)

LE-5b (#104) lets a reader type a request and watch the shared resolver read it: which phrase points
at which concept, as which kind of label, in which language, and on what evidence. It is a showcase
page, not documentation, and it adds no runtime endpoint, no model call and no second resolver.

## How it runs

| Part | Where | When it runs |
|---|---|---|
| The page, its copy, eight example readings and the registry view | `src/lib/server/showcases/lexicon/` | in the build, once per locale; the page is a file and these travel as its data |
| The lexicon | `pattern-library/lexicon.json`, emitted as an immutable asset (`?url`) | fetched on the first focus or keystroke |
| Reading a typed request | `src/lib/showcases/lexicon/lexicon-reader.ts` (`compileLexicon` + `resolveTerms`) | in the browser, a lazy chunk loaded with the lexicon |

The examples are read through the same `lexiconReader`, from the same lexicon and registry view, as a
typed request, so an example and the same words typed by hand give the same reading. The view is
`LexiconRegistryView` with each record's capabilities cut to those a lexicon label names, the only
ones `compileLexicon` reads; the test holds its readings equal to pattern discovery's for every
example and every holdout request. No endpoint is added: the page and the lexicon are files.

Input is bounded by the resolver itself: 512 characters (the field's `maxlength`) and 64 words, and
a refused request says which limit it crossed. Nothing typed leaves the browser.

## What it shows

Each reading has the request status with one sentence on what it means, the request with every
matched phrase marked, and per phrase the concepts it points at, the label kind, the span outcome,
negation, a declared ambiguity and, folded, the evidence: matching form, normalization steps,
character offsets, and per candidate the label, its language, its source and its context support.
The optional context (a registry category) orders candidates and never resolves an ambiguity.

The links run from words to a concept, drawn as a short line before the concept: solid when the
words stand in for it (identifier, preferred, equivalent, hidden), dashed when they only point near it
(broader, narrower, related, technology), red when negated. Relationships between concepts are not
drawn here; the legend says so and links to the Ontology Atlas, which owns them.

The examples cover every status the shipped lexicon can return for real words: resolved (English,
German, Russian), ambiguous (the declared `object storage`), context only (a technology and a
related term), negation, an exact record id and an unknown request.

## Cost

Measured with `scripts/perf/snapshot.ts` on a production build against main `ec9a143`: see the
completion comment on #104 for the numbers. The page is prerendered; its words travel as page data
in one language; the resolver chunk and the lexicon file load only when the reader starts typing.

## Verified

`src/lib/server/showcases/lexicon/lexicon-showcase.test.ts`: the published view reads every example
and holdout request exactly as pattern discovery does, with and without a context; the view carries
only the four registry fields the resolver reads and stays bounded; the examples cover every status, negation, a declared
ambiguity, an exact id, a context-only span and all three languages; every locale has every word.
`tests/browser/lexicon-showcase.spec.ts` types requests and checks the reading, the refusal at the
bound, the context selector, the example buttons and the absence of serious accessibility violations.
