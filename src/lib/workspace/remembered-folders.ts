import type { WorkspaceId } from './identity.ts';

/**
 * The browser keeps a reference to the folder, the workspace's identity and a date. No project name, no file name and no
 * text ever goes in here.
 */
export interface RememberedFolder {
	workspace: WorkspaceId;
	folder: FileSystemDirectoryHandle;
	connectedAt: number;
}

const DATABASE = 'portable-workspace';
const FOLDERS = 'folders';

const settled = <T>(request: IDBRequest<T>) =>
	new Promise<T>((resolve, reject) => {
		request.onsuccess = () => resolve(request.result);
		request.onerror = () => reject(request.error);
	});

async function withFolders<T>(mode: IDBTransactionMode, work: (folders: IDBObjectStore) => IDBRequest<T>): Promise<T> {
	const opening = indexedDB.open(DATABASE, 1);
	opening.onupgradeneeded = () => opening.result.createObjectStore(FOLDERS, { keyPath: 'workspace' });
	const database = await settled(opening);
	try {
		const transaction = database.transaction(FOLDERS, mode);
		const finished = new Promise<void>((resolve, reject) => {
			transaction.oncomplete = () => resolve();
			transaction.onabort = () => reject(transaction.error);
		});
		const [value] = await Promise.all([settled(work(transaction.objectStore(FOLDERS))), finished]);
		return value;
	} finally {
		database.close();
	}
}

const succeeded = async (work: Promise<unknown>) => {
	try {
		await work;
		return true;
	} catch {
		return false;
	}
};

/** False when the browser did not keep it, as in some private windows. The workspace itself is not affected. */
export const rememberFolder = (folder: FileSystemDirectoryHandle, workspace: WorkspaceId) =>
	succeeded(withFolders('readwrite', (all) => all.put({ workspace, folder, connectedAt: Date.now() })));

/** Changes nothing in the folder. */
export const forgetFolder = (workspace: WorkspaceId) =>
	succeeded(withFolders('readwrite', (all) => all.delete(workspace)));

/** Latest first, and none when the browser cannot say. */
export async function rememberedFolders(): Promise<RememberedFolder[]> {
	try {
		const found = await withFolders<RememberedFolder[]>('readonly', (all) => all.getAll());
		return found.sort((a, b) => b.connectedAt - a.connectedAt);
	} catch {
		return [];
	}
}
