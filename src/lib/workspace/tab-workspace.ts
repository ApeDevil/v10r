import type { BackupLimits } from './create-backup.ts';
import { HISTORY_APART_MS } from './folder-storage.ts';
import { newWorkspaceId } from './identity.ts';
import { createMemoryStorage, MemoryFiles } from './memory-storage.ts';
import type { WorkspaceStorage } from './storage.ts';

/** Phones end a tab that takes much more. */
export const TAB_WORKSPACE_BYTES = 200_000_000;
export const TAB_BACKUP_LIMITS: BackupLimits = {
	files: 20_000,
	bytes: TAB_WORKSPACE_BYTES,
	fileBytes: 50_000_000,
};

export interface TabWorkspace {
	storage: WorkspaceStorage;
	/** True while something in here is in no file outside the tab, as far as a page can know. */
	readonly hasUncopiedChanges: boolean;
	/** Call it before reading for a file, and the function it returns once the download of that file has started. */
	beginCopy(): () => void;
	watch(changed: () => void): () => void;
}

/** Where the open workspace is kept. */
export type WorkspacePlace = { kind: 'folder'; storage: WorkspaceStorage } | { kind: 'tab'; tab: TabWorkspace };

/** A workspace for browsers that cannot write into a folder. It ends with the page, and nothing keeps a copy unasked. */
export function createTabWorkspace(maxBytes = TAB_WORKSPACE_BYTES): TabWorkspace {
	const files = new MemoryFiles({ maxBytes });
	const watchers = new Set<() => void>();
	const storage = createMemoryStorage({
		workspace: newWorkspaceId(),
		files,
		maxDocumentBytes: 20_000_000,
		maxAssetBytes: TAB_BACKUP_LIMITS.fileBytes,
		historyBytes: 20_000_000,
		historyApartMs: HISTORY_APART_MS,
	});
	let changes = 0;
	let copied = 0;
	const tell = () => {
		for (const changed of watchers) changed();
	};
	files.onchange = () => {
		changes += 1;
		tell();
	};
	return {
		storage,
		get hasUncopiedChanges() {
			return changes > copied;
		},
		beginCopy() {
			const included = changes;
			return () => {
				copied = Math.max(copied, included);
				tell();
			};
		},
		watch(changed) {
			watchers.add(changed);
			return () => watchers.delete(changed);
		},
	};
}
