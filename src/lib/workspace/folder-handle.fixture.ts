/** A folder on a pretend disk with the answers Chromium gives, as `scripts/workspace/folder-access` observed them. */

interface DiskFile {
	kind: 'file';
	name: string;
	content: Uint8Array;
	lastModified: number;
}
interface DiskFolder {
	kind: 'directory';
	name: string;
	entries: Map<string, DiskFile | DiskFolder>;
}

const refusal = (name: string) => new DOMException('refused by the pretend disk', name);
const isFolder = (entry: DiskFile | DiskFolder | undefined): entry is DiskFolder => entry?.kind === 'directory';

export class PretendDisk {
	readonly root: DiskFolder = { kind: 'directory', name: '', entries: new Map() };
	permission: 'granted' | 'prompt' | 'denied' = 'granted';
	/** What a person clicks when the browser asks again. */
	answerToQuestion: 'granted' | 'denied' = 'granted';
	questions = 0;
	failWritesWith: string | null = null;
	failWhen: 'open' | 'write' | 'close' = 'write';
	/** Limits `failWritesWith` to the files whose path matches. */
	failOnly: RegExp | null = null;
	/** The page is gone after this many changes: whatever it still tries reaches the disk no more. */
	changesUntilCrash = Number.POSITIVE_INFINITY;
	/** Writes go straight into the file, as on Android, so a crash leaves the half that was written. */
	tearsWrites = false;
	/** Runs when a save has written its text and not yet finished it. */
	whileWriting: ((path: string) => void) | null = null;
	changes = 0;
	/** Reads made through `getFile`, by path. */
	readonly opened: string[] = [];
	/** Files whose content was read, and not only their size. */
	readonly contentsRead: string[] = [];
	private readonly ignoresCase: boolean;

	constructor({ ignoresCase = false } = {}) {
		this.ignoresCase = ignoresCase;
	}

	private keyOf = (folder: DiskFolder, name: string) =>
		this.ignoresCase
			? ([...folder.entries.keys()].find((key) => key.toLowerCase() === name.toLowerCase()) ?? name)
			: name;

	find(path: string): DiskFile | DiskFolder | undefined {
		let entry: DiskFile | DiskFolder | undefined = this.root;
		for (const name of path.split('/').filter(Boolean)) {
			if (!isFolder(entry)) return undefined;
			entry = entry.entries.get(this.keyOf(entry, name));
		}
		return entry;
	}

	private folderFor(path: string): DiskFolder {
		let folder = this.root;
		for (const name of path.split('/').filter(Boolean)) {
			const key = this.keyOf(folder, name);
			const next = folder.entries.get(key) ?? { kind: 'directory' as const, name, entries: new Map() };
			if (!isFolder(next)) throw new Error('A file is in the way.');
			folder.entries.set(key, next);
			folder = next;
		}
		return folder;
	}

	/** Another program creates a folder or writes a file. */
	put(path: string, text?: string) {
		if (text === undefined) return void this.folderFor(path);
		const slash = path.lastIndexOf('/');
		const folder = this.folderFor(path.slice(0, Math.max(slash, 0)));
		const name = path.slice(slash + 1);
		const content = new TextEncoder().encode(text);
		folder.entries.set(this.keyOf(folder, name), { kind: 'file', name, content, lastModified: Date.now() });
	}

	rename(from: string, to: string) {
		const slash = from.lastIndexOf('/');
		const folder = this.folderFor(from.slice(0, Math.max(slash, 0)));
		const entry = this.find(from);
		if (!entry) throw new Error('Nothing to rename.');
		folder.entries.delete(entry.name);
		entry.name = to;
		folder.entries.set(to, entry);
	}

	delete(path: string) {
		const slash = path.lastIndexOf('/');
		this.folderFor(path.slice(0, Math.max(slash, 0))).entries.delete(path.slice(slash + 1));
	}

	contents(): Record<string, string> {
		const found: Record<string, string> = {};
		const walk = (folder: DiskFolder, prefix: string) => {
			if (folder.entries.size === 0 && prefix) found[prefix] = '';
			for (const [name, entry] of folder.entries) {
				if (isFolder(entry)) walk(entry, `${prefix}${name}/`);
				else found[prefix + name] = new TextDecoder('utf-8', { ignoreBOM: true }).decode(entry.content);
			}
		};
		walk(this.root, '');
		return found;
	}

	/** Like a real handle this is a path: it finds whatever stands there now. */
	folder(path: string): FileSystemDirectoryHandle {
		const at = () => {
			this.requireAccess();
			const entry = this.find(path);
			if (!isFolder(entry)) throw refusal(entry ? 'TypeMismatchError' : 'NotFoundError');
			return entry;
		};
		const pathOf = (name: string) => (path ? `${path}/${name}` : name);
		const child = (name: string, kind: 'file' | 'directory', create: boolean) => {
			const folder = at();
			const key = this.keyOf(folder, name);
			const existing = folder.entries.get(key);
			if (existing && existing.kind !== kind) throw refusal('TypeMismatchError');
			if (existing) return;
			if (!create) throw refusal('NotFoundError');
			this.requireWrites('open', pathOf(name));
			this.change();
			at().entries.set(
				key,
				kind === 'file'
					? { kind, name, content: new Uint8Array(), lastModified: Date.now() }
					: { kind, name, entries: new Map() },
			);
		};
		const disk = this;
		const handle = {
			kind: 'directory',
			name: path.slice(path.lastIndexOf('/') + 1),
			async getDirectoryHandle(name: string, { create = false } = {}) {
				child(name, 'directory', create);
				return disk.folder(pathOf(name));
			},
			async getFileHandle(name: string, { create = false } = {}) {
				child(name, 'file', create);
				return disk.file(pathOf(name));
			},
			async removeEntry(name: string, { recursive = false } = {}) {
				const folder = at();
				disk.requireWrites('open', pathOf(name));
				const key = disk.keyOf(folder, name);
				const entry = folder.entries.get(key);
				if (!entry) throw refusal('NotFoundError');
				if (isFolder(entry) && entry.entries.size > 0 && !recursive) throw refusal('InvalidModificationError');
				disk.change();
				folder.entries.delete(key);
			},
			async *entries() {
				for (const [name, entry] of [...at().entries])
					yield [name, isFolder(entry) ? disk.folder(pathOf(name)) : disk.file(pathOf(name))];
			},
			async *keys() {
				yield* [...at().entries.keys()];
			},
			queryPermission: async () => this.permission,
			requestPermission: async () => {
				this.questions += 1;
				if (this.answerToQuestion === 'granted') this.permission = 'granted';
				return this.permission;
			},
		};
		return handle as unknown as FileSystemDirectoryHandle;
	}

	private file(path: string): FileSystemFileHandle {
		let current = path;
		const at = () => {
			this.requireAccess();
			const entry = this.find(current);
			if (!entry) throw refusal('NotFoundError');
			if (isFolder(entry)) throw refusal('TypeMismatchError');
			return entry;
		};
		const disk = this;
		const handle = {
			kind: 'file',
			get name() {
				return current.slice(current.lastIndexOf('/') + 1);
			},
			async getFile() {
				const { name, content, lastModified } = at();
				disk.opened.push(current);
				const path = current;
				const file = new File([content.slice()], name, { lastModified });
				const reading =
					<T>(read: () => T) =>
					() => {
						disk.contentsRead.push(path);
						return read.call(file);
					};
				return Object.assign(file, {
					arrayBuffer: reading(file.arrayBuffer),
					text: reading(file.text),
					stream: reading(file.stream),
				});
			},
			async createWritable() {
				at();
				disk.requireWrites('open', current);
				let pending: Uint8Array | null = null;
				return {
					async write(content: Uint8Array) {
						disk.requireWrites('write', current);
						pending = content.slice();
						disk.whileWriting?.(current);
					},
					async close() {
						disk.requireAccess();
						disk.requireWrites('close', current);
						const file = at();
						const content = pending ?? new Uint8Array();
						disk.change(() => {
							if (disk.tearsWrites) file.content = content.slice(0, content.length >> 1);
						});
						Object.assign(file, { content, lastModified: Date.now() });
					},
					async abort() {
						pending = null;
					},
				};
			},
			async move(name: string) {
				at();
				disk.requireWrites('open', current);
				disk.change();
				disk.rename(current, name);
				current = current.slice(0, current.lastIndexOf('/') + 1) + name;
			},
		};
		return handle as unknown as FileSystemFileHandle;
	}

	private requireAccess() {
		if (this.permission !== 'granted') throw refusal('NotAllowedError');
	}

	private requireWrites(step: PretendDisk['failWhen'], path: string) {
		const concerned = this.failOnly === null || this.failOnly.test(path);
		if (this.failWritesWith && this.failWhen === step && concerned) throw refusal(this.failWritesWith);
	}

	private change(cutOff?: () => void) {
		if (this.changes === this.changesUntilCrash) cutOff?.();
		if (this.changes++ >= this.changesUntilCrash) throw refusal('AbortError');
	}
}
