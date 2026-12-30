import { SvelteMap } from 'svelte/reactivity';
import type { OfficeCopies } from '#lib/desk/office/copy-office-files.ts';
import type { OfficeFileProblem } from '#lib/desk/office/unpack-office-file.ts';
import { linkTo, type MovedDocument, relativeLink, relinkedText } from '#lib/workspace/document-links.ts';
import { droppedFiles } from '#lib/workspace/dropped-files.ts';
import {
	type FolderConnection,
	type FolderProblem,
	reconnectWorkspace,
	renameWorkspace,
} from '#lib/workspace/folder-connection.ts';
import { createFolderFiles } from '#lib/workspace/folder-files.ts';
import {
	type AssetId,
	type DocumentId,
	type DocumentRef,
	newAssetId,
	newDocumentId,
	newProjectId,
	type ProjectId,
	type WorkspaceId,
} from '#lib/workspace/identity.ts';
import { noteLastOpened, readLastOpened } from '#lib/workspace/last-opened.ts';
import { type ImportedFile, importFiles, type LooseFile, type RefusedFile } from '#lib/workspace/loose-files.ts';
import { pictureEnding, pictureType } from '#lib/workspace/pictures.ts';
import { pathCollisionKey, usableDocumentPath, usablePath } from '#lib/workspace/portable-path.ts';
import { noteFolderBackup, rememberedFolder } from '#lib/workspace/remembered-folders.ts';
import type {
	DeletedFile,
	MovedFile,
	ProjectContents,
	ProjectSummary,
	StorageAnswer,
	StorageRefusal,
	StorageRefusalReason,
	WorkspaceStorage,
} from '#lib/workspace/storage.ts';
import type { TabWorkspace, WorkspacePlace } from '#lib/workspace/tab-workspace.ts';
import { createTabWorkspace } from '#lib/workspace/tab-workspace.ts';
import type { StartedBackup, WorkspaceSession } from '#lib/workspace/workspace-session.ts';
import { ExplorerState } from '../panels/explorer/explorer.state.svelte.ts';
import { type DocumentKind, kindOf } from './document-kind.ts';
import type { DocumentSearch } from './document-search.ts';
import type { FoundLine } from './found-line.ts';
import { LocalDocument } from './local-document.svelte.ts';
import { LOCAL_ROOT } from './local-nodes.ts';
import { NEW_DOCUMENTS } from './new-documents.ts';
import {
	adoptabilityOf,
	baseNameOf,
	endingOf,
	folderOf,
	foldersOf,
	freeDocumentPath,
	freeFolderPath,
	freePathLike,
	isInFolder,
	listablePath,
	listedInside,
	nameOf,
	type ProjectFileRef,
	type ProjectTree,
	pathIn,
	planFileMove,
	planFolderMove,
	type RearrangePlan,
	type RearrangeProblem,
	visibleUnlisted,
	withParents,
	writtenEnding,
} from './project-tree.ts';

const OFFICE_FILE = /\.(?:docx|xls[xm])$/i;

/** A file that an import left out: one the storage did not take, or a Word or Excel file that cannot be read. */
export type NotImportedFile = RefusedFile | { name: string; reason: OfficeFileProblem };

/** Why the last thing a person asked for did not happen, or happened only in part. */
export type LocalProblem =
	| { kind: 'refused'; reason: StorageRefusalReason; doubtful: boolean }
	| { kind: 'name'; problem: RearrangeProblem }
	| { kind: 'reconnect'; problem: FolderProblem }
	| { kind: 'partly'; done: number; wanted: number }
	| { kind: 'not-imported'; files: readonly NotImportedFile[] }
	/** A file in the folder that no editor here opens. */
	| { kind: 'not-openable'; name: string };

/** Documents whose links led somewhere else before something moved. */
export interface LinksToUpdate {
	documents: readonly DocumentId[];
	moved: readonly MovedDocument[];
}

/** A deleted file and where it was. */
type DeletedPlace = ProjectFileRef & { path: string };

export interface JustDeleted {
	project: ProjectId;
	files: readonly DeletedPlace[];
	folder: string | undefined;
}

/** Reading more of them only to name them would hold up the folder. */
const MAX_KINDS_READ = 200;

type ConnectedFolder = Omit<FolderConnection, 'status'>;

/** The ending as it is written, and the name without it. */

const sameMove = (a: MovedFile, b: MovedFile) => a.id === b.id && a.to === b.to;

const placeBefore = (path: string, moved: readonly MovedDocument[]): MovedDocument => ({
	from: moved.find(({ to }) => to === path)?.from ?? path,
	to: path,
});

/**
 * The folder one tab works in, or a workspace that exists only in that tab, with its projects and open documents. It belongs to no account and lives in memory only,
 * outside every component, so a switch of mode, account or page neither drops text nor hands it to anybody.
 */
export class LocalWorkspaceSession implements WorkspaceSession {
	connection = $state.raw<ConnectedFolder | null>(null);
	tab = $state.raw<TabWorkspace | null>(null);
	/** True while the tab workspace holds something that is in no backup file. */
	onlyInThisTab = $state(false);
	accessLost = $state(false);
	lastBackup = $state.raw<StartedBackup | null>(null);
	projects = $state.raw<readonly ProjectSummary[]>([]);
	contents = $state.raw<ProjectContents | null>(null);
	emptyFolders = $state.raw<readonly string[]>([]);
	problem = $state.raw<LocalProblem | null>(null);
	busy = $state(false);
	justDeleted = $state.raw<JustDeleted | null>(null);
	/** How far an import of several files has come. */
	importing = $state.raw<{ done: number; total: number } | null>(null);
	/** Word and Excel files that the last import made documents of. */
	copied = $state.raw<OfficeCopies | null>(null);
	linksToUpdate = $state.raw<LinksToUpdate | null>(null);
	/** Files that another program probably renamed or moved. One question covers all of them. */
	movedFiles = $state.raw<readonly MovedFile[]>([]);
	/** Documents the Desk shows as soon as it can, and forgets here once it has. */
	toShow = $state.raw<readonly DocumentId[]>([]);
	/** The document whose earlier versions a person wants to see. */
	versionsOf = $state<DocumentId | null>(null);
	/** A document that was just created. The cursor goes into it once. */
	typeInto = $state<DocumentId | null>(null);
	/** What `.json` documents of the open project are, as far as it was read. */
	kinds = $state.raw<ReadonlyMap<DocumentId, DocumentKind>>(new Map());
	/** Something was saved in the connected folder since it was connected. */
	savedHere = $state(false);
	/** That this many files could join the project was read, and is said again when their number changes. */
	outsideRead = $state(0);
	/** What a workspace that exists only in this tab means was read. */
	tabNoticeRead = $state(false);
	readonly documents = new SvelteMap<DocumentId, LocalDocument>();
	/** Which folders are unfolded and what is chosen, kept while the Explorer is closed. */
	readonly explorer = new ExplorerState();

	#unwatchTab: (() => void) | undefined;
	#operations = 0;
	#looking: Promise<void> | undefined;
	readonly #kindsRead = new Set<DocumentId>();
	#search: Promise<DocumentSearch> | null = null;
	/** What the person said is not the same file. */
	#keptApart: MovedFile[] = [];

	constructor() {
		this.explorer.expanded.add(LOCAL_ROOT);
	}

	get tree(): ProjectTree | null {
		return this.contents && { contents: this.contents, emptyFolders: this.emptyFolders };
	}

	get unsaved(): LocalDocument[] {
		return [...this.documents.values()].filter((document) => document.holdsUnsavedText);
	}

	/** Leaving the page now would lose something. */
	get losesOnLeaving(): boolean {
		return this.onlyInThisTab || this.unsaved.length > 0;
	}

	get place(): WorkspacePlace | null {
		if (this.tab) return { kind: 'tab', tab: this.tab };
		return this.connection && { kind: 'folder', storage: this.connection.storage };
	}

	get storage(): WorkspaceStorage {
		const storage = this.connection?.storage ?? this.tab?.storage;
		if (!storage) throw new Error('No workspace is open.');
		return storage;
	}

	onrefused = ({ reason }: StorageRefusal) => {
		if (reason === 'access-lost') this.accessLost = true;
	};

	onsaved = () => {
		this.savedHere = this.connection !== null;
		this.#expectChanges();
	};

	/** Connects, and leads to something to write in: a first document where the workspace is new, and else the last ones. */
	async enter(connection: ConnectedFolder, { created = false } = {}): Promise<void> {
		await this.connect(connection);
		this.toShow = created ? await this.#startWriting(connection.name) : await this.resume();
	}

	async startInTab(name: string): Promise<void> {
		await this.openTab(createTabWorkspace());
		this.toShow = await this.#startWriting(name);
	}

	async #startWriting(projectName: string): Promise<DocumentId[]> {
		await this.createProject(projectName);
		if (!this.contents) return [];
		const { baseName, content, ending } = NEW_DOCUMENTS.markdown;
		const created = await this.createDocument('', baseName(), content, ending);
		this.typeInto = created;
		return created ? [created] : [];
	}

	/** The person has read what was said about the last thing they asked for. */
	dismissMessage() {
		this.problem = null;
		this.justDeleted = null;
		this.copied = null;
	}

	/** Text that is still unsaved belongs to the old folder, so it survives only when this is the same workspace. */
	async connect({ folder, workspace, name, storage }: ConnectedFolder): Promise<void> {
		const same = this.connection?.workspace === workspace;
		if (!same) this.disconnect();
		this.connection = { folder, workspace, name, storage };
		this.accessLost = false;
		this.problem = null;
		if (!same) void this.#recallBackup(workspace);
		await this.refresh();
		if (same) await Promise.all([...this.documents.values()].map((document) => document.retry()));
	}

	async #recallBackup(workspace: WorkspaceId) {
		const at = (await rememberedFolder(workspace))?.backedUpAt;
		if (at && !this.lastBackup && this.connection?.workspace === workspace) this.lastBackup = { at, complete: true };
	}

	/** Kept with a remembered folder, and otherwise only as long as this tab. */
	noteBackup(backup: StartedBackup) {
		this.lastBackup = backup;
		if (this.connection && backup.complete) void noteFolderBackup(this.connection.workspace, backup.at);
	}

	async openTab(tab: TabWorkspace): Promise<void> {
		this.disconnect();
		this.tab = tab;
		const compare = () => {
			this.onlyInThisTab = tab.hasUncopiedChanges;
		};
		compare();
		this.#unwatchTab = tab.watch(compare);
		await this.refresh();
	}

	/** Has to run directly in a click, because the browser may ask. */
	async reconnect(): Promise<void> {
		if (!this.connection) return;
		const { folder, workspace } = this.connection;
		const answer = await reconnectWorkspace(folder, workspace);
		if (answer.status === 'connected') return this.connect(answer);
		if (answer.status === 'refused') this.problem = { kind: 'reconnect', problem: answer.problem };
	}

	async renameWorkspace(name: string): Promise<void> {
		if (!this.connection) return;
		const answer = await renameWorkspace(this.connection, name.trim());
		if (answer.status === 'connected') this.connection = { ...this.connection, name: answer.name };
		else if (answer.status === 'refused') this.problem = { kind: 'reconnect', problem: answer.problem };
	}

	/** Selects the project that was open last in this folder and answers which of its documents were. */
	async resume(): Promise<DocumentId[]> {
		if (!this.connection) return [];
		const last = await readLastOpened(createFolderFiles(this.connection.folder));
		if (!last || !this.projects.some((project) => 'id' in project && project.id === last.project)) return [];
		if (this.contents?.id !== last.project) await this.selectProject(last.project);
		const listed = new Set(this.contents?.documents.map(({ id }) => id));
		return last.documents.filter((id) => listed.has(id));
	}

	#noteOpened() {
		const { connection, contents } = this;
		if (!connection || !contents || this.accessLost) return;
		const open = [...this.documents.values()].filter(({ ref }) => ref.project === contents.id);
		void noteLastOpened(createFolderFiles(connection.folder), connection.workspace, {
			project: contents.id,
			documents: open.map(({ ref }) => ref.document),
		});
	}

	/**
	 * The window is in front again, so another program may have changed something. Reads quietly: it blocks nothing, and
	 * what it found counts only when the person did nothing meanwhile.
	 */
	lookAgain(): Promise<void> {
		this.#looking ??= this.#lookAgain().finally(() => {
			this.#looking = undefined;
		});
		return this.#looking;
	}

	async #lookAgain() {
		if (!this.connection || this.accessLost || this.busy) return;
		const { storage, contents } = this;
		const operations = this.#operations;
		this.#expectChanges();
		await Promise.all([...this.documents.values()].map((document) => document.lookAgain()));
		const projects = await storage.projects().catch(() => null);
		const opened = contents && (await storage.openProject(contents.id).catch(() => null));
		if (projects?.status === 'refused') this.onrefused(projects);
		if (operations !== this.#operations || projects?.status !== 'done') return;
		this.projects = projects.value;
		if (opened?.status === 'done') this.#show(opened.value);
		else if (!contents && projects.value.length > 0) await this.refresh();
	}

	/** Changes nothing in a folder; a workspace that exists only in this tab ends. */
	disconnect() {
		for (const document of this.documents.values()) document.drop();
		this.documents.clear();
		this.#operations += 1;
		this.justDeleted = null;
		this.linksToUpdate = null;
		this.toShow = [];
		this.versionsOf = null;
		this.kinds = new Map();
		this.#kindsRead.clear();
		this.#endSearch();
		this.movedFiles = [];
		this.#keptApart = [];
		this.savedHere = false;
		this.connection = null;
		this.#unwatchTab?.();
		this.tab = null;
		this.onlyInThisTab = false;
		this.accessLost = false;
		this.lastBackup = null;
		this.projects = [];
		this.contents = null;
		this.emptyFolders = [];
		this.problem = null;
	}

	saveAll = () => Promise.all([...this.documents.values()].map((document) => document.save()));

	/** One operation on the folder at a time. A new one clears what was said about the one before. */
	async #operate(work: () => Promise<void>): Promise<void> {
		if (this.busy) return;
		this.busy = true;
		this.#operations += 1;
		this.problem = null;
		this.justDeleted = null;
		this.copied = null;
		this.linksToUpdate = null;
		try {
			await work();
		} finally {
			this.busy = false;
		}
	}

	async #ask<T>(answering: Promise<StorageAnswer<T>>): Promise<StorageAnswer<T>> {
		const answer = await answering.catch(
			(): StorageRefusal => ({ status: 'refused', reason: 'failed', stored: 'unknown' }),
		);
		if (answer.status === 'refused') {
			this.onrefused(answer);
			this.problem = { kind: 'refused', reason: answer.reason, doubtful: answer.stored === 'unknown' };
		}
		return answer;
	}

	refresh = () => this.#operate(() => this.#readFolder());

	async #readFolder(): Promise<void> {
		const found = await this.#ask(this.storage.projects());
		if (found.status === 'refused') return;
		this.projects = found.value;
		const readable = (['ready', 'duplicate-project'] as const).flatMap((state) =>
			found.value.flatMap((project) => (project.state === state ? [project.id] : [])),
		);
		const chosen = readable.find((id) => id === this.contents?.id) ?? readable[0];
		if (chosen) await this.#readProject(chosen);
		else this.contents = null;
	}

	async #readProject(project: ProjectId): Promise<void> {
		const opened = await this.#ask(this.storage.openProject(project));
		if (opened.status === 'refused') return;
		this.#show(opened.value);
	}

	#show(contents: ProjectContents) {
		if (this.contents?.id !== contents.id) {
			this.emptyFolders = [];
			this.#endSearch();
		}
		this.#expectChanges();
		this.contents = contents;
		for (const { id, path } of contents.documents) {
			const document = this.documents.get(id);
			if (document?.ref.project === contents.id) document.path = path;
		}
		void this.#readKinds(contents);
		void this.#lookForMoved(contents);
	}

	async #lookForMoved(contents: ProjectContents) {
		const { storage } = this;
		const mayHaveMoved =
			contents.missing.length > 0 &&
			visibleUnlisted(contents).length > 0 &&
			storage.capabilities.operations.has('find-moved');
		const found = mayHaveMoved ? await storage.findMoved(contents.id).catch(() => null) : null;
		if (this.contents !== contents) return;
		this.movedFiles =
			found?.status === 'done'
				? found.value.filter((moved) => !this.#keptApart.some((apart) => sameMove(moved, apart)))
				: [];
	}

	/** Goes on with every one of these files where it is now, with its identity, its earlier versions and its open editor. */
	followMoved = () =>
		this.#operate(async () => {
			const { contents, movedFiles } = this;
			if (!contents) return;
			const moved: MovedDocument[] = [];
			for (const { id, kind, from, to } of movedFiles) {
				const path = kind === 'document' ? usableDocumentPath(to) : usablePath(to);
				if (!path) continue;
				const answer = await this.#ask<unknown>(
					kind === 'document'
						? this.storage.adoptDocument(contents.id, { id: id as DocumentId, path }, to)
						: this.storage.adoptAsset(contents.id, { id: id as AssetId, path }, to),
				);
				if (answer.status === 'refused') break;
				moved.push({ from, to: path });
			}
			if (moved.length > 0 && moved.length < movedFiles.length)
				this.problem = { kind: 'partly', done: moved.length, wanted: movedFiles.length };
			await this.#readAgain();
			for (const document of this.documents.values()) if (document.fileIsGone) void document.retry();
			void this.#findBrokenLinks(moved);
		});

	keepMovedApart() {
		this.#keptApart.push(...this.movedFiles);
		this.movedFiles = [];
	}

	#expectChanges() {
		void this.#search?.then(
			(search) => search.expectChanges(),
			() => undefined,
		);
	}

	#endSearch() {
		void this.#search?.then(
			(search) => search.close(),
			() => undefined,
		);
		this.#search = null;
	}

	/** Documents that hold words beginning like all of these. Null when the search did not finish. */
	async findDocuments(words: string): Promise<DocumentId[] | null> {
		const { contents, storage } = this;
		if (!contents) return null;
		this.#search ??= import('./document-search.ts').then(
			({ DocumentSearch }) => new DocumentSearch(storage, contents.id),
		);
		try {
			return await (await this.#search).find(words);
		} catch {
			this.#search = null;
			return null;
		}
	}

	async lineWith(id: DocumentId, words: string): Promise<FoundLine | null> {
		const { contents, storage } = this;
		const path = contents?.documents.find((listed) => listed.id === id)?.path;
		if (!contents || !path) return null;
		const text = this.documents.get(id)?.text?.stored ?? (await this.#storedText(storage, contents.id, id));
		const { foundLine } = await import('./found-line.ts');
		return text === null ? null : foundLine(path, text, words);
	}

	/** One after the other and without a word when one cannot be read: it is only about how they are called. */
	async #readKinds({ id: project, documents, missing }: ProjectContents) {
		const { storage } = this;
		const absent = new Set<string>(missing);
		const unread = documents.filter(
			({ id, path }) => endingOf(path) === '.json' && !absent.has(id) && !this.#kindsRead.has(id),
		);
		for (const { id, path } of unread.slice(0, MAX_KINDS_READ - this.#kindsRead.size)) {
			this.#kindsRead.add(id);
			const kind = kindOf(path, (await this.#storedText(storage, project, id)) ?? '');
			if (this.contents?.id !== project) return;
			if (kind) this.kinds = new Map(this.kinds).set(id, kind);
		}
	}

	/** Reads the project again after a change. What the change itself was refused for stays on the screen. */
	async #readAgain(): Promise<void> {
		const { problem } = this;
		if (this.contents) await this.#readProject(this.contents.id);
		this.problem = problem ?? this.problem;
	}

	selectProject = (project: ProjectId) => this.#operate(() => this.#readProject(project));

	createProject = (name: string) =>
		this.#operate(async () => {
			const id = newProjectId();
			const created = await this.#ask(this.storage.createProject({ id, name: name.trim() }));
			if (created.status === 'refused') return;
			await this.#readProject(id);
			await this.#readFolder();
		});

	/** A project that starts with these files, the first of them open. */
	async startExample({ name, files }: { name: string; files: readonly LooseFile[] }): Promise<void> {
		const before = this.contents?.id;
		await this.createProject(name);
		if (this.problem || !this.contents || this.contents.id === before) return;
		const [first] = await this.importFiles(files, '');
		if (first?.kind === 'document') this.toShow = [first.id];
	}

	renameProject = (name: string) =>
		this.#operate(async () => {
			if (!this.contents) return;
			const renamed = await this.#ask(this.storage.renameProject(this.contents.id, name.trim()));
			if (renamed.status === 'done') await this.#readFolder();
		});

	/** Every further copy of a project becomes one of its own, named with `copyName`. */
	keepBothProjects = (project: ProjectId, copyName: (name: string) => string) =>
		this.#operate(async () => {
			const copied = this.projects.find((found) => found.state === 'duplicate-project' && found.id === project);
			if (copied?.state !== 'duplicate-project') return;
			const taken = new Set(this.projects.flatMap((found) => ('name' in found ? [found.name] : [])));
			for (const folder of copied.folders.slice(1)) {
				let name = copyName(copied.name);
				for (let copy = 2; taken.has(name); copy++) name = `${copyName(copied.name)} ${copy}`;
				taken.add(name);
				const as = { id: newProjectId(), name };
				if ((await this.#ask(this.storage.separateProject(project, folder, as))).status === 'refused') break;
			}
			const { problem } = this;
			await this.#readFolder();
			this.problem = problem ?? this.problem;
			for (const document of this.documents.values()) if (document.status === 'failed') void document.retry();
		});

	restoreProject = (project: ProjectId) =>
		this.#operate(async () => {
			const restored = await this.#ask(this.storage.restoreProject(project));
			if (restored.status === 'refused') return;
			await this.#readProject(project);
			await this.#readFolder();
		});

	/** The open document with this identity, or one that is only used for a single operation. */
	#documentFor(id: DocumentId, path: string, contents: ProjectContents): LocalDocument {
		const open = this.documents.get(id);
		if (open?.ref.project === contents.id) return open;
		return new LocalDocument({ project: contents.id, document: id }, path, this);
	}

	openDocument(id: DocumentId): LocalDocument | null {
		const open = this.documents.get(id);
		const elsewhere = open && open.ref.project !== this.contents?.id;
		if (open && (!elsewhere || open.holdsUnsavedText)) return open;
		const entry = this.contents?.documents.find((listed) => listed.id === id);
		const document = entry && this.contents ? this.#documentFor(id, entry.path, this.contents) : null;
		if (!document) return open ?? null;
		open?.drop();
		this.documents.set(id, document);
		this.#noteOpened();
		void document.open();
		return document;
	}

	/** Null when the link leads out of the project, to nothing in it, or the project is no longer the open one. */
	linkedDocument({ ref, path }: LocalDocument, target: string): DocumentId | null {
		return this.#linkedEntry(ref, path, target, this.contents?.documents);
	}

	/** The picture of the project that a Markdown document shows at `target`, under the same rules as a link. */
	linkedPicture({ ref, path }: LocalDocument, target: string): AssetId | null {
		const pictures = this.contents?.assets.filter((asset) => pictureEnding(asset.path));
		return this.#linkedEntry(ref, path, target, pictures);
	}

	#linkedEntry<Id>(
		ref: DocumentRef,
		path: string,
		target: string,
		entries: readonly { id: Id; path: string }[] = [],
	): Id | null {
		const linked = relativeLink(path, target)?.path;
		if (!linked || this.contents?.id !== ref.project) return null;
		const key = pathCollisionKey(linked);
		return entries.find((listed) => pathCollisionKey(listed.path) === key)?.id ?? null;
	}

	/** Null when it cannot be read. What another program made of the picture counts from now on. */
	async readPicture(id: AssetId): Promise<Blob | null> {
		const { contents, storage } = this;
		const path = contents?.assets.find((asset) => asset.id === id)?.path;
		if (!contents || !path) return null;
		const read = () => storage.readAsset(contents.id, id).catch(() => null);
		let found = await read();
		if (found?.status === 'refused' && found.reason === 'damaged') {
			await storage.adoptAsset(contents.id, { id, path }).catch(() => null);
			found = await read();
		}
		return found?.status === 'done' ? new Blob([found.value.slice()], { type: pictureType(path) }) : null;
	}

	/** Without it, a backup would leave out every picture that another program has changed. */
	async takeChangedPictures(): Promise<void> {
		if (!this.place) return;
		const { projects, storage } = this;
		for (const project of projects) {
			if (project.state !== 'ready') continue;
			const opened = await storage.openProject(project.id).catch(() => null);
			const measured = await storage.measureProject(project.id).catch(() => null);
			if (opened?.status !== 'done' || measured?.status !== 'done') continue;
			const sizes = new Map(measured.value.files.map(({ path, bytes }) => [path, bytes]));
			for (const { id, path, bytes } of opened.value.assets) {
				const now = sizes.get(path) ?? null;
				if (now !== null && now !== bytes) await storage.adoptAsset(project.id, { id, path }).catch(() => null);
			}
		}
	}

	/** Its panel is closed: the text is saved first and stays here when that is refused. */
	async closeDocument(id: DocumentId, isShown: () => boolean): Promise<void> {
		const document = this.documents.get(id);
		if (!document) return;
		await document.save();
		if (document.holdsUnsavedText || isShown()) return;
		this.discardDocument(id);
		this.#noteOpened();
	}

	/** For text that the person agreed to lose. */
	discardDocument(id: DocumentId) {
		this.documents.get(id)?.drop();
		this.documents.delete(id);
	}

	async createDocument(folder: string, baseName: string, content = '', ending?: string): Promise<DocumentId | null> {
		let created: DocumentId | null = null;
		await this.#operate(async () => {
			const { tree } = this;
			if (!tree) return;
			const id = newDocumentId();
			const entry = { id, path: freeDocumentPath(tree, folder, baseName, ending) };
			const answer = await this.#ask(this.storage.createDocument(tree.contents.id, entry, content));
			if (answer.status === 'done') {
				created = id;
				this.emptyFolders = this.emptyFolders.filter((empty) => !isInFolder(entry.path, empty));
			}
			await this.#readAgain();
		});
		return created;
	}

	/** Settles a conflict without losing either text: what was typed becomes a document of its own beside this one. */
	async keepBoth(document: LocalDocument, copyName: (name: string) => string): Promise<DocumentId | null> {
		const typed = document.text?.content;
		if (typed === undefined || document.status !== 'conflict' || this.contents?.id !== document.ref.project)
			return null;
		const copy = await this.createDocument(
			folderOf(document.path),
			copyName(baseNameOf(document.path)),
			typed,
			writtenEnding(document.path),
		);
		if (copy) await document.resolve('stored');
		return copy;
	}

	async duplicateDocument(id: DocumentId, copyName: (name: string) => string): Promise<void> {
		const { contents } = this;
		const entry = contents?.documents.find((listed) => listed.id === id);
		if (!contents || !entry || this.busy) return;
		const read = await this.#ask(this.storage.readDocument({ project: contents.id, document: id }));
		if (read.status === 'refused') return;
		const base = copyName(baseNameOf(entry.path));
		await this.createDocument(folderOf(entry.path), base, read.value.content, writtenEnding(entry.path));
	}

	/**
	 * Copies files into a folder of the project, a dropped folder under a name of its own. Word and Excel files become
	 * documents of the Desk. The files themselves are only read. Shows what was added.
	 */
	async importFiles(given: readonly LooseFile[], folder: string): Promise<readonly ImportedFile[]> {
		let added: readonly ImportedFile[] = [];
		if (given.length === 0) return added;
		await this.#operate(async () => {
			const { tree } = this;
			if (!tree) return;
			const office = given.some(({ path }) => OFFICE_FILE.test(path))
				? await import('#lib/desk/office/copy-office-files.ts')
						.then(({ copyOfficeFiles }) => copyOfficeFiles(given))
						.catch(() => 'unloadable' as const)
				: null;
			if (office === 'unloadable') {
				this.problem = { kind: 'refused', reason: 'failed', doubtful: false };
				return;
			}
			const files = office?.files ?? given;
			const { contents } = tree;
			const documents = [...contents.documents];
			const filled = { ...tree, contents: { ...contents, documents } };
			const folders = new Map<string, string>();
			const folderFor = (name: string) => {
				const place = folders.get(name) ?? freeFolderPath(tree, folder, usablePath(name) ?? 'Folder');
				folders.set(name, place);
				return place;
			};
			const placeOf = (given: string) => {
				const [top, ...below] = given.split('/');
				const usable = listablePath(below.length > 0 ? below.join('/') : top);
				if (usable === null) return given;
				const path = freePathLike(filled, pathIn(below.length > 0 ? folderFor(top) : folder, usable));
				documents.push({ id: newDocumentId(), path });
				return path;
			};
			const onProgress = (done: number) => {
				if (files.length > 1) this.importing = { done, total: files.length };
			};
			const { imported, refused } = await importFiles(this.storage, contents.id, files, { placeOf, onProgress });
			this.importing = null;
			added = imported;
			this.emptyFolders = this.emptyFolders.filter((empty) => !imported.some(({ path }) => isInFolder(path, empty)));
			await this.#readAgain();
			const leftOut = [...(office?.refused ?? []), ...refused];
			if (leftOut.length > 0) this.problem = { kind: 'not-imported', files: leftOut };
			if (office && office.names.length > 0) this.copied = office;
			this.#reveal(imported);
		});
		return added;
	}

	/** Everything from a drop or the clipboard. Has to run directly in its event. */
	async importDropped(transfer: DataTransfer, folder: string): Promise<readonly ImportedFile[]> {
		const files = await droppedFiles(transfer).catch(() => []);
		if (files) return this.importFiles(files, folder);
		this.problem = { kind: 'refused', reason: 'too-large', doubtful: false };
		return [];
	}

	/** The pictures come to lie beside the document. Answers what shows them in it. */
	async importPicturesFor(document: LocalDocument, transfer: DataTransfer): Promise<string> {
		const added = await this.importDropped(transfer, folderOf(document.path));
		return added
			.filter(({ kind }) => kind === 'asset')
			.map(
				({ path }) =>
					`![${nameOf(path)
						.replace(/\.[^.]+$/, '')
						.replace(/[[\]\\]/g, ' ')}](${linkTo(document.path, path)})`,
			)
			.join('\n');
	}

	/** Unfolds the folders of new files. A single one is chosen, and a document is opened. */
	#reveal(added: readonly ImportedFile[]) {
		if (added.length === 0) return;
		this.explorer.expanded.add(LOCAL_ROOT);
		const folders = new Set(added.map(({ path }) => folderOf(path)).filter(Boolean));
		for (const folder of [...folders].flatMap(withParents)) this.explorer.expanded.add(`folder:${folder}`);
		const [first, another] = added;
		if (another) return;
		this.explorer.selectedId = first.id;
		if (first.kind === 'document') this.toShow = [first.id];
	}

	/** Says why a file in the folder cannot be opened here. */
	explainFile(path: string) {
		this.problem = { kind: 'not-openable', name: nameOf(path) };
	}

	/** A folder without a document exists only in this tab: the format has none. Returns its path. */
	createFolder(parent: string, baseName: string): string | null {
		if (!this.tree) return null;
		const path = freeFolderPath(this.tree, parent, baseName);
		this.emptyFolders = [...this.emptyFolders, path];
		return path;
	}

	async moveFile(file: ProjectFileRef, path: string): Promise<void> {
		if (this.tree) await this.#rearrange(planFileMove(this.tree, file, path));
	}

	async moveFolder(from: string, to: string): Promise<void> {
		if (this.tree && from !== to) await this.#rearrange(planFolderMove(this.tree, from, to), from);
	}

	#rearrange = (plan: RearrangePlan, movedFolder?: string) =>
		this.#operate(async () => {
			if (plan.status === 'refused') {
				this.problem = { kind: 'name', problem: plan.problem };
				return;
			}
			const before = this.#folders();
			const { contents } = this;
			if (!contents) return;
			const places = new Map([...contents.documents, ...contents.assets].map(({ id, path }) => [id as string, path]));
			const moved: MovedDocument[] = [];
			let done = 0;
			for (const { path, ...file } of plan.moves) {
				const answer = await this.#ask<unknown>(
					file.kind === 'document'
						? this.#documentFor(file.id, path, contents).move(path)
						: this.storage.moveAsset(contents.id, file.id, path),
				);
				if (answer.status === 'refused') break;
				done += 1;
				moved.push({ from: places.get(file.id) ?? path, to: path });
			}
			const complete = done === plan.moves.length;
			if (complete) this.emptyFolders = plan.emptyFolders;
			else if (done > 0) this.problem = { kind: 'partly', done, wanted: plan.moves.length };
			await this.#readAgain();
			this.#keepEmptied(before, complete ? movedFolder : undefined);
			void this.#findBrokenLinks(moved);
		});

	/** Goes on after the move is done, and gives up as soon as the person does something else. */
	async #findBrokenLinks(moved: readonly MovedDocument[]) {
		const { contents, storage } = this;
		if (!contents || moved.length === 0) return;
		const operations = this.#operations;
		const documents: DocumentId[] = [];
		for (const { id, path } of contents.documents) {
			if (endingOf(path) !== '.md') continue;
			const text = this.documents.get(id)?.text?.content ?? (await this.#storedText(storage, contents.id, id));
			if (operations !== this.#operations) return;
			if (text && relinkedText(placeBefore(path, moved), text, moved) !== text) documents.push(id);
		}
		if (documents.length > 0) this.linksToUpdate = { documents, moved };
	}

	async #storedText(storage: WorkspaceStorage, project: ProjectId, document: DocumentId): Promise<string | null> {
		const read = await storage.readDocument({ project, document }).catch(() => null);
		return read?.status === 'done' ? read.value.content : null;
	}

	/** Writes the links as an ordinary change of each document, so an earlier version stays of all of them. */
	async updateLinks(): Promise<void> {
		const links = this.linksToUpdate;
		await this.#operate(async () => {
			if (!links || !this.contents) return;
			const paths = new Map(this.contents.documents.map(({ id, path }) => [id, path]));
			let done = 0;
			for (const id of links.documents) {
				const path = paths.get(id);
				if (path === undefined) continue;
				const document = this.#documentFor(id, path, this.contents);
				const isOpen = this.documents.has(id);
				if (!document.text) await document.open();
				const text = document.text?.content;
				if (text !== undefined) document.edit(relinkedText(placeBefore(path, links.moved), text, links.moved));
				await document.save();
				if (text !== undefined && !document.holdsUnsavedText) done += 1;
				if (!isOpen) document.drop();
			}
			if (done < links.documents.length) this.problem = { kind: 'partly', done, wanted: links.documents.length };
		});
	}

	leaveLinks() {
		this.linksToUpdate = null;
	}

	#folders = () => (this.tree ? foldersOf(this.tree) : []);

	/** A folder whose last document left stays visible, unless it was itself moved or deleted. */
	#keepEmptied(before: readonly string[], gone?: string) {
		const now = new Set(this.#folders());
		const emptied = before.filter(
			(folder) => !now.has(folder) && folder !== gone && !(gone && isInFolder(folder, gone)),
		);
		if (emptied.length > 0) this.emptyFolders = [...this.emptyFolders, ...emptied];
	}

	deleteFile = (file: ProjectFileRef) => this.#delete([file]);

	/** Deletes the project's files in a folder. Files that the project does not list are not touched. */
	async deleteFolder(folder: string): Promise<void> {
		if (!this.contents) return;
		const inside = listedInside(this.contents, folder);
		if (inside) return this.#delete(inside, folder);
		this.problem = { kind: 'name', problem: 'holds-other-files' };
	}

	#delete = (files: readonly ProjectFileRef[], folder?: string) =>
		this.#operate(async () => {
			const before = this.#folders();
			const { contents } = this;
			if (!contents) return;
			const places = new Map([...contents.documents, ...contents.assets].map(({ id, path }) => [id as string, path]));
			const deleted: DeletedPlace[] = [];
			for (const file of files) {
				const path = places.get(file.id) ?? '';
				const answer = await this.#ask<unknown>(
					file.kind === 'document'
						? this.#documentFor(file.id, path, contents).delete()
						: this.storage.deleteAsset(contents.id, file.id),
				);
				if (answer.status === 'refused') break;
				if (file.kind === 'document') this.discardDocument(file.id);
				deleted.push({ ...file, path });
			}
			const done = deleted.length;
			const complete = done === files.length;
			if (!complete && done > 0) this.problem = { kind: 'partly', done, wanted: files.length };
			if (complete && folder)
				this.emptyFolders = this.emptyFolders.filter((empty) => empty !== folder && !isInFolder(empty, folder));
			await this.#readAgain();
			this.#keepEmptied(before, complete ? folder : undefined);
			if (done > 0 && this.storage.capabilities.operations.has('keep-deleted'))
				this.justDeleted = { project: contents.id, files: deleted, folder };
		});

	undoDelete = () => this.restoreDeleted(this.justDeleted?.files ?? []);

	/** Where a file was is taken by now in some cases. Then it comes back beside that, with a number. */
	restoreDeleted = (files: readonly DeletedPlace[]) =>
		this.#operate(async () => {
			let done = 0;
			for (const { path, ...file } of files) {
				const { tree } = this;
				if (!tree) return;
				const place = freePathLike(tree, path);
				const project = tree.contents.id;
				const answer = await this.#ask<unknown>(
					file.kind === 'document'
						? this.storage.undeleteDocument({ project, document: file.id }, place)
						: this.storage.undeleteAsset(project, file.id, place),
				);
				if (answer.status === 'refused') break;
				done += 1;
				this.emptyFolders = this.emptyFolders.filter((empty) => !isInFolder(place, empty));
				await this.#readAgain();
			}
			if (done > 0 && done < files.length) this.problem = { kind: 'partly', done, wanted: files.length };
		});

	/** Null when it cannot be read. */
	async deletedFiles(): Promise<DeletedFile[] | null> {
		if (!this.contents) return null;
		const found = await this.#ask(this.storage.deletedFiles(this.contents.id));
		return found.status === 'done' ? found.value : null;
	}

	adoptFile = (path: string) => this.#adopt([path]);

	/** Files in the folder that are not in the project, without those that are the answer to where a missing one went. */
	get unlisted(): string[] {
		const asked = new Set(this.movedFiles.map(({ to }) => to));
		return this.contents ? visibleUnlisted(this.contents).filter((path) => !asked.has(path)) : [];
	}

	/** The unlisted files that can join under the name they have. */
	get adoptable(): string[] {
		return this.unlisted.filter((path) => adoptabilityOf(path) === 'as-it-is');
	}

	adoptAll = () => this.#adopt(this.adoptable);

	#adopt = (found: readonly string[]) =>
		this.#operate(async () => {
			let done = 0;
			for (const path of found) {
				const usable = listablePath(path);
				if (!this.tree || usable === null) break;
				const { contents, emptyFolders } = this.tree;
				const others = { ...contents, unlisted: contents.unlisted.filter((other) => other !== path) };
				const place = usable === path ? path : freePathLike({ contents: others, emptyFolders }, usable);
				const answer = await this.#ask<unknown>(
					pictureEnding(place)
						? this.storage.adoptAsset(contents.id, { id: newAssetId(), path: place }, path)
						: this.storage.adoptDocument(contents.id, { id: newDocumentId(), path: place }, path),
				);
				if (answer.status === 'refused') break;
				done += 1;
				if (found.length > 1) this.importing = { done, total: found.length };
			}
			this.importing = null;
			await this.#readAgain();
			if (done > 0 && done < found.length) this.problem = { kind: 'partly', done, wanted: found.length };
		});

	forgetMissing = (id: DocumentId) =>
		this.#operate(async () => {
			if (!this.contents) return;
			const answer = await this.#ask(this.storage.forgetMissingDocument({ project: this.contents.id, document: id }));
			if (answer.status === 'done') this.discardDocument(id);
			await this.#readAgain();
		});
}

let session: LocalWorkspaceSession | undefined;

/** While something would be lost the browser asks before it leaves, and hiding the page saves at once. */
function watchLeaving(watched: LocalWorkspaceSession) {
	const ask = (event: BeforeUnloadEvent) => event.preventDefault();
	const saveWhenHidden = () => {
		if (document.visibilityState === 'hidden') void watched.saveAll();
	};
	$effect.root(() => {
		const losesOnLeaving = $derived(watched.losesOnLeaving);
		$effect(() => {
			if (!losesOnLeaving) return;
			window.addEventListener('beforeunload', ask);
			document.addEventListener('visibilitychange', saveWhenHidden);
			return () => {
				window.removeEventListener('beforeunload', ask);
				document.removeEventListener('visibilitychange', saveWhenHidden);
			};
		});
	});
}

/** Another program can change files while its window is in front. This one looks when it is back. */
function watchReturning(watched: LocalWorkspaceSession) {
	const look = () => {
		if (document.visibilityState === 'visible') void watched.lookAgain();
	};
	window.addEventListener('focus', look);
	document.addEventListener('visibilitychange', look);
}

/** This tab's session. Nothing in it is written to browser storage. */
export function localWorkspaceSession(): LocalWorkspaceSession {
	if (!session) {
		session = new LocalWorkspaceSession();
		watchLeaving(session);
		watchReturning(session);
	}
	return session;
}
