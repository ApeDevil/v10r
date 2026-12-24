---
title: "PIM sheet transform with AI agents"
description: "Supplier Excel/CSV product exports become a target's import sheet without the model touching a row: the agent reads a bounded column profile and proposes a…"
category: "Office Workflows"
---

# PIM sheet transform with AI agents

> Generated from `pattern-library/registry.json` — do not edit by hand; change the registry and run `bun run patterns:build`.

**Kind:** workflow — perform it as a procedure against an existing project; nothing builds on it

**Category:** Office Workflows · **Tier:** deep · **Maturity (derived):** demonstrated · 0/6 invariants verified, 6 partial · **Risk:** low — the engine is pure and every run is reproducible from input + recipe; the residual risk is a recipe that runs cleanly but maps a value wrongly (e.g. a colour), which the change log and a person's review are there to catch

Supplier Excel/CSV product exports become a target's import sheet without the model touching a row: the agent reads a bounded column profile and proposes a typed transform recipe, a column walk refuses imagined columns, code runs the recipe over every row (unreadable values left unchanged and listed by source line), and a target-schema check over the full output is the definition of done — in a bounded propose → run → check → revise loop, in-app, or from a terminal agent with the `pim` program over plain job folders (no git, no repo; one dated output folder per run).

**When to use:** Use when product data (supplier exports, ERP dumps, marketplace templates) arrives as spreadsheets that must be analysed and transformed into a fixed import format, the same kind of file recurs, or the sheet is too large to check by eye.

**Capabilities:** pim · product data · excel transformation · data cleansing · agent workflow · target schema validation

[Explore its composition, dependencies, evidence and adoption plan](/ontology/pim-sheet-transform)

**Needs:** required llm-provider

## Avoid when

- A one-off cleanup of a few hundred rows nobody will send again — editing it in Excel is faster than writing a target schema
- The transformation needs judgement per row (rewriting marketing copy, translating descriptions) — a recipe of typed ops cannot express it; that is a per-row generation job with its own review
- The data already lives in a PIM with its own import mapping and validation — configure that instead of running a second engine beside it

## Alternatives

- **Ask the model to rewrite the sheet (code interpreter, spreadsheet copilots)** — prefer when the sheet is small, the result is looked at once, and nobody needs to reproduce or audit it
- **A PIM's or ETL tool's import mapping (Akeneo, Pimcore, Talend, Power Query)** — prefer when the organisation already runs one and the mapping is maintained by people who own it
- **Hand-written transformation script per supplier** — prefer when the logic needs real code (lookups against an ERP, conditional derivations) beyond the op vocabulary

## Docs

- [docs/blueprint/pim/sheet-workflow.md#agent-proposed-transform-recipe](/docs/blueprint/pim/sheet-workflow) — The split, the column walk, why ops never guess, text all the way through, the two lanes ([GitHub](https://github.com/ApeDevil/v10r/blob/main/docs/blueprint/pim/sheet-workflow.md) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/docs/blueprint/pim/sheet-workflow.md))
- [docs/blueprint/pim/tutorial.md](/docs/blueprint/pim/tutorial) — Step by step: a German supplier export onto a shop import with a terminal agent ([GitHub](https://github.com/ApeDevil/v10r/blob/main/docs/blueprint/pim/tutorial.md) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/docs/blueprint/pim/tutorial.md))

## Code

- `src/lib/server/pim/transform-recipe.ts` — The op vocabulary (valibot), checkRecipe's column walk, applyRecipe with per-op reports and the cell change log ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/pim/transform-recipe.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/pim/transform-recipe.ts))
- `src/lib/server/pim/recipe-proposal.ts` — proposeRecipe: the bounded agent loop, prompt blocks escaped as data, graded by code each round ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/pim/recipe-proposal.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/pim/recipe-proposal.ts))
- `src/lib/server/pim/sheet-profile.ts` — The profile: bounded by columns, not rows ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/pim/sheet-profile.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/pim/sheet-profile.ts))
- `src/lib/server/pim/target-schema.ts` — TargetSchema and checkSheet: every row, every rule, source line per issue ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/pim/target-schema.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/pim/target-schema.ts))
- `src/lib/server/pim/sheet-workbook.ts` — Text-only .xlsx read/write: stored digits, never a float; Java's 4.0E12 and 1001.0 read as plain digits ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/pim/sheet-workbook.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/pim/sheet-workbook.ts))
- `src/lib/server/pim/gtin.ts` — Check digit; lost leading zeros restored only when the check digit confirms them ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/pim/gtin.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/pim/gtin.ts))
- `src/lib/server/pim/run-workbook.ts` — The review workbook: products, issues, changes, recipe ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/pim/run-workbook.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/pim/run-workbook.ts))
- `scripts/pim/sheet.ts` — pim example | profile | check | run over a job folder; dated output folders carry the recipe and target they used ([GitHub](https://github.com/ApeDevil/v10r/blob/main/scripts/pim/sheet.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/scripts/pim/sheet.ts))
- `scripts/pim/build.ts` — bun run pim:build — one self-contained program per OS for machines with no Bun, git or repo ([GitHub](https://github.com/ApeDevil/v10r/blob/main/scripts/pim/build.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/scripts/pim/build.ts))
- `src/lib/server/pim/csv-table.ts` — decodeCsv: UTF-8, UTF-16 and Windows-1252; the locale's separator ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/pim/csv-table.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/pim/csv-table.ts))

## Evidence

_What each check covers and its current result (generated ledger; proven = every declared invariant is verified by applicable, current evidence; not mathematical proof and not a claim of universal correctness)._

- unit-test `src/lib/server/pim/recipe-proposal.test.ts` — partially verifies (passed, current) · covers model-writes-only-recipe (partly), missing-column-refused-whole (partly), schema-check-is-done (partly) · claims: Supplier text reaches the prompt HTML-escaped inside the data block, so a closing </sheet-profile> tag appears exactly once. Remaining failures are fed back grouped by column and rule with row counts, usage is summed across rounds, and a model call failure is returned as reason 'error' rather than thrown. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/pim/recipe-proposal.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/pim/recipe-proposal.test.ts))
- unit-test `src/lib/server/pim/transform-recipe.test.ts` — partially verifies (passed, current) · covers missing-column-refused-whole (partly), unreadable-left-reported (partly), model-writes-only-recipe (partly), values-stay-text (partly) · claims: The worked recipe yields the target columns in a stable order, removes the duplicate row and names line 9, logs every changed cell with line and op index, leaves its input untouched and is deterministic. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/pim/transform-recipe.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/pim/transform-recipe.test.ts))
- unit-test `src/lib/server/pim/target-schema.test.ts` — partially verifies (passed, current) · covers schema-check-is-done (partly) · claims: targetSchemaSchema refuses an enum without values, a measure without a unit, and a key that is not an attribute; checkSheet reports missing and extra columns. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/pim/target-schema.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/pim/target-schema.test.ts))
- unit-test `src/lib/server/pim/sheet-workbook.test.ts` — partially verifies (passed, current) · covers values-stay-text (partly) · claims: writeWorkbook writes several sheets and readWorkbookTable reads one by name. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/pim/sheet-workbook.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/pim/sheet-workbook.test.ts))
- unit-test `src/lib/server/pim/sheet-profile.test.ts` — supports claims only (passed, current; covers no invariant) · claims: profileSheet describes each column by fill, distinct values and shape, its serialised size grows less than 10% from 20 to 20,000 rows, and sample values are capped at PROFILE_VALUE_LENGTH. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/pim/sheet-profile.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/pim/sheet-profile.test.ts))
- unit-test `src/lib/server/pim/job-folder.test.ts` — partially verifies (passed, current) · covers runs-never-overwrite (partly), missing-column-refused-whole (partly) · claims: An --out file that exists is refused, the export itself included; a Windows-1252 export and a recipe with a byte order mark are read. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/pim/job-folder.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/pim/job-folder.test.ts))

## Invariants

- `model-writes-only-recipe` [partially verified] The model never writes a cell; its only output is a recipe, and a recipe only does what its typed ops do.
- `missing-column-refused-whole` [partially verified] A recipe that reads a column which does not exist when its op runs is refused whole, before any row is touched.
- `unreadable-left-reported` [partially verified] An op never guesses: a value it cannot read is left unchanged and reported with its source line.
- `schema-check-is-done` [partially verified] Done means the target-schema check over every row passes, not that the model says so.
- `values-stay-text` [partially verified] Every value stays text from file to file; nothing becomes a number unless an op says so.
- `runs-never-overwrite` [partially verified] A run never overwrites an earlier one; each output folder carries the recipe and target that produced it.

## Emulation notes

- Write the target schema first, from the destination's import documentation — it is the grader, so it must not come from the supplier file or the model.
- Give the agent a profile bounded by columns (counts, top values, shape, a few clipped rows), never the rows; the prompt then costs the same for 40 rows and 40,000.
- Keep the op vocabulary small and typed, and walk the column set through it before running; that one check catches the plan built on an imagined column.
- Read .xlsx numbers as their stored digits and write every cell as text, or GTINs and article numbers are corrupted on the next save.
- Hand over a workbook with the issues and the change log beside the output, and keep the recipe per supplier — next month's export is a re-run, not a new conversation.
- Assume office users have folders and Excel, not git: one job folder per supplier found by file name, a dated output folder per run as the history, and the tool shipped as a single compiled file.
- A run writes the review workbook even when rows fail, and says so: exit code 1, the failing cells on the issues sheet, and no .csv, which could not carry them. Import only after a clean check. The check knows kinds, required and allowed values, not ranges: a price of 99999 passes.

## Relationships

**Assumes (platform conventions in scope)**

- [Multi-client core](/docs/pattern-library/multi-client-core) — Server-side records put their logic in a framework-free domain module behind thin adapters (UI, AI tools, REST, jobs); they assume this layering instead of rebuilding it.


---

_Machine-readable record: `pim-sheet-transform` in `pattern-library/registry.json`._
