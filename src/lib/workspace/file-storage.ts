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
import { parseSaveRecord, type SaveRecord, saveRecordText } from './save-record.ts';
import {
	countKeptRevisions,
	type DocumentCheck,
	type EarlierRevision,
	type FoundRecoveryCopies,
	type PlacedContent,
	type PlacedDocument,
	type PlacedFile,
	type PlacingWatch,
	type ProjectContents,
	type ProjectFileSize,
	type ProjectOutline,
	type ProjectSizes,
	type ProjectSummary,
	type StorageAnswer,
	type StorageCapabilities,
	type StorageOperation,
	type StoredDocument,
	type WholeProject,
	type WorkspaceStorage,
} from './storage.ts';
import {
	HELPER_FOLDER_NAME,
	PROJECTS_FOLDER_NAME,
	WORKSPACE_MANIFEST_NAME,
	type WorkspaceFile,
	WorkspaceFileProblem,
	type WorkspaceFiles,
} from './workspace-files.ts';

/** UTF-8 needs at most three bytes for one UTF-16 code unit. */
const MAX_MANIFEST_BYTES = MAX_MANIFEST_CHARACTERS * 3;
/** JSON writes one control character as six bytes. */
const HELPER_BYTES_PER_DOCUMENT_BYTE = 6;
const HELPER_ENVELOPE_BYTES = 1000;
const FILES_MEASURED_PER_TURN = 200;

/** `before`: nothing is written. `answer-lost`: everything is written and the caller is not told. */
export type WriteFault = { when: 'before'; reason: 'no-space' | 'access-lost' | 'failed' } | { when: 'answer-lost' };

export interface FileStorageOptions {
	/** Its `workspace.json` has to be there already. */
	files: WorkspaceFiles;
	workspace: WorkspaceId;
	capabilities: StorageCapabilities;
	/** Tests hand in a reader that knows an older format. */
	parseProject?: (text: string) => ParsedManifest<ProjectManifest>;
	fault?: (operation: StorageOperation) => WriteFault | null;
}

interface ReadManifest<T> {
	/** Null when the file was too large to read. */
	file: WorkspaceFile | null;
	parsed: ParsedManifest<T>;
}

interface LocatedProject {
	folder: string;
	manifest: ProjectManifest;
	migratedFrom: number | null;
	file: WorkspaceFile;
}

interface FoundProject {
	folder: string;
	/** Null when the project file is gone. */
	main: ReadManifest<ProjectManifest> | null;
	/** The list as last written, read only when the project file itself cannot be used. */
	lastKnown: ProjectManifest | null;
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

/** Throws a `WorkspaceFileProblem` where the project cannot be stored as it is. */
export function outlinedManifest(
	{ id, name, documents, assets }: ProjectOutline,
	capabilities: Pick<StorageCapabilities, 'maxDocumentBytes' | 'maxAssetBytes'>,
): ProjectManifest {
	if (documents.some(({ path }) => documentPathProblem(path)) || assets.some(({ path }) => pathProblem(path)))
		throw refuse('invalid-path');
	const fits =
		documents.every((document) =>
			[document, ...(document.earlier ?? [])].every(({ content }) => content.size <= capabilities.maxDocumentBytes),
		) && assets.every(({ content }) => content.size <= capabilities.maxAssetBytes);
	if (!fits || documents.length + assets.length > MAX_PROJECT_ENTRIES) throw refuse('too-large');
	const manifest = {
		kind: 'portable-project' as const,
		format: PROJECT_FORMAT as 1,
		id,
		name,
		documents: documents.map((document) => ({ id: document.id, path: document.path })),
		assets: assets.map((asset) => ({
			id: asset.id,
			path: asset.path,
			bytes: asset.content.size,
			sha256: asset.sha256,
		})),
	};
	const parsed = parseProjectManifest(manifestText(manifest));
	if (parsed.ok) return parsed.manifest;
	if (parsed.problem === 'repeated-identity') throw refuse('identity-taken');
	if (parsed.problem === 'colliding-paths') throw refuse('path-taken');
	throw refuse(parsed.problem === 'too-large' ? 'too-large' : 'invalid-content');
}

/** Null when the content cannot be read or is not what its digest says. */
export async function placedBytes({ content, sha256 }: PlacedContent): Promise<Uint8Array | null> {
	try {
		const bytes = new Uint8Array(await content.arrayBuffer());
		return (await contentSha256(bytes)) === sha256 ? bytes : null;
	} catch {
		return null;
	}
}

/** Format 1 on any files: one ordinary file per document, a manifest per project, helpers apart. */
export function createFileStorage(options: FileStorageOptions): WorkspaceStorage {
	const { files, capabilities, parseProject = parseProjectManifest } = options;
	const supports = (operation: StorageOperation) => capabilities.operations.has(operation);

	/** A place that can no longer show this workspace's identity is never read from or written to. */
	async function requireWorkspace() {
		const read = await readManifestFile(WORKSPACE_MANIFEST_NAME, parseWorkspaceManifest);
		if (!read) throw refuse('access-lost');
		const { parsed } = read;
		if (!parsed.ok) throw refuse(parsed.problem === 'newer-format' ? 'newer-format' : 'damaged');
		if (parsed.manifest.id !== options.workspace) throw refuse('access-lost');
	}

	const inWorkspace = <T>(work: () => Promise<T>) =>
		files.inTurn(async () => {
			await requireWorkspace();
			return work();
		});

	async function settled<T>(work: Promise<T>): Promise<StorageAnswer<T>> {
		try {
			return { status: 'done', value: await work };
		} catch (error) {
			if (!(error instanceof WorkspaceFileProblem)) throw error;
			return { status: 'refused', reason: error.reason, stored: error.stored };
		}
	}

	const answer = <T>(work: () => Promise<T>) => settled(inWorkspace(work));

	const requireOperation = (operation: StorageOperation) => {
		if (!supports(operation)) throw refuse('unsupported');
	};

	/** A helper whose write is in doubt says nothing about the documents. */
	async function withoutDoubt<Done>(work: () => Promise<Done>) {
		try {
			return await work();
		} catch (error) {
			throw error instanceof WorkspaceFileProblem ? refuse(error.reason) : error;
		}
	}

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
					if (isHelper(path)) return withoutDoubt(() => act(path, ...rest));
					const done = await act(path, ...rest);
					changed = true;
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

	const projectFolders = async () =>
		(await files.folders(PROJECTS_FOLDER_NAME)).map((name) => `${PROJECTS_FOLDER_NAME}/${name}`);

	/** Null when there is no such file. */
	async function readManifestFile<T>(
		path: string,
		parse: (text: string) => ParsedManifest<T>,
	): Promise<ReadManifest<T> | null> {
		const size = await files.bytes(path);
		if (size === null) return null;
		if (size > MAX_MANIFEST_BYTES) return { file: null, parsed: { ok: false, problem: 'too-large' } };
		const file = await files.read(path, MAX_MANIFEST_BYTES);
		return file && { file, parsed: parse(decodeDocumentText(file.content) ?? '') };
	}

	const helperPath = (folder: string, name: string) => `${folder}/${HELPER_FOLDER_NAME}/${name}`;
	const lastKnownPath = (folder: string) => helperPath(folder, PROJECT_MANIFEST_NAME);
	const manifestPath = (folder: string) => `${folder}/${PROJECT_MANIFEST_NAME}`;

	async function readProjects(): Promise<FoundProject[]> {
		const found: FoundProject[] = [];
		for (const folder of await projectFolders()) {
			const main = await readManifestFile(manifestPath(folder), parseProject);
			const usable = main && (main.parsed.ok || main.parsed.problem === 'newer-format');
			const copy =
				usable || !supports('restore-project') ? null : await readManifestFile(lastKnownPath(folder), parseProject);
			const lastKnown = copy?.parsed.ok ? copy.parsed.manifest : null;
			if (main || lastKnown) found.push({ folder, main, lastKnown });
		}
		return found;
	}

	const readable = ({ folder, main }: FoundProject): LocatedProject[] =>
		main?.file && main.parsed.ok ? [{ folder, file: main.file, ...main.parsed }] : [];

	async function locate(project: ProjectId): Promise<LocatedProject> {
		const projects = await readProjects();
		const found = projects.flatMap(readable).filter(({ manifest }) => manifest.id === project);
		if (found.length > 1) throw refuse('duplicate-project');
		if (found.length === 1) return found[0];
		if (projects.some(({ lastKnown }) => lastKnown?.id === project)) throw refuse('damaged');
		const newer = projects.some(({ main }) => main && !main.parsed.ok && main.parsed.problem === 'newer-format');
		throw refuse(newer ? 'newer-format' : 'missing');
	}

	async function storeManifest(change: FileChanges, located: LocatedProject, manifest: ProjectManifest) {
		const { folder, file, migratedFrom } = located;
		const bytes = projectBytes(manifest);
		if (migratedFrom !== null)
			await change.replace(helperPath(folder, `project.format-${migratedFrom}.json`), file.content);
		if (supports('restore-project')) await change.replace(lastKnownPath(folder), bytes);
		await change.replace(manifestPath(folder), bytes, file.revision);
	}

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
	const saveRecordFolder = (folder: string, document: DocumentId) =>
		`${folder}/${HELPER_FOLDER_NAME}/saves/${document}`;
	const saveRecordPath = (folder: string, document: DocumentId) => `${saveRecordFolder(folder, document)}/last.json`;
	const recoveryFolder = (folder: string) => `${folder}/${HELPER_FOLDER_NAME}/recovery`;
	const recoveryPath = (folder: string, document: DocumentId, writer: WriterId) =>
		`${recoveryFolder(folder)}/${document}/${writer}.json`;

	async function removeHelpers(folder: string, document: DocumentId) {
		await files.removeHelpers(historyFolder(folder, document));
		await files.removeHelpers(`${recoveryFolder(folder)}/${document}`);
		await files.removeHelpers(saveRecordFolder(folder, document));
	}

	const newestFirst = async (history: string) => (await files.list(history)).sort().reverse();

	/** A file from elsewhere can carry an old date, so the revision just kept counts first wherever its name sorts. */
	async function trimHistory(history: string, latest: string) {
		const others = (await newestFirst(history)).filter((path) => path !== latest);
		const revisions = [latest, ...others];
		const sizes: number[] = [];
		for (const path of revisions) sizes.push((await files.bytes(path)) ?? 0);
		for (const path of revisions.slice(countKeptRevisions(sizes, capabilities))) await files.remove(path);
	}

	/** Keeps what is there, then the text on its way, then changes the document. Every stop leaves a readable text. */
	async function commitDocument(
		change: FileChanges,
		{ path, folder, document }: { path: string; folder: string; document: DocumentId },
		replaced: WorkspaceFile | null,
		content: string,
		bytes: Uint8Array,
	): Promise<RevisionToken> {
		const history = historyFolder(folder, document);
		const kept = replaced && `${history}/${replaced.revision}.txt`;
		if (kept) await change.replace(kept, replaced.content);
		if (supports('check-document')) {
			const base = replaced && (await contentSha256(replaced.content));
			const record = saveRecordText({ base, sha256: await contentSha256(bytes), content });
			await change.replace(saveRecordPath(folder, document), new TextEncoder().encode(record));
		}
		const revision = replaced ? await change.replace(path, bytes, replaced.revision) : await change.create(path, bytes);
		if (kept) {
			try {
				await trimHistory(history, kept);
			} catch (error) {
				if (!(error instanceof WorkspaceFileProblem)) throw error;
			}
		}
		return revision;
	}

	/** Null when the helper is missing or too large to be ours. */
	async function readHelper(path: string) {
		const limit = capabilities.maxDocumentBytes * HELPER_BYTES_PER_DOCUMENT_BYTE + HELPER_ENVELOPE_BYTES;
		if (((await files.bytes(path)) ?? 0) > limit) return null;
		const file = await files.read(path, limit);
		return file && (decodeDocumentText(file.content) ?? '');
	}

	async function readRecovery(path: string) {
		const text = await readHelper(path);
		return text === null ? null : parseRecoveryCopy(text);
	}

	async function readSaveRecord(folder: string, document: DocumentId): Promise<SaveRecord | null> {
		const text = await readHelper(saveRecordPath(folder, document));
		const record = text === null ? null : parseSaveRecord(text);
		const bytes = record && encodeDocumentText(record.content);
		return bytes && (await contentSha256(bytes)) === record.sha256 ? record : null;
	}

	async function requireFreeProject(id: ProjectId) {
		for (const found of await readProjects()) {
			const listed = readable(found).some(({ manifest }) => manifest.id === id);
			if (listed || found.lastKnown?.id === id) throw refuse('identity-taken');
		}
	}

	async function takeAway(
		folder: string,
		placed: readonly { path: string; revision: RevisionToken }[],
		paths: readonly string[],
	) {
		await inWorkspace(async () => {
			await files.removeHelpers(helperPath(folder, 'history'));
			const copy = lastKnownPath(folder);
			if ((await files.bytes(copy)) !== null) await files.remove(copy);
		});
		for (const { path, revision } of placed) await inWorkspace(() => files.remove(path, revision));
		const folders = new Set([folder, `${folder}/${HELPER_FOLDER_NAME}`]);
		for (const path of paths)
			for (let slash = path.indexOf('/'); slash >= 0; slash = path.indexOf('/', slash + 1))
				folders.add(`${folder}/${path.slice(0, slash)}`);
		const deepestFirst = [...folders].sort((a, b) => b.length - a.length);
		for (const emptied of deepestFirst) await inWorkspace(() => files.removeEmptyFolder(emptied));
	}

	/**
	 * The project file comes last, so a page that ends on the way leaves files that are no project. It takes a turn per file
	 * and not one for all, or every save elsewhere would wait for a large project.
	 */
	async function placeWhole(whole: WholeProject, watch: PlacingWatch): Promise<ProjectId | null> {
		requireOperation('place-project');
		const { signal, onPlaced, beforeListing } = watch;
		const manifest = outlinedManifest(whole, capabilities);
		const bytes = projectBytes(manifest);
		const fault = options.fault?.('place-project');
		if (fault?.when === 'before') throw refuse(fault.reason);
		const placed: { path: string; revision: RevisionToken }[] = [];
		let folder: string | null = null;
		let listing = false;
		const claimFolder = async () => {
			if (folder) return folder;
			await requireFreeProject(manifest.id);
			folder = `${PROJECTS_FOLDER_NAME}/${projectFolderName(manifest.name, await files.folders(PROJECTS_FOLDER_NAME))}`;
			return folder;
		};
		const earlierTextsOf = (file: PlacedDocument | PlacedFile<AssetId>): readonly PlacedContent[] => {
			const earlier = supports('read-history') && 'earlier' in file ? (file.earlier ?? []) : [];
			const newestFirst = earlier.map(({ content }) => content.size).reverse();
			return earlier.slice(earlier.length - countKeptRevisions(newestFirst, capabilities));
		};
		/** Earlier texts pass through the document's own file, because only that gives them revisions in their order. */
		const placeText = async (file: PlacedFile<DocumentId | AssetId>, content: Uint8Array, isEarlier: boolean) => {
			const project = await claimFolder();
			const path = `${project}/${file.path}`;
			let latest = placed.at(-1);
			if (latest?.path === path) latest.revision = await files.replace(path, content, latest.revision);
			else {
				latest = { path, revision: await files.create(path, content) };
				placed.push(latest);
			}
			const kept = `${historyFolder(project, file.id as DocumentId)}/${latest.revision}.txt`;
			if (isEarlier) await withoutDoubt(() => files.replace(kept, content));
		};
		const undo = async () => {
			const paths = [...whole.documents, ...whole.assets].map(({ path }) => path);
			if (folder) await takeAway(folder, placed, paths);
		};
		try {
			for (const [at, file] of [...whole.documents, ...whole.assets].entries()) {
				const isDocument = at < whole.documents.length;
				for (const text of [...earlierTextsOf(file), file]) {
					if (signal?.aborted) break;
					const content = await placedBytes(text);
					if (!content) throw refuse('damaged');
					if (isDocument && decodeDocumentText(content) === null) throw refuse('invalid-content');
					await inWorkspace(() => placeText(file, content, text !== file));
				}
				if (signal?.aborted) break;
				onPlaced?.(at + 1);
			}
			if (signal?.aborted || (await beforeListing?.()) === false) {
				await undo();
				return null;
			}
			await inWorkspace(async () => {
				const at = await claimFolder();
				await requireFreeProject(manifest.id);
				if (supports('restore-project')) await withoutDoubt(() => files.replace(lastKnownPath(at), bytes));
				listing = true;
				await files.create(manifestPath(at), bytes);
			});
		} catch (error) {
			if (!(error instanceof WorkspaceFileProblem) || (listing && error.stored === 'unknown')) throw error;
			try {
				await undo();
			} catch {
				throw refuse(error.reason, 'unknown');
			}
			throw error;
		}
		if (fault) throw refuse('failed', 'unknown');
		return manifest.id;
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

	/** A few files a turn, so that a save elsewhere does not wait for all of a large project. */
	async function sizesOf(paths: readonly string[]): Promise<(number | null)[]> {
		const sizes: (number | null)[] = [];
		for (let at = 0; at < paths.length; at += FILES_MEASURED_PER_TURN) {
			const some = paths.slice(at, at + FILES_MEASURED_PER_TURN);
			sizes.push(...(await inWorkspace(() => Promise.all(some.map(files.bytes)))));
		}
		return sizes;
	}

	async function measure(project: ProjectId): Promise<ProjectSizes> {
		const { folder, listed, helpers } = await inWorkspace(async () => {
			const { folder, manifest } = await locate(project);
			const { documents, assets } = manifest;
			const { unlisted } = await comparedWithDisk(folder, [...documents, ...assets]);
			const kinds: [ProjectFileSize['kind'], readonly string[]][] = [
				['document', documents.map(({ path }) => path)],
				['asset', assets.map(({ path }) => path)],
				['unlisted', unlisted],
			];
			return {
				folder,
				listed: kinds.flatMap(([kind, paths]) => paths.map((path) => ({ kind, path }))),
				helpers: await files.list(`${folder}/${HELPER_FOLDER_NAME}`),
			};
		});
		const sizes = await sizesOf(listed.map(({ path }) => `${folder}/${path}`));
		const helperSizes = await sizesOf(helpers);
		return {
			files: listed.map((file, at) => ({ ...file, bytes: sizes[at] })),
			helperBytes: helperSizes.reduce<number>((sum, bytes) => sum + (bytes ?? 0), 0),
		};
	}

	return {
		workspace: options.workspace,
		capabilities,

		projects: () =>
			answer(async () => {
				const found = await readProjects();
				const identities = found.flatMap(readable).map(({ manifest }) => manifest.id);
				return found.map(({ main, lastKnown }): ProjectSummary => {
					if (!main || !main.parsed.ok) {
						if (main?.parsed.ok === false && main.parsed.problem === 'newer-format') return { state: 'newer-format' };
						return { state: 'damaged', restorable: lastKnown && { id: lastKnown.id, name: lastKnown.name } };
					}
					const { id, name } = main.parsed.manifest;
					const copies = identities.filter((identity) => identity === id);
					return { state: copies.length > 1 ? 'duplicate-project' : 'ready', id, name };
				});
			}),

		openProject: (project) =>
			answer(async (): Promise<ProjectContents> => {
				const { folder, manifest } = await locate(project);
				const { id, name, documents, assets } = manifest;
				return { id, name, documents, assets, ...(await comparedWithDisk(folder, [...documents, ...assets])) };
			}),

		measureProject: (project) => settled(measure(project)),

		createProject: ({ id, name }) =>
			write('create-project', async () => {
				const taken = (await readProjects()).flatMap(readable).some(({ manifest }) => manifest.id === id);
				if (taken) throw refuse('identity-taken');
				const folder = `${PROJECTS_FOLDER_NAME}/${projectFolderName(name, await files.folders(PROJECTS_FOLDER_NAME))}`;
				const project = { kind: 'portable-project' as const, format: PROJECT_FORMAT as 1, id, name };
				const bytes = projectBytes({ ...project, documents: [], assets: [] });
				return async (change) => {
					await change.create(`${folder}/${PROJECT_MANIFEST_NAME}`, bytes);
					return null;
				};
			}),

		placeProject: (project, watch = {}) => settled(placeWhole(project, watch)),

		renameProject: (project, name) =>
			write('rename-project', async () => {
				const located = await locate(project);
				const manifest = { ...located.manifest, name };
				projectBytes(manifest);
				return async (change) => {
					await storeManifest(change, located, manifest);
					return null;
				};
			}),

		restoreProject: (project) =>
			write('restore-project', async () => {
				const projects = await readProjects();
				if (projects.flatMap(readable).some(({ manifest }) => manifest.id === project)) throw refuse('conflict');
				const lost = projects.filter(({ lastKnown }) => lastKnown?.id === project);
				if (lost.length > 1) throw refuse('duplicate-project');
				const [{ folder, main, lastKnown } = { folder: '', main: null, lastKnown: null }] = lost;
				if (!lastKnown) throw refuse('missing');
				if (main && !main.file) throw refuse('too-large');
				const bytes = projectBytes(lastKnown);
				return async (change) => {
					if (main?.file) {
						await change.replace(helperPath(folder, 'project.damaged.json'), main.file.content);
						await change.replace(manifestPath(folder), bytes, main.file.revision);
					} else await change.create(manifestPath(folder), bytes);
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
				const place = { path, folder: project.folder, document: ref.document };
				return (change) => commitDocument(change, place, file, content, bytes);
			}),

		checkDocument: (ref) =>
			answer(async (): Promise<DocumentCheck> => {
				requireOperation('check-document');
				const { project, path } = await locateDocument(ref);
				const record = await readSaveRecord(project.folder, ref.document);
				const lastSave = record?.content ?? null;
				const file = await files.read(path, capabilities.maxDocumentBytes);
				if (!file) return { state: 'missing', lastSave };
				if (decodeDocumentText(file.content) === null) return { state: 'damaged', lastSave };
				if (!record) return { state: 'no-record', lastSave };
				const found = await contentSha256(file.content);
				if (found === record.sha256) return { state: 'as-saved', lastSave };
				return { state: found === record.base ? 'save-unfinished' : 'differs', lastSave };
			}),

		restoreDocument: (ref, content) =>
			write('restore-document', async () => {
				const bytes = documentBytes(content);
				const { project, path } = await locateDocument(ref);
				const file = await files.read(path, capabilities.maxDocumentBytes);
				if (file && decodeDocumentText(file.content) !== null) throw refuse('conflict');
				const place = { path, folder: project.folder, document: ref.document };
				return (change) => commitDocument(change, place, file, content, bytes);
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
					await change.remove(path, file.revision);
					return revision;
				};
			}),

		deleteDocument: (ref, expected) =>
			write('delete-document', async () => {
				const { project, path } = await requireRevision(ref, expected);
				const documents = project.manifest.documents.filter(({ id }) => id !== ref.document);
				return async (change) => {
					await storeManifest(change, project, { ...project.manifest, documents });
					await change.remove(path, expected);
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
				const { project } = await locateDocument(ref);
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
				const { project } = await locateDocument(ref);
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
