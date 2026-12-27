import { editText } from './fixtures.ts';

export interface ListedFile {
	size: number;
	lastModified: number;
	title: string;
}
export type FileListing = Record<string, ListedFile>;

/** What both compared stores can do. `save` answers with the bytes it wrote. */
export interface WorkspaceStore {
	open(): Promise<number>;
	read(path: string): Promise<string>;
	edit(path: string, edit: number): Promise<void>;
	save(path: string): Promise<number>;
	search(word: string): Promise<string[]>;
	rebuild(): Promise<number>;
	wasmBytes(): number;
}

export class ChangedOnDisk extends Error {}

const LISTING = '.workspace/listing.json';
const TEXT_COPY = '.workspace/text.json';
const FILES_AT_ONCE = 32;
const KEPT_REVISIONS = 10;

async function folderAt(root: FileSystemDirectoryHandle, names: string[]) {
	let folder = root;
	for (const name of names) folder = await folder.getDirectoryHandle(name, { create: true });
	return folder;
}

async function fileAt(root: FileSystemDirectoryHandle, path: string, create = false) {
	const names = path.split('/');
	const name = names.pop() as string;
	return (await folderAt(root, names)).getFileHandle(name, { create });
}

/**
 * `createWritable` fills a hidden copy; `close` puts it in place of the file, so a reader sees the old or the new text.
 * Chromium 159 asks Safe Browsing over the network about names that do not end like text; see README.md.
 */
export async function replaceFile(
	root: FileSystemDirectoryHandle,
	path: string,
	content: string | Uint8Array<ArrayBuffer>,
) {
	const handle = await fileAt(root, path, true);
	const writable = await handle.createWritable();
	await writable.write(content);
	await writable.close();
	return handle.getFile();
}

const titleOf = (text: string) => text.slice(0, 120).split('\n', 1)[0].replace(/^#\s*/, '');

/** One ordinary file per document, whole earlier versions beside them, and two helper files that can be thrown away. */
export class StructuredFiles implements WorkspaceStore {
	private listing: FileListing = {};
	private texts: Map<string, string> | null = null;
	private readonly opened = new Map<string, { committed: string; current: string; seen: ListedFile }>();
	private readonly root: FileSystemDirectoryHandle;

	constructor(root: FileSystemDirectoryHandle) {
		this.root = root;
	}

	async open(): Promise<number> {
		this.listing = JSON.parse(await (await (await fileAt(this.root, LISTING)).getFile()).text());
		return Object.keys(this.listing).length;
	}

	/** Each question to the browser about a file waits for its other process, so many are asked at once. */
	private async eachDocument(visit: (path: string, file: File) => Promise<void>): Promise<void> {
		const folder = await folderAt(this.root, ['documents']);
		const handles: FileSystemFileHandle[] = [];
		for await (const [name, handle] of folder.entries())
			if (handle.kind === 'file' && !name.endsWith('.crswap')) handles.push(handle as FileSystemFileHandle);
		const next = handles.values();
		const visitRest = async () => {
			for (const handle of next) await visit(`documents/${handle.name}`, await handle.getFile());
		};
		await Promise.all(Array.from({ length: FILES_AT_ONCE }, visitRest));
	}

	/** Reads size and time of every file, and the text of those that differ from the listing. */
	async reconcile(): Promise<number> {
		const next: FileListing = {};
		let reread = 0;
		await this.eachDocument(async (path, file) => {
			const known = this.listing[path];
			if (known?.size === file.size && known.lastModified === file.lastModified) next[path] = known;
			else {
				reread++;
				const text = await file.text();
				next[path] = { size: file.size, lastModified: file.lastModified, title: titleOf(text) };
				this.texts?.set(path, text);
			}
		});
		for (const path of this.texts?.keys() ?? []) if (!next[path]) this.texts?.delete(path);
		this.listing = next;
		return reread;
	}

	async rebuild(): Promise<number> {
		this.listing = {};
		this.texts = new Map();
		const count = await this.reconcile();
		await this.writeListing();
		await replaceFile(this.root, TEXT_COPY, JSON.stringify([...this.texts]));
		return count;
	}

	async writeListing(): Promise<number> {
		return (await replaceFile(this.root, LISTING, JSON.stringify(this.listing))).size;
	}

	async read(path: string): Promise<string> {
		const file = await (await fileAt(this.root, path)).getFile();
		const text = await file.text();
		const seen = { size: file.size, lastModified: file.lastModified, title: titleOf(text) };
		this.opened.set(path, { committed: text, current: text, seen });
		return text;
	}

	async edit(path: string, edit: number): Promise<void> {
		const document = this.held(path);
		document.current = editText(path, document.current, edit);
	}

	async save(path: string): Promise<number> {
		const document = this.held(path);
		const onDisk = await (await fileAt(this.root, path)).getFile();
		if (onDisk.size !== document.seen.size || onDisk.lastModified !== document.seen.lastModified)
			throw new ChangedOnDisk(path);
		const revision = await this.keepRevision(path, document.committed);
		const saved = await replaceFile(this.root, path, document.current);
		document.committed = document.current;
		document.seen = { size: saved.size, lastModified: saved.lastModified, title: titleOf(document.current) };
		this.listing[path] = document.seen;
		this.texts?.set(path, document.current);
		return revision + saved.size;
	}

	private held(path: string) {
		const document = this.opened.get(path);
		if (!document) throw new Error(`${path} was not read`);
		return document;
	}

	async revisions(path: string): Promise<string[]> {
		const names: string[] = [];
		const folder = await folderAt(this.root, ['.workspace', 'revisions', ...path.split('/')]);
		for await (const name of folder.keys()) if (!name.endsWith('.crswap')) names.push(name);
		return names.sort();
	}

	private async keepRevision(path: string, text: string): Promise<number> {
		const names = await this.revisions(path);
		const next = Number.parseInt(names.at(-1) ?? '0', 10) + 1;
		const folder = `.workspace/revisions/${path}`;
		const { size } = await replaceFile(this.root, `${folder}/${String(next).padStart(8, '0')}.txt`, text);
		const kept = await folderAt(this.root, folder.split('/'));
		for (const name of names.slice(0, Math.max(0, names.length + 1 - KEPT_REVISIONS))) await kept.removeEntry(name);
		return size;
	}

	/** Reads every document. */
	async scan(word: string): Promise<string[]> {
		const found: string[] = [];
		await this.eachDocument(async (path, file) => {
			if ((await file.text()).includes(word)) found.push(path);
		});
		return found.sort();
	}

	/** Reads the text copy once, then searches in memory. */
	async search(word: string): Promise<string[]> {
		this.texts ??= new Map(JSON.parse(await (await (await fileAt(this.root, TEXT_COPY)).getFile()).text()));
		const found: string[] = [];
		for (const [path, text] of this.texts) if (text.includes(word)) found.push(path);
		return found.sort();
	}

	wasmBytes() {
		return 0;
	}
}
