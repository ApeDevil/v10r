import { decodeDocumentText } from './document-text.ts';
import { createFolderFiles, errorName } from './folder-files.ts';
import { createFolderStorage } from './folder-storage.ts';
import { newWorkspaceId, type WorkspaceId } from './identity.ts';
import { MAX_MANIFEST_CHARACTERS, manifestText, parseWorkspaceManifest, WORKSPACE_FORMAT } from './manifest.ts';
import type { WorkspaceStorage } from './storage.ts';
import { WORKSPACE_MANIFEST_NAME, WorkspaceFileProblem } from './workspace-files.ts';

export const WORKSPACE_FOLDER_NAME = 'Velociraptor';
const MAX_NUMBERED_FOLDERS = 50;
/** Written by file managers into a folder that looks empty. */
const FILE_MANAGER_LEFTOVERS = new Set(['.DS_Store', 'desktop.ini', 'Thumbs.db']);

export type FolderProblem =
	/** The browser gives one answer for a closed dialog, a refused question and a place it does not allow. */
	| 'cancelled'
	| 'denied'
	| 'missing'
	| 'not-empty'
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

const connected = (folder: FileSystemDirectoryHandle, workspace: WorkspaceId): FolderConnection => ({
	status: 'connected',
	folder,
	workspace,
	storage: createFolderStorage(folder, workspace),
});

type FoundManifest = { state: 'none' } | { state: 'found'; id: WorkspaceId } | { state: 'damaged' | 'newer-format' };

async function manifestIn(folder: FileSystemDirectoryHandle): Promise<FoundManifest> {
	const files = createFolderFiles(folder);
	const size = await files.bytes(WORKSPACE_MANIFEST_NAME);
	if (size === null) return { state: 'none' };
	if (size > MAX_MANIFEST_CHARACTERS) return { state: 'damaged' };
	const file = await files.read(WORKSPACE_MANIFEST_NAME, MAX_MANIFEST_CHARACTERS);
	const parsed = parseWorkspaceManifest((file && decodeDocumentText(file.content)) ?? '');
	if (parsed.ok) return { state: 'found', id: parsed.manifest.id };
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
async function startWorkspace(folder: FileSystemDirectoryHandle): Promise<FolderAnswer> {
	const files = createFolderFiles(folder);
	const id = newWorkspaceId();
	const content = new TextEncoder().encode(manifestText({ kind: 'portable-workspace', format: WORKSPACE_FORMAT, id }));
	try {
		await files.create(WORKSPACE_MANIFEST_NAME, content);
	} catch (error) {
		const problem = folderProblem(error);
		return refused(problem === 'failed' ? 'not-writable' : problem);
	}
	const stored = await manifestIn(folder).catch(() => null);
	if (stored?.state === 'found' && stored.id === id) return connected(folder, id);
	await files.remove(WORKSPACE_MANIFEST_NAME).catch(() => undefined);
	return refused('not-writable');
}

/** Opening a writer and dropping it shows that the folder accepts writes and leaves the file as it is. */
async function requireWritable(folder: FileSystemDirectoryHandle) {
	const manifest = await folder.getFileHandle(WORKSPACE_MANIFEST_NAME);
	await (await manifest.createWritable({ keepExistingData: true })).abort();
}

async function connectFound(folder: FileSystemDirectoryHandle, manifest: FoundManifest): Promise<FolderAnswer> {
	if (manifest.state === 'none') return refused('not-a-workspace');
	if (manifest.state !== 'found') return refused(manifest.state);
	await requireWritable(folder);
	return connected(folder, manifest.id);
}

async function startIn(folder: FileSystemDirectoryHandle): Promise<FolderAnswer> {
	if ((await manifestIn(folder)).state !== 'none') return { status: 'already-a-workspace', folder };
	return (await isEmpty(folder)) ? startWorkspace(folder) : refused('not-empty');
}

/**
 * Makes the workspace in a folder of its own inside `parent`, under the first free name. Nothing there is changed, and
 * nothing here keeps `parent`: the connection holds the new folder only.
 */
export const createWorkspaceInside = (parent: FileSystemDirectoryHandle) =>
	answered(async () => {
		if ((await manifestIn(parent)).state !== 'none') return { status: 'already-a-workspace', folder: parent };
		for (let copy = 1; copy <= MAX_NUMBERED_FOLDERS; copy++) {
			const name = copy === 1 ? WORKSPACE_FOLDER_NAME : `${WORKSPACE_FOLDER_NAME} ${copy}`;
			const child = await childFolder(parent, name);
			if (child.state === 'taken') continue;
			if (child.state === 'folder') {
				const answer = await startIn(child.folder);
				if (answer.status === 'refused' && answer.problem === 'not-empty') continue;
				return answer;
			}
			const folder = await parent.getDirectoryHandle(name, { create: true });
			const answer = await answered(() => startIn(folder));
			if (answer.status === 'refused') await parent.removeEntry(name).catch(() => undefined);
			return answer;
		}
		return refused('failed');
	});

/** Makes the workspace in `folder` itself, which has to be empty. */
export const createWorkspaceIn = (folder: FileSystemDirectoryHandle) => answered(() => startIn(folder));

/** Opens the workspace in `folder`, or the one in its folder `Velociraptor`. */
export const openWorkspaceFolder = (folder: FileSystemDirectoryHandle) =>
	answered(async () => {
		const manifest = await manifestIn(folder);
		if (manifest.state !== 'none') return connectFound(folder, manifest);
		const child = await childFolder(folder, WORKSPACE_FOLDER_NAME);
		if (child.state !== 'folder') return refused('not-a-workspace');
		return connectFound(child.folder, await manifestIn(child.folder));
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
		if (manifest.state === 'found' && manifest.id !== workspace) return refused('different-workspace');
		return connectFound(folder, manifest);
	});
