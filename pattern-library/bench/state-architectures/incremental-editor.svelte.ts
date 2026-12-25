import { SvelteMap } from 'svelte/reactivity';
import type { CellValue } from '#lib/desk/formula.ts';
import { createDocumentDrafts } from '#lib/state/document-drafts.ts';
import { type Changes, createKeyedChanges, isChanges, type KeyedPart } from './keyed-changes.ts';
import { type EditorStatus, evaluated, type SheetEditorFactory, textsOf } from './sheet-editor.ts';

/** `wire` says what a save carries: the changed cells, or the whole sheet as the Desk's endpoint expects it. */
export const incrementalEditor =
	(wire: 'changed cells' | 'whole sheet' = 'changed cells'): SheetEditorFactory =>
	({ load, save, storage, user, file }) => {
		const cells = new SvelteMap<string, { text: string; value: CellValue }>();
		const textAt = (label: string) => cells.get(label)?.text;

		const document = createKeyedChanges({
			async load() {
				const stored = await load();
				return { parts: textsOf(stored.cells), version: stored.version };
			},
			save(changed, version) {
				if (wire === 'changed cells') return save({ changed, version });
				const { contested } = document.snapshot;
				const settled = (label: string) => (contested.has(label) ? (contested.get(label) ?? undefined) : textAt(label));
				return save({ cells: evaluated(settled, new Set([...cells.keys(), ...contested.keys()])), version });
			},
			drafts: createDocumentDrafts<Changes>(() => storage, {
				namespace: 'sheet-changes',
				userId: user,
				fileId: file,
				writerId: crypto.randomUUID(),
				accepts: isChanges,
			}),
			read: (label) => textAt(label) ?? null,
			keys: () => cells.keys(),
			write(parts: Map<string, KeyedPart>) {
				for (const [label, text] of parts) {
					if (text === null) cells.delete(label);
					else cells.set(label, { text, value: null });
				}
				for (const [label, { v }] of Object.entries(evaluated(textAt, cells.keys()))) {
					const cell = cells.get(label);
					if (cell && cell.value !== v) cells.set(label, { ...cell, value: v });
				}
			},
		});

		return {
			open: document.refresh,
			refresh: document.refresh,
			save: document.flush,
			shown: (label) => String(cells.get(label)?.value ?? ''),
			type: (label, text) => document.type(label, text.trim() || null),
			commit: document.commit,
			recover: () => void document.recover(document.snapshot.recovery[0]),
			keepMine: document.keepMine,
			async takeTheirs() {
				document.takeTheirs();
			},
			get status(): EditorStatus {
				const { unsaved, contested, recovery } = document.snapshot;
				return { unsaved, conflict: contested.size > 0 ? [...contested.keys()] : null, offers: recovery.length };
			},
		};
	};
