import type { FolderConnection } from './folder-connection.ts';
import type { TabWorkspace, WorkspacePlace } from './tab-workspace.ts';

/** A backup file that was handed to the browser. Whether it arrived, no page can tell. */
export interface StartedBackup {
	at: number;
	/** False when it holds only some of the projects, or something could not be read. */
	complete: boolean;
}

/** The workspace one tab has open, as the controls around it need it. An editor adds its documents on its own side. */
export interface WorkspaceSession {
	readonly place: WorkspacePlace | null;
	readonly connection: Omit<FolderConnection, 'status'> | null;
	readonly unsaved: readonly unknown[];
	/** Leaving now would lose text or a tab workspace. */
	readonly losesOnLeaving: boolean;
	readonly accessLost: boolean;
	readonly lastBackup: StartedBackup | null;
	connect(connection: Omit<FolderConnection, 'status'>): Promise<void>;
	/** Connects and leads to the documents: the last ones, or a first one in a workspace that was just created. */
	enter(connection: Omit<FolderConnection, 'status'>, how?: { created: boolean }): Promise<void>;
	renameWorkspace(name: string): Promise<void>;
	openTab(tab: TabWorkspace): Promise<void>;
	/** Opens a new workspace in this tab with a first project of this name. */
	startInTab(name: string): Promise<void>;
	/** Has to run directly in a click. */
	reconnect(): Promise<void>;
	disconnect(): void;
	saveAll(): Promise<unknown>;
	refresh(): Promise<void>;
	noteBackup(backup: StartedBackup): void;
}
