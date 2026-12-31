/**
 * Reactive spreadsheet state factory.
 *
 * Sparse storage: only non-empty cells occupy memory.
 * Formulas evaluated client-side via the formula evaluator.
 */

import { SvelteMap } from 'svelte/reactivity';
import { type CellLook, lookWords, readLook } from '#lib/desk/cell-look.ts';
import type { CellNotation } from '#lib/desk/cell-notation.ts';
import { widthsAfterLines, withWidth } from '#lib/desk/column-widths.ts';
import { readFields } from '#lib/desk/csv-grid.ts';
import {
	type CellValue,
	cellLabel,
	colLabel,
	createGridEvaluator,
	type FormulaProblem,
	type FormulaResult,
	isFormulaError,
	MAX_SHEET_ROWS,
	parseCellRef,
	parseLiteral,
} from '#lib/desk/formula.ts';
import { type PointedReference, rangeLabel, takesReference } from '#lib/desk/formula-pointing.ts';
import { copiedFormula, formulaAfterLines, movedLine } from '#lib/desk/formula-references.ts';
import {
	type CellEdit,
	type CellReading,
	type ColumnWidths,
	type GridChange,
	type LineChange,
	MAX_SHEET_COLUMNS,
} from '#lib/desk/grid-document.ts';
import { areaLabel, type ChartKind, chartAfterLines, type SheetChart } from '#lib/desk/sheet-chart.ts';
import { readsRange, sortedRows } from '#lib/desk/sort-rows.ts';
import { persistedCell, rawText, type SpreadsheetCells } from '#lib/desk/spreadsheet-cells.ts';
import { personalNotation } from './personal-notation.ts';

export interface SpreadsheetCell {
	/** What the user typed (may be a formula like "=SUM(A1:A3)") */
	raw: string;
	value: CellValue;
	/** Error string if formula evaluation failed */
	error: string | null;
	problem?: FormulaProblem;
	/** Cells with text that this formula left out of its result. */
	uncounted: number;
}

export interface SelectionRange {
	startCol: number;
	startRow: number;
	endCol: number;
	endRow: number;
}

export interface SelectionStats {
	sum: number;
	count: number;
	average: number;
	/** Cells with text, which are in none of the results. */
	text: number;
}

/** What a person should know about a formula: why it has no result, or what its result leaves out. */
export interface FormulaRemark {
	cell: string;
	problem?: FormulaProblem;
	uncounted: number;
}

/** One change that can be taken back. */
export interface GridStep {
	readonly change: GridChange;
}

/** `before` when a step was taken back, `after` when it was made or repeated. */
export type GridStepSide = 'before' | 'after';

/** What belongs to a whole sheet of a file. */
export interface SheetPage {
	fixesFirstRow?: boolean;
	chart?: SheetChart;
}

interface RememberedStep extends GridStep {
	cells: Record<GridStepSide, readonly CellEdit[]>;
	widths: Record<GridStepSide, ColumnWidths>;
	page: Record<GridStepSide, SheetPage>;
	selection: SelectionRange | null;
}

/** Why the last command did nothing. */
export type SheetRefusal = 'no-room' | 'clipboard' | 'rows-hidden' | 'nothing-to-sort' | 'nothing-to-draw';

const MOST_STEPS = 100;

/** What was last copied from a sheet of this tab. The clipboard itself holds results, not formulas. */
let copied: {
	text: string;
	rows: { raw: string; look: string }[][];
	from: { col: number; row: number };
	cut: boolean;
} | null = null;

const withPlainBreaks = (text: string) => text.replace(/\r\n?/g, '\n').replace(/\n$/, '');

/** Spreadsheet programs copy a table as lines of fields parted by tabs. */
function pastedRows(text: string): string[][] {
	const rows = readFields(text, '\t');
	return typeof rows === 'string'
		? withPlainBreaks(text)
				.split('\n')
				.map((line) => line.split('\t'))
		: rows;
}

const copiedField = (text: string) => (/^"|[\t\r\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text);

// Security: credential pattern scanner

const SENSITIVE_PATTERNS = [
	/sk-[a-zA-Z0-9]{20,}/g,
	/ghp_[a-zA-Z0-9]{36}/g,
	/AKIA[A-Z0-9]{16}/g,
	/Bearer\s+[a-zA-Z0-9._-]+/gi,
	/postgres:\/\/[^\s]+/gi,
	/mysql:\/\/[^\s]+/gi,
	/mongodb(\+srv)?:\/\/[^\s]+/gi,
	/-----BEGIN\s+(RSA\s+)?PRIVATE\s+KEY-----/gi,
];

function redactSensitive(value: string): string {
	let result = value;
	for (const pattern of SENSITIVE_PATTERNS) {
		result = result.replace(pattern, '[REDACTED]');
	}
	return result;
}

export function createSpreadsheetState(
	rowCount = 50,
	colCount = 26,
	reading: CellReading = 'values',
	notation: CellNotation = personalNotation(),
	/** A sheet of a file also keeps a fixed first row and a drawing. */
	keepsPage = false,
) {
	// Sparse storage: key = "col,row" (0-indexed). A plain Map is not proxied by `$state`,
	// so a recalculation that rewrites a dependent cell would leave its `<td>` showing the
	// old value; SvelteMap makes every `get` a subscription to that key.
	let cells = $state(new SvelteMap<string, SpreadsheetCell>());
	const looks = new SvelteMap<string, string>();
	let page = $state.raw<SheetPage>({});
	let hiddenRows = $state.raw<ReadonlySet<number>>(new Set());
	let activeCell = $state<{ col: number; row: number } | null>(null);
	let selectionRange = $state<SelectionRange | null>(null);
	let editing = $state(false);
	let editValue = $state('');
	let dirty = $state(0);
	let readonly = $state(false);
	let columnWidths = $state.raw<ColumnWidths>({});
	let grownRows = $state(0);
	let grownCols = $state(0);
	let past = $state.raw<readonly RememberedStep[]>([]);
	let future = $state.raw<readonly RememberedStep[]>([]);
	let lastEdited = $state<string | null>(null);
	let pointed = $state.raw<PointedReference | null>(null);
	let refusal = $state<SheetRefusal | null>(null);
	let focusGrid: (() => void) | undefined;
	let changed: ((cells: SpreadsheetCells, step: GridStep, side: GridStepSide) => void) | undefined;
	let staged: ((cells: SpreadsheetCells | null) => void) | undefined;

	function key(col: number, row: number): string {
		return `${col},${row}`;
	}

	function getCell(col: number, row: number): SpreadsheetCell | undefined {
		return cells.get(key(col, row));
	}

	function rawAt(col: number, row: number): string | undefined {
		return cells.get(key(col, row))?.raw;
	}

	const lookAt = (col: number, row: number) => looks.get(key(col, row)) ?? '';

	/** The grid's height: `rowCount`, or down to the last filled cell a writer without a grid stored. */
	function rows(): number {
		let count = rowCount + grownRows;
		for (const k of cells.keys()) count = Math.max(count, Number(k.split(',')[1]) + 1);
		return Math.min(count, MAX_SHEET_ROWS);
	}

	const cols = () => Math.min(colCount + grownCols, MAX_SHEET_COLUMNS);

	const stored = (raw: string) => (reading === 'text' ? raw : raw.trim().replace(/\s*[\r\n]\s*/g, ' '));
	const typed = (text: string) => (reading === 'text' ? text : notation.read(stored(text)));
	const written = (raw: string) => (reading === 'text' ? raw : notation.write(raw));

	function put(edits: readonly CellEdit[]): void {
		for (const { col, row, raw, look } of edits) {
			if (look) looks.set(key(col, row), look);
			else if (look === '' || raw === '') looks.delete(key(col, row));
			if (raw === '') cells.delete(key(col, row));
			// Stored without a value: the pass below is the only writer of evaluated values.
			else cells.set(key(col, row), { raw, value: null, error: null, uncounted: 0 });
		}
		if (edits.length > 0) recalculateAll();
		dirty++;
	}

	function editsOfLines(lines: LineChange): CellEdit[] {
		const next = new Map<string, CellEdit>();
		const filled = new Set([...cells.keys(), ...looks.keys()]);
		for (const k of filled) {
			const raw = cells.get(k)?.raw ?? '';
			const [col, row] = k.split(',').map(Number);
			const line = movedLine(lines.axis === 'row' ? row : col, lines);
			if (line === null) continue;
			const at = lines.axis === 'row' ? { col, row: line } : { col: line, row };
			const isFormula = reading === 'values' && raw.startsWith('=');
			next.set(key(at.col, at.row), {
				...at,
				raw: isFormula ? formulaAfterLines(raw, lines) : raw,
				look: looks.get(k) ?? '',
			});
		}
		for (const k of filled) {
			const [col, row] = k.split(',').map(Number);
			if (!next.has(k)) next.set(k, { col, row, raw: '', look: '' });
		}
		return [...next.values()];
	}

	function change(next: GridChange): boolean {
		if (readonly) return false;
		const edits = next.kind === 'cells' ? next.edits : next.kind === 'lines' ? editsOfLines(next.lines) : [];
		const after = edits.filter(
			({ col, row, raw, look }) => raw !== (rawAt(col, row) ?? '') || (look !== undefined && look !== lookAt(col, row)),
		);
		if (next.kind === 'cells' && after.length === 0) return false;
		const step: RememberedStep = {
			change: next.kind === 'cells' ? { kind: 'cells', edits: after } : next,
			cells: {
				before: after.map(({ col, row }) => ({ col, row, raw: rawAt(col, row) ?? '', look: lookAt(col, row) })),
				after,
			},
			widths: {
				before: columnWidths,
				after:
					next.kind === 'width'
						? withWidth(columnWidths, next.col, next.width)
						: next.kind === 'lines'
							? widthsAfterLines(columnWidths, next.lines)
							: columnWidths,
			},
			page: { before: page, after: pageAfter(next) },
			selection: area && { startCol: area.left, startRow: area.top, endCol: area.right, endRow: area.bottom },
		};
		past = [...past, step].slice(-MOST_STEPS);
		future = [];
		show(step, 'after');
		return true;
	}

	function pageAfter(next: GridChange): SheetPage {
		if (next.kind === 'first-row') return { ...page, fixesFirstRow: next.fixed };
		if (next.kind === 'chart') return { ...page, chart: next.chart };
		return next.kind === 'lines' ? { ...page, chart: chartAfterLines(page.chart, next.lines) } : page;
	}

	function show(step: RememberedStep, side: GridStepSide): void {
		refusal = null;
		columnWidths = step.widths[side];
		page = step.page[side];
		if (step.change.kind === 'lines') lastEdited = null;
		if (step.change.kind === 'lines' || step.cells[side].some(({ row }) => hiddenRows.has(row))) hiddenRows = new Set();
		put(step.cells[side]);
		changed?.(toJSON(), step, side);
	}

	function travel(side: GridStepSide): void {
		if (readonly) return;
		commitEdit();
		const step = side === 'before' ? past.at(-1) : future.at(-1);
		if (!step) return;
		if (side === 'before') {
			past = past.slice(0, -1);
			future = [...future, step];
		} else {
			future = future.slice(0, -1);
			past = [...past, step];
		}
		show(step, side);
		const { selection } = step;
		if (selection) selectArea(selection);
	}

	/** A number typed below others of one kind is one of them. */
	function lookOfTyped(col: number, row: number, raw: string): string | undefined {
		if (reading === 'text' || row === 0 || looks.has(key(col, row)) || rawAt(col, row) !== undefined) return undefined;
		if (typeof parseLiteral(raw) !== 'number' || !/^[-\d.]+$/.test(raw)) return undefined;
		return lookWords({ ...readLook(lookAt(col, row - 1)), bold: false }) || undefined;
	}

	function setCellRaw(col: number, row: number, raw: string): void {
		if (readonly) return;
		const next = stored(raw);
		if (
			raw === rawAt(col, row) ||
			!change({ kind: 'cells', edits: [{ col, row, raw: next, look: lookOfTyped(col, row, next) }] })
		)
			staged?.(null);
		else lastEdited = key(col, row);
	}

	/** Re-evaluate the whole grid in dependency order. */
	function recalculateAll(): void {
		const resultAt =
			reading === 'text'
				? (col: number, row: number): FormulaResult => ({ value: rawAt(col, row) ?? null, uncounted: 0 })
				: createGridEvaluator(rawAt);
		for (const [k, cell] of cells) {
			const [colStr, rowStr] = k.split(',');
			const { value, problem, uncounted } = resultAt(parseInt(colStr, 10), parseInt(rowStr, 10));
			const same =
				value === cell.value &&
				uncounted === cell.uncounted &&
				problem?.reason === cell.problem?.reason &&
				problem?.about === cell.problem?.about &&
				problem?.origin === cell.problem?.origin;
			// Rewriting an unchanged cell would invalidate its grid subscribers for nothing.
			if (same) continue;
			const error = reading === 'values' && isFormulaError(value) ? value : null;
			cells.set(k, { raw: cell.raw, value, error, problem, uncounted });
		}
	}

	const area = $derived.by(() => {
		const range =
			selectionRange ??
			(activeCell && {
				startCol: activeCell.col,
				startRow: activeCell.row,
				endCol: activeCell.col,
				endRow: activeCell.row,
			});
		return (
			range && {
				left: Math.min(range.startCol, range.endCol),
				right: Math.max(range.startCol, range.endCol),
				top: Math.min(range.startRow, range.endRow),
				bottom: Math.max(range.startRow, range.endRow),
			}
		);
	});

	function selectArea(range: SelectionRange): void {
		activeCell = { col: range.startCol, row: range.startRow };
		const isOne = range.startCol === range.endCol && range.startRow === range.endRow;
		selectionRange = isOne ? null : range;
	}

	function cellsOfArea<T>(read: (col: number, row: number) => T): T[][] {
		if (!area) return [];
		const { left, right, top, bottom } = area;
		return Array.from({ length: bottom - top + 1 }, (_, r) => top + r)
			.filter((row) => !hiddenRows.has(row))
			.map((row) => Array.from({ length: right - left + 1 }, (_, c) => read(left + c, row)));
	}

	function lastFilled(): { col: number; row: number } {
		const filled = [...cells.keys()].map((k) => k.split(',').map(Number));
		return {
			col: filled.reduce((last, [col]) => Math.max(last, col), 0),
			row: filled.reduce((last, [, row]) => Math.max(last, row), 0),
		};
	}

	/** A selected whole row or column goes on for ever; what is in it ends with the last filled cell. */
	function selectContent(): void {
		if (!selectionRange || !area) return;
		const last = lastFilled();
		const endCol = area.left === 0 && area.right === cols() - 1 ? last.col : area.right;
		const endRow = area.top === 0 && area.bottom === rows() - 1 ? last.row : area.bottom;
		selectArea({ startCol: area.left, startRow: area.top, endCol, endRow });
	}

	function clearSelection(): void {
		const edits = cellsOfArea((col, row) => ({ col, row, raw: '', look: lookAt(col, row) || undefined })).flat();
		change({ kind: 'cells', edits });
	}

	/** The selected cells as text for the clipboard. */
	function copySelection(cut = false): string | null {
		selectContent();
		if (!area) return null;
		const text = cellsOfArea((col, row) => {
			const cell = getCell(col, row);
			if (!cell) return '';
			return copiedField(reading === 'text' ? cell.raw : (cell.error ?? notation.copy(cell.raw, cell.value)));
		})
			.map((fields) => fields.join('\t'))
			.join('\n');
		copied =
			reading === 'text'
				? null
				: {
						text,
						rows: cellsOfArea((col, row) => ({ raw: rawAt(col, row) ?? '', look: lookAt(col, row) })),
						from: { col: area.left, row: area.top },
						cut,
					};
		if (cut) clearSelection();
		return text;
	}

	function paste(text: string): void {
		if (readonly || !area || text === '') return;
		const { left, top } = area;
		const own = reading === 'values' && copied?.text === withPlainBreaks(text) ? copied : null;
		const table: { raw: string; look?: string }[][] =
			own?.rows ?? pastedRows(text).map((fields) => fields.map((raw) => ({ raw })));
		const width = Math.max(...table.map((fields) => fields.length));
		const isOne = table.length === 1 && width === 1;
		const right = isOne ? area.right : left + width - 1;
		const bottom = isOne ? area.bottom : top + table.length - 1;
		if (hiddenRows.size > 0 && bottom > top) {
			refusal = 'rows-hidden';
			return;
		}
		if (right >= MAX_SHEET_COLUMNS || bottom >= MAX_SHEET_ROWS) {
			refusal = 'no-room';
			return;
		}
		const edits: CellEdit[] = [];
		for (let row = top; row <= bottom; row++) {
			for (let col = left; col <= right; col++) {
				const [r, c] = isOne ? [0, 0] : [row - top, col - left];
				const { raw: field, look } = table[r][c] ?? { raw: '' };
				if (!own) edits.push({ col, row, raw: typed(field) });
				else if (own.cut || !field.startsWith('=')) edits.push({ col, row, raw: field, look });
				else edits.push({ col, row, raw: copiedFormula(field, col - own.from.col - c, row - own.from.row - r), look });
			}
		}
		change({ kind: 'cells', edits });
		grownCols = Math.max(grownCols, right + 1 - colCount);
		selectArea({ startCol: left, startRow: top, endCol: right, endRow: bottom });
	}

	/** As many rows or columns as are selected, before or after them. */
	function insertLines(axis: LineChange['axis'], place: 'before' | 'after'): void {
		commitEdit();
		if (!area) return;
		const [first, last] = axis === 'row' ? [area.top, area.bottom] : [area.left, area.right];
		const count = last - first + 1;
		const at = place === 'before' ? first : last + 1;
		const limit = axis === 'row' ? MAX_SHEET_ROWS : MAX_SHEET_COLUMNS;
		const pushedOut = [...cells.keys()].some((k) => {
			const line = Number(k.split(',')[axis === 'row' ? 1 : 0]);
			return line >= at && line + count >= limit;
		});
		if (pushedOut || at >= limit) {
			refusal = 'no-room';
			return;
		}
		if (!change({ kind: 'lines', lines: { kind: 'insert', axis, at, count } })) return;
		if (axis === 'row') grownRows += count;
		else grownCols += count;
		selectLines(axis, at, at + count - 1);
	}

	function deleteLines(axis: LineChange['axis']): void {
		commitEdit();
		if (!area) return;
		if (axis === 'row' && hiddenRows.size > 0) {
			refusal = 'rows-hidden';
			return;
		}
		const [at, last] = axis === 'row' ? [area.top, area.bottom] : [area.left, area.right];
		if (change({ kind: 'lines', lines: { kind: 'delete', axis, at, count: last - at + 1 } }))
			select(area.left, area.top);
	}

	/** What every selected cell gets to look like. A whole row or column ends with its last filled cell. */
	function changeLook(next: (look: CellLook) => CellLook): void {
		commitEdit();
		selectContent();
		const edits = cellsOfArea((col, row) => ({
			col,
			row,
			raw: rawAt(col, row) ?? '',
			look: lookWords(next(readLook(lookAt(col, row)))),
		})).flat();
		change({ kind: 'cells', edits });
	}

	const lineOf = (row: number) => Array.from({ length: lastFilled().col + 1 }, (_, col) => ({ col, row }));
	const isFilledRow = (row: number) => lineOf(row).some(({ col }) => rawAt(col, row) !== undefined);
	const amountAt = (col: number, row: number): CellValue =>
		reading === 'text' ? parseLiteral(rawAt(col, row) ?? '') : (getCell(col, row)?.value ?? null);

	/** Headings stand above numbers without being any, or are written in bold. */
	function isHeading(row: number, below: number): boolean {
		if (row === 0 && page.fixesFirstRow) return true;
		const line = lineOf(row).filter(({ col }) => rawAt(col, row) !== undefined);
		const isBold = line.every(({ col }) => readLook(lookAt(col, row)).bold);
		return (
			isBold ||
			line.some(({ col }) => typeof amountAt(col, row) === 'string' && typeof amountAt(col, below) === 'number')
		);
	}

	const isTotal = (row: number) => lineOf(row).some(({ col }) => readsRange(rawAt(col, row) ?? ''));

	/** The selected rows, or all around the active cell without their heading and the row that adds them up. */
	function rowsToSort(): { top: number; bottom: number } | null {
		if (!area || !activeCell) return null;
		const { top, bottom } = area;
		if (bottom > top && !(top === 0 && bottom === rows() - 1)) return { top, bottom };
		const last = lastFilled().row;
		let [from, to] = [activeCell.row, activeCell.row];
		if (!isFilledRow(from)) return null;
		while (from > 0 && isFilledRow(from - 1)) from--;
		while (to < last && isFilledRow(to + 1)) to++;
		if (to > from && isHeading(from, from + 1)) from++;
		while (to > from && isTotal(to)) to--;
		return to > from ? { top: from, bottom: to } : null;
	}

	function sortRows(descending: boolean): void {
		commitEdit();
		const found = rowsToSort();
		if (!found || !area || !activeCell) {
			refusal = 'nothing-to-sort';
			return;
		}
		const { left, right } = area;
		hiddenRows = new Set();
		const edits = sortedRows({
			...found,
			lastColumn: Math.max(lastFilled().col, ...[...looks.keys()].map((k) => Number(k.split(',')[0]))),
			by: activeCell.col,
			descending,
			cellAt: (col, row) => ({ raw: rawAt(col, row) ?? '', value: amountAt(col, row), look: lookAt(col, row) }),
			compareText: notation.compareText,
		});
		change({ kind: 'cells', edits });
		selectArea({ startCol: left, startRow: found.top, endCol: right, endRow: found.bottom });
	}

	const shownAt = (col: number, row: number) => {
		const cell = getCell(col, row);
		if (!cell) return '';
		return reading === 'text' ? cell.raw : (cell.error ?? notation.show(cell.raw, cell.value, lookAt(col, row)));
	};

	/** Hides every row below the first filled one that shows something else in the active cell's column. */
	function showOnlyLikeActive(): void {
		commitEdit();
		if (!activeCell) return;
		const { col, row: chosen } = activeCell;
		const wanted = shownAt(col, chosen);
		const last = lastFilled().row;
		let first = 0;
		while (first < last && !isFilledRow(first)) first++;
		const others = Array.from({ length: last - first }, (_, at) => first + 1 + at);
		hiddenRows = new Set(others.filter((row) => row !== chosen && shownAt(col, row) !== wanted));
	}

	function drawSelection(kind: ChartKind): void {
		commitEdit();
		selectContent();
		const hasNumbers = cellsOfArea((col, row) => typeof getCell(col, row)?.value === 'number')
			.flat()
			.some(Boolean);
		if (!area || !hasNumbers) refusal = 'nothing-to-draw';
		else change({ kind: 'chart', chart: { kind, range: areaLabel(area) } });
	}

	function selectLines(axis: LineChange['axis'], from: number, to: number): void {
		selectArea(
			axis === 'row'
				? { startCol: 0, startRow: from, endCol: cols() - 1, endRow: to }
				: { startCol: from, startRow: 0, endCol: to, endRow: rows() - 1 },
		);
	}

	/** One whole row or column, or with `extend` all from the active cell on. */
	function selectLine(axis: LineChange['axis'], line: number, extend = false): void {
		commitEdit();
		const from = extend && activeCell ? (axis === 'row' ? activeCell.row : activeCell.col) : line;
		selectLines(axis, from, line);
	}

	function selectFilled(): void {
		commitEdit();
		const { col, row } = lastFilled();
		selectArea({ startCol: 0, startRow: 0, endCol: col, endRow: row });
	}

	function extendSelection(dCol: number, dRow: number): void {
		if (!activeCell) return;
		const end = selectionRange ?? { endCol: activeCell.col, endRow: activeCell.row };
		select(
			Math.max(0, Math.min(cols() - 1, end.endCol + dCol)),
			Math.max(0, Math.min(rows() - 1, end.endRow + dRow)),
			true,
		);
	}

	function select(col: number, row: number, extend = false): void {
		commitEdit();
		refusal = null;
		if (extend && activeCell) {
			selectionRange = {
				startCol: activeCell.col,
				startRow: activeCell.row,
				endCol: col,
				endRow: row,
			};
		} else {
			activeCell = { col, row };
			selectionRange = null;
		}
		editing = false;
	}

	function startEditing(): void {
		if (!activeCell || readonly) return;
		const cell = getCell(activeCell.col, activeCell.row);
		editValue = written(cell?.raw ?? '');
		editing = true;
		pointed = null;
	}

	/** Shows the text being typed and hands it to the document as it stands. */
	function draftText(text: string): void {
		editValue = text;
		if (!editing || !activeCell || !staged) return;
		const draft = toJSON();
		const label = cellLabel(activeCell.col, activeCell.row);
		const raw = typed(text);
		const look = lookAt(activeCell.col, activeCell.row) || undefined;
		if (!raw.trim()) delete draft[label];
		else draft[label] = persistedCell(raw, raw.startsWith('=') ? null : parseLiteral(raw), look);
		staged(draft);
	}

	/**
	 * Puts a cell, or with `extend` the range up to it, into the formula being typed. `at` is the selected part of that
	 * text. Answers with the place behind the reference, or null where the text takes none.
	 */
	function pointAt(col: number, row: number, at: { start: number; end: number }, extend = false): number | null {
		if (!editing || reading === 'text' || isActiveCell(col, row)) return null;
		const last = pointed && pointed.end === at.end ? pointed : null;
		if (!last && !takesReference(editValue, at.start)) return null;
		const to = { col, row };
		const from = extend && last ? last.from : to;
		const { start, end } = last ?? at;
		const text = rangeLabel(from, to);
		draftText(editValue.slice(0, start) + text + editValue.slice(end));
		pointed = { from, to, start, end: start + text.length };
		return pointed.end;
	}

	function isPointedAt(col: number, row: number): boolean {
		if (!editing || !pointed) return false;
		const { from, to } = pointed;
		const isBetween = (at: number, a: number, b: number) => at >= Math.min(a, b) && at <= Math.max(a, b);
		return isBetween(col, from.col, to.col) && isBetween(row, from.row, to.row);
	}

	function commitEdit(): void {
		if (!activeCell || !editing) return;
		editing = false;
		const { col, row } = activeCell;
		if (editValue === written(rawAt(col, row) ?? '')) staged?.(null);
		else setCellRaw(col, row, typed(editValue));
	}

	function cancelEdit(): void {
		editing = false;
		editValue = '';
		staged?.(null);
	}

	function moveSelection(dCol: number, dRow: number): void {
		commitEdit();
		if (!activeCell) {
			activeCell = { col: 0, row: 0 };
			return;
		}
		const newCol = Math.max(0, Math.min(cols() - 1, activeCell.col + dCol));
		let newRow = Math.max(0, Math.min(rows() - 1, activeCell.row + dRow));
		while (hiddenRows.has(newRow) && newRow > 0 && newRow < rows() - 1) newRow += Math.sign(dRow) || 1;
		activeCell = { col: newCol, row: newRow };
		selectionRange = null;
		editing = false;
	}

	function isInSelection(col: number, row: number): boolean {
		if (!selectionRange || !area) return false;
		return col >= area.left && col <= area.right && row >= area.top && row <= area.bottom;
	}

	function isActiveCell(col: number, row: number): boolean {
		return activeCell?.col === col && activeCell?.row === row;
	}

	const selectionStats = $derived.by((): SelectionStats => {
		const values = cellsOfArea((col, row) => cells.get(key(col, row))?.value ?? null)
			.flat()
			.filter((value) => value !== null);
		const nums = values.filter((value) => typeof value === 'number');
		const sum = nums.reduce((a, b) => a + b, 0);
		return {
			sum,
			count: values.length,
			average: nums.length > 0 ? sum / nums.length : 0,
			text: values.length - nums.length,
		};
	});

	const remark = $derived.by((): FormulaRemark | null => {
		for (const k of [activeCell && key(activeCell.col, activeCell.row), lastEdited]) {
			const cell = k ? cells.get(k) : undefined;
			if (!k || !cell || (!cell.problem && cell.uncounted === 0)) continue;
			const [col, row] = k.split(',').map(Number);
			return { cell: cellLabel(col, row), problem: cell.problem, uncounted: cell.uncounted };
		}
		return null;
	});

	const activeCellLabel = $derived(activeCell ? cellLabel(activeCell.col, activeCell.row) : '');

	const activeCellRaw = $derived.by(() => {
		if (!activeCell) return '';
		const cell = cells.get(key(activeCell.col, activeCell.row));
		return written(cell?.raw ?? '');
	});

	/** Serialize to JSONB-compatible sparse map for persistence */
	function toJSON(): SpreadsheetCells {
		const result: SpreadsheetCells = {};
		for (const [k, cell] of cells) {
			const [colStr, rowStr] = k.split(',');
			result[cellLabel(parseInt(colStr, 10), parseInt(rowStr, 10))] = persistedCell(cell.raw, cell.value, looks.get(k));
		}
		for (const [k, look] of looks) {
			const [col, row] = k.split(',').map(Number);
			result[cellLabel(col, row)] ??= { v: null, t: look };
		}
		return result;
	}

	/** Load from JSONB sparse map */
	function fromJSON(data: SpreadsheetCells, widths: ColumnWidths = columnWidths, stored: SheetPage = {}): void {
		editing = false;
		lastEdited = null;
		// A fresh map, so cells the old sheet had and the new one lacks vanish in one step.
		const next = new SvelteMap<string, SpreadsheetCell>();
		looks.clear();
		hiddenRows = new Set();
		page = { fixesFirstRow: stored.fixesFirstRow, chart: stored.chart };
		for (const [label, persisted] of Object.entries(data)) {
			const ref = parseCellRef(label.toUpperCase());
			if (!ref) continue;
			// Only the raw text is restored. A stored value is another writer's answer to a
			// question whose inputs may have changed since — the grid re-derives its own.
			if (persisted.t) looks.set(key(ref.col, ref.row), persisted.t);
			if (rawText(persisted) === '') continue;
			next.set(key(ref.col, ref.row), { raw: rawText(persisted), value: null, error: null, uncounted: 0 });
		}
		// Assign first so the resolver reads from the populated Map
		const isOther = next.size !== cells.size || [...next].some(([k, { raw }]) => cells.get(k)?.raw !== raw);
		if (isOther) past = future = [];
		columnWidths = widths;
		cells = next;
		recalculateAll();
		dirty++;
	}

	/**
	 * Serialize the current state for AI context injection.
	 * Includes selected cells with labeled headers for LLM spatial orientation.
	 */
	function serializeContext(sheetName = 'Sheet1'): { label: string; content: string; tokenEstimate: number } {
		const range = selectionRange;
		const active = activeCell;

		if (!active && !range) {
			return { label: `Spreadsheet: ${sheetName}`, content: '(no selection)', tokenEstimate: 5 };
		}

		// Determine the range to serialize (selection or active cell + neighborhood)
		let minCol: number, maxCol: number, minRow: number, maxRow: number;

		if (range) {
			minCol = Math.min(range.startCol, range.endCol);
			maxCol = Math.max(minCol, Math.min(lastFilled().col, Math.max(range.startCol, range.endCol)));
			minRow = Math.min(range.startRow, range.endRow);
			maxRow = Math.max(minRow, Math.min(lastFilled().row, Math.max(range.startRow, range.endRow)));
		} else {
			// Single cell: include 2-cell neighborhood
			const ac = active?.col ?? 0;
			const ar = active?.row ?? 0;
			minCol = Math.max(0, ac - 2);
			maxCol = Math.min(cols() - 1, ac + 2);
			minRow = Math.max(0, ar - 2);
			maxRow = Math.min(rows() - 1, ar + 2);
		}

		const selLabel = range
			? `${cellLabel(minCol, minRow)}:${cellLabel(maxCol, maxRow)}`
			: cellLabel(active?.col ?? 0, active?.row ?? 0);

		const lines: string[] = [];
		lines.push(`## Spreadsheet: ${sheetName} [Selection: ${selLabel}]`);
		lines.push('');

		const colHeaders = [''];
		for (let c = minCol; c <= maxCol; c++) {
			colHeaders.push(colLabel(c));
		}
		lines.push(`| ${colHeaders.join(' | ')} |`);
		lines.push(`|${colHeaders.map(() => '---').join('|')}|`);

		const formulas: string[] = [];
		for (let r = minRow; r <= maxRow; r++) {
			const rowCells = [String(r + 1)];
			for (let c = minCol; c <= maxCol; c++) {
				const cell = cells.get(key(c, r));
				if (!cell) {
					rowCells.push('');
				} else {
					const display = cell.error ?? String(cell.value ?? '');
					rowCells.push(redactSensitive(display));
					if (cell.raw.startsWith('=')) {
						formulas.push(`${cellLabel(c, r)}=${cell.raw} → ${display}`);
					}
				}
			}
			lines.push(`| ${rowCells.join(' | ')} |`);
		}

		if (formulas.length > 0) {
			lines.push('');
			lines.push(`Formulas: ${formulas.join(', ')}`);
		}

		const content = lines.join('\n');
		return {
			label: `Spreadsheet: ${sheetName} · ${selLabel}`,
			content,
			tokenEstimate: Math.ceil(content.length / 4),
		};
	}

	return {
		get rows() {
			return rows();
		},
		get cols() {
			return cols();
		},
		reading,
		notation,
		get readonly() {
			return readonly;
		},
		set readonly(next: boolean) {
			readonly = next;
		},
		get cells() {
			return cells;
		},
		get activeCell() {
			return activeCell;
		},
		get selectionRange() {
			return selectionRange;
		},
		get editing() {
			return editing;
		},
		get editValue() {
			return editValue;
		},
		set editValue(v: string) {
			if (v !== editValue) pointed = null;
			draftText(v);
		},
		/** What is being typed, in the form a cell stores. */
		get editRaw() {
			return typed(editValue);
		},
		get area() {
			return area;
		},
		get remark() {
			return remark;
		},
		get refusal() {
			return refusal;
		},
		refuse(reason: SheetRefusal) {
			refusal = reason;
		},
		/** The grid takes the keyboard back after a command from elsewhere. */
		takeFocus: () => focusGrid?.(),
		onTakeFocus(focus: typeof focusGrid) {
			focusGrid = focus;
		},
		get canUndo() {
			return past.length > 0;
		},
		get canRedo() {
			return future.length > 0;
		},
		widthOf: (col: number): number | undefined => columnWidths[col],
		get selectionStats() {
			return selectionStats;
		},
		get activeCellLabel() {
			return activeCellLabel;
		},
		get activeCellRaw() {
			return activeCellRaw;
		},
		get dirty() {
			return dirty;
		},
		getCell,
		lookAt,
		changeLook,
		keepsPage,
		get fixesFirstRow() {
			return page.fixesFirstRow ?? false;
		},
		fixFirstRow: (fixed: boolean) => void change({ kind: 'first-row', fixed }),
		get chart() {
			return page.chart;
		},
		drawSelection,
		removeChart: () => void change({ kind: 'chart', chart: undefined }),
		sortRows,
		showOnlyLikeActive,
		showAllRows() {
			hiddenRows = new Set();
			refusal = null;
		},
		get hiddenRows() {
			return hiddenRows;
		},
		onChange(onChange: typeof changed, onStage: typeof staged) {
			changed = onChange;
			staged = onStage;
		},
		clear() {
			commitEdit();
			const edits = [...cells.keys()].map((k) => {
				const [col, row] = k.split(',').map(Number);
				return { col, row, raw: '' };
			});
			change({ kind: 'cells', edits });
		},
		setCellRaw,
		undo: () => travel('before'),
		redo: () => travel('after'),
		setColumnWidth(col: number, width: number | undefined) {
			if (width !== columnWidths[col]) change({ kind: 'width', col, width });
		},
		clearSelection,
		copySelection,
		paste,
		insertLines,
		deleteLines,
		selectLine,
		selectFilled,
		extendSelection,
		select,
		startEditing,
		pointAt,
		isPointedAt,
		get isPointing() {
			return editing && pointed !== null;
		},
		commitEdit,
		cancelEdit,
		moveSelection,
		isInSelection,
		isActiveCell,
		toJSON,
		fromJSON,
		serializeContext,
		colLabel,
	};
}

export type SpreadsheetState = ReturnType<typeof createSpreadsheetState>;
