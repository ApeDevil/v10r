# Registry — the Domain Lexicon as built in LE-1

LE-1 (#98) built the lexical registry the [doctrine](./doctrine.md) describes. No resolver yet (LE-2),
and pattern search reads exactly what it read before (LE-3 changes that).

## What exists

| Piece | Where | What it does |
|---|---|---|
| The lexicon | `pattern-library/lexicon.json` | The one authored vocabulary. Replaced `synonyms.json` in the same change. 65 entries, 223 labels, 1 declared ambiguity, 2 removed groups with reasons |
| Its model and gates | `pattern-library/lexicon.ts` | Types (`Lexicon`, `LexiconEntry`, `LexiconLabel`, `LexiconTarget`), `normalizeLabel`, the canonical-reference adapter `resolveTarget`, `derivedLabels`, the integrity gates `lexiconProblems` |
| The gate | `pattern-library/lexicon.test.ts` | Runs the gates on the shipped file against the live registry, `docs/naming.md` and `content/glossary.md`; plants one violation per rule |
| The frozen holdout | `pattern-library/bench/lexicon-holdout.json` | Committed first, before any vocabulary; SHA-256 pinned by `lexicon-holdout.test.ts` ([evaluation.md](./evaluation.md) §2) |

An **entry** points at one **target**: a record id, a capability phrase a record declares verbatim, an
infrastructure need or a technology. No other id exists in the file. Each entry has a **context** (a
registry category: the scope its words are meant in), a **status** (`reviewed` or `provisional`), a
**provenance** (`synonyms-4.1` or `le-1`), and its **labels**. A label has text, a language (en, de, ru),
a kind (doctrine §4) and, for a relation or technology, the canonical concept it `refers` to.

Record ids and titles, capability phrases, need titles and technologies are **derived** labels: computed
from their authority, never authored. An authored label may restate one of its own target only with the
same kind (`rate limiting` is the preferred label of `rate-limiting` because its title says so).

## The gates

`lexiconProblems` returns a sentence per problem; the shipped file has none.

| Rule | Fails when |
|---|---|
| Dangling reference | a target or `refers` names no current record, no verbatim capability, no need or no technology; a record named by its title; a retired or renamed id (it is not current, so it is never aliased) |
| Duplicate | the same label twice on one target |
| Conflicting kinds | one form carries two kinds for one target, derived labels included |
| One preferred | two preferred forms for one target in one language, the derived title included |
| Identifier | a label equals another record's id, or an `identifier` label is not its own record's id |
| Explicit ambiguity | a stand-in form points at two targets without a declared ambiguity naming exactly them; a declaration no labels need is stale |
| Normalization | text not NFKC or not single-spaced; no letters or digits; over 6 words or 80 characters |
| Scope | context not a registry category; unknown kind, language, status or provenance |
| Technology | a `TECHNOLOGY_NEED` word not labelled `technology`, or mapped to another need than `schema.ts` says |
| Stopword loss (D3) | a stand-in phrase loses a word to the search stopwords and its entry has no partner that does not |
| Naming (M6) | a label is a retired term of `docs/naming.md` |
| Term lock (D7) | an entry names a term-locked English word and labels itself in de or ru without the locked translation |
| Size | more than 5,000 labels |

## Migration from `synonyms.json`

All 218 phrases of the 67 Slice 4.1 groups are accounted for (gated): 213 as labels of 65 entries,
5 in `removed`.

- **Removed:** `avatar` (D5) and `dark mode`: no record names them, so they matched nothing.
- **Attached instead of removed:** `first-party analytics` → `pageview-collector`, as broader labels.
- **Separated, as #98 asks:** `backoff` is related to retry, not retry; `mfa`/`multi-factor` are broader
  than two-factor (`2fa` is a hidden label); `vector search` is related and refers to the `vector-search`
  need, not equivalent to semantic search; `s3` and `cron` are technologies of their needs; `webauthn` and
  `fido2` are related standards and platform authenticators are narrower than passkeys; `remark` is
  related (it is also the markdown processor).
- **Provisional targets:** translation, infinite scroll, markdown and the model context protocol have no
  single owning record; each entry says which record anchors it and why.
- **Added in LE-1 (lexicon data only):** `registration` and `create account` for sign-up (D2: `signup`
  is now a hidden label with a target), and de/ru labels for sign in, translation and rate limiting,
  following the term lock.
- **Declared ambiguity:** `object storage` names both the capability and the infrastructure need.

## Search behaviour

As built in LE-1, `discoveryGroups` projected each entry's English `synonyms-4.1` labels, in authored
order, and `synonymsOf` widened requests with them as before. The projection equals the 65 live Slice 4.1 groups
exactly (the removed groups matched nothing). Measured against `main` at `3d6da80`: `mcp:bench`,
`patterns:bench` and `patterns:bench --scenarios composition-fresh-2.json` print identical results
(dev Acc@1 100, holdout MRR 0.912, holdout2 MRR 0.828; composition precision and recall 100; fresh-2
selection precision 100, abstention 73.5). LE-3 replaced the projection with resolver outcomes and removed it ([discovery.md](./discovery.md)).
