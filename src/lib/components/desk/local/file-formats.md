# Sheets, tables and records as files

What the local Desk ([This device](../../../../../docs/blueprint/desk/README.md#local-a-folder-on-this-device)) does with
`.csv` and `.json` documents, what comes back unchanged, and where it stops. Piece AW-13 (#610) of
Adaptive Workspace & Resources (#597).

| File | Opens as | Saved as |
|---|---|---|
| `.csv` | A grid of text | The same bytes, except the edited fields |
| `.json` with `"kind": "desk-sheet"` | The Desk's sheet, with formulas | Format 1 below, one cell per line |
| `.json` in the format of a [Dynamic Attributes](../../../dynamic-attributes/README.md) record | The record form | The record's canonical form with line breaks |
| Any other `.json`, `.jsonl` | Text | As typed |

The content decides, not the name. "Edit as text" is there for each of them.

**A file that an editor cannot write back whole opens as text, with the reason.** Nothing is repaired, dropped or
rounded. That covers unknown entries, a newer format, a repeated key, numbers with more digits than JavaScript holds,
quotation marks in the wrong place, and tables beyond 26 columns or 1,000 rows, the size of the grid.

What is typed in a cell belongs to the document at once, before Enter. So saving, conflicts and recovery are those of
every local document ([workspace contracts](../../../workspace/README.md)), and no editor here has a draft in the browser,
a request, or a context for the assistant.

## CSV

- **Separator**: the most frequent of `;`, `,` and tab in the first row, outside quotes.
- **Kept as they are**: byte order mark, each line break, needless quotes, rows of different length, a missing last line break.
- **A field is its characters.** `007`, `1E5`, `1,50` and `=1+1` are neither numbers nor formulas here, and nothing is
  calculated. When cells start with `=`, `+`, `-` or `@`, a note says that a spreadsheet program may run them. They are not
  changed: a protective character would alter the data.
- **UTF-8 only.** Excel's plain "CSV" on Windows is often Windows-1252 and is refused as unreadable. Save it as "CSV UTF-8".
- **Undo gives the old bytes back**, also after a pasted table or an added row. A new row has as many fields as the first one.
- CSV has no formulas, formats, types or second sheet. Saving as CSV never claims otherwise, and nothing here converts between CSV, sheets and XLSX.

## Sheet, format 1

```json
{
	"kind": "desk-sheet",
	"format": 1,
	"cells": {
		"A1": {"v":"007"},
		"A2": {"v":1.5},
		"A3": {"v":1.5,"f":"=SUM(A1:A2)"}
	}
}
```

`cells` and the optional `columnMeta` are what `desk.spreadsheet` stores, so a sheet can move between the two.

- `v` is a number only if it reads back as the characters typed. Otherwise it stays text. The grid still calculates with
  `1.50` and `50%`, not with `007`: a leading zero says that it is a code.
- Numbers, days and formulas are stored in one form (`1.50`, `2026-12-29`, `=SUM(A1,A2)`), whatever language they are typed and shown in.
- `columnMeta` holds a chosen width as `{"A":{"width":120}}`, in pixels.
- `f` is the formula, `v` its last result, calculated by the evaluator the account's Desk uses. On opening every result is calculated again.
- A cell that was not edited keeps its stored form, also a format (`t`) this editor does not show.
- Any added entry is a new format. An unknown one is not opened as a sheet, because saving would lose it.

Formulas are those of the [evaluator](../../../desk/formula.ts): `+ - * / % &`, comparisons, brackets, and the functions
the `fx` button lists. A file always holds their English names and commas. A person may type and read German or Russian
names, which `formula-names.ts` translates at the edge of the grid.

Two versions of a sheet are compared cell by cell (`sheet-changes.ts`). Where both sides changed
different cells, all changes can be kept together.

## XLSX: possible as a copy, not as a document

Not built. Tried on 28 December 2026 with the two libraries the [PIM pattern](../../../server/pim/sheet-workbook.ts) already uses,
`read-excel-file` 9.3.12 and `write-excel-file` 4.1.1, on a workbook they wrote themselves:

| Asked | Seen |
|---|---|
| Works without a server | Yes, both have a browser build |
| Weight, minified and gzipped | 19 KB to read, 20 KB to write, loaded only when used |
| Largest Desk sheet, 26 × 1,000 text cells | 161 ms to write, 80 ms to read, 147 KB (Bun, one run) |
| Text, numbers, truth values, dates, Unicode | Come back |
| Formulas | Can be written. Reading gives only the last stored result, and nothing if the file has none |
| Formats, column widths, charts, merged cells, comments, macros | The reader returns values only, so opening and saving would drop them |

So:

- **Import is feasible** as a new sheet with values only, beside the untouched original, after saying that formulas and formats stay behind.
- **Export is feasible** as a new file. The Desk's formulas exist in Excel under the same names, except `AVG`, which has to become `AVERAGE`.
- **Editing an `.xlsx` in place is not**, with these libraries: a save would lose what the reader never showed.
- `.xlsx` is also not one of the endings Chromium saves in a chosen folder without asking a server
  ([portable names](../../../workspace/README.md#names)). An export would have to be a download.

Not tried: files from Excel or LibreOffice, password-protected or damaged files, archives built to unpack to a huge size,
which an import has to bound first.

## Checked by

`csv-grid.test.ts`, `sheet-file.test.ts`, `cell-notation.test.ts`, `structured-reading.test.ts`, `local-workspace-session.svelte.test.ts` and, in Chromium,
`tests/browser/desk-local-tables.spec.ts`. Not tried: a real folder window, phones, Firefox and Safari.
