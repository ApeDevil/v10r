import { type SheetEditor, type SheetEditorFactory, sheetOf } from './sheet-editor.ts';
import { createSheetServer } from './sheet-server.ts';

export interface Cost {
	/** Characters of JSON the editor sent, and wrote to the device. */
	sent: number;
	backedUp: number;
	saves: number;
	backups: number;
	/** What the person had to do beyond editing. */
	decisions: number;
	retyped: number;
}

export interface TraceStep {
	name: string;
	cost: Cost;
}

const TYPED = 'a new budget';

/** The same fifteen edits, saves, foreign writes and one crash for every editor; `around` measures each step. */
export async function runTrace(
	create: SheetEditorFactory,
	{
		cells,
		storage,
		opened = () => {},
		around = (_name, step) => step(),
	}: {
		cells: number;
		storage: Storage;
		opened?: (editor: SheetEditor) => void;
		around?: (name: string, step: () => Promise<void>) => Promise<void>;
	},
): Promise<TraceStep[]> {
	const server = createSheetServer(sheetOf(cells));
	const none = (): Cost => ({ sent: 0, backedUp: 0, saves: 0, backups: 0, decisions: 0, retyped: 0 });
	let cost = none();
	const steps: TraceStep[] = [];
	const counted: Storage = {
		get length() {
			return storage.length;
		},
		key: (index) => storage.key(index),
		getItem: (key) => storage.getItem(key),
		setItem(key, value) {
			cost.backups++;
			cost.backedUp += value.length;
			storage.setItem(key, value);
		},
		removeItem: (key) => storage.removeItem(key),
		clear: () => storage.clear(),
	};
	const openPage = async () => {
		const next = create({
			load: async () => server.load(),
			async save(save) {
				cost.saves++;
				cost.sent += JSON.stringify(save).length;
				return server.save(save);
			},
			storage: counted,
			user: 'ada',
			file: 'budget',
		});
		await next.open();
		opened(next);
		return next;
	};
	let editor: SheetEditor;

	const type = (label: string, text: string) => {
		for (let length = 1; length <= text.length; length++) editor.type(label, text.slice(0, length));
		editor.commit();
	};
	const elsewhere = (label: string, text: string) => {
		const { version } = server.load();
		server.save({ changed: { [label]: text }, version });
	};
	const saveAll = async (mine: Record<string, string>) => {
		await editor.save();
		if (editor.status.conflict) {
			cost.decisions++;
			await editor.keepMine();
		}
		if (editor.status.conflict) {
			await editor.takeTheirs();
			for (const [label, text] of Object.entries(mine)) {
				if (server.text(label) === text) continue;
				cost.retyped++;
				type(label, text);
			}
			await editor.save();
		}
	};
	const step = async (name: string, run: () => Promise<void>, wanted: Record<string, string> = {}) => {
		cost = none();
		await around(name, run);
		for (const [label, text] of Object.entries(wanted)) {
			if (server.text(label) !== text) throw new Error(`${name}: ${label} is ${server.text(label)}, not ${text}`);
			if (editor.shown(label) !== text) throw new Error(`${name}: ${label} shows ${editor.shown(label)}, not ${text}`);
		}
		steps.push({ name, cost });
	};

	await step('open', async () => {
		editor = await openPage();
	});
	await step('type 12 characters into a cell', async () => type('B2', TYPED));
	await step('save it', () => editor.save(), { B2: TYPED });
	const ten = Object.fromEntries(Array.from('CDEFGHIJKL', (column, at) => [`${column}2`, `item ${at}`]));
	await step(
		'edit ten cells and save',
		async () => {
			for (const [label, text] of Object.entries(ten)) type(label, text);
			await editor.save();
		},
		ten,
	);
	await step(
		'take in a cell somebody else changed',
		async () => {
			elsewhere('B3', 'theirs');
			await editor.refresh();
		},
		{ B3: 'theirs' },
	);
	await step(
		'save after somebody else changed a different cell',
		async () => {
			type('C3', 'mine');
			elsewhere('D3', 'theirs');
			await saveAll({ C3: 'mine' });
		},
		{ C3: 'mine', D3: 'theirs' },
	);
	await step(
		'save after somebody else changed the same cell',
		async () => {
			type('E3', 'mine');
			elsewhere('E3', 'theirs');
			await saveAll({ E3: 'mine' });
		},
		{ E3: 'mine' },
	);
	await step(
		'crash with three edits, somebody else changes a cell, reopen',
		async () => {
			const mine = { F3: 'one', G3: 'two', H3: 'three' };
			for (const [label, text] of Object.entries(mine)) type(label, text);
			elsewhere('I3', 'theirs');
			editor = await openPage();
			cost.decisions++;
			editor.recover();
			await saveAll(mine);
		},
		{ F3: 'one', G3: 'two', H3: 'three', I3: 'theirs' },
	);
	return steps;
}
