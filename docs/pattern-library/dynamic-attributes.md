---
title: "Dynamic attributes"
description: "A record that starts almost empty and grows labelled, typed attributes its user names, with the definitions stored inline beside the values: stable attribute…"
category: "Forms & Validation"
---

# Dynamic attributes

> Generated from `pattern-library/registry.json` — do not edit by hand; change the registry and run `bun run patterns:build`.

**Kind:** pattern — build it in the target project

**Category:** Forms & Validation · **Tier:** deep · **Maturity (derived):** demonstrated (health: 1 unverified-showcase) · 0/5 invariants verified, 5 partial · **Risk:** medium — user-authored data reaches the database; the codec's bounds and refusals are the security boundary and must run on the server

A record that starts almost empty and grows labelled, typed attributes its user names, with the definitions stored inline beside the values: stable attribute ids make renames free, lossy type changes keep the old value, removals are restorable, unknown kinds survive opaquely, and a fail-closed codec plus a version check guard every save, with conflicts merged by attribute id. Records can bind to a shared attribute dictionary (stable definition ids, labels per locale, append-only revisions) and be projected per consumer — renamed, nested, unit-converted — with each consumer pinned to a revision and an impact check before it moves.

**When to use:** Use when the facts on a record differ from one record to the next and belong to the person writing them — an asset panel, a character sheet, a sample log — and the record loads and saves as one unit.

**Capabilities:** user-defined fields · typed values · schema evolution · safe type conversion · undo · autosave · three-way merge · conflict detection · untrusted json parsing · shared attribute definitions · versioned labels · multi-consumer projection · value history

[Explore its composition, dependencies, evidence and adoption plan](/ontology/dynamic-attributes)

**Needs:** required relational-db (via versioned-document-session)

## Avoid when

- Every record has the same fields — a Valibot schema and a fixed form are simpler and queryable
- An attribute must be a foreign key, unique across records or indexed for search — promote it to a real column
- Two people type into the same value at once — that is the CRDT case
- The attributes carry behaviour (formulas, conditions, validation scripts) — that is a rule engine, and this pattern refuses code as data
- Administrators define fields shared by all records and people filter by them — keep a definitions table and one jsonb object keyed by field id with a GIN index; the shared dictionary here lives in browser storage in the showcase only

## Alternatives

- **Real columns via runtime DDL (Baserow, Directus)** — prefer when many records share one user-defined schema and must be filtered and sorted across records
- **Entity-attribute-value rows** — prefer when individual attribute values need foreign keys or per-value audit rows
- **A JSON Schema form renderer (@sjsf/form)** — prefer when the schema is fixed or comes from outside, and the user fills it in rather than defines it

## Docs

- [docs/blueprint/dynamic-attributes/pattern.md](/docs/blueprint/dynamic-attributes/pattern) — Model, contracts, extension interfaces, security invariants, performance, limitations ([GitHub](https://github.com/ApeDevil/v10r/blob/main/docs/blueprint/dynamic-attributes/pattern.md) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/docs/blueprint/dynamic-attributes/pattern.md))
- [docs/blueprint/dynamic-attributes/research.md](/docs/blueprint/dynamic-attributes/research) — Prior art and why no form or schema library is adopted ([GitHub](https://github.com/ApeDevil/v10r/blob/main/docs/blueprint/dynamic-attributes/research.md) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/docs/blueprint/dynamic-attributes/research.md))

## Code

- `src/lib/dynamic-attributes/` — Framework-free core: record, kinds, codec, operations, merge, diagnostics, stores ([GitHub](https://github.com/ApeDevil/v10r/tree/main/src/lib/dynamic-attributes) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/tree/main/src/lib/dynamic-attributes))
- `src/lib/dynamic-attributes/codec.ts` — Fail-closed parse: bounded copy, reserved keys, strict frames, upcasters, size ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/dynamic-attributes/codec.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/dynamic-attributes/codec.ts))
- `src/lib/dynamic-attributes/kinds.ts` — The AttributeKind contract and the core kinds; conversion through text ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/dynamic-attributes/kinds.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/dynamic-attributes/kinds.ts))
- `src/lib/dynamic-attributes/merge.ts` — Three-way merge by attribute id; label and value merge separately ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/dynamic-attributes/merge.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/dynamic-attributes/merge.ts))
- `src/lib/dynamic-attributes/dictionary.ts` — Attribute dictionary: definitions with stable ids, append-only revisions, bindings and sync ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/dynamic-attributes/dictionary.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/dynamic-attributes/dictionary.ts))
- `src/lib/dynamic-attributes/projection.ts` — Consumer projections pinned to a dictionary revision; typed steps, render hints, impact check ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/dynamic-attributes/projection.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/dynamic-attributes/projection.ts))
- `src/lib/components/composites/attributes/` — Svelte 5 editor, per-kind controls, record session, save status ([GitHub](https://github.com/ApeDevil/v10r/tree/main/src/lib/components/composites/attributes) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/tree/main/src/lib/components/composites/attributes))
- `src/lib/state/document-autosave.ts` — Generic save queue with conflict state and rebase ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/state/document-autosave.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/state/document-autosave.ts))
- `src/lib/server/db/desk/mutations.ts` — updateRecordByFileId: parse before lock, version check, pre-image revision ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/db/desk/mutations.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/db/desk/mutations.ts))
- `src/lib/components/desk/panels/record/RecordPanel.svelte` — Desk adapter: menus, AI context, bus refresh, flush on leave ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/components/desk/panels/record/RecordPanel.svelte) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/components/desk/panels/record/RecordPanel.svelte))

## Evidence

_What each check covers and its current result (generated ledger; proven = every declared invariant is verified by applicable, current evidence; not mathematical proof and not a claim of universal correctness)._

- unit-test `src/lib/dynamic-attributes/codec.test.ts` — partially verifies (passed, current) · covers nothing-lost-silently (partly), no-code-in-data (partly), one-codec-guards-writes (partly) · claims: The codec serialises to canonical key-ordered bytes and round-trips them, accepts an empty record, and returns a record sharing no objects with its input. The codec refuses prototype-pollution keys, malformed and hostile payloads (with a problem code, never by throwing), payloads over the attribute-count and byte bounds, and a regex pattern in config; applications can register kinds and a duplicate id is refused. Older formats are upgraded through ordered upcasters; a newer format is refused with newer_format. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/dynamic-attributes/codec.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/dynamic-attributes/codec.test.ts))
- unit-test `src/lib/dynamic-attributes/operations.test.ts` — partially verifies (passed, current) · covers id-not-label (partly), nothing-lost-silently (partly) · claims: Engine operations never mutate input, keep duplicate and arbitrary Unicode labels (flagged softly), refuse wrongly typed values and unknown attributes, reorder, remove and restore to the original index, and forget only the oldest removal past the bound. Kind changes convert exactly when the value reads the same, keep the original value as previous through lossy (including reformatting) changes until restored or discarded, and turn lines into list items and select options. Attribute, label, value and size bounds are enforced; an unknown kind like script is refused on add. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/dynamic-attributes/operations.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/dynamic-attributes/operations.test.ts))
- unit-test `src/lib/dynamic-attributes/merge.test.ts` — partially verifies (passed, current) · covers id-not-label (partly), nothing-lost-silently (partly) · claims: Three-way merge combines edits by attribute id and part without conflict, reports a value clash keeping the local edit, keeps an attribute removed on one side and edited on the other, applies untouched removals as restorable, keeps both sides' additions and the reorder, and is the identity when one side is unchanged. When both sides bound the same dictionary definition, the merge stays storable: the stored binding wins, the other attribute turns local with its value, and a clash is reported. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/dynamic-attributes/merge.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/dynamic-attributes/merge.test.ts))
- unit-test `src/lib/dynamic-attributes/dictionary.test.ts` — partially verifies (passed, current) · covers nothing-lost-silently (partly) · claims: reviseDictionary writes one new revision per change sharing unchanged definitions, refuses no-ops, retired definitions, clearing the source label and units on non-numbers, and diffs revisions by definition. parseAttributeDictionary round-trips canonical text and refuses dropped definitions, revision gaps, unknown kinds and __proto__ keys. Bound attributes refuse relabel and double binding, convert values on a unit change, keep a lossy value as previous on a kind change, unbind, and promote a local attribute into a new definition. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/dynamic-attributes/dictionary.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/dynamic-attributes/dictionary.test.ts))
- unit-test `src/lib/dynamic-attributes/projection.test.ts` — partially verifies (passed, current) · covers no-code-in-data (partly) · claims: projectRecord renames, maps options, joins lists, nests by path, converts cm to mm for a consumer pinned later, leaves local attributes out, and reports missing values and skipped steps as findings. checkProjectionImpact lists unit, label, option and unmapped-option changes with severities and is empty after repinning; parseAttributeProjection refuses colliding paths, unknown steps and smuggled keys. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/dynamic-attributes/projection.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/dynamic-attributes/projection.test.ts))
- unit-test `src/lib/dynamic-attributes/stores.test.ts` — partially verifies (passed, current) · covers one-codec-guards-writes (partly), versioned-stale-save (partly) · claims: The key-value record store starts empty at version 0, saves and reloads the same record at version 1, returns conflict for a stale save and keeps the earlier record, refuses to load or save over a corrupted or newer-format stored value leaving it byte-identical, and rejects a record the codec refuses. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/dynamic-attributes/stores.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/dynamic-attributes/stores.test.ts))
- unit-test `src/lib/components/composites/attributes/attribute-editor.state.svelte.test.ts` — supports claims only (passed, current; covers no invariant) · claims: The attribute editor reports every accepted change via onChange, keeps untouched rows by identity, groups typing into one undo step, fully undoes a removal and a kind change, shows a refusal without changing the record, and keeps two editors on one page independent. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/components/composites/attributes/attribute-editor.state.svelte.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/components/composites/attributes/attribute-editor.state.svelte.test.ts))
- db-test `src/lib/server/db/desk/record-mutations.pglite.test.ts` — partially verifies (passed, current) · covers versioned-stale-save (partly), one-codec-guards-writes (partly), nothing-lost-silently (partly) · claims: Against PGlite, a record file starts empty at version 0 and restores saved content byte-for-byte through JSONB (unicode and an unknown kind included). Every overwrite and delete keeps a pre-image revision, a deleted record restores, and another user can neither read nor write the record. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/db/desk/record-mutations.pglite.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/db/desk/record-mutations.pglite.test.ts))
- unit-test `src/routes/api/desk/files/[id]/server.test.ts` (1 selected test group) — partially verifies (passed, current) · covers versioned-stale-save (partly) · claims: PUT /api/desk/files/[id] (mocked mutations) returns 400 without a version or for mixed operations, 409 with version_conflict for stale versions, 422 invalid_record with problem paths, 413 for an oversized body before parsing, and returns the new version after a save. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/routes/api/desk/files/[id]/server.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/routes/api/desk/files/[id]/server.test.ts))
- unit-test `src/lib/dynamic-attributes/input-boundary.test.ts` (1 selected test group) — partially verifies (passed, current) · covers one-codec-guards-writes (partly) ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/dynamic-attributes/input-boundary.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/dynamic-attributes/input-boundary.test.ts))
- db-test `src/routes/api/desk/files/[id]/record-storage.pglite.test.ts` (1 selected test group) — partially verifies (passed, current) · covers one-codec-guards-writes (partly) ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/routes/api/desk/files/[id]/record-storage.pglite.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/routes/api/desk/files/[id]/record-storage.pglite.test.ts))

## Proof

- [`/showcases/dynamic-attributes`](/showcases/dynamic-attributes)

## Invariants

- `id-not-label` [partially verified] An attribute's identity is its id, never its label; a rename never moves or loses a value.
- `nothing-lost-silently` [partially verified] Nothing is lost silently: a lossy type change keeps the previous value, a removal is restorable, an unknown kind is kept opaque, a newer format is refused.
- `no-code-in-data` [partially verified] No code in data: a kind id selects a control from a map the application built; nothing stored is evaluated, imported or used as a regex.
- `one-codec-guards-writes` [partially verified] The same codec parses on the client and before every server write; a record it refuses is never stored and a stored record it cannot parse is never overwritten.
- `versioned-stale-save` [partially verified] Every save names the version it was based on, and a stale save changes nothing.

## Emulation notes

- Store attributes as an array: jsonb drops object-key order and keeps only the last duplicate key, so neither may carry meaning.
- Copy untrusted JSON into fresh plain objects and refuse __proto__, constructor and prototype as keys before any spread or merge; check the byte length before JSON.parse.
- Convert between kinds through each kind's text form and call a conversion exact only when it reads back as the same text — that one rule decides when to keep the old value.
- Give select options their own ids; the stored value is the id, so renaming an option orphans nothing.
- Keep unchanged attributes' object identity in every operation and hold the record as $state.raw: a keystroke re-renders one row, not two hundred.

## Relationships

**Composes (constituents of its solution)**

- [Versioned document session](/docs/pattern-library/versioned-document-session) — required: Every save is guarded by a version check and conflicts merge by attribute id.

**Applies (principles to review the work against)**

- [Design philosophy & three-tier theming](/docs/pattern-library/design-philosophy) — Visual design decisions and new tokens in these records follow its content-first, accessibility-driven principles and the three-tier token layering.

**Assumes (platform conventions in scope)**

- [Multi-client core](/docs/pattern-library/multi-client-core) — Server-side records put their logic in a framework-free domain module behind thin adapters (UI, AI tools, REST, jobs); they assume this layering instead of rebuilding it.
- [Component-first UI system](/docs/pattern-library/component-system) — UI records are built from the layered component system (component-first); they assume it rather than build it.


---

_Machine-readable record: `dynamic-attributes` in `pattern-library/registry.json`._
