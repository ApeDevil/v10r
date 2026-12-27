export type WorkspaceKind = 'small' | 'many' | 'sheet' | 'table';
export interface FixtureDocument {
	path: string;
	text: string;
}

export const NOTE_PATH = 'documents/note-00042.md';
export const SHEET_PATH = 'documents/budget.sheet.json';
export const TABLE_PATH = 'documents/measurements.csv';
export const RARE_WORD = 'zirconiumkeel';
export const EDITED_ROW = 500;

const NOTE_COUNT: Record<WorkspaceKind, number> = { small: 100, many: 5_000, sheet: 100, table: 100 };
const NOTE_BYTES: Record<WorkspaceKind, number> = { small: 2_048, many: 4_096, sheet: 2_048, table: 2_048 };
const SYLLABLES = ['ba', 'ko', 'ri', 'ta', 'me', 'lu', 'sen', 'dor', 'vi', 'pan', 'gra', 'nel'];

function seededRandom(seed: number) {
	let state = seed;
	return () => {
		state = (Math.imul(state, 1_664_525) + 1_013_904_223) >>> 0;
		return state / 2 ** 32;
	};
}

function noteText(position: number, bytes: number, random: () => number): string {
	const word = () => Array.from({ length: 3 }, () => SYLLABLES[Math.floor(random() * SYLLABLES.length)]).join('');
	let text = `# Note ${position} ${word()}\n\n`;
	if (position % 40 === 2) text += `${RARE_WORD}\n\n`;
	while (text.length < bytes) text += `${word()} ${word()} ${word()} ${word()} ${word()} ${word()}.\n`;
	return text;
}

function sheetText(random: () => number): string {
	const cells: Record<string, { v: number | string; f?: string }> = {};
	for (let row = 1; row <= 1_000; row++)
		for (let column = 0; column < 26; column++) {
			const label = `${String.fromCharCode(65 + column)}${row}`;
			cells[label] =
				column === 25 ? { v: 0, f: `=SUM(A${row}:Y${row})` } : { v: Math.round(random() * 1_000_000) / 100 };
		}
	return JSON.stringify({ cells });
}

function tableText(random: () => number): string {
	const rows = ['id,site,a,b,c,d,e,f,g,h'];
	for (let row = 1; row <= 100_000; row++)
		rows.push(`${row},site-${row % 97},${Array.from({ length: 8 }, () => (random() * 1000).toFixed(2)).join(',')}`);
	return rows.join('\n');
}

export function* fixtureDocuments(kind: WorkspaceKind): Generator<FixtureDocument> {
	const random = seededRandom(600);
	for (let position = 0; position < NOTE_COUNT[kind]; position++)
		yield {
			path: `documents/note-${String(position).padStart(5, '0')}.md`,
			text: noteText(position, NOTE_BYTES[kind], random),
		};
	if (kind === 'sheet') yield { path: SHEET_PATH, text: sheetText(random) };
	if (kind === 'table') yield { path: TABLE_PATH, text: tableText(random) };
}

export const editedPath = (kind: WorkspaceKind) =>
	kind === 'sheet' ? SHEET_PATH : kind === 'table' ? TABLE_PATH : NOTE_PATH;

/** A sheet is split by spreadsheet row and a table by line, so a row store can replace one row alone. */
export function documentRows(path: string, text: string): string[] {
	if (path !== SHEET_PATH) return text.split('\n');
	const rows: Record<string, unknown>[] = [];
	for (const [label, cell] of Object.entries(JSON.parse(text).cells)) {
		const row = Number(label.slice(1)) - 1;
		rows[row] ??= {};
		rows[row][label] = cell;
	}
	return rows.map((row) => JSON.stringify(row));
}

export function joinRows(path: string, rows: string[]): string {
	if (path !== SHEET_PATH) return rows.join('\n');
	return JSON.stringify({ cells: Object.assign({}, ...rows.map((row) => JSON.parse(row))) });
}

export function editRow(path: string, row: string, edit: number): string {
	if (path === SHEET_PATH) {
		const cells = JSON.parse(row);
		cells[`B${EDITED_ROW + 1}`] = { v: edit };
		return JSON.stringify(cells);
	}
	if (path === TABLE_PATH) return row.replace(/,[^,]*$/, `,${edit}`);
	return `edit ${edit}`;
}

/** The same edit as `editRow`, for a store that holds the document whole. */
export function editText(path: string, text: string, edit: number): string {
	if (path === SHEET_PATH) {
		const sheet = JSON.parse(text);
		sheet.cells[`B${EDITED_ROW + 1}`] = { v: edit };
		return JSON.stringify(sheet);
	}
	const lines = text.split('\n');
	const at = path === TABLE_PATH ? EDITED_ROW : 1;
	lines[at] = editRow(path, lines[at], edit);
	return lines.join('\n');
}
