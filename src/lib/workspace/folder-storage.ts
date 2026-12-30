import { createFileStorage } from './file-storage.ts';
import { createFolderFiles } from './folder-files.ts';
import type { WorkspaceId } from './identity.ts';
import { STORAGE_OPERATIONS, type StorageCapabilities, type WorkspaceStorage } from './storage.ts';
import { createTurnsBetweenTabs } from './workspace-files.ts';

const HISTORY_REVISIONS = 10;
const HISTORY_BYTES = 20_000_000;
export const MAX_FOLDER_ASSET_BYTES = 100_000_000;
export const HISTORY_APART_MS = 300_000;

/** Chrome on Android writes straight into the file, so an interrupted save there can damage it. */
export const folderReplacement = (userAgent = navigator.userAgent): StorageCapabilities['replacement'] =>
	/\bAndroid\b/.test(userAgent) ? 'none' : 'atomic';

export const createFolderStorage = (
	folder: FileSystemDirectoryHandle,
	workspace: WorkspaceId,
	limits: Partial<Pick<StorageCapabilities, 'maxDocumentBytes' | 'maxAssetBytes' | 'historyApartMs'>> = {},
	locks: LockManager | undefined = navigator.locks,
): WorkspaceStorage =>
	createFileStorage({
		files: createFolderFiles(folder, locks && createTurnsBetweenTabs(workspace, locks)),
		workspace,
		capabilities: {
			operations: new Set(STORAGE_OPERATIONS),
			lasting: 'stored',
			replacement: folderReplacement(),
			staleWriters: 'checked',
			maxDocumentBytes: 20_000_000,
			maxAssetBytes: MAX_FOLDER_ASSET_BYTES,
			historyRevisions: HISTORY_REVISIONS,
			historyBytes: HISTORY_BYTES,
			historyApartMs: HISTORY_APART_MS,
			...limits,
		},
	});
