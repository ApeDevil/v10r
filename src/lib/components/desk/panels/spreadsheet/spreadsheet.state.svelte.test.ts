import { describe, expect, it, vi } from 'vitest';
import { cellNotation } from '#lib/desk/cell-notation.ts';
import type { SpreadsheetCells } from '#lib/desk/spreadsheet-cells.ts';
import { createSpreadsheetState } from './spreadsheet.state.svelte';

/** Type a value into a cell the way the grid does: select, edit, commit. */
function type(sheet: ReturnType<typeof createSpreadsheetState>, label: string, raw: string) {
	const col = label.charCodeAt(0) - 65;
	const row = Number(label.slice(1)) - 1;
	sheet.select(col, row);
	sheet.startEditing();
	sheet.editValue = raw;
	sheet.commitEdit();
}

/** Displayed contents of the named cells: the error when there is one, else the value. */
function shown(sheet: ReturnType<typeof createSpreadsheetState>, ...labels: string[]) {
	return labels.map((label) => {
		const cell = sheet.getCell(label.charCodeAt(0) - 65, Number(label.slice(1)) - 1);
		return cell ? (cell.error ?? cell.value) : null;
	});
}

describe('typing', () => {
	it('keeps a pasted text with line breaks on one line', () => {
		const sheet = createSpreadsheetState();
		type(sheet, 'A1', 'first \r\nsecond\n');
		expect(shown(sheet, 'A1')).toEqual(['first second']);
	});
});

describe('dependency evaluation', () => {
	it('resolves a chain entered in reverse dependency order', () => {
		const sheet = createSpreadsheetState();
		type(sheet, 'A1', '=B1');
		type(sheet, 'B1', '=C1');
		type(sheet, 'C1', '1');
		expect(shown(sheet, 'A1', 'B1', 'C1')).toEqual([1, 1, 1]);
	});

	it('propagates an edit through a long reverse-ordered chain in one pass', () => {
		const sheet = createSpreadsheetState();
		type(sheet, 'A1', '=B1');
		type(sheet, 'B1', '=C1');
		type(sheet, 'C1', '=D1');
		type(sheet, 'D1', '=E1');
		type(sheet, 'E1', '2');
		expect(shown(sheet, 'A1', 'B1', 'C1', 'D1')).toEqual([2, 2, 2, 2]);

		type(sheet, 'E1', '7');
		expect(shown(sheet, 'A1', 'B1', 'C1', 'D1')).toEqual([7, 7, 7, 7]);
	});

	it('reports a direct self-reference', () => {
		const sheet = createSpreadsheetState();
		type(sheet, 'A1', '=A1');
		expect(shown(sheet, 'A1')).toEqual(['#CIRC!']);
	});

	it('reports every cell of an indirect cycle', () => {
		const sheet = createSpreadsheetState();
		type(sheet, 'A1', '=B1');
		type(sheet, 'B1', '=A1');
		expect(shown(sheet, 'A1', 'B1')).toEqual(['#CIRC!', '#CIRC!']);
	});

	it('does not sum around a cycle that runs through a range', () => {
		const sheet = createSpreadsheetState();
		type(sheet, 'A1', '=SUM(B1:B2)');
		type(sheet, 'B1', '=A1');
		type(sheet, 'B2', '5');
		// Reporting 5 here would be a plausible number for a sheet that has no answer.
		expect(shown(sheet, 'A1', 'B1')).toEqual(['#CIRC!', '#CIRC!']);
	});

	it('recovers once the cycle is broken', () => {
		const sheet = createSpreadsheetState();
		type(sheet, 'A1', '=B1');
		type(sheet, 'B1', '=A1');
		type(sheet, 'B1', '3');
		expect(shown(sheet, 'A1', 'B1')).toEqual([3, 3]);
	});

	it('falls back to empty when a dependency is deleted', () => {
		const sheet = createSpreadsheetState();
		type(sheet, 'A1', '=SUM(B1:B2)');
		type(sheet, 'B1', '4');
		expect(shown(sheet, 'A1')).toEqual([4]);
		type(sheet, 'B1', '');
		expect(shown(sheet, 'A1')).toEqual([0]);
	});

	it('treats text beginning with a hash as data, not an error', () => {
		const sheet = createSpreadsheetState();
		type(sheet, 'A1', '#1 pick');
		expect(sheet.getCell(0, 0)).toMatchObject({ value: '#1 pick', error: null });
	});
});

describe('persisted formulas', () => {
	it('resolves a stored sheet whose formulas precede their inputs', () => {
		const sheet = createSpreadsheetState();
		sheet.fromJSON({
			A1: { v: null, f: '=B1' },
			B1: { v: null, f: '=C1' },
			C1: { v: 6 },
		});
		expect(shown(sheet, 'A1', 'B1', 'C1')).toEqual([6, 6, 6]);
	});

	it('recomputes stored values rather than trusting them', () => {
		const sheet = createSpreadsheetState();
		// A stale `v` from a writer that saved before its input changed.
		sheet.fromJSON({ A1: { v: 99, f: '=B1' }, B1: { v: 1 } });
		expect(shown(sheet, 'A1')).toEqual([1]);
	});

	it('persists resolved values so other readers see them', () => {
		const sheet = createSpreadsheetState();
		type(sheet, 'A1', '=B1');
		type(sheet, 'B1', '8');
		expect(sheet.toJSON()).toEqual({ A1: { v: 8, f: '=B1' }, B1: { v: 8 } });
	});

	it('serializes resolved values into AI context', () => {
		const sheet = createSpreadsheetState();
		type(sheet, 'A1', '=B1');
		type(sheet, 'B1', '9');
		sheet.select(0, 0);
		sheet.select(1, 0, true);
		const { content } = sheet.serializeContext('Sheet1');
		expect(content).toContain('| 1 | 9 | 9 |');
		expect(content).toContain('A1==B1 → 9');
	});
});

describe('what an edit stores and shows', () => {
	it('writes nothing when a cell is opened and closed unchanged', () => {
		const sheet = createSpreadsheetState();
		sheet.fromJSON({ A1: { v: 3, f: '=1+2' } });
		const change = vi.fn();
		sheet.onChange(change, () => {});
		type(sheet, 'A1', '=1+2');
		expect(change).not.toHaveBeenCalled();
		type(sheet, 'A1', '4');
		expect(change).toHaveBeenCalledOnce();
	});

	it('shows every stored row, also those below the initial grid', () => {
		const sheet = createSpreadsheetState(50, 26);
		expect(sheet.rows).toBe(50);
		sheet.fromJSON({ A60: { v: 'assistant wrote this' } });
		expect(sheet.rows).toBe(60);
	});
});

describe('a grid of plain text', () => {
	it('shows exactly the characters and derives nothing', () => {
		const sheet = createSpreadsheetState(5, 3, 'text');
		sheet.fromJSON({ A1: { v: '007' }, B1: { v: '=SUM(A1:A1)' }, C1: { v: '#ERROR' } });
		type(sheet, 'A2', ' two\nlines ');
		expect(shown(sheet, 'A1', 'B1', 'C1', 'A2')).toEqual(['007', '=SUM(A1:A1)', '#ERROR', ' two\nlines ']);
	});
});

describe('leaving a cell', () => {
	it('changes nothing when its text was not touched, spaces around it included', () => {
		const sheet = createSpreadsheetState();
		sheet.fromJSON({ A1: { v: ' padded ' } });
		const changed = vi.fn();
		sheet.onChange(changed, vi.fn());
		type(sheet, 'A1', ' padded ');
		expect(changed).not.toHaveBeenCalled();
		expect(sheet.getCell(0, 0)?.raw).toBe(' padded ');
	});
});

describe('a grid that cannot be edited', () => {
	it('neither opens a cell nor takes a value', () => {
		const sheet = createSpreadsheetState();
		sheet.fromJSON({ A1: { v: 1 } });
		sheet.readonly = true;
		type(sheet, 'A1', '2');
		sheet.setCellRaw(0, 0, '');
		expect(sheet.editing).toBe(false);
		expect(shown(sheet, 'A1')).toEqual([1]);
	});
});

describe('undo and redo', () => {
	it('takes back and repeats each edit', () => {
		const sheet = createSpreadsheetState();
		type(sheet, 'A1', '1');
		type(sheet, 'A1', '2');
		type(sheet, 'B1', '=A1*2');
		sheet.undo();
		sheet.undo();
		expect(shown(sheet, 'A1', 'B1')).toEqual([1, null]);
		sheet.redo();
		sheet.redo();
		expect(shown(sheet, 'A1', 'B1')).toEqual([2, 4]);
		expect(sheet.canRedo).toBe(false);
		sheet.undo();
		type(sheet, 'C1', '9');
		expect(sheet.canRedo).toBe(false);
	});

	it('ends where another writer changed the sheet, not where the same sheet is read again', () => {
		const sheet = createSpreadsheetState();
		type(sheet, 'A1', '1');
		sheet.fromJSON({ A1: { v: 1 } });
		expect(sheet.canUndo).toBe(true);
		sheet.fromJSON({ A1: { v: 5 } });
		expect(sheet.canUndo).toBe(false);
	});

	it('brings a cleared sheet back', () => {
		const sheet = createSpreadsheetState();
		type(sheet, 'A1', '1');
		sheet.clear();
		expect(sheet.toJSON()).toEqual({});
		sheet.undo();
		expect(sheet.toJSON()).toEqual({ A1: { v: 1 } });
	});
});

describe('copy and paste', () => {
	const german = () => createSpreadsheetState(50, 26, 'values', cellNotation('de-DE'));

	it('puts a table from Excel into its cells, and one undo removes it', () => {
		const sheet = german();
		type(sheet, 'B2', 'before');
		const table = Array.from({ length: 10 }, (_, row) => `Posten ${row}\t${row},50\t${row}%`).join('\r\n');
		sheet.select(1, 1);
		sheet.paste(`${table}\r\n`);
		expect(shown(sheet, 'B2', 'C2', 'D2', 'B11', 'C11', 'D11')).toEqual(['Posten 0', 0.5, 0, 'Posten 9', 9.5, 0.09]);
		expect(sheet.area).toEqual({ left: 1, right: 3, top: 1, bottom: 10 });
		sheet.undo();
		expect(sheet.toJSON()).toEqual({ B2: { v: 'before' } });
	});

	it('copies results for other programs and formulas for a sheet', () => {
		const sheet = german();
		type(sheet, 'A1', '1234,5');
		type(sheet, 'A2', '2');
		type(sheet, 'B1', '=A1*2');
		sheet.select(0, 0);
		sheet.select(1, 0, true);
		const text = sheet.copySelection() ?? '';
		expect(text).toBe('1234,5\t2469');
		sheet.select(1, 0);
		sheet.copySelection();
		sheet.select(1, 1);
		sheet.paste('2469');
		expect(sheet.getCell(1, 1)).toMatchObject({ raw: '=A2*2', value: 4 });
	});

	it('moves a cut formula as it is, and fills a selection with one copied cell', () => {
		const sheet = german();
		type(sheet, 'A1', '3');
		type(sheet, 'B1', '=A1');
		sheet.select(1, 0);
		sheet.paste(sheet.copySelection(true) ?? '');
		sheet.select(2, 4);
		sheet.paste('3');
		expect(sheet.getCell(2, 4)?.raw).toBe('=A1');
		sheet.select(0, 0);
		const three = sheet.copySelection() ?? '';
		sheet.select(5, 5);
		sheet.select(6, 6, true);
		sheet.paste(three);
		expect(shown(sheet, 'F6', 'G6', 'F7', 'G7')).toEqual([3, 3, 3, 3]);
	});

	it('refuses a table that does not fit, whole', () => {
		const sheet = german();
		sheet.select(25, 0);
		sheet.paste('1\t2');
		expect(sheet.refusal).toBe('no-room');
		expect(sheet.toJSON()).toEqual({});
	});

	it('keeps every character in a grid of text', () => {
		const sheet = createSpreadsheetState(5, 3, 'text');
		sheet.select(0, 0);
		sheet.paste('007\t1,50\n"a\tb"\t=1+1');
		expect(shown(sheet, 'A1', 'B1', 'A2', 'B2')).toEqual(['007', '1,50', 'a\tb', '=1+1']);
		expect(sheet.copySelection()).toBe('007\t1,50\n"a\tb"\t=1+1');
	});
});

describe('rows and columns', () => {
	const filled: SpreadsheetCells = { A1: { v: 1 }, A2: { v: 2 }, A3: { v: 3, f: '=SUM(A1:A2)' } };

	it('come and go with what the formulas read, and undo puts all back', () => {
		const sheet = createSpreadsheetState(10, 5);
		sheet.fromJSON(filled);
		sheet.select(0, 1);
		sheet.insertLines('row', 'before');
		expect(sheet.toJSON()).toEqual({ A1: { v: 1 }, A3: { v: 2 }, A4: { v: 3, f: '=SUM(A1:A3)' } });
		sheet.undo();
		sheet.selectLine('row', 1);
		sheet.deleteLines('row');
		expect(sheet.toJSON()).toEqual({ A1: { v: 1 }, A2: { v: 1, f: '=SUM(A1:A1)' } });
		sheet.undo();
		expect(sheet.toJSON()).toEqual(filled);
	});

	it('are refused where they would push filled cells out', () => {
		const sheet = createSpreadsheetState();
		sheet.fromJSON({ Z1: { v: 1 } });
		sheet.select(0, 0);
		sheet.insertLines('column', 'before');
		expect(sheet.refusal).toBe('no-room');
		expect(sheet.toJSON()).toEqual({ Z1: { v: 1 } });
	});

	it('keep a column’s width, which undo takes back too', () => {
		const sheet = createSpreadsheetState();
		sheet.select(0, 0);
		sheet.setColumnWidth(0, 200);
		sheet.insertLines('column', 'before');
		expect([sheet.widthOf(0), sheet.widthOf(1)]).toEqual([undefined, 200]);
		sheet.undo();
		sheet.undo();
		expect(sheet.widthOf(0)).toBeUndefined();
	});
});

describe('what a person is told', () => {
	it('names the cell just left when its formula has a problem or leaves text out', () => {
		const sheet = createSpreadsheetState();
		type(sheet, 'A1', 'x');
		type(sheet, 'B1', '=SUM(A1:A2)');
		sheet.moveSelection(0, 1);
		expect(sheet.remark).toMatchObject({ cell: 'B1', uncounted: 1 });
		type(sheet, 'B1', '=A1*2');
		expect(sheet.remark).toMatchObject({ cell: 'B1', problem: { reason: 'not-a-number', about: 'A1' } });
		type(sheet, 'A1', '4');
		expect(sheet.remark).toBeNull();
	});

	it('shows a number for editing in the person’s language and stores the one form', () => {
		const sheet = createSpreadsheetState(50, 26, 'values', cellNotation('de-DE'));
		type(sheet, 'A1', '1,50');
		type(sheet, 'A2', '=SUMME(A1;2,5)');
		expect(sheet.toJSON()).toEqual({ A1: { v: '1.50' }, A2: { v: 4, f: '=SUM(A1,2.5)' } });
		expect(sheet.activeCellRaw).toBe('=SUMME(A1;2,5)');
	});

	it('hands only the filled part of a whole column to the assistant', () => {
		const sheet = createSpreadsheetState();
		type(sheet, 'A2', 'x');
		sheet.selectLine('column', 0);
		expect(sheet.serializeContext().content.split('\n')).toHaveLength(6);
	});
});
