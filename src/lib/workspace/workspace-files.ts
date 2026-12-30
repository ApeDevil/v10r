import type { RevisionToken, WorkspaceId } from './identity.ts';
import type { StorageRefusal, StorageRefusalReason } from './storage.ts';

export const WORKSPACE_MANIFEST_NAME = 'workspace.json';
export const PROJECTS_FOLDER_NAME = 'projects';
export const HELPER_FOLDER_NAME = '.workspace';

export interface WorkspaceFile {
	content: Uint8Array;
	revision: RevisionToken;
}

/**
 * The few file operations format 1 needs. Paths are relative to the workspace, separated by `/`.
 * Every operation either finishes or throws a `WorkspaceFileProblem`.
 */
export interface WorkspaceFiles {
	/** Null when no file is there. Refuses with `too-large` before reading more than `maxBytes`. */
	read(path: string, maxBytes: number): Promise<WorkspaceFile | null>;
	/** Null when no file is there. */
	bytes(path: string): Promise<number | null>;
	/** Null when no file is there. Reads no content. */
	measure(path: string): Promise<{ bytes: number; writtenAt: number } | null>;
	/** Refuses with `path-taken` when anything is there. */
	create(path: string, content: Uint8Array): Promise<RevisionToken>;
	/**
	 * Creates the file or replaces its content. With `expected` it refuses with `conflict` unless the file is still at
	 * that revision, checked as late as these files allow.
	 */
	replace(path: string, content: Uint8Array, expected?: RevisionToken): Promise<RevisionToken>;
	/** With `expected`, a file that changed meanwhile stays and the answer is `conflict`. */
	remove(path: string, expected?: RevisionToken): Promise<void>;
	/** Removes a helper folder with all it holds. A folder that is not there is fine. */
	removeHelpers(folder: string): Promise<void>;
	/** A folder that holds anything, or is not there, stays as it is. */
	removeEmptyFolder(folder: string): Promise<void>;
	/** Paths of all files below a folder, '' for all, without what lies in hidden folders and in those of programs unless `folder` is inside one. */
	list(folder: string): Promise<string[]>;
	/** Names of the folders directly in a folder. */
	folders(folder: string): Promise<string[]>;
	/** Runs one piece of work after the other for everybody who shares these files. */
	inTurn<T>(work: () => Promise<T>): Promise<T>;
}

const TIME_DIGITS = 15;

/** Every token begins with the time its text was written, so tokens of one file sort by age. */
export const revisionToken = (time: number, content: string) =>
	`${String(time).padStart(TIME_DIGITS, '0')}-${content}` as RevisionToken;

export const writtenAt = (revision: RevisionToken) => Number(revision.slice(0, TIME_DIGITS));

/** Carries codes only, like the refusal it turns into. */
export class WorkspaceFileProblem extends Error {
	readonly reason: StorageRefusalReason;
	readonly stored: StorageRefusal['stored'];

	constructor(reason: StorageRefusalReason, stored: StorageRefusal['stored'] = 'unchanged') {
		super(reason);
		this.reason = reason;
		this.stored = stored;
	}
}

export function createTurns(): WorkspaceFiles['inTurn'] {
	let last: Promise<unknown> = Promise.resolve();
	return (work) => {
		const turn = last.then(work);
		last = turn.catch(() => undefined);
		return turn;
	};
}

/** Takes turns with every tab and worker of this site in this browser. The browser ends the turn of a page that is gone. */
export function createTurnsBetweenTabs(workspace: WorkspaceId, locks: LockManager): WorkspaceFiles['inTurn'] {
	return async <T>(work: () => Promise<T>) => {
		let begun = false;
		try {
			return (await locks.request(`workspace-files:${workspace}`, () => {
				begun = true;
				return work();
			})) as T;
		} catch (error) {
			throw begun ? error : new WorkspaceFileProblem('failed');
		}
	};
}
