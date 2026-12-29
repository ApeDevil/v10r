# Versioned document session

> Generated from `pattern-library/registry.json` by `scripts/agent-skills/build.ts` — do not edit; change the registry and run `bun run skills:build`.

**Kind:** pattern — build it in the target project

**Category:** Durable Execution · **Tier:** deep · **Maturity (derived):** demonstrated · 0/4 invariants verified, 4 partial · **Risk:** low — the failure mode is a silent overwrite, which the version check turns into a visible conflict

A browser-edited document stays server-authoritative: debounced serialised saves carrying their base version, compare-and-swap rejection as an explicit conflict state, per-writer local drafts no other tab can erase, and reloads that fetch before they replace.

**When to use:** Use for documents a user edits over time while the server, another tab or an AI write can change them — sheets, notes, settings pages with autosave.

**Capabilities:** autosave · compare-and-swap · conflict state · offline draft · multi-tab safety · stale read guard

[Explore its composition, dependencies, evidence and adoption plan](https://www.v10r.dev/ontology/versioned-document-session)

**Needs:** required relational-db

## Avoid when

- The input is append-only (a message, a form submission) — one request with an idempotency key suffices
- Two people must type into the same paragraph at once — that is the CRDT case

## Alternatives

- **A CRDT (Yjs, Automerge) or sync engine** — prefer when concurrent rich-text co-editing is the product, and per-document authorisation can be scoped
- **Pessimistic save (button, no autosave)** — prefer when edits are rare and a lost tab costs nothing
- **Keep only the changed parts, each with the value it was based on** — prefer when the document consists of independent named parts and people edit different ones at the same time

## Docs

- `docs/blueprint/integrity/execution.md#versioned-document-session` — The state machine, and why not a CRDT ([GitHub](https://github.com/ApeDevil/v10r/blob/main/docs/blueprint/integrity/execution.md) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/docs/blueprint/integrity/execution.md))

## Code

- `src/lib/state/document-autosave.ts` — Framework-free save queue owned by the document, generic over its content ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/state/document-autosave.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/state/document-autosave.ts))
- `src/lib/state/document-drafts.ts` — One localStorage slot per writer; siblings offered, never applied ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/state/document-drafts.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/state/document-drafts.ts))
- `src/lib/components/desk/panels/spreadsheet/spreadsheet-session.svelte.ts` — PUT with expectedVersion ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/components/desk/panels/spreadsheet/spreadsheet-session.svelte.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/components/desk/panels/spreadsheet/spreadsheet-session.svelte.ts))
- `src/routes/api/desk/files/[id]/+server.ts` — 409 version_conflict on a stale base ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/routes/api/desk/files/[id]/+server.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/routes/api/desk/files/[id]/+server.ts))
- `src/lib/server/db/desk/mutations.ts` — The compare-and-swap itself: UPDATE … WHERE version = expected ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/db/desk/mutations.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/db/desk/mutations.ts))
- `pattern-library/bench/state-architectures/README.md` — Whole document, one value or only the changes: losses, conflicts, time and code compared ([GitHub](https://github.com/ApeDevil/v10r/blob/main/pattern-library/bench/state-architectures/README.md) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/pattern-library/bench/state-architectures/README.md))
- `pattern-library/bench/state-architectures/keyed-changes.ts` — The alternative that keeps only changed parts ([GitHub](https://github.com/ApeDevil/v10r/blob/main/pattern-library/bench/state-architectures/keyed-changes.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/pattern-library/bench/state-architectures/keyed-changes.ts))
- `src/lib/state/field-merge.ts` — mergeFields: joins two versions of a document with named fields. No product screen uses it yet ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/state/field-merge.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/state/field-merge.ts))

## Evidence

_What each check covers and its current result (generated ledger)._

- unit-test `src/lib/state/document-autosave.test.ts` — partially verifies (passed, current) · covers base-version-cas (partly), one-unsaved-place (partly), conflict-user-resolved (partly), session-outlives-component (partly) · claims: Rapid edits are backed up immediately and debounced into one save of the latest snapshot, and saves are serialised so the second carries the first's returned version. A failed initial load leaves the document uneditable and never saves an empty replacement; out-of-order reads and reads racing a local edit are ignored. A failed draft backup sets backupFailed without blocking editing or the server save, and staged uncommitted input stays unsaved after an earlier save succeeds. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/state/document-autosave.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/state/document-autosave.test.ts))
- unit-test `src/routes/api/desk/files/[id]/server.test.ts` — partially verifies (passed, current) · covers base-version-cas (partly), conflict-user-resolved (partly) · claims: PUT refuses mixed metadata operations and records mixed with other changes with 400 before calling any mutation. The spreadsheet PUT accepts the persisted cell shape, rejects unaddressable keys or a formula without a value, and returns the new version in the data envelope. An invalid record document maps to 422 with per-path field errors, and an oversized body is refused with 413 before parsing. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/routes/api/desk/files/[id]/server.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/routes/api/desk/files/[id]/server.test.ts))
- unit-test `src/lib/state/document-drafts.test.ts` — partially verifies (passed, current) · covers one-unsaved-place (partly) · claims: Sign-out erasure removes exactly one user’s slots, also for identifiers containing the separator. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/state/document-drafts.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/state/document-drafts.test.ts))
- db-test `src/lib/server/db/desk/mutations.pglite.test.ts` (2 selected test groups) — partially verifies (passed, current) · covers base-version-cas (partly) ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/db/desk/mutations.pglite.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/db/desk/mutations.pglite.test.ts))
- unit-test `src/lib/state/concurrent-writers.test.ts` (1 selected test group) — partially verifies (passed, current) · covers base-version-cas (partly), conflict-user-resolved (partly) ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/state/concurrent-writers.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/state/concurrent-writers.test.ts))
- unit-test `src/lib/state/interrupted-work.test.ts` (1 selected test group) — partially verifies (passed, current) · covers one-unsaved-place (partly) ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/state/interrupted-work.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/state/interrupted-work.test.ts))
- db-test `src/routes/api/desk/files/[id]/two-editors.pglite.test.ts` (1 selected test group) — partially verifies (passed, current) · covers base-version-cas (partly) ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/routes/api/desk/files/[id]/two-editors.pglite.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/routes/api/desk/files/[id]/two-editors.pglite.test.ts))
- unit-test `src/lib/state/field-merge.test.ts` — partially verifies (passed, current) · covers conflict-user-resolved (partly) · claims: Edits of different fields both survive a retried save, a field both changed waits for a choice, and a third write to it asks again. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/state/field-merge.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/state/field-merge.test.ts))
- db-test `src/lib/server/test/planted-faults.pglite.test.ts` (1 selected test group) — supports claims only (passed, current; covers no invariant) · claims: Seven faulty merges are noticed, two correct ones raise no alarm. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/test/planted-faults.pglite.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/test/planted-faults.pglite.test.ts))
- browser-test `tests/browser/recovery-scenario.spec.ts` — partially verifies (passed, current) · covers conflict-user-resolved (partly), one-unsaved-place (partly) ([GitHub](https://github.com/ApeDevil/v10r/blob/main/tests/browser/recovery-scenario.spec.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/tests/browser/recovery-scenario.spec.ts))

## Invariants

- `base-version-cas` [partially verified] Every save carries its base version, and the server rejects a stale one.
- `one-unsaved-place` [partially verified] Unsaved work lives in exactly one place per writer and survives until a save of it succeeds or the user discards it.
- `conflict-user-resolved` [partially verified] A conflict is a state the user resolves — never last-write-wins.
- `session-outlives-component` [partially verified] The session lives as long as the document, not a component; closing a panel flushes, never drops.

## Emulation notes

- Keep the queue framework-free and test it with fake timers; the UI only subscribes, so a remounting component cannot cancel a save.
- Name draft slots by user, document and writer: one shared slot per document lets tab B silently erase tab A's only copy.
- Make reload fetch-then-replace: a reload that clears first turns an offline moment into data loss.
- A conflict screen shows both texts and offers mine, theirs or a merge; save the choice on the version that was shown, so a third write is a new conflict. A stale recovered draft has no base: a merge cannot run, keeping mine can.
- Compare unsaved content with null, never by truthiness: an emptied note is a change to save.
- document-autosave.ts and document-drafts.ts are enough to start from. After a lost answer a stale version may be your own save: keep every text sent without an answer, and compare the stored content with them, ignoring key order, before you report a conflict.
- With named fields never send the whole stale object again on the new version: the server accepts it and the other edit is gone. Merge field by field and tie each choice to both values shown. Fields valid only together are one field.
- A refused save is not proof of another writer: the browser may have sent your own save twice.

## Relationships

**Applies (principles to review the work against)**

- [Design philosophy & three-tier theming](https://github.com/ApeDevil/v10r/blob/main/docs/pattern-library/design-philosophy.md) — Visual design decisions and new tokens in these records follow its content-first, accessibility-driven principles and the three-tier token layering.

**Assumes (platform conventions in scope)**

- [Multi-client core](https://github.com/ApeDevil/v10r/blob/main/docs/pattern-library/multi-client-core.md) — Server-side records put their logic in a framework-free domain module behind thin adapters (UI, AI tools, REST, jobs).
- [Component-first UI system](https://github.com/ApeDevil/v10r/blob/main/docs/pattern-library/component-system.md) — UI records are built from the layered component system (component-first).

**Part of**

- [Dynamic attributes](https://github.com/ApeDevil/v10r/blob/main/docs/pattern-library/dynamic-attributes.md) (required)

**Referenced by**

- [Portable workspace](https://github.com/ApeDevil/v10r/blob/main/docs/pattern-library/portable-workspace.md)


---

_Machine-readable record: `versioned-document-session` in `pattern-library/registry.json`._
