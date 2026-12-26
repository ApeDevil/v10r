# `pattern-library/`

The product. Curated pattern records that a coding agent reads to emulate v10r's stack
rather than clone it.

| File | Role |
|---|---|
| `registry.json` | The complete two-tier record set — each record of one entity `kind` (pattern, principle or workflow) — deep emulation cards (invariants + emulation notes) and light index rows — each with keyed `invariants` and declared `evidence` (its maturity is DERIVED from executed evidence into `evidence/verification-projection.json`, never authored) and its typed relationships (`builds_on`, `composes`, `specializes`, `references`, each with its rationale), plus the scoped platform `assumptions` and the `groups`/`categories` taxonomy that orders every generated surface |
| `schema.ts` | What a record *is*: its entity kind and what adopting it means (`ENTITY_KINDS`, `ADOPTION_SEMANTICS`), types, structural validation (including the relationship graph: targets, kinds, one relationship per pair, acyclic adoption), and the fitness vocabulary (`avoid_when`, `alternatives`, infrastructure `needs` from `INFRASTRUCTURE_NEEDS` with their levels) that says when *not* to adopt one, and the registry `format`. The single declaration, shared by every reader |
| `pattern-graph.ts` | The ONE semantic graph over the registry: relationship meaning (`RELATIONSHIP_SEMANTICS`), traversal, recursive composition with conditions, specialization inheritance, need resolution with levels, pins, conditions and provenance, scoped assumptions, derived inverses and adoption order. Every reader asks it; `pattern-graph.gate.test.ts` keeps it the only walker. Framework-free and filesystem-free |
| `atlas-projection.ts` | The Atlas projection (`atlasOf`): the whole registry as one drawable value for the Ontology Atlas (`/ontology`). Every record once with its filing, derived maturity, foundation depth and whether it is free-standing; every authored and inherited relationship once with type, direction, level, condition, rationale and provenance. Meaning only, no geometry; it asks `PatternGraph` for everything. Framework-free and filesystem-free |
| `intents.json` | How people ask for each record before they know its name. It ranks search hits and never authorizes an adoption; a new record adds its phrases here (`intents.test.ts`) |
| `everyday-requests.json` | Which records an everyday request means ("contact form", "dark mode"), which topics several records answer (the planner asks), ready-made sets ("app with login", "blog website") and what no record covers. Unlike `intents.json` it does authorize an adoption, so a phrase belongs here only when its answer is not in doubt (`everyday-requests.test.ts`) |
| `word-translations.json` | Which English search terms a German or Russian word stands for. It ranks search hits and never authorizes an adoption (`word-translation.ts`) |
| `search.ts` | The one tokenizer and scorer behind every search over the registry (both MCP transports, Vely's `search_pattern_library`) |
| `query.ts` | The registry query layer: the MCP tool contract (definitions, bounds, next-actions convention) and the four registry tools, written once for both transports — including the fitness block (infrastructure needs by level, carried through the relationships; avoid when; alternatives) every card and plan step prints before the how |
| `infrastructure-needs.ts` | The display side of needs: a record's own declared needs, the one label every surface prints for a resolved need, and whether a `target_infra` provides a need (pins included). Resolution itself is in `pattern-graph.ts`. Framework-free |
| `infrastructure-needs.fixtures.ts` | Need-resolution cases (pins, conditions, provenance, conflicts, traversal order) the graph must meet, in every order; all pass since Slice 3 |
| `pattern-graph.test.ts`, `relationships.test.ts` | The relationship semantics on synthetic registries (composition levels, nested conditions, diamonds, shared constituents, pins, specialization, principles, workflows, references, order independence) and the malformed graphs the schema refuses |
| `reconciliation/` | `manifest.json`: every record renamed, reclassified, merged, split or retired, with the previous record, what moved where and why; `relationships.json`: every former `depends_on` edge and every new relationship with its type, level and reason; `preservation.gate.test.ts` proves no knowledge was lost (levels, pins, conditions, anchors, annotations, evidence, provenance, relationship fates), that the relationship manifest matches the registry, and that no old id survives as an alias; `history/` keeps, byte for byte, the registry of the two commits the manifests cite (they sit on no branch), and `historical-registry.ts` reads them after verifying each against the Git blob id and SHA-256 in `history/provenance.json` |
| `infrastructure-evidence.ts` | The import scan behind the needs gate: maps the direct adapter imports of a record's code refs to needs, with the survey-ref exemptions. Bun/Node only (filesystem) |
| `registry-digest.ts` | The registry's content identity (SHA-256 of its canonical JSON), carried by benchmarks, skills and tool metadata instead of a version string. Server-side only (`node:crypto`) |
| `excerpt.ts` | Renders a file's text as a bounded `get_file_excerpt` answer with its path and line range; each transport keeps only its own reader |
| `bench/` | Retrieval benchmark fixtures: the dev and blind holdout query sets, scripted agent workflows, and the committed baseline (`bun run mcp:bench`); the composition benchmark: design and holdout scenarios, its original baseline, the baseline rescored against corrected expectations, and the latest results (`bun run patterns:bench`; `scripts/patterns/composition-replay.ts` replays an earlier commit) |
| `evidence/` | POE Slice 5: the evidence model. Authored in `registry.json` (keyed `invariants`, per-record `evidence[]`); generated here: `verification-ledger.json` (one observation per evidence and lane, from the validate run's Vitest report, `patterns:live` and later lanes) and `verification-projection.json` (derived maturity, invariant status and health per record — the one projection every reader uses). `evidence-model.ts` (kinds, lanes, ledger validation), `evidence-declaration.ts` (declaration checks), `aggregate.ts` (test results → one result), `content-identity.ts`, `derive-maturity.ts`, `projection.ts`, `evidence-text.ts` (one wording for every surface). History: `hand-set-maturity.json` (the format-5 grades and stamps), `invariant-corrections.json` |
| `load.ts` | Reads the registry off disk. Bun-only (`import.meta.dir`), which is why it is separate from `schema.ts` |
| `evidence/verification-gaps.ts` | The unverified guarantees (`bun run patterns:gaps`, `--json`, `--out <file>`): each by id with its risk, whether a run, a citation, an assertion or a review is missing, and the evidence it needs, reconciled with the projection's totals. Risk and wording come from `evidence/gap-assessment.json`; a new gap reads `unassessed`. Never a gate |
| `evidence/partial-guarantees.ts` | The partially verified guarantees (`bun run patterns:gaps --partial`, `--json`, `--out <file>`): each once, classified by the proof it lacks (citation, combination, assertion, breadth, environment, review), with its risk and the cited checks that need a run. Classification comes from `evidence/partial-assessment.json`; a new one reads `unassessed`. Never a gate |
| `evidence/evidence-freshness.ts` | The declared evidence that does not count today (`bun run patterns:gaps --freshness`, `--json`, `--out <file>`): each piece once with its state, its lane and what would make it count (rerun, repair, no recorder, no declared check, …); a stale one also with the commit that recorded it and the covered files changed since. Never a gate |
| `evidence/evidence-regression.ts` | What evidence was lost between two revisions (`bun run patterns:gaps --since <revision>`, `--until <revision>`, `--json`, `--out <file>`): guarantees and stated claims removed without an explanation, checks gone, narrowed, failing or stale, matched by stable id. Exit status 1 for a critical loss, 2 when the revisions cannot be compared. Wording, grades, fewer tests and another machine are notes. On demand, never part of `validate`; what it can and cannot see: `review/ex14/README.md` |
| `overlap-report.ts` | The advisory overlap report (`bun run patterns:overlap`): deterministic, explainable review candidates (capability collisions, near-duplicates, shared code, combined responsibilities, unexplained isolation, …). Never a gate, never a merge |
| `authoring.test.ts` | The authoring operations below as executable examples on an isolated clone of the registry: each done right (accepted, with its consequence in the graph) and done wrong (refused, with the diagnostic) |
| `validate.ts` | Drift guard: every referenced path must exist, every showcase href must be registered, every infrastructure adapter a record's code imports must be declared as a need, every Architecture Engineering node-kind need must be declared by one of its patterns, and titles carry no volatile facts. Wired into `bun run validate` as `patterns:validate` |

## Authoring

The one procedure for changing the library, for people and agents alike (POE Slice 7). The gates
decide whether a change holds; this says which decision is yours and what to refresh. Nothing is
repaired for you: a refused change names the record, the rule and the next step
(`bun run patterns:validate` prints `FAIL` lines, then `NEXT` lines).

**Canonical sources.** A record, its relationships, invariants and evidence: `registry.json`
(shape and rules: `schema.ts`; meanings: `pattern-graph.ts` `RELATIONSHIP_SEMANTICS`). Renames,
merges, splits and retirements: `reconciliation/manifest.json`. Words: `docs/naming.md`. Which
records a workflow PAGE applies: `src/lib/server/workflows/pattern-references.ts` (a page is never
a record). Everything else is generated: never edit `evidence/verification-*.json`,
`docs/pattern-library/`, `skills/`, the MCP bundle, App views or excerpts.

**After every registry change**, in this order: `bun run patterns:evidence --derive` (otherwise the
projection is refused and every surface reads `unassessed`), then `bun run patterns:build`,
`skills:build`, `mcp:bundle:build`, `mcp:apps:build`, `mcp:excerpts:build`, then
`bun run validate`. A change to code an evidence check covers also needs that check re-run
(`bun run test`, then `bun run patterns:evidence`) before its result counts again.

| Operation | Your semantic decision | What to write | Evidence to reassess | Gates that hold you to it | Identity and RAG |
|---|---|---|---|---|---|
| Add a pattern, workflow record or principle | Is it a new CONCEPT (not a product, not a page)? Which `kind`: built (`pattern`), performed (`workflow`), applied (`principle`)? | A record named for the concept; category; needs; ≥ 1 doc; phrases people ask with, in `intents.json`; deep ⇒ keyed invariants, notes, avoid_when, alternatives | Declare evidence that runs; maturity follows from it (no evidence: `implemented` at best) | structural schema, referential integrity, needs import scan, titles, `patterns:check` | New id: nothing to reconcile; the docs corpus picks it up at the next ingest (release checklist) |
| Extend a record | Does the addition belong to this concept, or is it a constituent or a narrower case? | Refs, docs, capabilities on the record; otherwise one of the rows below | Re-run the checks whose files changed | as above | — |
| Add a prerequisite (`builds_on`) | Must it exist BEFORE this one operates (a target's own equivalent satisfying it)? If it is only context, it is a reference | `{id, why}` | none | target exists, no self, one relationship per pair, acyclic adoption, never a principle or workflow target | — |
| Add a composition (`composes`) | Is it part of the solution? At which level: required, conditional (adopt when `when` holds), optional (may be omitted even then)? | `{id, level, when?, why}` | none | level/when rule, acyclic, override conflicts | — |
| Add a specialization (`specializes`) | Is it a narrower realization that keeps every invariant, prerequisite and constituent of the general one? | one `{id, why}` | inherited invariants now count against this record: declare evidence for them or they stay unverified | same kind, acyclic, compatible overrides; `attach.ts` refuses a projection without the inherited invariants | — |
| Add a reference | Context only: no step, no obligation | `{id, why}` | none | target exists, one relationship per pair (references may cycle) | — |
| Link a workflow page to a record | Is the record a foundation of the page's procedure, a part of it (obliging its invariants), or context? | an entry in `pattern-references.ts` | none (following a page verifies nothing) | `workflowReferenceProblems` in the consistency gate | — |
| Revise an invariant | A wording fix, or a different promise? A different promise is a new key | the text, or a new key | every observation covering it turns `stale` (the text digest changed): re-run them | evidence freshness (`patterns:evidence --check`) | — |
| Change evidence | Does the check exercise what it claims (covers, partial, claims, environments)? A showcase needs a scoped check (`verifiedBy`) | the `evidence` entry | the changed check | evidence declaration checks, ledger validation, the projection's correspondence | — |
| Rename | Same concept, better name (`docs/naming.md`) | new id everywhere it is referenced; a `renamed` entry in `manifest.json` | none (evidence ids are record-local) | preservation gate, no old id as an alias | persisted ids, RAG documents and telemetry lineage: release checklist rows |
| Split or merge | Two concepts in one record, or one concept in two? (the overlap report suggests candidates; it never decides) | the new records; a `split` / `merged` entry naming where every item went | every check moved with its item | preservation gate (no knowledge lost) | as rename |
| Retire | Is the concept gone, or covered elsewhere? | remove the record and every relationship to it; a `retired` entry | none | referential integrity (a record still related to cannot vanish), preservation gate | as rename |

Examples. A person: `pattern-library/authoring.test.ts` shows each operation accepted and refused on a
clone. An agent: read this section, make the change, run `bun run patterns:validate` and act on its
`NEXT` lines, then the refresh order above; to spot candidates for a split or merge, run
`bun run patterns:overlap` and treat its output as questions, not instructions.

### Evolving a record from applied evidence

When a project that adopted a record reports what it learned, the lesson comes back through the
operations above, not through a second registry or a report format:

1. **Observe.** A real adoption: its change, its measurement and what it left open.
2. **Record provenance.** Where it came from, at which revision, and the evidence kind: local
   measurement, merged change, production observation, or a proposal not yet verified.
3. **Reconcile.** Is it a facet of an existing record (extend it), a constituent or narrower case
   (compose, specialize), a new concept (add), or only evidence for what a record already says?
   Run `bun run patterns:overlap` for candidates.
4. **Generalize.** Keep the portable invariant and its limits; drop the project's paths, figures it
   has not published, and choices that are its own.
5. **Verify here.** A reference implementation or a deterministic fixture with evidence that covers
   the new invariants. Without one the record stays `planned` or the lesson stays a note.
6. **Publish** through the record, its documentation and the generated surfaces (refresh order
   above).

An adoption example is not a demonstrated implementation here, and a design proposal is not a
verified solution: the derived maturity says which one a record is. First applied in issue #70
(Cost-Efficient Design, December 2026).

## Why it lives outside `src/`

`mcp/server.ts` runs under bare Bun in an ephemeral, network-less container with a
read-only repo mount — no Vite, no alias resolution — so it must reach `registry.json` by
relative path. The app reaches the same file through the `#patterns/*` subpath import
(package.json `imports`). One record set, no copies — and the same holds for the code that
answers queries over it: `pattern-graph.ts`, `search.ts`, `query.ts` and `excerpt.ts` are
framework-free and filesystem-free, so the stdio server imports them by relative path and
the app through `#patterns/*`. Nothing here may import `#lib` or a Bun-only API (`load.ts` and
`validate.ts` are the two disk readers, never imported by the app).

## Readers

| Reader | Path |
|---|---|
| stdio MCP server | `mcp/` |
| hosted HTTP MCP | `src/lib/server/mcp/` |
| app domain (docs hub, page generation, AI tool) | `src/lib/server/patterns/` |
| generated Markdown | `docs/pattern-library/` — never hand-edit; run `bun run patterns:build` |

Design rationale: [`docs/blueprint/architecture/pattern-mcp.md`](../docs/blueprint/architecture/pattern-mcp.md).
