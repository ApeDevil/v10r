import { type EditorStatus, evaluated, type SheetEditorFactory, type Texts, textsOf } from './sheet-editor.ts';

/** The least that still edits, saves and survives a reload: one value, one draft, one flag. */
export const minimalEditor: SheetEditorFactory = ({ load, save, storage, user, file }) => {
	const slot = `sheet:${encodeURIComponent(user)}:${encodeURIComponent(file)}`;
	let texts = $state.raw<Texts>({});
	const cells = $derived(evaluated((label) => texts[label], Object.keys(texts)));
	let version = 0;
	let saved: Texts = {};
	let conflict = false;
	let draft: { texts: Texts; version: number } | null = null;

	const show = (next: Texts, at: number) => {
		texts = saved = next;
		version = at;
		conflict = false;
	};
	const reload = async () => {
		const stored = await load();
		show(textsOf(stored.cells), stored.version);
	};

	return {
		async open() {
			await reload();
			draft = JSON.parse(storage.getItem(slot) ?? 'null');
		},
		async refresh() {
			if (texts === saved) await reload();
		},
		shown(label) {
			return String(cells[label]?.v ?? '');
		},
		type(label, text) {
			const { [label]: _, ...others } = texts;
			texts = text === '' ? others : { ...others, [label]: text };
			storage.setItem(slot, JSON.stringify({ texts, version }));
		},
		commit() {},
		async save() {
			while (texts !== saved && !conflict) {
				const sent = texts;
				const answer = await save({ cells, version }).catch(() => null);
				if (!answer) return;
				if (answer.status === 'conflict') conflict = true;
				else {
					version = answer.version;
					saved = sent;
					if (texts === sent) storage.removeItem(slot);
				}
			}
		},
		recover() {
			if (!draft) return;
			({ texts } = draft);
			conflict = draft.version !== version;
			draft = null;
		},
		async keepMine() {},
		async takeTheirs() {
			await reload();
			storage.removeItem(slot);
		},
		get status(): EditorStatus {
			return { unsaved: texts !== saved, conflict: conflict ? 'whole sheet' : null, offers: draft ? 1 : 0 };
		},
	};
};
