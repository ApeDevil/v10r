import { MAX_SHEET_ROWS, parseCellRef } from '#lib/desk/formula.ts';
import { type GridDocument, MAX_SHEET_COLUMNS } from '#lib/desk/grid-document.ts';
import { createSpreadsheetState, type GridStep } from '../panels/spreadsheet/spreadsheet.state.svelte.ts';

const FEWEST_ROWS = 50;
const ROWS_TO_SPARE = 20;

/** One sheet or table while it is edited: what the grid shows, and the document that keeps everything else. */
export class OpenSheet {
	name = $state('');
	committed = $state.raw<GridDocument>() as GridDocument;
	readonly sheet;
	/** The document with what is being typed. */
	#draft: GridDocument | null = null;
	/** The document on both sides of each step, so that taking one back gives the file its old characters. */
	readonly #documents = new WeakMap<GridStep, { before: GridDocument; after: GridDocument }>();

	/** What is being typed belongs to the document at once: nothing in a cell is lost with the panel. */
	constructor({ name, grid }: { name: string; grid: GridDocument }, keepsPage: boolean, onedit: () => void) {
		this.name = name;
		this.committed = grid;
		const lastRow = Math.max(0, ...Object.keys(grid.cells).map((label) => parseCellRef(label)?.row ?? 0));
		const rows = Math.min(MAX_SHEET_ROWS, Math.max(FEWEST_ROWS, lastRow + 1 + ROWS_TO_SPARE));
		this.sheet = createSpreadsheetState(rows, MAX_SHEET_COLUMNS, grid.reading, undefined, keepsPage);
		this.sheet.fromJSON(grid.cells, grid.columnWidths, grid);
		this.sheet.onChange(
			(_cells, step, side) => {
				const known = this.#documents.get(step) ?? {
					before: this.committed,
					after: this.committed.with(step.change),
				};
				this.#documents.set(step, known);
				this.committed = known[side];
				this.#draft = null;
				onedit();
			},
			(draft) => {
				const { activeCell, editRaw } = this.sheet;
				this.#draft =
					draft && activeCell ? this.committed.with({ kind: 'cells', edits: [{ ...activeCell, raw: editRaw }] }) : null;
				onedit();
			},
		);
	}

	get grid(): GridDocument {
		return this.#draft ?? this.committed;
	}
}
