import type { AssetId, DocumentId, DocumentRef, ProjectId, RevisionToken, WorkspaceId, WriterId } from './identity.ts';
import type { AssetEntry, DocumentEntry } from './manifest.ts';
import type { RecoveryCopy } from './recovery-copy.ts';

export const STORAGE_OPERATIONS = [
	'create-project',
	'place-project',
	'rename-project',
	'create-document',
	'save-document',
	'move-document',
	'delete-document',
	'adopt-document',
	'forget-missing-document',
	'add-asset',
	'delete-asset',
	'read-history',
	'keep-recovery',
	'check-document',
	'restore-document',
	'restore-project',
] as const;
export type StorageOperation = (typeof STORAGE_OPERATIONS)[number];

export interface StorageCapabilities {
	/** An operation left out is refused as `unsupported` and changes nothing. */
	operations: ReadonlySet<StorageOperation>;
	/** `tab`: everything is gone when the page closes, so nothing here may be called saved. */
	lasting: 'stored' | 'tab';
	/** `atomic`: a reader or a crash sees the old or the new document. `none`: an interrupted save can damage it. */
	replacement: 'atomic' | 'none';
	/** `enforced`: a stale save can never win. `checked`: another program may still write between check and save. */
	staleWriters: 'enforced' | 'checked';
	maxDocumentBytes: number;
	maxAssetBytes: number;
}

export type StorageRefusalReason =
	| 'unsupported'
	| 'missing'
	| 'conflict'
	| 'identity-taken'
	| 'path-taken'
	| 'invalid-path'
	| 'invalid-content'
	| 'too-large'
	| 'no-space'
	| 'access-lost'
	| 'damaged'
	| 'newer-format'
	| 'duplicate-project'
	| 'failed';

/** Carries codes only: a path, a name or a system message in here would reach error reports. */
export interface StorageRefusal {
	status: 'refused';
	reason: StorageRefusalReason;
	/** `unknown`: the write may have landed. Read again before saving again. */
	stored: 'unchanged' | 'unknown';
}

export type StorageAnswer<T> = { status: 'done'; value: T } | StorageRefusal;

export type ProjectSummary =
	| { state: 'ready'; id: ProjectId; name: string }
	| { state: 'duplicate-project'; id: ProjectId; name: string }
	/** `restorable` is the project as this storage last wrote it, when that copy can be read. */
	| { state: 'damaged'; restorable: { id: ProjectId; name: string } | null }
	| { state: 'newer-format' };

export interface ProjectContents {
	id: ProjectId;
	name: string;
	documents: readonly DocumentEntry[];
	assets: readonly AssetEntry[];
	/** Listed in the project but not found where the project says. */
	missing: readonly (DocumentId | AssetId)[];
	/** Found in the project's folder but not listed. Never opened, changed or deleted unasked. */
	unlisted: readonly string[];
}

export interface StoredDocument {
	content: string;
	revision: RevisionToken;
}

export interface EarlierRevision {
	revision: RevisionToken;
	bytes: number;
}

export interface DocumentCheck {
	/**
	 * `as-saved`: exactly what the last save wrote.
	 * `save-unfinished`: the last save never reached the document.
	 * `differs`: another program changed it, or a save was cut off where `replacement` is `none`.
	 * `no-record`: not saved here yet, or its helpers are gone.
	 */
	state: 'as-saved' | 'save-unfinished' | 'differs' | 'no-record' | 'damaged' | 'missing';
	/** The text of the last save that was begun. */
	lastSave: string | null;
}

export interface FoundRecoveryCopies {
	copies: readonly RecoveryCopy[];
	/** Copies that are there and cannot be read. They are kept. */
	damaged: number;
}

export interface PlacedFile<Id> {
	id: Id;
	path: string;
	content: Blob;
	/** Content that turns out to be anything else is refused as `damaged`. */
	sha256: string;
}

export interface WholeProject {
	id: ProjectId;
	name: string;
	documents: readonly PlacedFile<DocumentId>[];
	assets: readonly PlacedFile<AssetId>[];
}

export interface PlacingWatch {
	signal?: AbortSignal;
	onPlaced?: (files: number) => void;
}

export interface WorkspaceStorage {
	readonly workspace: WorkspaceId;
	readonly capabilities: StorageCapabilities;

	projects(): Promise<StorageAnswer<ProjectSummary[]>>;
	openProject(project: ProjectId): Promise<StorageAnswer<ProjectContents>>;
	createProject(project: { id: ProjectId; name: string }): Promise<StorageAnswer<null>>;
	/**
	 * Adds a finished project. It is listed only when all of it is there; refused or cancelled, what was already written is
	 * taken away again. Resolves to null when cancelled. Other work on the workspace goes on between two files.
	 */
	placeProject(project: WholeProject, watch?: PlacingWatch): Promise<StorageAnswer<ProjectId | null>>;
	renameProject(project: ProjectId, name: string): Promise<StorageAnswer<null>>;
	/**
	 * Puts back the last known list of a project whose own file is damaged or gone, and keeps the damaged one as a helper.
	 * Refuses with `conflict` while the project can be read.
	 */
	restoreProject(project: ProjectId): Promise<StorageAnswer<null>>;

	readDocument(ref: DocumentRef): Promise<StorageAnswer<StoredDocument>>;
	createDocument(project: ProjectId, entry: DocumentEntry, content: string): Promise<StorageAnswer<RevisionToken>>;
	/** Refuses with `conflict`, changing nothing, unless the document is still at `expected`. */
	saveDocument(ref: DocumentRef, content: string, expected: RevisionToken): Promise<StorageAnswer<RevisionToken>>;
	/** Compares the document with the last save. Changes nothing. */
	checkDocument(ref: DocumentRef): Promise<StorageAnswer<DocumentCheck>>;
	/**
	 * Writes the text the person chose where the document is damaged or missing. Refuses with `conflict` while it can be
	 * read, because then `saveDocument` can protect what is there.
	 */
	restoreDocument(ref: DocumentRef, content: string): Promise<StorageAnswer<RevisionToken>>;
	/** The document keeps its identity, content and history. */
	moveDocument(ref: DocumentRef, path: string): Promise<StorageAnswer<RevisionToken>>;
	/** Also deletes its history and recovery copies. */
	deleteDocument(ref: DocumentRef, expected: RevisionToken): Promise<StorageAnswer<null>>;
	/**
	 * Lists a file the person put into the project's folder. With the identity of a missing document it says where that
	 * document went, and its history stays with it.
	 */
	adoptDocument(project: ProjectId, entry: DocumentEntry): Promise<StorageAnswer<RevisionToken>>;
	/** Refuses with `conflict` while the document's file is there. */
	forgetMissingDocument(ref: DocumentRef): Promise<StorageAnswer<null>>;

	readAsset(project: ProjectId, asset: AssetId): Promise<StorageAnswer<Uint8Array>>;
	/** An asset never changes under its identity; a new picture is a new asset. */
	addAsset(
		project: ProjectId,
		entry: Pick<AssetEntry, 'id' | 'path'>,
		content: Uint8Array,
	): Promise<StorageAnswer<AssetEntry>>;
	deleteAsset(project: ProjectId, asset: AssetId): Promise<StorageAnswer<null>>;

	/** Newest first, also for a damaged or missing document. Bounded, so an old revision may be gone. */
	earlierRevisions(ref: DocumentRef): Promise<StorageAnswer<EarlierRevision[]>>;
	readRevision(ref: DocumentRef, revision: RevisionToken): Promise<StorageAnswer<string>>;

	keepRecovery(project: ProjectId, copy: RecoveryCopy): Promise<StorageAnswer<null>>;
	recoveryCopies(project: ProjectId): Promise<StorageAnswer<FoundRecoveryCopies>>;
	dropRecovery(ref: DocumentRef, writer: WriterId): Promise<StorageAnswer<null>>;
}
