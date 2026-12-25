import type { SpreadsheetCells } from '#lib/desk/spreadsheet-cells.ts';
import {
	evaluated,
	type SheetSave,
	type SheetSaveAnswer,
	type StoredSheet,
	type Texts,
	textsOf,
} from './sheet-editor.ts';

/** A server that compares versions and takes a whole sheet or only its changed cells. */
export function createSheetServer(cells: SpreadsheetCells) {
	let stored: StoredSheet = { cells, version: 1 };

	return {
		load: (): StoredSheet => structuredClone(stored),
		save(save: SheetSave): SheetSaveAnswer {
			if (save.version !== stored.version) return { status: 'conflict' };
			const texts: Texts = 'cells' in save ? textsOf(save.cells) : textsOf(stored.cells);
			if ('changed' in save) {
				for (const [label, text] of Object.entries(save.changed)) {
					if (text === null) delete texts[label];
					else texts[label] = text;
				}
			}
			stored = { cells: evaluated((label) => texts[label], Object.keys(texts)), version: stored.version + 1 };
			return { status: 'saved', version: stored.version };
		},
		text: (label: string): string => textsOf(stored.cells)[label] ?? '',
	};
}

export type SheetServer = ReturnType<typeof createSheetServer>;

export function sheetStorage(): Storage {
	const entries = new Map<string, string>();
	return {
		get length() {
			return entries.size;
		},
		key: (index) => [...entries.keys()][index] ?? null,
		getItem: (key) => entries.get(key) ?? null,
		setItem: (key, value) => void entries.set(key, value),
		removeItem: (key) => void entries.delete(key),
		clear: () => entries.clear(),
	};
}
