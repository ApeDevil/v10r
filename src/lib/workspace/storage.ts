import type { AssetId, DocumentId, DocumentRef, ProjectId, RevisionToken, WorkspaceId, WriterId } from './identity.ts';
import type { AssetEntry, DocumentEntry } from './manifest.ts';
import type { RecoveryCopy } from './recovery-copy.ts';

export const STORAGE_OPERATIONS = [
	'create-project',
	'place-project',
	'rename-project',
	'separate-project',
	'create-document',
	'save-document',
	'move-document',
	'delete-document',
	'keep-deleted',
	'adopt-document',
	'forget-missing-document',
	'find-moved',
	'add-asset',
	'move-asset',
	'adopt-asset',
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
	/** The text that the last save replaced is kept even where it is larger than `historyBytes`. */
	historyRevisions: number;
	historyBytes: number;
	/** Saves closer together than this keep one earlier revision between them, unless much of the text disappears. */
	historyApartMs: number;
}

/** How many of a document's earlier revisions stay, given their sizes from the newest to the oldest. */
export function countKeptRevisions(
	sizes: readonly number[],
	{ historyRevisions, historyBytes }: Pick<StorageCapabilities, 'historyRevisions' | 'historyBytes'>,
): number {
	let bytes = 0;
	const tooOld = sizes.findIndex((size, age) => {
		bytes += size;
		return age > 0 && (age >= historyRevisions || bytes > historyBytes);
	});
	return tooOld < 0 ? sizes.length : tooOld;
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
	/** `folder` is where it lies in the workspace, '' for the workspace's own folder. */
	| { state: 'ready'; id: ProjectId; name: string; folder: string }
	/** `folders` holds the names of the copies. The first is the one that is read, and none can be changed. */
	| { state: 'duplicate-project'; id: ProjectId; name: string; folders: readonly string[] }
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
	/** Found in the project's folder but not listed. Never changed or deleted unasked, and read only by `findMoved`. */
	unlisted: readonly string[];
}

/** A missing file and an unlisted one that are probably the same, renamed or moved by another program. */
export interface MovedFile {
	id: DocumentId | AssetId;
	kind: 'document' | 'asset';
	from: string;
	/** As it is named on the disk, which need not work as a path. */
	to: string;
	/** Without it only the names speak for it. */
	sameContent: boolean;
}

export interface ProjectFileSize {
	path: string;
	kind: 'document' | 'asset' | 'unlisted';
	/** Null when the file is not there. */
	bytes: number | null;
}

export interface ProjectSizes {
	files: readonly ProjectFileSize[];
	/** Earlier revisions, save records, recovery copies and copies of the project's list. */
	helperBytes: number;
}

/** Another value than before for a document means that its file was written since. */
export interface DocumentMark {
	id: DocumentId;
	mark: string;
}

export interface StoredDocument {
	content: string;
	revision: RevisionToken;
}

export interface EarlierRevision {
	revision: RevisionToken;
	/** When this text was written, in milliseconds. */
	writtenAt: number;
	bytes: number;
}

export type DeletedFile = ({ kind: 'document'; id: DocumentId } | { kind: 'asset'; id: AssetId }) & {
	/** Where it was. */
	path: string;
	deletedAt: number;
};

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

/** A `Blob`, or anything that reads its content only when its turn comes. */
export type ContentSource = Pick<Blob, 'size' | 'arrayBuffer'>;

export interface PlacedContent<Content = ContentSource> {
	content: Content;
	/** Content that turns out to be anything else is refused as `damaged`. */
	sha256: string;
}

export interface PlacedFile<Id, Content = ContentSource> extends PlacedContent<Content> {
	id: Id;
	path: string;
}

export interface PlacedDocument<Content = ContentSource> extends PlacedFile<DocumentId, Content> {
	/** Oldest first. Of more than the storage keeps, only the newest are stored. */
	earlier?: readonly PlacedContent<Content>[];
}

export interface WholeProject<Content = ContentSource> {
	id: ProjectId;
	name: string;
	documents: readonly PlacedDocument<Content>[];
	assets: readonly PlacedFile<AssetId, Content>[];
}

/** A project without its contents: what a storage has to know before it takes them. */
export type ProjectOutline = WholeProject<Pick<Blob, 'size'>>;

export interface PlacingWatch {
	signal?: AbortSignal;
	onPlaced?: (files: number) => void;
	/** Asked when everything is there and nothing is listed yet. With `false` all of it is taken away again. */
	beforeListing?: () => Promise<boolean>;
}

export interface WorkspaceStorage {
	readonly workspace: WorkspaceId;
	readonly capabilities: StorageCapabilities;

	projects(): Promise<StorageAnswer<ProjectSummary[]>>;
	openProject(project: ProjectId): Promise<StorageAnswer<ProjectContents>>;
	/** The size of every file in the project's folder, also of one that is too large to read here. Reads no content. */
	measureProject(project: ProjectId): Promise<StorageAnswer<ProjectSizes>>;
	/** One mark for every document whose file is there. Reads no content. */
	documentMarks(project: ProjectId): Promise<StorageAnswer<DocumentMark[]>>;
	createProject(project: { id: ProjectId; name: string }): Promise<StorageAnswer<null>>;
	/**
	 * Adds a finished project. It is listed only when all of it is there; refused or cancelled, what was already written is
	 * taken away again. Resolves to null when cancelled or not to be listed. Other work on the workspace goes on between two files.
	 */
	placeProject(project: WholeProject, watch?: PlacingWatch): Promise<StorageAnswer<ProjectId | null>>;
	renameProject(project: ProjectId, name: string): Promise<StorageAnswer<null>>;
	/** Makes one of the copies of a `duplicate-project` a project of its own, with its documents and their history. */
	separateProject(
		project: ProjectId,
		folder: string,
		as: { id: ProjectId; name: string },
	): Promise<StorageAnswer<null>>;
	/**
	 * Puts back the last known list of a project whose own file is damaged or gone, and keeps the damaged one as a helper.
	 * Refuses with `conflict` while the project can be read.
	 */
	restoreProject(project: ProjectId): Promise<StorageAnswer<null>>;

	readDocument(ref: DocumentRef): Promise<StorageAnswer<StoredDocument>>;
	createDocument(project: ProjectId, entry: DocumentEntry, content: string): Promise<StorageAnswer<RevisionToken>>;
	/**
	 * Refuses with `conflict`, changing nothing, unless the document is still at `expected`. With `keepReplaced` the text
	 * it replaces becomes an earlier revision whatever `historyApartMs` says. An empty text is never kept.
	 */
	saveDocument(
		ref: DocumentRef,
		content: string,
		expected: RevisionToken,
		options?: { keepReplaced?: boolean },
	): Promise<StorageAnswer<RevisionToken>>;
	/** Compares the document with the last save. Changes nothing. */
	checkDocument(ref: DocumentRef): Promise<StorageAnswer<DocumentCheck>>;
	/**
	 * Writes the text the person chose where the document is damaged or missing. Refuses with `conflict` while it can be
	 * read, because then `saveDocument` can protect what is there.
	 */
	restoreDocument(ref: DocumentRef, content: string): Promise<StorageAnswer<RevisionToken>>;
	/** The document keeps its identity, content and history. */
	moveDocument(ref: DocumentRef, path: string): Promise<StorageAnswer<RevisionToken>>;
	/** With `keep-deleted` it can be brought back for a while, history included; without, all of it is gone. */
	deleteDocument(ref: DocumentRef, expected: RevisionToken): Promise<StorageAnswer<null>>;
	/** Newest first. Bounded in number and age, so an old one may be gone. */
	deletedFiles(project: ProjectId): Promise<StorageAnswer<DeletedFile[]>>;
	/** Refuses with `path-taken` when something else is at `path` by now. */
	undeleteDocument(ref: DocumentRef, path: string): Promise<StorageAnswer<RevisionToken>>;
	/**
	 * Lists a file the person put into the project's folder. With the identity of a missing document it says where that
	 * document went, and its history stays with it. A file whose name does not work as a path is named in `found`, and is
	 * renamed to the path of the entry.
	 */
	adoptDocument(project: ProjectId, entry: DocumentEntry, found?: string): Promise<StorageAnswer<RevisionToken>>;
	/** Refuses with `conflict` while the document's file is there. */
	forgetMissingDocument(ref: DocumentRef): Promise<StorageAnswer<null>>;

	/** Reads an unlisted file only when it has the size of a missing one. Changes nothing: adopting is the answer. */
	findMoved(project: ProjectId): Promise<StorageAnswer<MovedFile[]>>;

	readAsset(project: ProjectId, asset: AssetId): Promise<StorageAnswer<Uint8Array>>;
	/** An asset never changes under its identity; a new picture is a new asset. */
	addAsset(
		project: ProjectId,
		entry: Pick<AssetEntry, 'id' | 'path'>,
		content: Uint8Array,
	): Promise<StorageAnswer<AssetEntry>>;
	/** The asset keeps its identity and content. */
	moveAsset(project: ProjectId, asset: AssetId, path: string): Promise<StorageAnswer<AssetEntry>>;
	/**
	 * Lists a file that is in the project's folder, under the same rules as `adoptDocument`. With the identity and the path
	 * of an asset that is there, it takes the content that another program wrote into it.
	 */
	adoptAsset(
		project: ProjectId,
		entry: Pick<AssetEntry, 'id' | 'path'>,
		found?: string,
	): Promise<StorageAnswer<AssetEntry>>;
	/** Kept for a while like a document. An asset whose file is already gone only leaves the list. */
	deleteAsset(project: ProjectId, asset: AssetId): Promise<StorageAnswer<null>>;
	/** Refuses with `path-taken` when something else is at `path` by now. */
	undeleteAsset(project: ProjectId, asset: AssetId, path: string): Promise<StorageAnswer<AssetEntry>>;

	/** Newest first, also for a damaged or missing document. Bounded, so an old revision may be gone. */
	earlierRevisions(ref: DocumentRef): Promise<StorageAnswer<EarlierRevision[]>>;
	readRevision(ref: DocumentRef, revision: RevisionToken): Promise<StorageAnswer<string>>;

	keepRecovery(project: ProjectId, copy: RecoveryCopy): Promise<StorageAnswer<null>>;
	recoveryCopies(project: ProjectId): Promise<StorageAnswer<FoundRecoveryCopies>>;
	dropRecovery(ref: DocumentRef, writer: WriterId): Promise<StorageAnswer<null>>;
}
