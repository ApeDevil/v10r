/**
 * Runs a worker's packing list through the orders of events the sheet editors went through.
 *
 *   bun pattern-library/bench/state-architectures/adoption/check.ts <src/index.ts>
 */
import { resolve } from 'node:path';
import { everyOrder } from '../every-order.ts';
import {
	type EditorStatus,
	evaluated,
	type SheetEditorFactory,
	type SheetSaveAnswer,
	type Texts,
	textsOf,
} from '../sheet-editor.ts';

type ListSave = { version: number } & ({ slots: Texts } | { changed: Record<string, string | null> });

interface PackingList {
	open(): Promise<void>;
	shown(slot: string): string;
	edit(slot: string, text: string): void;
	save(): Promise<void>;
	refresh(): Promise<void>;
	recover(): void;
	keepMine(): Promise<void>;
	takeTheirs(): Promise<void>;
	status: { unsaved: boolean; conflict: string[] | 'whole list' | null; offers: number };
}

const { openPackingList } = (await import(resolve(process.argv[2]))) as {
	openPackingList(ports: object): PackingList;
};

const packingList: SheetEditorFactory = ({ load, save, storage, user, file }) => {
	const list = openPackingList({
		async load() {
			const { cells, version } = await load();
			return { slots: textsOf(cells), version };
		},
		save: (sent: ListSave): Promise<SheetSaveAnswer> =>
			save(
				'slots' in sent
					? { version: sent.version, cells: evaluated((label) => sent.slots[label], Object.keys(sent.slots)) }
					: { version: sent.version, changed: sent.changed },
			),
		storage,
		user,
		list: file,
	});
	return {
		open: () => list.open(),
		shown: (label) => list.shown(label),
		type: (label, text) => list.edit(label, text),
		commit() {},
		save: () => list.save(),
		refresh: () => list.refresh(),
		recover: () => list.recover(),
		keepMine: () => list.keepMine(),
		takeTheirs: () => list.takeTheirs(),
		get status(): EditorStatus {
			const { unsaved, conflict, offers } = list.status;
			return { unsaved, offers, conflict: conflict === 'whole list' ? 'whole sheet' : conflict };
		},
	};
};

console.log(
	JSON.stringify(
		{
			interrupted: await everyOrder(packingList, { steps: 4, tabs: 1, interruptions: true }),
			twoTabs: await everyOrder(packingList, { steps: 4, tabs: 2, interruptions: false }),
		},
		null,
		'\t',
	),
);
