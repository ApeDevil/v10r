# Doctrine — the Domain Lexicon

Binding on LE-1 to LE-6. Names marked *provisional* are settled in `docs/naming.md` by the piece that
first ships them (LE-1).

## 1. Principle

**The registry defines concepts. The lexicon only says which words point at them.** A lexical match is
evidence that a request mentions a concept; it is never a fact about the concept, never ownership of a
capability, never a permission, and never by itself a reason to adopt a pattern or run an operation.

## 2. One authority per job

| Job | Authority | Change in this program |
|---|---|---|
| What a concept is, how concepts relate | `registry.json` and `pattern-graph.ts` | none |
| Which words point at a concept, in which language, as which label kind | the Domain Lexicon (*provisional*: `pattern-library/lexicon.json`) | **replaces `synonyms.json` in the same change**: one file, no competing authority |
| What a record promises (capability) and its context terms (keywords) | the registry | none; the lexicon reads them as derived labels and never copies them |
| Technology words a target may name | `INFRASTRUCTURE_NEEDS[].technologies` | none; read as derived `technology` labels |
| Names in code and docs | `docs/naming.md` | adds the lexicon's own terms; gains a check that no lexicon label is a retired term |
| How UI text is translated | `content/glossary.md` | none; a gate checks that a lexicon label that is also a term-lock term uses the locked translation |

Derived labels (titles, capabilities, keywords, technologies) are computed from their authority at
build time. Only labels the registry does not already hold are authored in the lexicon.

## 3. Canonical-reference adapter

Every lexicon entry targets a **canonical reference** (*provisional* `LexiconTarget`):

```
{ kind: 'record' | 'capability' | 'need' | 'technology', id: string }
```

The adapter resolves a target against the loaded registry and refuses, at validation time, any target
that does not exist, names a retired id, or names a record by a title instead of its id. The adapter is
the only place that knows the registry's shape, so a project emulating the pattern replaces the
adapter, not the resolver. A lexicon built against one registry digest is refused against another,
like the semantic index.

## 4. Label kinds

| Kind | SKOS analogue | May stand in for the request's words | Example |
|---|---|---|---|
| `identifier` | `notation` | exact match only; never normalized beyond case; never aliased | `rate-limiting` |
| `preferred` | `prefLabel` (one per language) | yes | Rate limiting / Ratenbegrenzung |
| `equivalent` | `altLabel` | yes, discounted as today's synonyms (× 0.8) | throttling |
| `hidden` | `hiddenLabel` | yes, never displayed | signup, 2fa |
| `broader`, `narrower`, `related` | `broader`, `narrower`, `related` | no: candidates with a named relation only | authentication (broader than passkeys) |
| `technology` | (association) | no: maps to a need, as `TECHNOLOGY_NEED` does today | redis → key-value store |

Integrity rules (gated in LE-1): one `preferred` per target per language; label kinds disjoint per
target; a normalized form is an `equivalent` or `hidden` label of at most one target unless the entry
declares it ambiguous with every target listed; no label equals another target's id; no label is a
retired term in `docs/naming.md`; no phrase may lose a word to normalization (defect D3) — such a form
is stored as a whole phrase and matched word for word.

## 5. Resolution outcomes

The resolver (*provisional* `resolveTerms`, LE-2) returns exactly one outcome per recognized span:

| Outcome | When | What callers may do |
|---|---|---|
| `exact` | the span is a canonical id or a preferred label of one target | treat as named |
| `resolved` | the span is an `equivalent` or `hidden` label of exactly one target | widen discovery; selection may count it as today's synonym evidence |
| `ambiguous` | the span is a label of several targets | list every target; never pick by score |
| `contextual` | the span is only a `broader`/`narrower`/`related` or `technology` label | offer candidates with the relation named |
| `unknown` | no label matches | nothing; the request's own words still go to the scorer |
| `refused` | input over the bounds of §7 | nothing; the reason is returned |

Unknown and refused are answers, not errors, and are never turned into a guess.

As built (LE-2): `resolveTerms` in `pattern-library/lexicon-resolver.ts` returns the first four per
span and a request `status` of `resolved`, `ambiguous`, `insufficient`, `unmatched` (no label matches,
the `unknown` above) or `refused`, in the planner's vocabulary; see [resolver.md](./resolver.md).

## 6. Evidence

Every outcome carries its evidence: the span as written, its normalized form, the matched label and its
kind, the language of the label, the target, and the normalization steps applied. Planner candidates
and MCP results carry it through unchanged (LE-3, LE-4), so a reader can always see why a word pointed
somewhere. Evidence is bounded (§7) and never includes registry text beyond the matched label.

## 7. Normalization, languages, bounds

- **Normalization:** Unicode NFKC, then locale-independent lower case, then tokens of `[\p{L}\p{N}]+`
  (the site search's rule). For matching only, combining marks are folded (`ü` = `u`, `ё` = `е`) and
  `ß` = `ss`; the evidence keeps the written form. The existing English suffix folding stays for
  English; German and Russian inflections are listed labels, not a stemmer (search ranking alone also
  translates single words by stem, see [discovery.md](./discovery.md)).
- **Languages:** en, de, ru (the site locales). Labels carry a language tag; a request is matched
  against every language and the evidence says which matched. No language detection.
- **Input:** at most 512 characters (`MAX_ARG_CHARS`) and 64 tokens; spans at most 6 words.
- **Output:** at most 10 targets per span and 32 evidence items per request.
- **Lexicon size:** at most 5,000 labels; its build output is size-gated like other artifacts.
- **Time:** matching is a lookup over precomputed phrase keys, linear in the token count; no regular
  expression is built from lexicon data.
- **Data:** authored by reviewed commits only. No vocabulary from users, no learning from queries, no
  logging beyond the existing MCP telemetry, no sharing across projects.

## 8. What stays as it is

Canonical-id lookup stays strict. Selection keeps the Slice 4.1 contract: only a name, a declared
capability, or a keyword said in full may authorize adoption; a lexical match only changes which
candidates are found and how they are explained. Planner uncertainty (`ambiguous`, `insufficient`,
`unmatched`), capability evidence and stdio/HTTP parity are preserved and re-measured in each piece.
