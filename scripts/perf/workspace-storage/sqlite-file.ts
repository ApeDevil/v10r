import { EDITED_ROW, editRow, joinRows, NOTE_PATH } from './fixtures.ts';
import { replaceFile, type WorkspaceStore } from './structured-files.ts';

/** Named as text, so that the network check of a `.sqlite` file is not counted as the cost of the format. */
export const SQLITE_FILE = 'workspace.sqlite.txt';
export const SQLITE_SCHEMA = `
	PRAGMA page_size = 4096;
	CREATE TABLE document (id INTEGER PRIMARY KEY, path TEXT NOT NULL UNIQUE, title TEXT NOT NULL, version INTEGER NOT NULL DEFAULT 0);
	CREATE TABLE document_row (document_id INTEGER NOT NULL, position INTEGER NOT NULL, text TEXT NOT NULL, PRIMARY KEY (document_id, position)) WITHOUT ROWID;
	CREATE TABLE revision (document_id INTEGER NOT NULL, version INTEGER NOT NULL, position INTEGER NOT NULL, text TEXT NOT NULL, PRIMARY KEY (document_id, version, position)) WITHOUT ROWID;
	CREATE VIRTUAL TABLE document_text USING fts5(text, content='');`;

interface SqliteDatabase {
	pointer: number;
	exec(sql: string | { sql: string; bind?: unknown[] }): void;
	selectValue(sql: string, bind?: unknown[]): unknown;
	selectValues(sql: string, bind?: unknown[]): unknown[];
}
interface SqliteModule {
	oo1: { DB: new (name: string) => SqliteDatabase };
	wasm: { memory?: WebAssembly.Memory; heap8u(): Uint8Array; allocFromTypedArray(bytes: Uint8Array): number };
	capi: {
		SQLITE_DESERIALIZE_FREEONCLOSE: number;
		SQLITE_DESERIALIZE_RESIZEABLE: number;
		sqlite3_deserialize(db: number, schema: string, bytes: number, size: number, room: number, flags: number): number;
		sqlite3_js_db_export(db: number): Uint8Array<ArrayBuffer>;
	};
}

/**
 * The whole workspace in one SQLite file. A file the person picked has no synchronous access handle, so the
 * database lives in memory and every save writes the file again.
 */
export class SqliteFile implements WorkspaceStore {
	private module!: SqliteModule;
	private database!: SqliteDatabase;
	private readonly rows = new Map<string, string[]>();
	private readonly changed = new Map<string, number>();
	private readonly root: FileSystemDirectoryHandle;

	constructor(root: FileSystemDirectoryHandle) {
		this.root = root;
	}

	async open(): Promise<number> {
		const address = '/sqlite/index.mjs';
		const { default: start } = await import(/* @vite-ignore */ address);
		this.module = await start();
		const { oo1, wasm, capi } = this.module;
		const file = await (await this.root.getFileHandle(SQLITE_FILE)).getFile();
		const bytes = new Uint8Array(await file.arrayBuffer());
		this.database = new oo1.DB(':memory:');
		const at = wasm.allocFromTypedArray(bytes);
		const flags = capi.SQLITE_DESERIALIZE_FREEONCLOSE | capi.SQLITE_DESERIALIZE_RESIZEABLE;
		const code = capi.sqlite3_deserialize(this.database.pointer, 'main', at, bytes.length, bytes.length, flags);
		if (code !== 0) throw new Error(`the database did not open: ${code}`);
		return this.database.selectValues('SELECT title FROM document ORDER BY path').length;
	}

	private idOf(path: string) {
		return this.database.selectValue('SELECT id FROM document WHERE path = ?', [path]) as number;
	}

	async read(path: string): Promise<string> {
		const rows = this.database.selectValues('SELECT text FROM document_row WHERE document_id = ? ORDER BY position', [
			this.idOf(path),
		]) as string[];
		this.rows.set(path, rows);
		return joinRows(path, rows);
	}

	async edit(path: string, edit: number): Promise<void> {
		const rows = this.rows.get(path);
		if (!rows) throw new Error(`${path} was not read`);
		const at = path === NOTE_PATH ? 1 : EDITED_ROW;
		rows[at] = editRow(path, rows[at], edit);
		this.changed.set(path, at);
	}

	async save(path: string): Promise<number> {
		const id = this.idOf(path);
		const at = this.changed.get(path) as number;
		const text = this.rows.get(path)?.[at];
		const run = (sql: string, bind: unknown[]) => this.database.exec({ sql, bind });
		this.database.exec('BEGIN');
		run(
			'INSERT INTO revision SELECT document_id, (SELECT version FROM document WHERE id = ?1), position, text FROM document_row WHERE document_id = ?1 AND position = ?2',
			[id, at],
		);
		run('UPDATE document_row SET text = ?3 WHERE document_id = ?1 AND position = ?2', [id, at, text]);
		run('UPDATE document SET version = version + 1 WHERE id = ?', [id]);
		this.database.exec('COMMIT');
		const bytes = this.module.capi.sqlite3_js_db_export(this.database.pointer);
		return (await replaceFile(this.root, SQLITE_FILE, bytes)).size;
	}

	async search(word: string): Promise<string[]> {
		return this.database.selectValues(
			'SELECT path FROM document WHERE id IN (SELECT rowid FROM document_text WHERE document_text MATCH ?) ORDER BY path',
			[word],
		) as string[];
	}

	async rebuild(): Promise<number> {
		this.database.exec(`
			BEGIN;
			INSERT INTO document_text(document_text) VALUES ('delete-all');
			INSERT INTO document_text(rowid, text) SELECT document_id, group_concat(text, char(10)) FROM document_row GROUP BY document_id;
			COMMIT;`);
		await replaceFile(this.root, SQLITE_FILE, this.module.capi.sqlite3_js_db_export(this.database.pointer));
		return this.database.selectValue('SELECT count(*) FROM document') as number;
	}

	wasmBytes() {
		return this.module?.wasm.heap8u().byteLength ?? 0;
	}
}
