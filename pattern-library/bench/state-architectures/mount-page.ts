import { flushSync, mount, unmount } from 'svelte';
import { EDITORS, type EditorName } from './editors.ts';
import { everyOrder, type Situation } from './every-order.ts';
import { runTrace, type TraceStep } from './interaction-trace.ts';
import SheetPage from './SheetPage.svelte';
import { type SheetEditor, sheetOf } from './sheet-editor.ts';
import { createSheetServer, type SheetServer } from './sheet-server.ts';

let reads = 0;
const read = (text: string) => {
	reads++;
	return text;
};

function show(editor: SheetEditor, cells: number) {
	const page = mount(SheetPage, { target: document.body, props: { editor, cells, read } });
	flushSync();
	return () => unmount(page);
}

const median = (values: number[]) => values.toSorted((a, b) => a - b)[Math.floor(values.length / 2)];

function timed(act: () => void): number {
	const start = performance.now();
	act();
	flushSync();
	return performance.now() - start;
}

async function openEditor(name: EditorName, cells: number, file: string) {
	const server = createSheetServer(sheetOf(cells));
	const wire = { server: server as SheetServer | null, next: server.load() };
	const editor = EDITORS[name]({
		load: async () => wire.next,
		save: async (save) => wire.server?.save(save) ?? { status: 'conflict' },
		storage: localStorage,
		user: 'ada',
		file,
	});
	await editor.open();
	return { server, wire, editor };
}

const held: unknown[] = [];

/** The browser's clock moves in steps of 0.1 ms, so one key is a share of several. */
const KEYS_IN_A_BURST = 10;

const sheetProbe = {
	editors: Object.keys(EDITORS) as EditorName[],

	async trace(name: EditorName, cells: number) {
		localStorage.clear();
		let texts = 0;
		const count = (records: MutationRecord[]) => {
			texts += records.filter(({ type }) => type === 'characterData').length;
		};
		const observer = new MutationObserver(count);
		observer.observe(document.body, { subtree: true, childList: true, characterData: true });
		const steps: (TraceStep & { cellsRead: number; textsWritten: number })[] = [];
		const counts: { cellsRead: number; textsWritten: number }[] = [];
		let hide = () => {};
		const costs = await runTrace(EDITORS[name], {
			cells,
			storage: localStorage,
			opened(editor) {
				hide();
				hide = show(editor, cells);
			},
			async around(_step, run) {
				flushSync();
				count(observer.takeRecords());
				reads = texts = 0;
				await run();
				flushSync();
				count(observer.takeRecords());
				counts.push({ cellsRead: reads, textsWritten: texts });
			},
		});
		for (const [at, step] of costs.entries()) steps.push({ ...step, ...counts[at] });
		hide();
		observer.disconnect();
		return steps;
	},

	async times(name: EditorName, cells: number, repeats = 12) {
		localStorage.clear();
		const { server, wire, editor } = await openEditor(name, cells, 'timed');
		const hide = show(editor, cells);
		const keys: number[] = [];
		const commits: number[] = [];
		const foreign: number[] = [];
		for (let at = 0; at < repeats; at++) {
			const burst = timed(() => {
				for (let key = 0; key < KEYS_IN_A_BURST; key++) {
					editor.type('B2', `${at} budget ${key}`);
					flushSync();
				}
			});
			keys.push(burst / KEYS_IN_A_BURST);
			commits.push(timed(() => editor.commit()));
			await editor.save();
			server.save({ changed: { C3: `theirs ${at}` }, version: server.load().version });
			wire.next = server.load();
			const start = performance.now();
			await editor.refresh();
			flushSync();
			foreign.push(performance.now() - start);
		}
		hide();
		return { key: median(keys), commit: median(commits), foreign: median(foreign) };
	},

	async hold(name: EditorName | null, cells: number, count: number) {
		held.length = 0;
		localStorage.clear();
		if (!name) return;
		for (let at = 0; at < count; at++) {
			const { wire, editor } = await openEditor(name, cells, `sheet ${at}`);
			for (const label of ['A2', 'B2', 'C2', 'D2', 'E2']) {
				editor.type(label, `edit of ${label}`);
				editor.commit();
			}
			wire.server = null;
			wire.next = { cells: {}, version: 0 };
			held.push(editor);
		}
	},

	storedCharacters: () =>
		Object.entries(localStorage).reduce((total, [key, value]) => total + key.length + String(value).length, 0),

	orders: (name: EditorName, situation: Situation) => everyOrder(EDITORS[name], situation),
};

export type SheetProbe = typeof sheetProbe;

declare global {
	interface Window {
		sheetProbe: SheetProbe;
	}
}
window.sheetProbe = sheetProbe;
