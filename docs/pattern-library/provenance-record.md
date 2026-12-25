---
title: "Provenance record"
description: "Where a value came from is recorded with the W3C PROV-DM core only: the entity pinned to a revision or content hash, the activity with its transform version…"
category: "Derivation & Provenance"
---

# Provenance record

> Generated from `pattern-library/registry.json` — do not edit by hand; change the registry and run `bun run patterns:build`.

**Kind:** pattern — build it in the target project

**Category:** Derivation & Provenance · **Tier:** deep · **Maturity (derived):** demonstrated · 0/4 invariants verified, 4 partial · **Risk:** low — mostly columns you already have; the failure mode is pointing provenance at mutable ids

Where a value came from is recorded with the W3C PROV-DM core only: the entity pinned to a revision or content hash, the activity with its transform version, and the agent (human, software or AI, on whose behalf) — with an explicit erasure decision per trail.

**When to use:** Use when a reader must tell who or what produced a value — AI-drafted vs human-edited fields, published revisions, derived corpora, privileged actions, built binaries.

**Capabilities:** attribution · ai vs human authorship · revision pinning · derivation trail · audit trail · erasure policy for agent references

[Explore its composition, dependencies, evidence and adoption plan](/ontology/provenance-record)

**Needs:** required relational-db · v10r's implementation uses vector-search

## Avoid when

- The data has one author and no derivation — a user's own settings row is its own provenance
- Provenance must be exchanged with outside parties — adopt PROV-O or OpenLineage there instead of this application-level subset

## Alternatives

- **OpenLineage run/job/dataset events** — prefer when a lineage backend consumes pipeline-level events across many jobs

## Docs

- [docs/blueprint/integrity/derivation.md#provenance-record](/docs/blueprint/integrity/derivation) — The PROV mapping and the seven v10r instances ([GitHub](https://github.com/ApeDevil/v10r/blob/main/docs/blueprint/integrity/derivation.md) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/docs/blueprint/integrity/derivation.md))

## Code

- `src/lib/server/db/schema/blog/revision.ts` — Immutable revisions; erasure clears the author, the foreign key itself refuses ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/db/schema/blog/revision.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/db/schema/blog/revision.ts))
- `src/lib/schemas/image-metadata.ts` — fieldProvenance: empty / ai-draft / human per field ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/schemas/image-metadata.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/schemas/image-metadata.ts))
- `src/lib/server/db/schema/desk/revision.ts` — Pre-images with source ai | user; cascade on erasure ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/db/schema/desk/revision.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/db/schema/desk/revision.ts))
- `src/lib/types/turn-trace.ts` — What a turn had, used and cited ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/types/turn-trace.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/types/turn-trace.ts))
- `src/lib/server/db/schema/admin/audit-log.ts` — Insert-only; no FK on actor so the trail survives the account ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/db/schema/admin/audit-log.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/db/schema/admin/audit-log.ts))
- `src/lib/server/imagemeta/field-provenance.ts` — Attribution derived from the stored proposals, not from the form ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/imagemeta/field-provenance.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/imagemeta/field-provenance.ts))
- `src/lib/server/db/supplements.sql` — Refuses updates; deletion stays allowed for retention ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/db/supplements.sql) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/db/supplements.sql))

## Evidence

_What each check covers and its current result (generated ledger; proven = every declared invariant is verified by applicable, current evidence; not mathematical proof and not a claim of universal correctness)._

- unit-test `src/lib/schemas/image-metadata.test.ts` — supports claims only (passed, current; covers no invariant) · claims: imageMetadataSaveSchema requires a title and alt text, rejects unknown categories, over 25 keywords and out-of-range GPS, and defaults caption and includeLocation; imageAnalysisSchema accepts null AI fields but requires a confidence bucket per field; analysisIsEmpty and emptyImageMetadata behave as named. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/schemas/image-metadata.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/schemas/image-metadata.test.ts))
- unit-test `src/lib/server/ai/trace/recorder.test.ts` — partially verifies (passed, current) · covers revision-or-hash (partly), evidence-append-only (partly) · claims: The recorder snapshot carries every trace key while withholding block text, tool I/O and tool definitions; model calls join request and response per attempt; tool executions merge by call id with caps and compaction; citations mark grounded items; history outlines never quote text. persist writes the trace once with a profileVersion hashed from stable blocks only, and a write failure is logged without rejecting. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/ai/trace/recorder.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/ai/trace/recorder.test.ts))
- db-test `src/lib/server/admin/audit-csv.pglite.test.ts` (1 selected test group) — supports claims only (passed, current; covers no invariant) · claims: streamAuditLogCsv prefixes formula-leading values (=, @) with a quote so no CSV field starts with =, + or @. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/admin/audit-csv.pglite.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/admin/audit-csv.pglite.test.ts))
- db-test `src/lib/server/imagemeta/save-metadata.pglite.test.ts` (2 selected test groups) — partially verifies (passed, current) · covers ai-human-distinguished (partly) · claims: The browser cannot present unedited model text as human ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/imagemeta/save-metadata.pglite.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/imagemeta/save-metadata.pglite.test.ts))
- unit-test `src/lib/server/db/soft-references.gate.test.ts` (1 selected test group) — partially verifies (passed, current) · covers erasure-decision-stated (partly) ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/db/soft-references.gate.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/db/soft-references.gate.test.ts))

## Invariants

- `revision-or-hash` [partially verified] Provenance points at a revision or content hash, never only at a mutable id.
- `ai-human-distinguished` [partially verified] AI and human authorship are distinguished at the field or row where they differ.
- `erasure-decision-stated` [partially verified] Each trail states its erasure decision in the schema — cascade, set null, or retained without a foreign key.
- `evidence-append-only` [partially verified] The records a claim rests on (revisions, AI proposals, turn traces, audit rows) are append-only; a current-state attribution on a row may be replaced and is checked against them.

## Emulation notes

- Start with the three PROV relations (generated by, derived from, attributed to) as columns on the rows you already have; a separate provenance graph store is rarely worth it in an application.
- Make the erasure decision per trail and write it into the foreign key: an audit trail and a draft history have different legal bases, and one blanket rule is wrong for one of them.
- Equality with a stored AI proposal catches only untouched text: after one edited character the author's claim stands. Where readers must be told that AI was involved, add a third state (AI origin, edited by a person) and derive it from the revision's ancestry.
- An erasable author on an append-only row needs one named exception: here the foreign key is RESTRICT and erasure clears the column itself and marks the attribution erased, so a path that forgets it fails.

## Relationships

**Composes (constituents of its solution)**

- [Derivation key](/docs/pattern-library/derivation-key) — required: The recorded activity names its transform and inputs through the derivation key.

**Assumes (platform conventions in scope)**

- [Multi-client core](/docs/pattern-library/multi-client-core) — Server-side records put their logic in a framework-free domain module behind thin adapters (UI, AI tools, REST, jobs); they assume this layering instead of rebuilding it.

**Part of**

- [Asset production pipeline](/docs/pattern-library/asset-production-pipeline) (required)


---

_Machine-readable record: `provenance-record` in `pattern-library/registry.json`._
