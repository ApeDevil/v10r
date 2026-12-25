import { flushSync } from 'svelte';

export interface Row {
	id: number;
	name: string;
	value: number;
}

type Edit = (rows: Row[]) => Row[];

export interface ListPage {
	edit: (name: EditName) => void;
	take: () => { slices: number; contents: number };
}

declare global {
	interface Window {
		listPage: ListPage;
	}
}

let slices = 0;
let contents = 0;
let nextId = 1_000_000;

export const rowsOf = (count: number): Row[] =>
	Array.from({ length: count }, (_, id) => ({ id, name: `Row ${id}`, value: (id * 7919) % 1000 }));

const added = (): Row => ({ id: nextId++, name: `Row ${nextId}`, value: 0 });
const changed = (rows: Row[], at: number) => rows.with(at, { ...rows[at], value: rows[at].value + 1 });

const EDITS = {
	'change a visible row': (rows) => changed(rows, 5),
	'change a row out of view': (rows) => changed(rows, rows.length - 5),
	'append a row': (rows) => [...rows, added()],
	'insert a row at the top': (rows) => [added(), ...rows],
	'remove a visible row': (rows) => rows.toSpliced(5, 1),
} satisfies Record<string, Edit>;

export type EditName = keyof typeof EDITS;

export function countContent(text: string): string {
	contents++;
	return text;
}

export function countSlice(rows: Row[]): Row[] {
	rows.slice = (...range) => {
		slices++;
		return Array.prototype.slice.apply(rows, range) as Row[];
	};
	return rows;
}

export function publish(apply: (next: Edit) => void): void {
	window.listPage = {
		edit: (name) => flushSync(() => apply(EDITS[name])),
		take: () => {
			const seen = { slices, contents };
			slices = 0;
			contents = 0;
			return seen;
		},
	};
}
