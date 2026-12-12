# Atlas — the lexicon in Ontology Atlas Anatomy (LE-5a)

LE-5a (#102) shows the Domain Lexicon where a reader already studies a concept: the Anatomy of a
record (`/ontology/<id>`) and the Atlas finder (`/ontology?q=…`). It adds no perspective, no address,
no crawlable query and no second graph authority. The registry and `pattern-graph.ts` still own every
relationship; the lexicon only shows which words point at a record.

## Anatomy: the Lexicon section

`recordLexicon` (`pattern-library/lexicon-projection.ts`) projects `lexicon.json` onto one record:
the record itself and every capability phrase it declares that the lexicon names. Each concept gets
its labels sorted by what they say, never by where they were authored:

| Shelf | Label kinds | Shown as |
|---|---|---|
| Preferred label | the record's title (derived, English) and any authored non-English `preferred` | the text with its language |
| Also said | English `equivalent` (and an authored English `preferred` that is not the title's form) | the text |
| Translations | German and Russian `preferred` and `equivalent` | the text, with `lang` set for assistive technology |
| Context only, never the concept | `broader`, `narrower`, `related`, `technology` | the text, its kind, the concept it names (as text, never a link or a line) and the authored note |
| Ambiguous | a declared lexicon ambiguity that lists this concept | the text, every other concept it names and the note |
| Its capability "…" | the same kinds for a declared capability phrase | one shelf per phrase, each word tagged with its kind |

`hidden` labels (compact forms, misspellings) are counted in a remark and never displayed
(doctrine §4). An entry with status `provisional` adds a remark that its classification awaits review.
`identifier` labels are not repeated: the id is already the page's address.

The display shelves are composed on the server (`src/lib/server/patterns/atlas/lexicon-view.ts`,
`anatomyLexicon`) and travel in the Anatomy file, so the page adds markup but no words to client
JavaScript. The section names its own status in its first line: lexical evidence only, never a
relationship, an ownership or a permission. A context term's referenced concept is written as a
name, not drawn as an edge, so the Atlas projection and every stage perspective are unchanged.

## The finder: the lexical note

The finder already ranks with `scorePatterns`, which widens through the lexicon (LE-3,
[discovery.md](./discovery.md)). LE-5a makes that reading visible under the tally:
`finderLexicalNote` resolves the same request with `lexicalResolution` (the index the scorer uses)
and writes one line, at most six spans with three concepts each:

| Span outcome | Line |
|---|---|
| exact or resolved | `“Ratenbegrenzung” (German) → Rate limiting` |
| ambiguous | `“object storage” is ambiguous: Object storage (infrastructure need) or “object storage” (capability), so it is not widened` |
| contextual | `“cron” only hints at Scheduler (infrastructure need), Jobs and scheduling` |
| negated | `“rate limiting” negated, not widened` |
| refused | `Lexicon: not read (too long); only the literal words were searched.` |

Nothing is written when no lexicon word is recognized. Ranking and selection are unchanged.

## Verified

`pattern-library/lexicon-projection.test.ts` and `src/lib/server/patterns/atlas/lexicon-view.test.ts`:
every record's anatomy carries the section, starting from its title; every authored label of a record
or capability lands on exactly one shelf by kind; English, German and Russian words appear with their
language; context words never appear as stand-ins; the declared ambiguity appears with its other
target; no compact form is displayed; the finder ranks Rate limiting first for `Ratenbegrenzung` and
`ограничение скорости` and states the reading, says an ambiguous request is ambiguous, a negated term
is not widened, and stays bounded.
