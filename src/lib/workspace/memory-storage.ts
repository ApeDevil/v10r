import { decodeDocumentText } from './document-text.ts';
import { createFileStorage, type WriteFault } from './file-storage.ts';
import type { RevisionToken, WorkspaceId } from './identity.ts';
import { manifestText, parseWorkspaceManifest, WORKSPACE_FORMAT } from './manifest.ts';
import { PROJECT_MANIFEST_NAME, pathCollisionKey } from './portable-path.ts';
import {
	STORAGE_OPERATIONS,
	type StorageCapabilities,
	type StorageOperation,
	type WorkspaceStorage,
} from './storage.ts';
import {
	createTurns,
	HELPER_FOLDER_NAME,
	WORKSPACE_MANIFEST_NAME,
	WorkspaceFileProblem,
	type WorkspaceFiles,
} from './workspace-files.ts';

const CONTENT_PATH = /^projects\/[^/]+\/(?!\.workspace\/)/;

interface MemoryFile {
	content: Uint8Array;
	written: number;
}

/** The portable layout as a map of paths, shared by every storage opened on it like windows share a folder. */
export class MemoryFiles {
	private readonly files = new Map<string, MemoryFile>();
	private writes = 0;
	private bytes = 0;
	private readonly maxBytes: number;
	/** Called after every change. */
	onchange: (() => void) | null = null;
	readonly inTurn = createTurns();

	constructor({ maxBytes = Number.POSITIVE_INFINITY } = {}) {
		this.maxBytes = maxBytes;
	}

	put(path: string, content: Uint8Array | string): MemoryFile {
		const bytes = typeof content === 'string' ? new TextEncoder().encode(content) : content.slice();
		const total = this.bytes - this.sizeOf(path) + bytes.length;
		if (total > this.maxBytes) throw new WorkspaceFileProblem('no-space');
		const file = { content: bytes, written: ++this.writes };
		this.files.set(path, file);
		this.bytes = total;
		this.onchange?.();
		return file;
	}

	remove(path: string) {
		this.bytes -= this.sizeOf(path);
		if (this.files.delete(path)) this.onchange?.();
	}

	private sizeOf = (path: string) => this.files.get(path)?.content.length ?? 0;
	get = (path: string) => this.files.get(path);
	under = (prefix: string) => [...this.files.keys()].filter((path) => path.startsWith(prefix));
	/** Documents and assets, without project files, earlier revisions and recovery copies. */
	contentBytes = () =>
		[...this.files]
			.filter(([path]) => CONTENT_PATH.test(path) && path.split('/')[2] !== PROJECT_MANIFEST_NAME)
			.reduce((bytes, [, { content }]) => bytes + content.length, 0);
	contents = () => new Map([...this.files].map(([path, { content }]) => [path, new TextDecoder().decode(content)]));
}

export interface MemoryStorageOptions {
	workspace: WorkspaceId;
	files?: MemoryFiles;
	operations?: Iterable<StorageOperation>;
	lasting?: StorageCapabilities['lasting'];
	maxDocumentBytes?: number;
	maxAssetBytes?: number;
	historyRevisions?: number;
	historyBytes?: number;
	fault?: (operation: StorageOperation) => WriteFault | null;
}

const tokenOf = (file: MemoryFile) => String(file.written).padStart(12, '0') as RevisionToken;

function workspaceFilesIn(files: MemoryFiles): WorkspaceFiles {
	const below = (folder: string) => files.under(`${folder}/`);
	const requireStill = (path: string, expected: RevisionToken) => {
		const file = files.get(path);
		if (!file || tokenOf(file) !== expected) throw new WorkspaceFileProblem(file ? 'conflict' : 'missing');
	};
	return {
		inTurn: files.inTurn,
		async read(path, maxBytes) {
			const file = files.get(path);
			if (!file) return null;
			if (file.content.length > maxBytes) throw new WorkspaceFileProblem('too-large');
			return { content: file.content.slice(), revision: tokenOf(file) };
		},
		bytes: async (path) => files.get(path)?.content.length ?? null,
		async create(path, content) {
			if (files.get(path)) throw new WorkspaceFileProblem('path-taken');
			return tokenOf(files.put(path, content));
		},
		async replace(path, content, expected) {
			if (expected) requireStill(path, expected);
			return tokenOf(files.put(path, content));
		},
		async respell(path, name) {
			const target = path.slice(0, path.lastIndexOf('/') + 1) + name;
			const file = files.get(path);
			if (!file || pathCollisionKey(path) !== pathCollisionKey(target)) throw new WorkspaceFileProblem('missing');
			files.remove(path);
			return tokenOf(files.put(target, file.content));
		},
		async remove(path, expected) {
			if (expected) requireStill(path, expected);
			files.remove(path);
		},
		async removeHelpers(folder) {
			for (const path of below(folder)) files.remove(path);
		},
		removeEmptyFolder: async () => {},
		list: async (folder) =>
			below(folder).filter((path) => !path.slice(folder.length).split('/').includes(HELPER_FOLDER_NAME)),
		folders: async (folder) => [
			...new Set(
				below(folder).flatMap((path) =>
					path
						.slice(folder.length + 1)
						.split('/')
						.slice(0, -1)
						.slice(0, 1),
				),
			),
		],
	};
}

export function createMemoryStorage(options: MemoryStorageOptions): WorkspaceStorage {
	const { files = new MemoryFiles(), workspace, historyRevisions = 10, historyBytes = 1_000_000, fault } = options;
	const existing = files.get(WORKSPACE_MANIFEST_NAME);
	if (existing) {
		const parsed = parseWorkspaceManifest(decodeDocumentText(existing.content) ?? '');
		if (!parsed.ok || parsed.manifest.id !== workspace) throw new Error('These files are another workspace.');
	} else {
		files.put(
			WORKSPACE_MANIFEST_NAME,
			manifestText({ kind: 'portable-workspace', format: WORKSPACE_FORMAT, id: workspace }),
		);
	}
	return createFileStorage({
		files: workspaceFilesIn(files),
		workspace,
		fault,
		capabilities: {
			operations: new Set(options.operations ?? STORAGE_OPERATIONS),
			lasting: options.lasting ?? 'tab',
			replacement: 'atomic',
			staleWriters: 'enforced',
			maxDocumentBytes: options.maxDocumentBytes ?? 1_000_000,
			maxAssetBytes: options.maxAssetBytes ?? 1_000_000,
			historyRevisions,
			historyBytes,
		},
	});
}
