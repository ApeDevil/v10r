import * as v from 'valibot';
import { decodeDocumentText, encodeDocumentText } from './document-text.ts';
import type { AssetId, DocumentId, DocumentRef, ProjectId, RevisionToken, WorkspaceId, WriterId } from './identity.ts';
import {
	type AssetEntry,
	MAX_MANIFEST_CHARACTERS,
	MAX_PROJECT_ENTRIES,
	manifestText,
	type ParsedManifest,
	PROJECT_FORMAT,
	type ProjectManifest,
	ProjectNameSchema,
	parseProjectManifest,
	parseWorkspaceManifest,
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
import type {
	EarlierRevision,
	FoundRecoveryCopies,
	ProjectContents,
	ProjectSummary,
	StorageAnswer,
	StorageCapabilities,
	StorageOperation,
	StoredDocument,
	WorkspaceStorage,
} from './storage.ts';
import {
	HELPER_FOLDER_NAME,
	WORKSPACE_MANIFEST_NAME,
	type WorkspaceFile,
	WorkspaceFileProblem,
	type WorkspaceFiles,
} from './workspace-files.ts';

const PROJECTS = 'projects';
/** UTF-8 needs at most three bytes for one UTF-16 code unit. */
const MAX_MANIFEST_BYTES = MAX_MANIFEST_CHARACTERS * 3;
/** JSON writes one control character as six bytes. */
const RECOVERY_BYTES_PER_DOCUMENT_BYTE = 6;
const RECOVERY_ENVELOPE_BYTES = 1000;

/** `before`: nothing is written. `answer-lost`: everything is written and the caller is not told. */
export type WriteFault = { when: 'before'; reason: 'no-space' | 'access-lost' | 'failed' } | { when: 'answer-lost' };

export interface FileStorageOptions {
	/** Its `workspace.json` has to be there already. */
	files: WorkspaceFiles;
	workspace: WorkspaceId;
	capabilities: StorageCapabilities;
	historyRevisions: number;
	historyBytes: number;
	fault?: (operation: StorageOperation) => WriteFault | null;
}

interface LocatedProject {
	folder: string;
	manifest: ProjectManifest;
}

type FileChanges = Pick<WorkspaceFiles, 'create' | 'replace' | 'respell' | 'remove'>;

const refuse = (...problem: ConstructorParameters<typeof WorkspaceFileProblem>) => new WorkspaceFileProblem(...problem);

const isHelper = (path: string) => path.split('/').includes(HELPER_FOLDER_NAME);

function projectBytes(manifest: ProjectManifest): Uint8Array {
	if (!v.is(ProjectNameSchema, manifest.name)) throw refuse('invalid-content');
	const bytes = encodeDocumentText(manifestText(manifest));
	if (!bytes) throw refuse('invalid-content');
	return bytes;
}

export async function contentSha256(content: Uint8Array): Promise<string> {
	const digest = await crypto.subtle.digest('SHA-256', content.slice());
	return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, '0')).join('');
}

function documentContent(file: WorkspaceFile) {
	const content = decodeDocumentText(file.content);
	if (content === null) throw refuse('damaged');
	return content;
}

/** Format 1 on any files: one ordinary file per document, a manifest per project, helpers apart. */
export function createFileStorage(options: FileStorageOptions): WorkspaceStorage {
	const { files, capabilities, historyRevisions, historyBytes } = options;

	/** A place that can no longer show this workspace's identity is never read from or written to. */
	async function requireWorkspace() {
		const parsed = await readManifestFile(WORKSPACE_MANIFEST_NAME, parseWorkspaceManifest);
		if (!parsed) throw refuse('access-lost');
		if (!parsed.ok) throw refuse(parsed.problem === 'newer-format' ? 'newer-format' : 'damaged');
		if (parsed.manifest.id !== options.workspace) throw refuse('access-lost');
	}

	const answer = <T>(work: () => Promise<T>): Promise<StorageAnswer<T>> =>
		files.inTurn(async () => {
			try {
				await requireWorkspace();
				return { status: 'done', value: await work() };
			} catch (error) {
				if (!(error instanceof WorkspaceFileProblem)) throw error;
				return { status: 'refused', reason: error.reason, stored: error.stored };
			}
		});

	const requireOperation = (operation: StorageOperation) => {
		if (!capabilities.operations.has(operation)) throw refuse('unsupported');
	};

	/** `prepare` checks and may refuse; the function it returns writes. Once one file changed, a problem leaves `unknown`. */
	const write = <T>(
		operation: StorageOperation,
		prepare: () => Promise<(change: FileChanges) => Promise<T>>,
	): Promise<StorageAnswer<T>> =>
		answer(async () => {
			requireOperation(operation);
			const commit = await prepare();
			const fault = options.fault?.(operation);
			if (fault?.when === 'before') throw refuse(fault.reason);
			let changed = false;
			const noting =
				<Rest extends unknown[], Done>(act: (path: string, ...rest: Rest) => Promise<Done>) =>
				async (path: string, ...rest: Rest) => {
					const done = await act(path, ...rest);
					changed ||= !isHelper(path);
					return done;
				};
			let value: T;
			try {
				value = await commit({
					create: noting(files.create),
					replace: noting(files.replace),
					respell: noting(files.respell),
					remove: noting(files.remove),
				});
			} catch (error) {
				if (changed && error instanceof WorkspaceFileProblem) throw refuse(error.reason, 'unknown');
				throw error;
			}
			if (fault) throw refuse('failed', 'unknown');
			return value;
		});

	const projectFolders = async () => (await files.folders(PROJECTS)).map((name) => `${PROJECTS}/${name}`);

	/** Null when there is no such file. */
	async function readManifestFile<T>(path: string, parse: (text: string) => ParsedManifest<T>) {
		const size = await files.bytes(path);
		if (size === null) return null;
		if (size > MAX_MANIFEST_BYTES) return { ok: false as const, problem: 'too-large' as const };
		const file = await files.read(path, MAX_MANIFEST_BYTES);
		return file && parse(decodeDocumentText(file.content) ?? '');
	}

	async function readProjects() {
		const found: { folder: string; parsed: ParsedManifest<ProjectManifest> }[] = [];
		for (const folder of await projectFolders()) {
			const parsed = await readManifestFile(`${folder}/${PROJECT_MANIFEST_NAME}`, parseProjectManifest);
			if (parsed) found.push({ folder, parsed });
		}
		return found;
	}

	async function locate(project: ProjectId): Promise<LocatedProject> {
		const found = (await readProjects()).flatMap(({ folder, parsed }) =>
			parsed.ok && parsed.manifest.id === project ? [{ folder, manifest: parsed.manifest }] : [],
		);
		if (found.length === 0) throw refuse('missing');
		if (found.length > 1) throw refuse('duplicate-project');
		return found[0];
	}

	const storeManifest = (change: FileChanges, { folder }: LocatedProject, manifest: ProjectManifest) =>
		change.replace(`${folder}/${PROJECT_MANIFEST_NAME}`, projectBytes(manifest));

	async function locateDocument(ref: DocumentRef) {
		const project = await locate(ref.project);
		const entry = project.manifest.documents.find(({ id }) => id === ref.document);
		if (!entry) throw refuse('missing');
		return { project, entry, path: `${project.folder}/${entry.path}` };
	}

	async function openDocument(ref: DocumentRef) {
		const located = await locateDocument(ref);
		const file = await files.read(located.path, capabilities.maxDocumentBytes);
		if (!file) throw refuse('missing');
		return { ...located, file };
	}

	async function requireRevision(ref: DocumentRef, expected: RevisionToken) {
		const opened = await openDocument(ref);
		if (opened.file.revision !== expected) throw refuse('conflict');
		return opened;
	}

	async function locateAsset(project: ProjectId, asset: AssetId) {
		const located = await locate(project);
		const entry = located.manifest.assets.find(({ id }) => id === asset);
		if (!entry) throw refuse('missing');
		return { located, entry, path: `${located.folder}/${entry.path}` };
	}

	const filesIn = async (folder: string) => (await files.list(folder)).map((path) => path.slice(folder.length + 1));

	async function requireFreePath({ folder, manifest }: LocatedProject, path: string, except?: DocumentId) {
		const moving = manifest.documents.find(({ id }) => id === except)?.path;
		const listed = [...manifest.documents, ...manifest.assets].map((entry) => entry.path);
		const others = [...(await filesIn(folder)), ...listed].filter((other) => other !== moving);
		const insideItself = moving !== undefined && pathCollisionKey(path).startsWith(`${pathCollisionKey(moving)}/`);
		if (insideItself || !others.every((other) => pathsCanCoexist(path, other))) throw refuse('path-taken');
	}

	async function requireFreeEntry(project: LocatedProject, { id, path }: { id: DocumentId | AssetId; path: string }) {
		const entries = [...project.manifest.documents, ...project.manifest.assets];
		if (entries.some((entry) => entry.id === id)) throw refuse('identity-taken');
		if (entries.length >= MAX_PROJECT_ENTRIES) throw refuse('too-large');
		await requireFreePath(project, path);
	}

	function documentBytes(content: string) {
		const bytes = encodeDocumentText(content);
		if (!bytes) throw refuse('invalid-content');
		if (bytes.length > capabilities.maxDocumentBytes) throw refuse('too-large');
		return bytes;
	}

	const historyFolder = (folder: string, document: DocumentId) => `${folder}/${HELPER_FOLDER_NAME}/history/${document}`;
	const recoveryFolder = (folder: string) => `${folder}/${HELPER_FOLDER_NAME}/recovery`;
	const recoveryPath = (folder: string, document: DocumentId, writer: WriterId) =>
		`${recoveryFolder(folder)}/${document}/${writer}.json`;

	async function removeHelpers(folder: string, document: DocumentId) {
		await files.removeHelpers(historyFolder(folder, document));
		await files.removeHelpers(`${recoveryFolder(folder)}/${document}`);
	}

	const newestFirst = async (history: string) => (await files.list(history)).sort().reverse();

	async function keepRevision(folder: string, document: DocumentId, file: WorkspaceFile) {
		const history = historyFolder(folder, document);
		await files.replace(`${history}/${file.revision}.txt`, file.content);
		let bytes = 0;
		for (const [age, path] of (await newestFirst(history)).entries()) {
			bytes += (await files.bytes(path)) ?? 0;
			if (age > 0 && (age >= historyRevisions || bytes > historyBytes)) await files.remove(path);
		}
	}

	async function readRecovery(path: string) {
		const limit = capabilities.maxDocumentBytes * RECOVERY_BYTES_PER_DOCUMENT_BYTE + RECOVERY_ENVELOPE_BYTES;
		if (((await files.bytes(path)) ?? 0) > limit) return null;
		const file = await files.read(path, limit);
		return file && parseRecoveryCopy(decodeDocumentText(file.content) ?? '');
	}

	/** On a disk that ignores case, the file of `Notes/a.md` can be listed as `notes/a.md`. */
	async function comparedWithDisk(folder: string, listed: readonly { id: DocumentId | AssetId; path: string }[]) {
		const present = await filesIn(folder);
		const names = new Set(present);
		const spelledOtherwise = new Set(present.map(pathCollisionKey));
		const missing: (DocumentId | AssetId)[] = [];
		const accounted = new Set<string>([PROJECT_MANIFEST_NAME]);
		const accountedKeys = new Set<string>();
		for (const { id, path } of listed) {
			accounted.add(path);
			if (names.has(path)) continue;
			const key = pathCollisionKey(path);
			if (spelledOtherwise.has(key) && (await files.bytes(`${folder}/${path}`)) !== null) accountedKeys.add(key);
			else missing.push(id);
		}
		const unlisted = present.filter((path) => !accounted.has(path) && !accountedKeys.has(pathCollisionKey(path)));
		return { missing, unlisted };
	}

	return {
		workspace: options.workspace,
		capabilities,

		projects: () =>
			answer(async () => {
				const found = await readProjects();
				return found.map(({ parsed }): ProjectSummary => {
					if (!parsed.ok) return { state: parsed.problem === 'newer-format' ? 'newer-format' : 'damaged' };
					const { id, name } = parsed.manifest;
					const copies = found.filter((other) => other.parsed.ok && other.parsed.manifest.id === id);
					return { state: copies.length > 1 ? 'duplicate-project' : 'ready', id, name };
				});
			}),

		openProject: (project) =>
			answer(async (): Promise<ProjectContents> => {
				const { folder, manifest } = await locate(project);
				const { id, name, documents, assets } = manifest;
				return { id, name, documents, assets, ...(await comparedWithDisk(folder, [...documents, ...assets])) };
			}),

		createProject: ({ id, name }) =>
			write('create-project', async () => {
				const taken = (await readProjects()).some(({ parsed }) => parsed.ok && parsed.manifest.id === id);
				if (taken) throw refuse('identity-taken');
				const folder = `${PROJECTS}/${projectFolderName(name, await files.folders(PROJECTS))}`;
				const project = { kind: 'portable-project' as const, format: PROJECT_FORMAT as 1, id, name };
				const bytes = projectBytes({ ...project, documents: [], assets: [] });
				return async (change) => {
					await change.create(`${folder}/${PROJECT_MANIFEST_NAME}`, bytes);
					return null;
				};
			}),

		renameProject: (project, name) =>
			write('rename-project', async () => {
				const located = await locate(project);
				const bytes = projectBytes({ ...located.manifest, name });
				return async (change) => {
					await change.replace(`${located.folder}/${PROJECT_MANIFEST_NAME}`, bytes);
					return null;
				};
			}),

		readDocument: (ref) =>
			answer(async (): Promise<StoredDocument> => {
				const { file } = await openDocument(ref);
				return { content: documentContent(file), revision: file.revision };
			}),

		createDocument: (projectId, entry, content) =>
			write('create-document', async () => {
				if (documentPathProblem(entry.path)) throw refuse('invalid-path');
				const bytes = documentBytes(content);
				const project = await locate(projectId);
				await requireFreeEntry(project, entry);
				return async (change) => {
					const revision = await change.create(`${project.folder}/${entry.path}`, bytes);
					const documents = [...project.manifest.documents, { id: entry.id, path: entry.path }];
					await storeManifest(change, project, { ...project.manifest, documents });
					return revision;
				};
			}),

		saveDocument: (ref, content, expected) =>
			write('save-document', async () => {
				const bytes = documentBytes(content);
				const { project, path, file } = await requireRevision(ref, expected);
				return async (change) => {
					await keepRevision(project.folder, ref.document, file);
					return change.replace(path, bytes);
				};
			}),

		moveDocument: (ref, target) =>
			write('move-document', async () => {
				if (documentPathProblem(target)) throw refuse('invalid-path');
				const { project, entry, path, file } = await openDocument(ref);
				if (target === entry.path) return async () => file.revision;
				await requireFreePath(project, target, ref.document);
				const documents = project.manifest.documents.map((listed) =>
					listed.id === ref.document ? { ...listed, path: target } : listed,
				);
				const manifest = { ...project.manifest, documents };
				const targetPath = `${project.folder}/${target}`;
				const name = target.slice(target.lastIndexOf('/') + 1);
				const sameFolder = entry.path.slice(0, entry.path.lastIndexOf('/') + 1) === target.slice(0, -name.length);
				const sameFile = pathCollisionKey(target) === pathCollisionKey(entry.path);
				const onlyFolderRespelled = sameFile && !sameFolder && (await files.bytes(targetPath)) !== null;
				return async (change) => {
					if (onlyFolderRespelled) {
						await storeManifest(change, project, manifest);
						return file.revision;
					}
					if (sameFile && sameFolder) {
						const revision = await change.respell(path, name);
						await storeManifest(change, project, manifest);
						return revision;
					}
					const revision = await change.create(targetPath, file.content);
					await storeManifest(change, project, manifest);
					await change.remove(path);
					return revision;
				};
			}),

		deleteDocument: (ref, expected) =>
			write('delete-document', async () => {
				const { project, path } = await requireRevision(ref, expected);
				const documents = project.manifest.documents.filter(({ id }) => id !== ref.document);
				return async (change) => {
					await storeManifest(change, project, { ...project.manifest, documents });
					await change.remove(path);
					await removeHelpers(project.folder, ref.document);
					return null;
				};
			}),

		adoptDocument: (projectId, { id, path }) =>
			write('adopt-document', async () => {
				if (documentPathProblem(path)) throw refuse('invalid-path');
				const project = await locate(projectId);
				const file = await files.read(`${project.folder}/${path}`, capabilities.maxDocumentBytes);
				if (!file) throw refuse('missing');
				documentContent(file);
				const { documents, assets } = project.manifest;
				if ([...documents, ...assets].some((entry) => entry.path === path)) throw refuse('path-taken');
				const known = documents.find((entry) => entry.id === id);
				const inUse = known
					? (await files.bytes(`${project.folder}/${known.path}`)) !== null
					: assets.some((asset) => `${asset.id}` === id);
				if (inUse) throw refuse('identity-taken');
				const next = known
					? documents.map((entry) => (entry === known ? { id, path } : entry))
					: [...documents, { id, path }];
				return async (change) => {
					await storeManifest(change, project, { ...project.manifest, documents: next });
					return file.revision;
				};
			}),

		forgetMissingDocument: (ref) =>
			write('forget-missing-document', async () => {
				const { project, path } = await locateDocument(ref);
				if ((await files.bytes(path)) !== null) throw refuse('conflict');
				const documents = project.manifest.documents.filter(({ id }) => id !== ref.document);
				return async (change) => {
					await storeManifest(change, project, { ...project.manifest, documents });
					await removeHelpers(project.folder, ref.document);
					return null;
				};
			}),

		readAsset: (project, asset) =>
			answer(async () => {
				const { entry, path } = await locateAsset(project, asset);
				const file = await files.read(path, capabilities.maxAssetBytes);
				if (!file) throw refuse('missing');
				if ((await contentSha256(file.content)) !== entry.sha256) throw refuse('damaged');
				return file.content;
			}),

		addAsset: (projectId, { id, path }, content) => {
			const bytes = content.slice();
			return write('add-asset', async () => {
				if (pathProblem(path)) throw refuse('invalid-path');
				if (bytes.length > capabilities.maxAssetBytes) throw refuse('too-large');
				const project = await locate(projectId);
				const entry: AssetEntry = { id, path, bytes: bytes.length, sha256: await contentSha256(bytes) };
				await requireFreeEntry(project, entry);
				return async (change) => {
					await change.create(`${project.folder}/${path}`, bytes);
					const assets = [...project.manifest.assets, entry];
					await storeManifest(change, project, { ...project.manifest, assets });
					return entry;
				};
			});
		},

		deleteAsset: (project, asset) =>
			write('delete-asset', async () => {
				const { located, path } = await locateAsset(project, asset);
				if ((await files.bytes(path)) === null) throw refuse('missing');
				const assets = located.manifest.assets.filter(({ id }) => id !== asset);
				return async (change) => {
					await storeManifest(change, located, { ...located.manifest, assets });
					await change.remove(path);
					return null;
				};
			}),

		earlierRevisions: (ref) =>
			answer(async (): Promise<EarlierRevision[]> => {
				requireOperation('read-history');
				const { project } = await openDocument(ref);
				const history = historyFolder(project.folder, ref.document);
				const revisions: EarlierRevision[] = [];
				for (const path of await newestFirst(history)) {
					const revision = path.slice(history.length + 1, -'.txt'.length) as RevisionToken;
					revisions.push({ revision, bytes: (await files.bytes(path)) ?? 0 });
				}
				return revisions;
			}),

		readRevision: (ref, revision) =>
			answer(async () => {
				requireOperation('read-history');
				const { project } = await openDocument(ref);
				const path = (await newestFirst(historyFolder(project.folder, ref.document))).find((kept) =>
					kept.endsWith(`/${revision}.txt`),
				);
				const file = path && (await files.read(path, capabilities.maxDocumentBytes));
				if (!file) throw refuse('missing');
				return documentContent(file);
			}),

		keepRecovery: (project, copy) =>
			write('keep-recovery', async () => {
				documentBytes(copy.content);
				const { folder } = (await openDocument({ project, document: copy.document })).project;
				const bytes = new TextEncoder().encode(recoveryCopyText(copy));
				return async (change) => {
					await change.replace(recoveryPath(folder, copy.document, copy.writer), bytes);
					return null;
				};
			}),

		recoveryCopies: (project) =>
			answer(async (): Promise<FoundRecoveryCopies> => {
				requireOperation('keep-recovery');
				const paths = await files.list(recoveryFolder((await locate(project)).folder));
				const copies: FoundRecoveryCopies['copies'][number][] = [];
				for (const path of paths) {
					const copy = await readRecovery(path);
					if (copy) copies.push(copy);
				}
				return { copies, damaged: paths.length - copies.length };
			}),

		dropRecovery: (ref, writer) =>
			write('keep-recovery', async () => {
				const { folder } = await locate(ref.project);
				const path = recoveryPath(folder, ref.document, writer);
				const kept = (await files.bytes(path)) !== null;
				return async (change) => {
					if (kept) await change.remove(path);
					return null;
				};
			}),
	};
}
