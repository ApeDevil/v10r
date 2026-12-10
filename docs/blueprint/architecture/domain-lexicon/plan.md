# Plan — integration sequence, risks and decisions

Each piece is one reviewable result, keeps the doctrine and re-runs the baseline in
[evaluation.md](./evaluation.md) §1.

## 1. Sequence

| Piece | Delivers | Defects closed | Must show |
|---|---|---|---|
| **LE-1** #98 | First commit: the blind holdout written and frozen (evaluation §2), SHA-256 recorded. Then `pattern-library/lexicon.json` replacing `synonyms.json` (every group migrated as `equivalent`/`hidden` labels on a target, or removed with a reason), the canonical-reference adapter, derived labels from titles, capabilities, keywords and technologies, the integrity gates of doctrine §4, a glossary consistency check, and the `docs/naming.md` rows | D2, D3 (data side), D5, D7 | every former synonym phrase accounted for; gates fail on planted violations; no runtime consumer changed yet, or `synonymsOf` reads the new file with identical results (bench unchanged) |
| **LE-2** #99 | Pure resolver (`resolveTerms`, *provisional*) with the six outcomes, evidence and bounds of doctrine §5–§7, Unicode normalization; fixtures per outcome and language | D1, D3 (matching side), D4 | outcomes on fixtures; bounds refuse oversized input; time per request |
| **LE-3** #100 | `search.ts` and `planner.ts` consume the resolver instead of `synonymsOf`; candidates carry lexical evidence; Vely's adapter passes it on | D6 | no regression below the baseline; selection precision 100 on fresh-2; first holdout score |
| **LE-4** #101 | `search_patterns` and `recommend_emulation_plan` results carry the evidence; tool names and argument shapes unchanged except additive fields | — | stdio/HTTP parity; token cost of the added fields in `mcp:bench` workflows |
| **LE-5a** #102 | Anatomy shows a record's labels by kind and language, derived from the same projection | — | client JS within the ratchet |
| **LE-5b** #104 | An interactive showcase: type a request, see the outcome and evidence | — | client JS within the ratchet; static-first rules of `docs/foundation/cost-efficient-design.md` |
| **LE-6** #106 | The `domain-lexicon` pattern record with invariants, evidence and emulation guidance; this directory updated to describe what was built | — | second holdout score; portability fixture with a non-v10r adapter |

Why `pattern-library/lexicon.json` and not a top-level `lexicon/`: the offline MCP bundle and the bare-Bun
scripts reach the registry and `synonyms.json` by relative import inside `pattern-library/`; a lexicon
outside it would need a second mount and a second path rule. LE-1's issue allows a reconciled
equivalent.

## 2. Risks

| Risk | Mitigation |
|---|---|
| Wider matching raises false adoptions | selection rule unchanged (doctrine §8); hard gate of 0 adopted unknown or ambiguous requests |
| The holdout leaks into vocabulary work | frozen before LE-1's first vocabulary edit, digest-checked, never read by vocabulary authors |
| A blind evaluator from the same model family shares the authors' habits | the fresh-2 precedent was accepted with this limit; LE-3 and LE-6 report it as a limit, not as generalization |
| Client JS headroom is 0.1 KB (`total_client_js_kb` 2,689.9 of 2,690; `baseline_js_kb` 99.3 of 99.3), measured in LE-0's production build | LE-1 to LE-4 add no client code; LE-5a and LE-5b measure first and ask before any ceiling change |
| The offline MCP bundle grows | lexicon size bound (doctrine §7) and `mcp:bundle:check` in every piece |
| Derived labels go stale when a record changes | labels are derived at build time and bound to the registry digest; no copy is authored |
| Overlap with Code Garden F4 (#115, single owner for Ontology DAG short labels) | short labels are display labels, not lexicon labels; if #115 runs alongside LE-5a, LE-5a reads its owner instead of creating another |
| German compounds (`Ratenbegrenzung`) are not split | listed as `equivalent` labels; compound splitting is out of scope |

## 3. Decisions

Settled here under the program's delegation: one lexicon file replacing `synonyms.json`; label kinds and
outcomes as in the doctrine; en, de and ru only; no stemmer for de and ru; the glossary stays the
translation authority; JSON, not RDF.

Unresolved and needing ApeDevil: **none now.** One is expected later: if LE-5a or LE-5b cannot fit the
client JS ratchet, raising `total_client_js_kb` is his decision, asked with the measured cost at that
point.
