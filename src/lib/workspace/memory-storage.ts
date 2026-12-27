import * as v from 'valibot';
import { decodeDocumentText, encodeDocumentText } from './document-text.ts';
import type { AssetId, DocumentId, DocumentRef, ProjectId, RevisionToken, WorkspaceId, WriterId } from './identity.ts';
import {
	type AssetEntry,
	MAX_PROJECT_ENTRIES,
	manifestText,
	PROJECT_FORMAT,
	type ProjectManifest,
	ProjectNameSchema,
	parseProjectManifest,
	parseWorkspaceManifest,
	WORKSPACE_FORMAT,
} from './manifest.ts';
import {
	documentPathProblem,
	PROJECT_MANIFEST_NAME,
	pathCollisionKey,
	pathProblem,
	pathsCanCoexist,
	projectFolderName,
} from './portable-path.ts';
import { parseRecoveryCopy, recoveryCopyText } from './recovery-copy.ts';
import {
	type EarlierRevision,
	type FoundRecoveryCopies,
	type ProjectContents,
	type ProjectSummary,
	STORAGE_OPERATIONS,
	type StorageAnswer,
	type StorageCapabilities,
	type StorageOperation,
	type StorageRefusal,
	type StorageRefusalReason,
	type StoredDocument,
	type WorkspaceStorage,
} from './storage.ts';

const WORKSPACE_MANIFEST = 'workspace.json';
const PROJECTS = 'projects/';
const HELPERS = '.workspace/';
const CONTENT_PATH = /^projects\/[^/]+\/(?!\.workspace\/)/;

interface MemoryFile {
	content: Uint8Array;
	written: number;
}

/** The portable layout as a map of paths, shared by every storage opened on it like windows share a folder. */
export class MemoryFiles {
	private readonly files = new Map<string, MemoryFile>();
	private writes = 0;

	put(path: string, content: Uint8Array | string): MemoryFile {
		const bytes = typeof content === 'string' ? new TextEncoder().encode(content) : content.slice();
		const file = { content: bytes, written: ++this.writes };
		this.files.set(path, file);
		return file;
	}

	get = (path: string) => this.files.get(path);
	remove = (path: string) => this.files.delete(path);
	under = (prefix: string) => [...this.files.keys()].filter((path) => path.startsWith(prefix));
	/** Documents and assets, without project files, earlier revisions and recovery copies. */
	contentBytes = () =>
		[...this.files]
			.filter(([path]) => CONTENT_PATH.test(path) && path.split('/')[2] !== PROJECT_MANIFEST_NAME)
			.reduce((bytes, [, { content }]) => bytes + content.length, 0);
	contents = () => new Map([...this.files].map(([path, { content }]) => [path, new TextDecoder().decode(content)]));
}

/** `before`: nothing is written. `answer-lost`: everything is written and the caller is not told. */
export type WriteFault = { when: 'before'; reason: 'no-space' | 'access-lost' | 'failed' } | { when: 'answer-lost' };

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

class Refused extends Error {
	readonly refusal: StorageRefusal;
	constructor(reason: StorageRefusalReason, stored: StorageRefusal['stored'] = 'unchanged') {
		super(reason);
		this.refusal = { status: 'refused', reason, stored };
	}
}

interface LocatedProject {
	folder: string;
	manifest: ProjectManifest;
}

function projectText(manifest: ProjectManifest): string {
	if (!v.is(ProjectNameSchema, manifest.name)) throw new Refused('invalid-content');
	return manifestText(manifest);
}

const tokenOf = (file: MemoryFile) => String(file.written).padStart(12, '0') as RevisionToken;

export async function contentSha256(content: Uint8Array): Promise<string> {
	const digest = await crypto.subtle.digest('SHA-256', content.slice());
	return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, '0')).join('');
}

export function createMemoryStorage(options: MemoryStorageOptions): WorkspaceStorage {
	const { files = new MemoryFiles(), historyRevisions = 10, historyBytes = 1_000_000 } = options;
	const capabilities: StorageCapabilities = {
		operations: new Set(options.operations ?? STORAGE_OPERATIONS),
		lasting: options.lasting ?? 'tab',
		replacement: 'atomic',
		staleWriters: 'enforced',
		maxDocumentBytes: options.maxDocumentBytes ?? 1_000_000,
		maxAssetBytes: options.maxAssetBytes ?? 1_000_000,
	};

	const existing = files.get(WORKSPACE_MANIFEST);
	if (existing) {
		const parsed = parseWorkspaceManifest(decodeDocumentText(existing.content) ?? '');
		if (!parsed.ok || parsed.manifest.id !== options.workspace) throw new Error('These files are another workspace.');
	} else {
		files.put(
			WORKSPACE_MANIFEST,
			manifestText({ kind: 'portable-workspace', format: WORKSPACE_FORMAT, id: options.workspace }),
		);
	}

	async function answer<T>(work: () => T | Promise<T>): Promise<StorageAnswer<T>> {
		try {
			return { status: 'done', value: await work() };
		} catch (error) {
			if (error instanceof Refused) return error.refusal;
			throw error;
		}
	}

	const requireOperation = (operation: StorageOperation) => {
		if (!capabilities.operations.has(operation)) throw new Refused('unsupported');
	};

	/** `prepare` checks and may refuse; the function it returns writes, without a pause in between. */
	const write = <T>(operation: StorageOperation, prepare: () => () => T) =>
		answer(() => {
			requireOperation(operation);
			const commit = prepare();
			const fault = options.fault?.(operation);
			if (fault?.when === 'before') throw new Refused(fault.reason);
			const value = commit();
			if (fault) throw new Refused('failed', 'unknown');
			return value;
		});

	const projectFolders = () => [...new Set(files.under(PROJECTS).map((path) => path.split('/').slice(0, 2).join('/')))];

	function readProjects() {
		return projectFolders().flatMap((folder) => {
			const file = files.get(`${folder}/${PROJECT_MANIFEST_NAME}`);
			return file ? [{ folder, parsed: parseProjectManifest(decodeDocumentText(file.content) ?? '') }] : [];
		});
	}

	function locate(project: ProjectId): LocatedProject {
		const found = readProjects().flatMap(({ folder, parsed }) =>
			parsed.ok && parsed.manifest.id === project ? [{ folder, manifest: parsed.manifest }] : [],
		);
		if (found.length === 0) throw new Refused('missing');
		if (found.length > 1) throw new Refused('duplicate-project');
		return found[0];
	}

	const storeManifest = ({ folder }: LocatedProject, manifest: ProjectManifest) =>
		files.put(`${folder}/${PROJECT_MANIFEST_NAME}`, manifestText(manifest));

	function locateDocument(ref: DocumentRef) {
		const project = locate(ref.project);
		const entry = project.manifest.documents.find(({ id }) => id === ref.document);
		const path = entry && `${project.folder}/${entry.path}`;
		const file = path && files.get(path);
		if (!entry || !path || !file) throw new Refused('missing');
		return { project, entry, path, file };
	}

	function locateAsset(project: ProjectId, asset: AssetId) {
		const located = locate(project);
		const entry = located.manifest.assets.find(({ id }) => id === asset);
		const path = `${located.folder}/${entry?.path}`;
		const file = files.get(path);
		if (!entry || !file) throw new Refused('missing');
		return { located, entry, path, file };
	}

	function requireFreePath({ folder, manifest }: LocatedProject, path: string, except?: DocumentId) {
		const moving = manifest.documents.find(({ id }) => id === except)?.path;
		const present = files.under(`${folder}/`).map((file) => file.slice(folder.length + 1));
		const listed = [...manifest.documents, ...manifest.assets].map((entry) => entry.path);
		const others = [...present, ...listed].filter((other) => other !== moving);
		const insideItself = moving !== undefined && pathCollisionKey(path).startsWith(`${pathCollisionKey(moving)}/`);
		if (insideItself || !others.every((other) => pathsCanCoexist(path, other))) throw new Refused('path-taken');
	}

	function requireFreeEntry(project: LocatedProject, { id, path }: { id: DocumentId | AssetId; path: string }) {
		const entries = [...project.manifest.documents, ...project.manifest.assets];
		if (entries.some((entry) => entry.id === id)) throw new Refused('identity-taken');
		if (entries.length >= MAX_PROJECT_ENTRIES) throw new Refused('too-large');
		requireFreePath(project, path);
	}

	function documentBytes(content: string) {
		const bytes = encodeDocumentText(content);
		if (!bytes) throw new Refused('invalid-content');
		if (bytes.length > capabilities.maxDocumentBytes) throw new Refused('too-large');
		return bytes;
	}

	function documentContent(file: MemoryFile) {
		const content = decodeDocumentText(file.content);
		if (content === null) throw new Refused('damaged');
		return content;
	}

	const historyFolder = (folder: string, document: DocumentId) => `${folder}/${HELPERS}history/${document}/`;
	const recoveryFolder = (folder: string, document?: DocumentId) =>
		`${folder}/${HELPERS}recovery/${document ? `${document}/` : ''}`;
	const recoveryPath = (folder: string, document: DocumentId, writer: WriterId) =>
		`${recoveryFolder(folder, document)}${writer}.json`;

	function removeHelpers(folder: string, document: DocumentId) {
		const helpers = [historyFolder(folder, document), recoveryFolder(folder, document)].flatMap(files.under);
		for (const helper of helpers) files.remove(helper);
	}

	function keepRevision(folder: string, document: DocumentId, file: MemoryFile) {
		const history = historyFolder(folder, document);
		files.put(`${history}${tokenOf(file)}.txt`, file.content);
		let bytes = 0;
		for (const [age, path] of files.under(history).sort().reverse().entries()) {
			bytes += files.get(path)?.content.length ?? 0;
			if (age > 0 && (age >= historyRevisions || bytes > historyBytes)) files.remove(path);
		}
	}

	return {
		workspace: options.workspace,
		capabilities,

		projects: () =>
			answer(() => {
				const found = readProjects();
				return found.map(({ parsed }): ProjectSummary => {
					if (!parsed.ok) return { state: parsed.problem === 'newer-format' ? 'newer-format' : 'damaged' };
					const { id, name } = parsed.manifest;
					const copies = found.filter((other) => other.parsed.ok && other.parsed.manifest.id === id);
					return { state: copies.length > 1 ? 'duplicate-project' : 'ready', id, name };
				});
			}),

		openProject: (project) =>
			answer((): ProjectContents => {
				const { folder, manifest } = locate(project);
				const entries = [...manifest.documents, ...manifest.assets];
				const listed = new Set([PROJECT_MANIFEST_NAME, ...entries.map(({ path }) => path)]);
				return {
					id: manifest.id,
					name: manifest.name,
					documents: manifest.documents,
					assets: manifest.assets,
					missing: entries.filter(({ path }) => !files.get(`${folder}/${path}`)).map(({ id }) => id),
					unlisted: files
						.under(`${folder}/`)
						.map((path) => path.slice(folder.length + 1))
						.filter((path) => !path.startsWith(HELPERS) && !listed.has(path)),
				};
			}),

		createProject: ({ id, name }) =>
			write('create-project', () => {
				const taken = readProjects().some(({ parsed }) => parsed.ok && parsed.manifest.id === id);
				if (taken) throw new Refused('identity-taken');
				const names = projectFolders().map((folder) => folder.slice(PROJECTS.length));
				const folder = `${PROJECTS}${projectFolderName(name, names)}`;
				const text = projectText({
					kind: 'portable-project',
					format: PROJECT_FORMAT,
					id,
					name,
					documents: [],
					assets: [],
				});
				return () => {
					files.put(`${folder}/${PROJECT_MANIFEST_NAME}`, text);
					return null;
				};
			}),

		renameProject: (project, name) =>
			write('rename-project', () => {
				const located = locate(project);
				const text = projectText({ ...located.manifest, name });
				return () => {
					files.put(`${located.folder}/${PROJECT_MANIFEST_NAME}`, text);
					return null;
				};
			}),

		readDocument: (ref) =>
			answer((): StoredDocument => {
				const { file } = locateDocument(ref);
				return { content: documentContent(file), revision: tokenOf(file) };
			}),

		createDocument: (projectId, entry, content) =>
			write('create-document', () => {
				if (documentPathProblem(entry.path)) throw new Refused('invalid-path');
				const bytes = documentBytes(content);
				const project = locate(projectId);
				requireFreeEntry(project, entry);
				return () => {
					const file = files.put(`${project.folder}/${entry.path}`, bytes);
					const documents = [...project.manifest.documents, { id: entry.id, path: entry.path }];
					storeManifest(project, { ...project.manifest, documents });
					return tokenOf(file);
				};
			}),

		saveDocument: (ref, content, expected) =>
			write('save-document', () => {
				const bytes = documentBytes(content);
				const { project, path, file } = locateDocument(ref);
				if (tokenOf(file) !== expected) throw new Refused('conflict');
				return () => {
					keepRevision(project.folder, ref.document, file);
					return tokenOf(files.put(path, bytes));
				};
			}),

		moveDocument: (ref, target) =>
			write('move-document', () => {
				if (documentPathProblem(target)) throw new Refused('invalid-path');
				const { project, entry, path, file } = locateDocument(ref);
				if (target === entry.path) return () => tokenOf(file);
				requireFreePath(project, target, ref.document);
				return () => {
					const moved = files.put(`${project.folder}/${target}`, file.content);
					const documents = project.manifest.documents.map((listed) =>
						listed.id === ref.document ? { ...listed, path: target } : listed,
					);
					storeManifest(project, { ...project.manifest, documents });
					files.remove(path);
					return tokenOf(moved);
				};
			}),

		deleteDocument: (ref, expected) =>
			write('delete-document', () => {
				const { project, path, file } = locateDocument(ref);
				if (tokenOf(file) !== expected) throw new Refused('conflict');
				return () => {
					const documents = project.manifest.documents.filter(({ id }) => id !== ref.document);
					storeManifest(project, { ...project.manifest, documents });
					files.remove(path);
					removeHelpers(project.folder, ref.document);
					return null;
				};
			}),

		adoptDocument: (projectId, { id, path }) =>
			write('adopt-document', () => {
				if (documentPathProblem(path)) throw new Refused('invalid-path');
				const project = locate(projectId);
				const file = files.get(`${project.folder}/${path}`);
				if (!file) throw new Refused('missing');
				documentContent(file);
				const { documents, assets } = project.manifest;
				if ([...documents, ...assets].some((entry) => entry.path === path)) throw new Refused('path-taken');
				const known = documents.find((entry) => entry.id === id);
				const inUse = known
					? files.get(`${project.folder}/${known.path}`)
					: assets.some((asset) => `${asset.id}` === id);
				if (inUse) throw new Refused('identity-taken');
				const next = known
					? documents.map((entry) => (entry === known ? { id, path } : entry))
					: [...documents, { id, path }];
				return () => {
					storeManifest(project, { ...project.manifest, documents: next });
					return tokenOf(file);
				};
			}),

		forgetMissingDocument: (ref) =>
			write('forget-missing-document', () => {
				const project = locate(ref.project);
				const known = project.manifest.documents.find(({ id }) => id === ref.document);
				if (!known) throw new Refused('missing');
				if (files.get(`${project.folder}/${known.path}`)) throw new Refused('conflict');
				return () => {
					const documents = project.manifest.documents.filter((entry) => entry !== known);
					storeManifest(project, { ...project.manifest, documents });
					removeHelpers(project.folder, ref.document);
					return null;
				};
			}),

		readAsset: (project, asset) =>
			answer(async () => {
				const { entry, file } = locateAsset(project, asset);
				if ((await contentSha256(file.content)) !== entry.sha256) throw new Refused('damaged');
				return file.content.slice();
			}),

		addAsset: async (projectId, { id, path }, content) => {
			const bytes = content.slice();
			const entry: AssetEntry = { id, path, bytes: bytes.length, sha256: await contentSha256(bytes) };
			return write('add-asset', () => {
				if (pathProblem(path)) throw new Refused('invalid-path');
				if (bytes.length > capabilities.maxAssetBytes) throw new Refused('too-large');
				const project = locate(projectId);
				requireFreeEntry(project, entry);
				return () => {
					files.put(`${project.folder}/${path}`, bytes);
					storeManifest(project, { ...project.manifest, assets: [...project.manifest.assets, entry] });
					return entry;
				};
			});
		},

		deleteAsset: (project, asset) =>
			write('delete-asset', () => {
				const { located, path } = locateAsset(project, asset);
				return () => {
					const assets = located.manifest.assets.filter(({ id }) => id !== asset);
					storeManifest(located, { ...located.manifest, assets });
					files.remove(path);
					return null;
				};
			}),

		earlierRevisions: (ref) =>
			answer((): EarlierRevision[] => {
				requireOperation('read-history');
				const history = historyFolder(locateDocument(ref).project.folder, ref.document);
				return files
					.under(history)
					.sort()
					.reverse()
					.map((path) => ({
						revision: path.slice(history.length, -'.txt'.length) as RevisionToken,
						bytes: files.get(path)?.content.length ?? 0,
					}));
			}),

		readRevision: (ref, revision) =>
			answer(() => {
				requireOperation('read-history');
				const { project } = locateDocument(ref);
				const file = files.get(`${historyFolder(project.folder, ref.document)}${revision}.txt`);
				if (!file) throw new Refused('missing');
				return documentContent(file);
			}),

		keepRecovery: (project, copy) =>
			write('keep-recovery', () => {
				documentBytes(copy.content);
				const { folder } = locateDocument({ project, document: copy.document }).project;
				return () => {
					files.put(recoveryPath(folder, copy.document, copy.writer), recoveryCopyText(copy));
					return null;
				};
			}),

		recoveryCopies: (project) =>
			answer((): FoundRecoveryCopies => {
				requireOperation('keep-recovery');
				const paths = files.under(recoveryFolder(locate(project).folder));
				const copies = paths.flatMap((path) => {
					const file = files.get(path);
					return (file && parseRecoveryCopy(decodeDocumentText(file.content) ?? '')) ?? [];
				});
				return { copies, damaged: paths.length - copies.length };
			}),

		dropRecovery: (ref, writer) =>
			write('keep-recovery', () => {
				const { folder } = locate(ref.project);
				return () => {
					files.remove(recoveryPath(folder, ref.document, writer));
					return null;
				};
			}),
	};
}
