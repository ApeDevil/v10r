# Inventory — existing terminology mechanisms

Read from the code at `72c2e51`. "Consumers" are the code paths that read a mechanism today.

## 1. The mechanisms

| # | Mechanism | Where | Authority over | Consumers | Languages |
|---|---|---|---|---|---|
| M1 | Technical synonyms | `pattern-library/synonyms.json` (67 groups, 218 phrases), read by `synonymsOf` in `search.ts` | Phrases that name the same engineering concept; discovery only, never ownership | `scorePatterns` (alternatives at weight × 0.8), planner `evidenceOf` (a synonym may complete a capability phrase) | en |
| M2 | Canonical ids and titles | `registry.json` `id`, `title` | The concept itself | exact lookup in `get_pattern`, planner `exact`; ids are never aliased (preservation gate) | en |
| M3 | Declared capabilities | `registry.json` `capabilities` (682 phrases) | What a record promises to provide; may authorize adoption | search field weight 4, planner `capability` evidence, `trace_capability` | en |
| M4 | Contextual keywords | `registry.json` `keywords` (1,606 phrases) | Related terms, not promises; adopt only when said in full | search field weight 4, planner `keyword` evidence | en |
| M5 | Technology → infrastructure need | `INFRASTRUCTURE_NEEDS[].technologies` → `TECHNOLOGY_NEED` in `schema.ts` (`postgres` → relational database, `redis` → key-value store, …) | Which product words a target may name instead of a capability | planner `target_infra`, `recommend_emulation_plan` | en |
| M6 | Naming vocabulary | `docs/naming.md` (canonical term per concept, retired terms, metaphors) | Code and documentation names | `naming.gate.test.ts` (retired-term table only) | en |
| M7 | Translation term lock | `content/glossary.md` (en/de/ru, 15 terms, do-not-translate list) | How UI and content terms are translated | translators (human and agent); no code reads it | en, de, ru |
| M8 | Navigation words | `SURFACE_WORDS`, `SUBJECT_SYNONYMS`, `NAVIGATION_NOISE` in `src/lib/server/ai/capabilities/navigation.ts` (`tutorial`/`Anleitung`/`руководство` → workflows) | How Vely maps a navigation question to a catalog query | Vely navigation capability | en, de, ru |
| M9 | Perspective and label text | `explorer-vocabulary.ts` (Pattern Explorer perspectives), Atlas DAG short labels (owner issue #115) | Display labels | Explorer, Atlas, MCP App View | en |
| M10 | Semantic lane | `semantic-index.ts` (index bound to registry digest and model) | Nothing: meaning evidence for candidates | planner `semantic` evidence; production wiring proposed, not shipped (Slice 4.1 §3) | model-dependent |

Two tokenizers exist. The site search (`src/lib/search/match.ts`) is Unicode-aware (`[\p{L}\p{N}]+`);
the pattern search (`tokenizePatternQuery`) splits on `[^a-z0-9]+`, so it is ASCII-only.

Surfaces that read the pattern search (M1–M5) are the same three as for the scorer: stdio MCP, hosted
MCP (`/api/mcp/public`, `/api/mcp/private`) and Vely's `search_pattern_library`; the MCP tool names
cannot move (`docs/naming.md`, Names we cannot move) and stdio/HTTP parity is tested in
`src/lib/server/mcp/patterns/parity.test.ts`. Every string argument is capped at `MAX_ARG_CHARS` = 512.

## 2. How the separations already hold

Slice 4.1 (`pattern-ontology-engineering/slice-4-1.md` §9) already separates the concepts the program
needs, without naming them as one model:

| Distinction | Where it is today |
|---|---|
| Identifier | canonical id: exact, never aliased (M2) |
| Preferred label | record title (M2), naming canonical term (M6) |
| Exact equivalent | synonym group member (M1) |
| Promise | declared capability (M3) |
| Contextual / related term | keyword (M4) |
| Technology association | technology → need (M5) |
| Translation | glossary (M7), navigation words (M8) |
| Meaning | semantic lane (M10) |

What is missing: broader/narrower terms (only the registry's `specializes` edge carries hierarchy),
labels in other languages for engineering concepts, misspellings and compact forms as a kind of their
own, per-label evidence, and one integrity check across M1, M4, M5 and M6.

## 3. Defects found by probing

Each found with a small script over `scorePatterns` and `synonymsOf` against the live registry. None
is fixed here; each is assigned in [plan.md](./plan.md).

| ID | Finding | Evidence | Assigned |
|---|---|---|---|
| D1 | Non-ASCII letters are deleted by the pattern tokenizer | `ограничение скорости` → no tokens, zero hits; `Übersetzung` → `bersetzung` | LE-2 |
| D2 | A compact form with no registry occurrence finds nothing | `signup` → zero hits (its group partner `sign up` cannot stand in, see D3) | LE-1 |
| D3 | Stopword-lossy phrases collapse into other concepts | 27 of 218 synonym phrases lose a word (`sign up` → `sign`, `log in` → `log`, `two-factor` → `factor`); `sign up` and `sign in` both become `sign` (one cross-group collision) | LE-1, LE-2 |
| D4 | A stopword in a technical phrase misranks | `two-factor authentication` → top 4 are external-service-runtime, session-lifecycle-ui, ai-tool-harness, architecture-engineering, all `partial` | LE-2 |
| D5 | A dead synonym group | `avatar` / `profile picture` / `profile photo`: no record matches any member | LE-1 (remove or attach) |
| D6 | Stale comment | `src/lib/server/patterns/search.test.ts` says "no synonym table"; one exists since Slice 4.1 | LE-3 |
| D7 | Two multilingual vocabularies with no shared rule | M7 and M8 both map de/ru words; neither is checked against the other | LE-1 |

Correct behaviour worth preserving: an empty token list returns no hits rather than a guess (D1 fails
closed); ids are never aliased; synonym hits are labelled (`viaSynonym`) and selection treats them as
one step removed; `2fa` resolves to step-up verification and passkeys through the `mfa` member.
