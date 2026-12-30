# Sheets, tables and records as files

What the local Desk ([This device](../../../../../docs/blueprint/desk/README.md#local-a-folder-on-this-device)) does with
`.csv` and `.json` documents, what comes back unchanged, and where it stops. Piece AW-13 (#610) of
Adaptive Workspace & Resources (#597).

| File | Opens as | Saved as |
|---|---|---|
| `.csv` | A grid of text | The same bytes, except the edited fields |
| `.json` with `"kind": "desk-sheet"` | The Desk's sheet, with formulas | Format 1 or 2 below, one cell per line |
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
- CSV has no formulas, formats, types or second sheet. Saving as CSV never claims otherwise. "Make a Spreadsheet from This Table" makes a sheet beside it, where numbers and days count and nothing becomes a formula.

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
- A cell that was not edited keeps its stored form.
- Any added entry is a new format. An unknown one is not opened as a sheet, because saving would lose it.

Formulas are those of the [evaluator](../../../desk/formula.ts): `+ - * / % &`, comparisons, brackets, and the functions
the `fx` button lists. A file always holds their English names and commas. A person may type and read German or Russian
names, which `formula-names.ts` translates at the edge of the grid.

Two versions of a sheet are compared cell by cell (`sheet-changes.ts`). Where both sides changed
different cells, all changes can be kept together. In a file with several sheets that needs the same sheets on both sides.

## Sheet, format 2

A file with several sheets, a fixed first row or a drawing. A file that needs none of them keeps format 1.

```json
{
	"kind": "desk-sheet",
	"format": 2,
	"sheets": [
		{
			"name": "Costs",
			"cells": {
				"A1": {"v":"Rent","t":"bold"},
				"B1": {"v":900,"t":"currency:EUR decimals:2"}
			},
			"fixedRows": 1,
			"chart": {"kind":"bars","range":"A1:B2"}
		}
	]
}
```

- `t` says in words how a cell looks: `bold`, `percent`, `currency:EUR`, `decimals:2` ([cell-look.ts](../../../desk/cell-look.ts)).
  Words that are not known here stay in the file.
- `chart` names the cells it draws and stores no numbers. It moves with inserted and deleted rows.
- Up to 20 sheets. A formula reads only its own sheet.
- Hidden rows of a filter are not stored: the file never leaves out what the grid does.

## XLSX and DOCX: copied in, copied out

The Desk never edits an `.xlsx` or `.docx`. It makes a document of its own from one, says what stayed behind, and leaves
the file untouched ([desk/office](../../../desk/office/copy-office-files.ts), loaded only when used).

| File | Becomes | Comes along | Stays behind |
|---|---|---|---|
| `.xlsx`, `.xlsm` | A sheet file | Values, days, known formulas, bold, number formats, widths, a fixed first row, all sheets | Colors, borders, merged cells, charts, comments, macros. A formula that is not known here keeps its last result, and these are counted |
| `.docx` | A Markdown text | Headings, bold, italics, links, lists, checkboxes, tables, notes | Layout, fonts, comments. Pictures are counted |

"Save a Copy as .xlsx" writes the same from a sheet or a CSV table, as a download, since `.xlsx` is not one of the endings
Chromium saves in a chosen folder without asking a server ([portable names](../../../workspace/README.md#names)). A chart is not written.

**Why an own reader.** `read-excel-file`, which the [PIM pattern](../../../server/pim/sheet-workbook.ts) uses, returns values
only: no formulas, formats or widths. It also unpacks an archive whole. Here an archive names its unpacked size first,
and more than 60 MB is refused before unpacking, because a small file can be built to fill the memory.

Sheets beyond 26 columns or 1,000 rows, files with a password and damaged files are refused with what helps.
Files written by LibreOffice and openpyxl were read, and ours were opened by both. No file from Excel or Word itself was tried.

## Checked by

`csv-grid.test.ts`, `sheet-file.test.ts`, `cell-notation.test.ts`, `structured-reading.test.ts`, `office-files.test.ts`, `local-workspace-session.svelte.test.ts` and, in Chromium,
`tests/browser/desk-local-tables.spec.ts` and `desk-local-beta.spec.ts`. Not tried: a real folder window, phones, Firefox and Safari.
