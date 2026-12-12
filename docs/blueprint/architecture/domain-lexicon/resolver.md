# Resolver — lexical resolution as built in LE-2

LE-2 (#99) built the resolver the [doctrine](./doctrine.md) §5–§7 describes, in
`pattern-library/lexicon-resolver.ts`. Pure, deterministic, filesystem-free and network-free, like
`lexicon.ts`. Pattern search and the planner read it since LE-3 ([discovery.md](./discovery.md)); the MCP answers show its reading since LE-4 ([mcp.md](./mcp.md)).

## Use

```ts
const index = compileLexicon(lexicon, registry);      // once per lexicon and registry
const result = resolveTerms(request, index, { contexts: ['identity'] });
```

`compileLexicon` turns the lexicon's authored labels and the derived labels (`derivedLabels`) into a
map from normalized phrase to labels, a second map from English suffix-folded phrase to labels, the set of
current record ids, and each target's categories (from the registry via `resolveTarget`, plus the entry's
`context`). It reads only `LexiconRegistryView`, so an emulating project replaces the adapter, not the resolver.

## Matching

1. **Tokens.** Words are runs of letters, digits and marks in the request, each normalized with
   `normalizeLabel` (NFKC, lower case, marks folded, `ß` = `ss`). A clause boundary falls at
   `, ; : ! ? … ( ) [ ] { } < > " “ ” „ « » ‹ › | / \` and at a sentence period; a hyphen, an apostrophe
   and a period inside a word (`node.js`) are not boundaries. No regular expression is built from lexicon data.
2. **Identifiers first.** A run of hyphen-joined words whose written text, lower-cased, is a current
   record id is an `identifier` match. Nothing else is applied to it, it never matches inside a longer
   hyphenated word (`session-auth-v2`), and a former id is not current, so it is never aliased.
3. **Phrases, leftmost-longest.** From each unclaimed token, the longest run of at most 6 tokens inside
   one clause whose form is a label wins; at each length the exact form is tried before the English
   suffix fold (`search.ts` `stem`, English labels only). Phrases match whole words only: `token` never
   matches inside `tokenizer`.
4. **Negation.** A span is `negated` when a cue (`NEGATION_CUES`: en, de, ru, and `n't`) stands at most
   3 tokens before it in the same clause with no other span between, or when it follows a negated span
   with only a coordinator (`COORDINATORS`) between them: "without jwt or callback url" negates both;
   "no jwt but a login session" negates only the first. A comma ends the reach.

## Outcomes

Per span (doctrine §5), from the best label per target (kind, then language, then text):

| Span outcome | When |
|---|---|
| `exact` | one stand-in target, by its identifier or its preferred label, without the suffix fold |
| `resolved` | one stand-in target by an equivalent or hidden label, or by a folded form |
| `ambiguous` | two or more stand-in targets; `declaredAmbiguity` says whether the lexicon declares it |
| `contextual` | only broader, narrower, related or technology labels: candidates with the relation named, never a target |

Per request (`status`), counting only spans that are not negated:

| Status | When |
|---|---|
| `ambiguous` | any span is ambiguous; nothing is picked |
| `resolved` | at least one exact or resolved span and no ambiguous one; `targets` lists them in request order |
| `insufficient` | spans exist, but only contextual or negated ones |
| `unmatched` | no span (doctrine §5 `unknown`); the request's own words still go to the scorer |
| `refused` | not a string, over 512 characters or over 64 tokens; `reason` and `limit` say which |

`targets` is filled only for `resolved`. It is discovery evidence that the request mentions a concept,
never an identity claim, a selection or a permission (doctrine §1, §8).

## Context ranking

The request's context is the categories of its positive exact and resolved targets, plus the caller's
`contexts` that are registry categories (at most 16). Each candidate carries `contextSupport`, the
number of its categories in that context. Candidates sort stand-ins first, then by support, then by
label kind, language, text and target key. Ranking orders an ambiguity; it never resolves it.
Conflicting contexts tie, and the tie falls to the target key, so the order is always the same.

## Evidence

Each span carries the written text and its character offsets in the request, its normalized `form`,
the `steps` applied (`nfkc`, `lowercase`, `fold-marks`, `fold-sharp-s`, `separators`,
`english-suffix-fold`), and per candidate the target, the matched label as authored or derived, its
kind, language and `origin` (`synonyms-4.1`, `le-1`, or the derived source `title`, `capability`,
`need`, `technology`, `id`) and, for a relation, the concept it `refers` to. Nothing else from the
registry is copied.

## Bounds and cost

`RESOLUTION_BOUNDS`: 512 characters and 64 tokens in (checked before any work, in that order), spans of
at most 6 words, at most 10 candidates per span and 32 spans per request (`omittedCandidates` and
`omittedSpans` count the rest, so nothing is dropped silently), at most 16 caller contexts. Work is at
most `tokens × 6` map lookups per pass.

`bun run patterns:lexicon-bench` on the cloud container, 2026-12-11, 189 records, 417 phrase keys:
compile 7.9 ms once; 7,600 resolutions over the fixture requests, multilingual samples and bound-sized
adversarial input: median 0.009 ms, p95 0.23 ms, max 4.6 ms (first-round warm-up); largest response
10,465 bytes. No network, database or model call.

## Tests

`pattern-library/lexicon-resolver.test.ts` runs the fixtures of `lexicon-resolver.fixtures.ts` (a small
registry and lexicon with English, German and Russian labels, a declared ambiguity, relations and
abbreviations) and checks the shipped lexicon: the same record from English, German and Russian, the
declared `object storage` ambiguity, exact ids, every former id of the reconciliation manifest refused,
the bounds, adversarial input under 50 ms, and identical output for any entry order.
