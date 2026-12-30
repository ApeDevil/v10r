import { decodeDocumentText } from './document-text.ts';
import { contentSha256 } from './file-storage.ts';
import { createFolderFiles, errorName } from './folder-files.ts';
import { createFolderStorage, MAX_FOLDER_ASSET_BYTES } from './folder-storage.ts';
import { newAssetId, newDocumentId, newProjectId, newWorkspaceId, type WorkspaceId } from './identity.ts';
import {
	type AssetEntry,
	MAX_MANIFEST_CHARACTERS,
	MAX_PROJECT_ENTRIES,
	manifestText,
	PROJECT_FORMAT,
	type ProjectManifest,
	parseWorkspaceManifest,
	WORKSPACE_FORMAT,
	type WorkspaceManifest,
} from './manifest.ts';
import { pictureEnding } from './pictures.ts';
import {
	documentPathProblem,
	PROJECT_MANIFEST_NAME,
	pathCollisionKey,
	pathProblem,
	projectFolderName,
} from './portable-path.ts';
import { isBookkeeping } from './program-folders.ts';
import type { WorkspaceStorage } from './storage.ts';
import { WORKSPACE_MANIFEST_NAME, WorkspaceFileProblem, type WorkspaceFiles } from './workspace-files.ts';

const MAX_NUMBERED_FOLDERS = 50;
const MAX_FOLDERS_LOOKED_INTO = 200;
/** Written by file managers into a folder that looks empty. */
const FILE_MANAGER_LEFTOVERS = new Set(['.DS_Store', 'desktop.ini', 'Thumbs.db']);

export type FolderProblem =
	/** The browser gives one answer for a closed dialog, a refused question and a place it does not allow. */
	| 'cancelled'
	| 'denied'
	| 'missing'
	| 'not-empty'
	| 'too-many-files'
	| 'not-a-workspace'
	| 'different-workspace'
	| 'damaged'
	| 'newer-format'
	| 'no-space'
	| 'not-writable'
	| 'failed';

export interface FolderConnection {
	status: 'connected';
	folder: FileSystemDirectoryHandle;
	workspace: WorkspaceId;
	/** What the person calls the workspace, or the name of its folder where it has none. */
	name: string;
	storage: WorkspaceStorage;
}

export type FolderAnswer =
	| FolderConnection
	/** Nothing was created. `folder` is the workspace that is already there. */
	| { status: 'already-a-workspace'; folder: FileSystemDirectoryHandle }
	| { status: 'refused'; problem: FolderProblem };

type PermissionAnswer = 'granted' | 'denied' | 'prompt';

interface FolderWithPermission {
	queryPermission(options: { mode: 'readwrite' }): Promise<PermissionAnswer>;
	requestPermission(options: { mode: 'readwrite' }): Promise<PermissionAnswer>;
}

interface FolderPicker {
	showDirectoryPicker?: (options: { mode: 'readwrite'; startIn: 'documents' }) => Promise<FileSystemDirectoryHandle>;
}

const refused = (problem: FolderProblem): FolderAnswer => ({ status: 'refused', problem });

function folderProblem(error: unknown): FolderProblem {
	if (error instanceof WorkspaceFileProblem) {
		if (error.reason === 'access-lost') return 'denied';
		return error.reason === 'missing' || error.reason === 'no-space' ? error.reason : 'failed';
	}
	switch (errorName(error)) {
		case 'AbortError':
			return 'cancelled';
		case 'NotAllowedError':
		case 'SecurityError':
			return 'denied';
		case 'NotFoundError':
			return 'missing';
		case 'QuotaExceededError':
			return 'no-space';
		case 'NoModificationAllowedError':
			return 'not-writable';
		default:
			return 'failed';
	}
}

async function answered(work: () => Promise<FolderAnswer>): Promise<FolderAnswer> {
	try {
		return await work();
	} catch (error) {
		return refused(folderProblem(error));
	}
}

export const canWorkInFolder = () => typeof (globalThis as FolderPicker).showDirectoryPicker === 'function';

/** Has to run directly in a click. */
export async function chooseFolder(): Promise<
	{ status: 'chosen'; folder: FileSystemDirectoryHandle } | { status: 'refused'; problem: FolderProblem }
> {
	try {
		const { showDirectoryPicker } = globalThis as FolderPicker;
		if (!showDirectoryPicker) return { status: 'refused', problem: 'failed' };
		return { status: 'chosen', folder: await showDirectoryPicker({ mode: 'readwrite', startIn: 'documents' }) };
	} catch (error) {
		return { status: 'refused', problem: folderProblem(error) };
	}
}

const connected = (folder: FileSystemDirectoryHandle, { id, name }: WorkspaceManifest): FolderConnection => ({
	status: 'connected',
	folder,
	workspace: id,
	name: name ?? folder.name,
	storage: createFolderStorage(folder, id),
});

const workspaceManifest = (id: WorkspaceId, name: string): WorkspaceManifest => ({
	kind: 'portable-workspace',
	format: WORKSPACE_FORMAT,
	id,
	name,
});

const manifestBytes = (manifest: WorkspaceManifest | ProjectManifest) =>
	new TextEncoder().encode(manifestText(manifest));

type FoundManifest =
	| { state: 'none' }
	| { state: 'found'; manifest: WorkspaceManifest }
	| { state: 'damaged' | 'newer-format' };

async function manifestIn(folder: FileSystemDirectoryHandle): Promise<FoundManifest> {
	const files = createFolderFiles(folder);
	const size = await files.bytes(WORKSPACE_MANIFEST_NAME);
	if (size === null) return { state: 'none' };
	if (size > MAX_MANIFEST_CHARACTERS) return { state: 'damaged' };
	const file = await files.read(WORKSPACE_MANIFEST_NAME, MAX_MANIFEST_CHARACTERS);
	const parsed = parseWorkspaceManifest((file && decodeDocumentText(file.content)) ?? '');
	if (parsed.ok) return { state: 'found', manifest: parsed.manifest };
	return { state: parsed.problem === 'newer-format' ? 'newer-format' : 'damaged' };
}

/** Looks at names only, and stops at the first that counts. */
async function isEmpty(folder: FileSystemDirectoryHandle) {
	for await (const name of folder.keys()) if (!FILE_MANAGER_LEFTOVERS.has(name)) return false;
	return true;
}

async function childFolder(parent: FileSystemDirectoryHandle, name: string) {
	try {
		return { state: 'folder' as const, folder: await parent.getDirectoryHandle(name) };
	} catch (error) {
		if (errorName(error) === 'NotFoundError') return { state: 'free' as const };
		if (errorName(error) === 'TypeMismatchError') return { state: 'taken' as const };
		throw error;
	}
}

/** Writes the identity file, reads it back from the disk, and takes it away again if that fails. */
async function startWorkspace(folder: FileSystemDirectoryHandle, name: string): Promise<FolderAnswer> {
	const files = createFolderFiles(folder);
	const manifest = workspaceManifest(newWorkspaceId(), name);
	try {
		await files.create(WORKSPACE_MANIFEST_NAME, manifestBytes(manifest));
	} catch (error) {
		const problem = folderProblem(error);
		return refused(problem === 'failed' ? 'not-writable' : problem);
	}
	const stored = await manifestIn(folder).catch(() => null);
	if (stored?.state === 'found' && stored.manifest.id === manifest.id) return connected(folder, manifest);
	await files.remove(WORKSPACE_MANIFEST_NAME).catch(() => undefined);
	return refused('not-writable');
}

/** Opening a writer and dropping it shows that the folder accepts writes and leaves the file as it is. */
async function requireWritable(folder: FileSystemDirectoryHandle) {
	const manifest = await folder.getFileHandle(WORKSPACE_MANIFEST_NAME);
	await (await manifest.createWritable({ keepExistingData: true })).abort();
}

async function connectFound(folder: FileSystemDirectoryHandle, found: FoundManifest): Promise<FolderAnswer> {
	if (found.state === 'none') return refused('not-a-workspace');
	if (found.state !== 'found') return refused(found.state);
	await requireWritable(folder);
	return connected(folder, found.manifest);
}

async function startIn(folder: FileSystemDirectoryHandle, name: string): Promise<FolderAnswer> {
	if ((await manifestIn(folder)).state !== 'none') return { status: 'already-a-workspace', folder };
	return (await isEmpty(folder)) ? startWorkspace(folder, name) : refused('not-empty');
}

/**
 * Makes the workspace in a folder of its own inside `parent`, named after it, under the first free name. Nothing there is changed, and
 * nothing here keeps `parent`: the connection holds the new folder only.
 */
export const createWorkspaceInside = (parent: FileSystemDirectoryHandle, workspaceName: string) =>
	answered(async () => {
		if ((await manifestIn(parent)).state !== 'none') return { status: 'already-a-workspace', folder: parent };
		const folderName = projectFolderName(workspaceName, []);
		for (let copy = 1; copy <= MAX_NUMBERED_FOLDERS; copy++) {
			const name = copy === 1 ? folderName : `${folderName} ${copy}`;
			const child = await childFolder(parent, name);
			if (child.state === 'taken') continue;
			if (child.state === 'folder') {
				const answer = await startIn(child.folder, workspaceName);
				if (answer.status === 'refused' && answer.problem === 'not-empty') continue;
				return answer;
			}
			const folder = await parent.getDirectoryHandle(name, { create: true });
			const answer = await answered(() => startIn(folder, workspaceName));
			if (answer.status === 'refused') await parent.removeEntry(name).catch(() => undefined);
			return answer;
		}
		return refused('failed');
	});

/** Makes the workspace in `folder` itself, which has to be empty. */
export const createWorkspaceIn = (folder: FileSystemDirectoryHandle, name: string) =>
	answered(() => startIn(folder, name));

export interface FolderPreview {
	/** The files that would become documents of the project. */
	documents: readonly string[];
	/** The files that would become its pictures. */
	pictures: readonly string[];
	/** How many files would stay as they are, outside the project. */
	others: number;
}

/** What `useFolder` would add. Reads names only. */
export async function previewFolder(
	folder: FileSystemDirectoryHandle,
): Promise<({ status: 'found' } & FolderPreview) | { status: 'refused'; problem: FolderProblem }> {
	try {
		const paths = await createFolderFiles(folder).list('');
		if (paths.includes(PROJECT_MANIFEST_NAME)) return { status: 'refused', problem: 'not-empty' };
		const taken = new Set<string>();
		const single = paths.sort().filter((path) => {
			const key = pathCollisionKey(path);
			const isFirst = !taken.has(key);
			taken.add(key);
			return isFirst;
		});
		const documents = single.filter((path) => documentPathProblem(path) === null);
		const pictures = single.filter((path) => pictureEnding(path) && pathProblem(path) === null);
		const listed = documents.length + pictures.length;
		if (listed > MAX_PROJECT_ENTRIES) return { status: 'refused', problem: 'too-many-files' };
		const others = paths.filter((path) => !isBookkeeping(path)).length - listed;
		return { status: 'found', documents, pictures, others };
	} catch (error) {
		return { status: 'refused', problem: folderProblem(error) };
	}
}

/** A picture that is too large to read, or gone by now, stays in the folder without being listed. */
async function readPictures(
	files: WorkspaceFiles,
	paths: readonly string[],
	onPicture: (done: number, total: number) => void,
): Promise<AssetEntry[]> {
	const pictures: AssetEntry[] = [];
	for (const [at, path] of paths.entries()) {
		const file = await files.read(path, MAX_FOLDER_ASSET_BYTES).catch((error: unknown) => {
			if (error instanceof WorkspaceFileProblem && error.reason === 'too-large') return null;
			throw error;
		});
		if (file)
			pictures.push({ id: newAssetId(), path, bytes: file.content.length, sha256: await contentSha256(file.content) });
		onPicture(at + 1, paths.length);
	}
	return pictures;
}

/**
 * Makes a workspace of a folder that already holds files, with one project that lists them. Only the two lists are added,
 * and nothing is written before every picture was read.
 */
export const useFolder = (
	folder: FileSystemDirectoryHandle,
	name: string,
	onPicture: (done: number, total: number) => void = () => undefined,
) =>
	answered(async () => {
		if ((await manifestIn(folder)).state !== 'none') return { status: 'already-a-workspace', folder };
		const preview = await previewFolder(folder);
		if (preview.status === 'refused') return preview;
		const files = createFolderFiles(folder);
		const pictures = await readPictures(files, preview.pictures, onPicture);
		const answer = await startWorkspace(folder, name);
		if (answer.status !== 'connected') return answer;
		const project: ProjectManifest = {
			kind: 'portable-project',
			format: PROJECT_FORMAT,
			id: newProjectId(),
			name,
			documents: preview.documents.map((path) => ({ id: newDocumentId(), path })),
			assets: pictures,
		};
		try {
			await files.create(PROJECT_MANIFEST_NAME, manifestBytes(project));
		} catch (error) {
			await files.remove(WORKSPACE_MANIFEST_NAME).catch(() => undefined);
			throw error;
		}
		return answer;
	});

/** Changes what the workspace is called, never the name of its folder. */
export const renameWorkspace = ({ folder, workspace }: Pick<FolderConnection, 'folder' | 'workspace'>, name: string) =>
	answered(async () => {
		const files = createFolderFiles(folder);
		const found = await manifestIn(folder);
		if (found.state !== 'found') return connectFound(folder, found);
		if (found.manifest.id !== workspace) return refused('different-workspace');
		const manifest = workspaceManifest(workspace, name);
		await files.replace(WORKSPACE_MANIFEST_NAME, manifestBytes(manifest));
		return connected(folder, manifest);
	});

async function workspacesInside(folder: FileSystemDirectoryHandle) {
	const inside: { folder: FileSystemDirectoryHandle; manifest: FoundManifest }[] = [];
	let looked = 0;
	for await (const [name, entry] of folder.entries()) {
		if (entry.kind !== 'directory' || name.startsWith('.')) continue;
		if (++looked > MAX_FOLDERS_LOOKED_INTO) break;
		const child = entry as FileSystemDirectoryHandle;
		const manifest = await manifestIn(child);
		if (manifest.state !== 'none') inside.push({ folder: child, manifest });
	}
	return inside;
}

/** Opens the workspace in `folder`, or the only one directly inside it. */
export const openWorkspaceFolder = (folder: FileSystemDirectoryHandle) =>
	answered(async () => {
		const manifest = await manifestIn(folder);
		if (manifest.state !== 'none') return connectFound(folder, manifest);
		const inside = await workspacesInside(folder);
		return inside.length === 1 ? connectFound(inside[0].folder, inside[0].manifest) : refused('not-a-workspace');
	});

/**
 * Asks for access again and checks that the folder still holds the same workspace. The browser remembers a place, so
 * another folder can stand there with access already granted. Has to run directly in a click.
 */
export const reconnectWorkspace = (folder: FileSystemDirectoryHandle, workspace: WorkspaceId) =>
	answered(async () => {
		const access = folder as FileSystemDirectoryHandle & FolderWithPermission;
		const permission = await access.queryPermission({ mode: 'readwrite' });
		if (permission !== 'granted' && (await access.requestPermission({ mode: 'readwrite' })) !== 'granted')
			return refused('denied');
		await folder.keys().next();
		const manifest = await manifestIn(folder);
		if (manifest.state === 'found' && manifest.manifest.id !== workspace) return refused('different-workspace');
		return connectFound(folder, manifest);
	});

/** What a remembered folder holds, as far as it can be seen without asking the person. */
export type RememberedState =
	| { state: 'asks-first' | 'gone' }
	| { state: 'known'; name: string; projects: readonly string[] };

export async function lookAtRemembered(
	folder: FileSystemDirectoryHandle,
	workspace: WorkspaceId,
): Promise<RememberedState> {
	try {
		const access = folder as FileSystemDirectoryHandle & FolderWithPermission;
		if ((await access.queryPermission({ mode: 'readwrite' })) !== 'granted') return { state: 'asks-first' };
		const found = await manifestIn(folder);
		if (found.state !== 'found' || found.manifest.id !== workspace) return { state: 'gone' };
		const projects = await connected(folder, found.manifest).storage.projects();
		return {
			state: 'known',
			name: found.manifest.name ?? folder.name,
			projects:
				projects.status === 'done' ? projects.value.flatMap((project) => ('name' in project ? project.name : [])) : [],
		};
	} catch (error) {
		return { state: errorName(error) === 'NotFoundError' ? 'gone' : 'asks-first' };
	}
}
