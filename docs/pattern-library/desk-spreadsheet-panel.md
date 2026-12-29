---
title: "Spreadsheet panel"
description: "A small spreadsheet with formulas inside the workspace."
category: "Desk Workspace"
---

# Spreadsheet panel

> Generated from `pattern-library/registry.json` — change it there and run `bun run patterns:build`.

_Index card — the docs below are the canonical explanation._

**Kind:** pattern — build it in the target project

**Category:** Desk Workspace · **Tier:** light · **Maturity (derived):** demonstrated (health: 1 unverified-showcase) · **Risk:** medium — persists spreadsheet data via desk file registry

A spreadsheet file type managed through the desk's unified file registry, editable in a dual-mode (grid/panel) UI, with one formula evaluator shared by the grid and the AI write path so a stored sheet never disagrees with itself.

**When to use:** Use when a desk-based workspace needs to support tabular/spreadsheet data alongside markdown documents.

**Capabilities:** spreadsheet grid · dual-mode panel

[Explore its composition, dependencies, evidence and adoption plan](/ontology/desk-spreadsheet-panel)

**Needs:** conditional relational-db (when layouts follow a signed-in user across devices; in one browser local storage holds them; via desk-workspace)

## Avoid when

- Formulas beyond arithmetic, comparisons and SUM, AVERAGE, MIN, MAX, COUNT, COUNTIF, SUMIF, IF, ROUND, ABS and TODAY, or sheets past 26 columns and 1000 rows: use a spreadsheet engine

## Alternatives

- **A spreadsheet engine such as HyperFormula** — prefer when users need many functions, several sheets or large ones

## Docs

- `docs/blueprint/desk/spreadsheet.md` ([GitHub](https://github.com/ApeDevil/v10r/blob/main/docs/blueprint/desk/spreadsheet.md) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/docs/blueprint/desk/spreadsheet.md))

## Code

- `src/lib/components/desk/panels/spreadsheet/` ([GitHub](https://github.com/ApeDevil/v10r/tree/main/src/lib/components/desk/panels/spreadsheet) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/tree/main/src/lib/components/desk/panels/spreadsheet))
- `src/lib/desk/formula.ts` — Expression evaluator + grid resolver (dependency order, per-pass memoization, cycle detection) — below the component layer because the sheet has two writers ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/desk/formula.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/desk/formula.ts))
- `src/lib/desk/cell-notation.ts` — The person's way of writing numbers, days and formulas, read into the one stored form at the edge of the grid ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/desk/cell-notation.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/desk/cell-notation.ts))
- `src/lib/desk/spreadsheet-cells.ts` — The persisted cell contract and recalculateCells(): every stored value re-derived at the write door, whoever wrote it ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/desk/spreadsheet-cells.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/desk/spreadsheet-cells.ts))

## Evidence

_What each check covers and its current result (generated ledger)._

- unit-test `src/lib/desk/spreadsheet-cells.test.ts` — supports claims only (passed, current; covers no invariant) · claims: recalculateCells re-derives stale formula results, marks a formula written as a bare value, resolves in dependency order, stores #CIRC! for cycles, is idempotent, canonicalises labels, drops empty cells and keeps format type. recalculateCells throws a RangeError for a label the grid cannot address (AA1, total); rawText/persistedCell round-trip formulas and literals. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/desk/spreadsheet-cells.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/desk/spreadsheet-cells.test.ts))
- db-test `src/lib/server/ai/tools/desk-execute.pglite.test.ts` (4 selected test groups) — supports claims only (passed, current; covers no invariant) · claims: Against PGlite, desk_update_cells on an input of a stored formula stores the recomputed total as read back by desk_read_file, and desk_create_spreadsheet stores an AI-written formula with its result. An unaddressable cell (AA1) and a write reviewed against a since-edited sheet are refused (failed / conflict) and leave the stored cells unchanged. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/ai/tools/desk-execute.pglite.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/ai/tools/desk-execute.pglite.test.ts))
- unit-test `src/lib/desk/formula.test.ts` — supports claims only (passed, current; covers no invariant) · claims: The evaluator resolves in dependency order, reports cycles, and answers with an error, not a partial result, for an unclosed call, a range past Z1000 or text in arithmetic; a sum says how many filled cells it left out. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/desk/formula.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/desk/formula.test.ts))
- unit-test `src/lib/components/desk/panels/spreadsheet/spreadsheet.state.svelte.test.ts` — supports claims only (passed, current; covers no invariant) · claims: An unchanged cell writes nothing; every stored row is shown; edits propagate through reverse-ordered chains and cycles; one undo removes a pasted table; inserted and deleted lines keep formulas on their cells. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/components/desk/panels/spreadsheet/spreadsheet.state.svelte.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/components/desk/panels/spreadsheet/spreadsheet.state.svelte.test.ts))

## Proof

- [`/showcases/desk`](/showcases/desk)

## Relationships

**Builds on (must be available; the target’s own equivalent satisfies it)**

- [Desk workspace](/docs/pattern-library/desk-workspace) — A panel type registered in the workspace’s panel-type registry.

**Applies (principles to review the work against)**

- [Design philosophy & three-tier theming](/docs/pattern-library/design-philosophy) — Visual design decisions and new tokens in these records follow its content-first, accessibility-driven principles and the three-tier token layering.

**Assumes (platform conventions in scope)**

- [Component-first UI system](/docs/pattern-library/component-system) — UI records are built from the layered component system (component-first).


---

_Machine-readable record: `desk-spreadsheet-panel` in `pattern-library/registry.json`._
