import { describe, expect, it } from 'vitest';
import { documentRows, editRow, editText, joinRows, NOTE_PATH, SHEET_PATH, TABLE_PATH } from './fixtures.ts';
import { ChangedOnDisk, StructuredFiles } from './structured-files.ts';

/** A folder in memory with the two properties the store relies on: `close` alone changes a file, and time moves on. */
class MemoryFolder {
	readonly kind = 'directory';
	readonly children = new Map<string, MemoryFolder | MemoryFile>();
	readonly name: string;
	constructor(name = '') {
		this.name = name;
	}
	async getDirectoryHandle(name: string) {
		if (!this.children.has(name)) this.children.set(name, new MemoryFolder(name));
		return this.children.get(name) as MemoryFolder;
	}
	async getFileHandle(name: string, { create = false } = {}) {
		if (!this.children.has(name)) {
			if (!create) throw new DOMException(name, 'NotFoundError');
			this.children.set(name, new MemoryFile(name));
		}
		return this.children.get(name) as MemoryFile;
	}
	async removeEntry(name: string) {
		this.children.delete(name);
	}
	async *entries() {
		yield* this.children.entries();
	}
	async *keys() {
		yield* this.children.keys();
	}
}

let clock = 0;
class MemoryFile {
	readonly kind = 'file';
	readonly name: string;
	text = '';
	changedAt = 0;
	failNextClose = false;
	constructor(name: string) {
		this.name = name;
	}
	async getFile() {
		const { text, changedAt } = this;
		return { size: text.length, lastModified: changedAt, text: async () => text };
	}
	async createWritable() {
		let waiting = '';
		return {
			write: async (part: string) => {
				waiting += part;
			},
			close: async () => {
				if (this.failNextClose) throw new DOMException('disk full', 'QuotaExceededError');
				this.put(waiting);
			},
		};
	}
	put(text: string) {
		this.text = text;
		this.changedAt = ++clock;
	}
}

async function workspace() {
	const root = new MemoryFolder();
	const documents = await root.getDirectoryHandle('documents');
	const note = await documents.getFileHandle('note-00042.md', { create: true });
	note.put('# Tides\n\nfirst text');
	const other = await documents.getFileHandle('other.md', { create: true });
	other.put('# Other\n\nharbour');
	const store = new StructuredFiles(root as unknown as FileSystemDirectoryHandle);
	expect(await store.rebuild()).toBe(2);
	await store.read(NOTE_PATH);
	return { root, documents, note, other, store };
}

describe('a workspace of ordinary files', () => {
	it('keeps the earlier text before it replaces the file', async () => {
		const { root, note, store } = await workspace();
		await store.edit(NOTE_PATH, 1);
		await store.save(NOTE_PATH);
		expect(note.text).toBe('# Tides\nedit 1\nfirst text');
		expect(await store.revisions(NOTE_PATH)).toEqual(['00000001.txt']);
		const revisions = await (await (await root.getDirectoryHandle('.workspace')).getDirectoryHandle('revisions'))
			.getDirectoryHandle('documents')
			.then((folder) => folder.getDirectoryHandle('note-00042.md'));
		expect((await revisions.getFileHandle('00000001.txt')).text).toBe('# Tides\n\nfirst text');
	});

	it('keeps ten earlier texts, the newest ones', async () => {
		const { store } = await workspace();
		for (let edit = 1; edit <= 13; edit++) {
			await store.edit(NOTE_PATH, edit);
			await store.save(NOTE_PATH);
		}
		const names = await store.revisions(NOTE_PATH);
		expect(names).toHaveLength(10);
		expect([names[0], names.at(-1)]).toEqual(['00000004.txt', '00000013.txt']);
	});

	it('refuses to save over a file that another program changed', async () => {
		const { note, store } = await workspace();
		await store.edit(NOTE_PATH, 1);
		note.put('written elsewhere');
		await expect(store.save(NOTE_PATH)).rejects.toBeInstanceOf(ChangedOnDisk);
		expect(note.text).toBe('written elsewhere');
	});

	it('leaves the old text and allows another try when the disk refuses', async () => {
		const { note, store } = await workspace();
		await store.edit(NOTE_PATH, 1);
		note.failNextClose = true;
		await expect(store.save(NOTE_PATH)).rejects.toThrow('disk full');
		expect(note.text).toBe('# Tides\n\nfirst text');
		note.failNextClose = false;
		await store.save(NOTE_PATH);
		expect(note.text).toContain('edit 1');
	});

	it('rereads only files that differ from the listing and forgets removed ones', async () => {
		const { documents, other, store } = await workspace();
		expect(await store.reconcile()).toBe(0);
		other.put('# Other\n\nlighthouse');
		expect(await store.reconcile()).toBe(1);
		expect(await store.search('lighthouse')).toEqual(['documents/other.md']);
		await documents.removeEntry('other.md');
		await store.reconcile();
		expect(await store.search('lighthouse')).toEqual([]);
	});

	it('finds the same documents with and without the text copy', async () => {
		const { store } = await workspace();
		expect(await store.search('harbour')).toEqual(await store.scan('harbour'));
	});
});

describe('both stores make the same edit', () => {
	const table = Array.from({ length: 600 }, (_, row) => `${row},a,1.00`).join('\n');
	const cells = Object.fromEntries(
		Array.from({ length: 1_200 }, (_, at) => [`${at % 2 ? 'B' : 'A'}${Math.floor(at / 2) + 1}`, { v: at }]),
	);
	it.each([
		[NOTE_PATH, '# Tides\n\nfirst', 1],
		[TABLE_PATH, table, 500],
		[SHEET_PATH, JSON.stringify({ cells }), 500],
	])('%s', (path, text, at) => {
		const rows = documentRows(path, text);
		rows[at] = editRow(path, rows[at], 7);
		const whole = editText(path, text, 7);
		expect(joinRows(path, rows)).toBe(whole);
		expect(whole).not.toBe(text);
	});
});
