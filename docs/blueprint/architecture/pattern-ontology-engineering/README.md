# Pattern Ontology Engineering — review package

Review accepted by ApeDevil on 2026-11-28 (reviewed commit `5720c96`); his rulings are in the
[decision register](./decision-register.md) and the target ontology and roadmap are reconciled with them.
**Slices 1 and 2 are implemented and accepted** ([slice-1.md](./slice-1.md), [slice-2.md](./slice-2.md));
**Slice 3 is implemented and accepted** ([slice-3.md](./slice-3.md)); **Slice 4 is implemented**
([slice-4.md](./slice-4.md)); **Slice 4.1 is implemented and accepted** ([slice-4-1.md](./slice-4-1.md)); **Slice 5's prototype is
accepted and its full migration is built** ([slice-5.md](./slice-5.md)): maturity is derived from evidence
for all 172 records (0 proven, 88 demonstrated, 82 implemented, 2 planned). **Slice 5 is accepted** (`25f7711`).
**Slice 6 is built** ([slice-6.md](./slice-6.md)): evidence-integrity corrections, the remediation register, one
Pattern Explorer for humans and agents on the same projection, and a cross-surface consistency gate. **Slice 6 is accepted** (`7256e8a`).
**Slice 7 is built** ([slice-7.md](./slice-7.md)): authored, inherited and effective relationships; evidence
decisions derived once and serialized (format 3); projection integrity checks; workflow page references; retired
terms read from naming.md; the enforcement inventory; an advisory overlap report; the authoring lifecycle;
remediation by consequence. **Slice 7 is accepted** (`9db8eae`).
**Slice 8 is built** ([slice-8.md](./slice-8.md)): the P0 provider-error logging correction (fixed on the branch, not
released), evidence attribution corrections, platform-wide inventories, the cross-layer correspondence matrix, a
target ontology and a reconciliation plan. It stops at the inventory and target-architecture checkpoint: remediation,
schema changes, a merge or a deploy each wait for ApeDevil's word. **Slice 8 is accepted** and **Stage 8A is built**
([stage-8a.md](./stage-8a.md)): the R-1 retrieval lifecycle and its reconciliation procedure, row 26 value checks and
the unsafe-logging gate, R-3, A-1, S-4/S-5; stages 8B–8E are planned there and not started. The outcome section below
is the review's finding, measured before Slice 1.

## Outcome

The registry is a strong foundation — one authority in git, deterministic, offline, fail-closed gates, fitness
before the how — but its semantics are thinner than its consumers assume. One untyped `depends_on` carries five
meanings (only 29 of 88 edges are prerequisites), all 136 light records declare no infrastructure (≥ 54 need
some), documentation depth decides what a plan may contain, and "proven" is mostly a bulk stamp. Measured on
eight emulation scenarios, plans are 48% precise and find 56% of the infrastructure they need. Recommended:
a typed relationship graph inside the existing registry (direction B), no database or graph-store projection.

## Contents

| File | Deliverable |
|---|---|
| [current-state.md](./current-state.md) | A. Baseline statistics, implicit ontology, cardinalities, component inventory, what to preserve |
| [findings.md](./findings.md) | B. 30 findings with refs, root cause, consequence, severity, resolution, confidence |
| [target-ontology.md](./target-ontology.md) | C. Approach comparison, conceptual model, relationships, needs, evidence, anatomy, worked examples, vocabulary, authority |
| [reconciliation.md](./reconciliation.md) | D. Every one of the 199 records: proposed kind, action, needs, relationships |
| [edge-classification.md](./edge-classification.md) | D. Every one of the 88 current edges with the relationship it actually expresses |
| [alignment-matrix.md](./alignment-matrix.md) | E. Concept × layer authority/derivation matrix and naming alignment |
| [roadmap.md](./roadmap.md) | F. Eight slices with scope, breaking changes, risks, acceptance, checkpoints |
| [decision-register.md](./decision-register.md) | G. 14 decisions (evidence vs preference) and open questions |
| [verification.md](./verification.md) | Measured baseline on eight scenarios and the targets |
| [enforcement.md](./enforcement.md) | Gates (deterministic vs judgement) and authoring procedures |
| [slice-1.md](./slice-1.md) | Slice 1: what changed and why, the needs and titles manifests, benchmark, limits |
| [slice-2.md](./slice-2.md) | Slice 2: Slice 1 review corrections, entity kinds, reconciliation manifest, inventory, benchmark comparison, remaining issues, validation |
| [slice-3.md](./slice-3.md) | Slice 3: Slice 2 refinements, typed relationships and counts, migration manifest, worked composition examples, requirement resolution, graph module, tests, benchmark comparison, remaining issues |
| [slice-4.md](./slice-4.md) | Slice 4: graph semantics, specialization review, the three-stage planner and its query contract, exact-id examples, MCP/Vely alignment, telemetry lineage, dev/exposed/fresh results, tokens and latency, D-07 recommendation, remaining issues |
| [slice-4-1.md](./slice-4-1.md) | Slice 4.1: root cause, lexical vs semantic vs agent discovery, selected architecture, selection contract, ontology corrections, new blind evaluation by layer, agent measurements, tokens and latency, D-07, limits |
| [slice-5.md](./slice-5.md) | Slice 5 full migration: schema format 6, runner and ledger, content identity, freshness and applicability, inventory, maturity before and after, health, coverage, results by type and environment, gaps, corrections, MCP consistency, tokens, limits |
| [slice-5-inventory.json](./slice-5-inventory.json) | Slice 5: per record, measured (derived maturity, invariant status, health, results) apart from authored (evidence, declared coverage, findings, priority) |
| [slice-6.md](./slice-6.md) | Slice 6: evidence integrity, remediation register, surface audit and IA, the Pattern Explorer and its shared projection, consistency gate, semantic decision, measurements, validation, limits |
| [remediation-register.md](./remediation-register.md) | Slice 6: the 251 findings by class and priority, release blockers, prepared workstreams (generated) |
| [slice-7.md](./slice-7.md) | Slice 7: relationships with provenance, evidence decisions, projection integrity, workflow references, vocabulary, enforcement, gates with negative controls, overlap report, authoring, remediation by consequence, validation, limits |
| [enforcement-inventory.md](./enforcement-inventory.md) | Slice 7: every architectural claim classified by what holds it (gate, test, partial, advisory, judgment, unenforced) |
| [mcp-apps-host-acceptance.md](./mcp-apps-host-acceptance.md) | Slice 7: the procedure for accepting the explorer View in a real MCP Apps host (not executed) |
| [slice-8.md](./slice-8.md) | Slice 8: the P0 provider-error correction and its regression evidence, evidence attribution, confirmed defects, the cross-layer correspondence matrix, target ontology, reconciliation plan, enforcement proposals, validation, limits |
| [slice-8-inventory/](./slice-8-inventory/README.md) | Slice 8: persistence, server and AI, retrieval and Neo4j, frontend, native controls and colors inventories (observed / inferred / proposed) |
| [live-checks.md](./live-checks.md) | Slice 5: the read-only live-check procedure for MCP 3D, MCP authorization and A2A, and the recorded runs |
| [slice-4-plans.md](./slice-4-plans.md) | Slice 4: before and after plans for every benchmark scenario, and the fresh plans (generated from the result files) |
| [stage-8a.md](./stage-8a.md) | Stage 8A: R-1 lifecycle, schema change for review, R-3, row 26 value checks and gate, A-1, S-4/S-5, P-4–P-6 review, verification, dispositions of every Slice 8 finding, the 8B–8E backlog |
| [neo4j-reconciliation.md](./neo4j-reconciliation.md) | Stage 8A: the R-1 retrieval graph reconciliation procedure (inventory, dry run, digest-bound apply, verification, recovery) and its local rehearsal |
| [stage-8b.md](./stage-8b.md) | Stage 8B: 8A corrections, persistence ontology map, erased actors and actor attribution, composite constraints, vocabularies, retention coverage, append-only, P-15, P-27, R-5/R-10 identity, validation, limits |
| [stage-8c.md](./stage-8c.md) | Stage 8C: attribution transitions, append-only boundary, retrieval identity and derivation outcome, settle margin, Neo4j vocabulary, citations, proposal lifecycle, consent and authority, server foundations, M8/M9, every finding's disposition, validation, limits |
| [stage-8d.md](./stage-8d.md) | Stage 8D: rows 42–44, R-1 uncertain writes, component-first and colour-token gates, new primitives, navigation, state, vocabulary, forms, overlays, selection, the icon CSS experiment, write fence, every frontend finding's disposition, validation, limits |
| [stage-8d-inventory/](./stage-8d-inventory/README.md) | Stage 8D: native control and colour inventories before and after, every listed occurrence with its disposition |
| [stage-8e.md](./stage-8e.md) | Stage 8E (final): integration, verification report, release candidate pin, initial vs final architecture, limitations; implementation complete, release not |
| [release-runbook.md](./release-runbook.md) | The release, in ten phases: operation class and authorization per step, write fence, drain, role switch, migrations, graph sweep ordering, acceptance, recovery, release-blocking checklist, M6 conditions |
| [disposition-register.md](./disposition-register.md) | Final register: every finding and decision of Slices 0–8 and Stages 8A–8E with one disposition |
| [correspondence-matrix.md](./correspondence-matrix.md) | Final cross-platform correspondence: authority, held projections, 8E verification, accepted differences |
| [migration-manifest.md](./migration-manifest.md) | Stage 8A + 8B: one migration plan (M1–M7) with deltas, preflights, conversions, locks, recovery, release order and the rehearsal record |
| [release-checklist.md](./release-checklist.md) | Release-blocking checklist: persisted pattern ids, RAG documents and chunks, Neo4j, caches, clients; the reconciliation procedure after the ship |
| [presentation.html](./presentation.html) | H. Interactive review presentation (self-contained) |

## Verification limits

- Cloud session: no database, no Neo4j, no provider keys. Database and Neo4j findings come from schema code and
  scripts, not from live data; `db:ingest-docs` was not run.
- `bun run patterns:validate` and `bun run mcp:bench` were run (unchanged tree). The full `bun run validate` was
  run only to confirm the review files do not break the gate (see the branch hand-off).
- Golden scenario sets and edge types are reviewer judgement, marked as such; every count is computed.
