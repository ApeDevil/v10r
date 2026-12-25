import { createSpreadsheetState } from '#lib/components/desk/panels/spreadsheet/spreadsheet.state.svelte.ts';
import { createSpreadsheetDrafts } from '#lib/components/desk/panels/spreadsheet/spreadsheet-drafts.ts';
import { parseCellRef } from '#lib/desk/formula.ts';
import type { SpreadsheetCells } from '#lib/desk/spreadsheet-cells.ts';
import { createDocumentAutosave, type DocumentRebase } from '#lib/state/document-autosave.ts';
import { canonicalJson } from '#lib/utils/canonical-json.ts';
import type { EditorStatus, SheetEditorFactory } from './sheet-editor.ts';

const LATER = 2 ** 31 - 1;

const sameCell = (a: unknown, b: unknown) => canonicalJson(a ?? null) === canonicalJson(b ?? null);

/** Changes of different cells are joined; a cell both sides changed keeps the local text. */
export const joinCells: DocumentRebase<SpreadsheetCells> = (base, local, remote) => {
	if (base === undefined) return null;
	const joined = { ...remote };
	for (const label of new Set([...Object.keys(base), ...Object.keys(local)])) {
		if (sameCell(base[label], local[label])) continue;
		if (label in local) joined[label] = local[label];
		else delete joined[label];
	}
	return joined;
};

/** The Desk's own modules, wired as `spreadsheet-session.svelte.ts` wires them. */
export function currentEditor(join?: DocumentRebase<SpreadsheetCells>): SheetEditorFactory {
	return ({ load, save, storage, user, file }) => {
		const sheet = createSpreadsheetState();
		const autosave = createDocumentAutosave<SpreadsheetCells>({
			drafts: createSpreadsheetDrafts(() => storage, user, file, crypto.randomUUID()),
			apply: (cells) => sheet.fromJSON(cells),
			load: async () => {
				const { cells, version } = await load();
				return { content: cells, version };
			},
			save: ({ content, version }) => save({ cells: content, version }),
			delayMs: LATER,
		});
		sheet.onChange(autosave.change, autosave.stage);
		const at = (label: string) => parseCellRef(label) as { col: number; row: number };

		return {
			open: autosave.refresh,
			refresh: autosave.refresh,
			save: autosave.flush,
			shown(label) {
				const { col, row } = at(label);
				const cell = sheet.cells.get(`${col},${row}`);
				return cell?.error ?? String(cell?.value ?? '');
			},
			type(label, text) {
				const { col, row } = at(label);
				if (!sheet.isActiveCell(col, row)) sheet.select(col, row);
				if (!sheet.editing) sheet.startEditing();
				sheet.editValue = text;
			},
			commit: sheet.commitEdit,
			recover: () => autosave.recover(autosave.snapshot.recovery[0]),
			async keepMine() {
				if (join) await autosave.rebase(join);
			},
			takeTheirs: autosave.discardAndReload,
			get status(): EditorStatus {
				const { unsaved, conflict, recovery } = autosave.snapshot;
				return { unsaved, conflict: conflict ? 'whole sheet' : null, offers: recovery.length };
			},
		};
	};
}
