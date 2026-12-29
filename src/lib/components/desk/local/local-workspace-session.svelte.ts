import { SvelteMap } from 'svelte/reactivity';
import { type MovedDocument, relativeLink, relinkedText } from '#lib/workspace/document-links.ts';
import {
	type FolderConnection,
	type FolderProblem,
	reconnectWorkspace,
	renameWorkspace,
} from '#lib/workspace/folder-connection.ts';
import { createFolderFiles } from '#lib/workspace/folder-files.ts';
import {
	type DocumentId,
	newDocumentId,
	newProjectId,
	type ProjectId,
	type WorkspaceId,
} from '#lib/workspace/identity.ts';
import { noteLastOpened, readLastOpened } from '#lib/workspace/last-opened.ts';
import { importDocuments } from '#lib/workspace/loose-documents.ts';
import { pathCollisionKey, usableDocumentPath } from '#lib/workspace/portable-path.ts';
import { noteFolderBackup, rememberedFolder } from '#lib/workspace/remembered-folders.ts';
import type {
	DeletedDocument,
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
import { LocalDocument } from './local-document.svelte.ts';
import { LOCAL_ROOT } from './local-nodes.ts';
import { NEW_DOCUMENTS } from './new-documents.ts';
import {
	adoptabilityOf,
	endingOf,
	folderOf,
	foldersOf,
	freeDocumentPath,
	freeFolderPath,
	freePathLike,
	isInFolder,
	nameOf,
	type ProjectTree,
	pathIn,
	planDocumentMove,
	planFolderMove,
	type RearrangePlan,
	type RearrangeProblem,
	visibleUnlisted,
} from './project-tree.ts';

/** Why the last thing a person asked for did not happen, or happened only in part. */
export type LocalProblem =
	| { kind: 'refused'; reason: StorageRefusalReason; doubtful: boolean }
	| { kind: 'name'; problem: RearrangeProblem }
	| { kind: 'reconnect'; problem: FolderProblem }
	| { kind: 'partly'; done: number; wanted: number }
	| { kind: 'not-imported'; files: readonly { name: string; reason: StorageRefusalReason }[] }
	/** A file in the folder that no editor here opens. */
	| { kind: 'not-openable'; name: string };

/** Documents whose links led somewhere else before something moved. */
export interface LinksToUpdate {
	documents: readonly DocumentId[];
	moved: readonly MovedDocument[];
}

export interface JustDeleted {
	project: ProjectId;
	documents: readonly { id: DocumentId; path: string }[];
	folder: string | undefined;
}

/** Reading more of them only to name them would hold up the folder. */
const MAX_KINDS_READ = 200;

type ConnectedFolder = Omit<FolderConnection, 'status'>;

/** The ending as it is written, and the name without it. */
const writtenEnding = (path: string) => path.slice(path.length - (endingOf(path) ?? '').length);
const baseNameOf = (path: string) => nameOf(path).slice(0, nameOf(path).length - writtenEnding(path).length);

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
	linksToUpdate = $state.raw<LinksToUpdate | null>(null);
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
	/** What a workspace that exists only in this tab means was read. */
	tabNoticeRead = $state(false);
	readonly documents = new SvelteMap<DocumentId, LocalDocument>();
	/** Which folders are unfolded and what is chosen, kept while the Explorer is closed. */
	readonly explorer = new ExplorerState();

	#unwatchTab: (() => void) | undefined;
	#operations = 0;
	#looking: Promise<void> | undefined;
	readonly #kindsRead = new Set<DocumentId>();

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
		if (this.contents?.id !== contents.id) this.emptyFolders = [];
		this.contents = contents;
		for (const { id, path } of contents.documents) {
			const document = this.documents.get(id);
			if (document?.ref.project === contents.id) document.path = path;
		}
		void this.#readKinds(contents);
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
	#documentFor(id: DocumentId, path: string): LocalDocument | null {
		if (!this.contents) return null;
		const open = this.documents.get(id);
		if (open?.ref.project === this.contents.id) return open;
		return new LocalDocument({ project: this.contents.id, document: id }, path, this);
	}

	openDocument(id: DocumentId): LocalDocument | null {
		const open = this.documents.get(id);
		const elsewhere = open && open.ref.project !== this.contents?.id;
		if (open && (!elsewhere || open.holdsUnsavedText)) return open;
		const entry = this.contents?.documents.find((listed) => listed.id === id);
		const document = entry ? this.#documentFor(id, entry.path) : null;
		if (!document) return open ?? null;
		open?.drop();
		this.documents.set(id, document);
		this.#noteOpened();
		void document.open();
		return document;
	}

	/** Null when the link leads out of the project, to nothing in it, or the project is no longer the open one. */
	linkedDocument({ ref, path }: LocalDocument, target: string): DocumentId | null {
		const linked = relativeLink(path, target)?.path;
		if (!linked || this.contents?.id !== ref.project) return null;
		const key = pathCollisionKey(linked);
		return this.contents.documents.find((listed) => pathCollisionKey(listed.path) === key)?.id ?? null;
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

	/** Copies files into a folder of the project. The files themselves are only read. Answers what was added. */
	async importFiles(files: readonly File[], folder: string): Promise<DocumentId[]> {
		let added: DocumentId[] = [];
		await this.#operate(async () => {
			const { tree } = this;
			if (!tree) return;
			const { contents } = tree;
			const documents = [...contents.documents];
			const { imported, refused } = await importDocuments(this.storage, contents.id, files, (name) => {
				const usable = usableDocumentPath(name);
				if (usable === null) return name;
				const path = freePathLike({ ...tree, contents: { ...contents, documents } }, pathIn(folder, usable));
				documents.push({ id: newDocumentId(), path });
				return path;
			});
			added = imported.map(({ id }) => id);
			this.emptyFolders = this.emptyFolders.filter((empty) => !imported.some(({ path }) => isInFolder(path, empty)));
			await this.#readAgain();
			if (refused.length > 0) this.problem = { kind: 'not-imported', files: refused };
		});
		return added;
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

	async moveDocument(id: DocumentId, path: string): Promise<void> {
		if (this.tree) await this.#rearrange(planDocumentMove(this.tree, id, path));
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
			const places = new Map(this.contents?.documents.map(({ id, path }) => [id, path]));
			const moved: MovedDocument[] = [];
			let done = 0;
			for (const { document: id, path } of plan.moves) {
				const document = this.#documentFor(id, path);
				if (!document || (await this.#ask(document.move(path))).status === 'refused') break;
				done += 1;
				moved.push({ from: places.get(id) ?? path, to: path });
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
				const document = path === undefined ? null : this.#documentFor(id, path);
				if (!document || path === undefined) continue;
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

	deleteDocument = (id: DocumentId) => this.#delete([id]);

	/** Deletes the project's documents in a folder. Files that the project does not list are not touched. */
	async deleteFolder(folder: string): Promise<void> {
		if (!this.tree) return;
		const { contents } = this.tree;
		const missing = new Set<string>(contents.missing);
		const others = [...contents.assets.map(({ path }) => path), ...visibleUnlisted(contents)];
		const inside = contents.documents.filter(({ path }) => isInFolder(path, folder));
		if (others.some((path) => isInFolder(path, folder)) || inside.some(({ id }) => missing.has(id))) {
			this.problem = { kind: 'name', problem: 'holds-other-files' };
			return;
		}
		await this.#delete(
			inside.map(({ id }) => id),
			folder,
		);
	}

	#delete = (ids: readonly DocumentId[], folder?: string) =>
		this.#operate(async () => {
			const before = this.#folders();
			const listed = this.contents;
			const deleted: { id: DocumentId; path: string }[] = [];
			for (const id of ids) {
				const document = this.#documentFor(id, '');
				if (!document || (await this.#ask(document.delete())).status === 'refused') break;
				this.discardDocument(id);
				deleted.push({ id, path: listed?.documents.find((entry) => entry.id === id)?.path ?? '' });
			}
			const done = deleted.length;
			const complete = done === ids.length;
			if (!complete && done > 0) this.problem = { kind: 'partly', done, wanted: ids.length };
			if (complete && folder)
				this.emptyFolders = this.emptyFolders.filter((empty) => empty !== folder && !isInFolder(empty, folder));
			await this.#readAgain();
			this.#keepEmptied(before, complete ? folder : undefined);
			if (listed && done > 0 && this.storage.capabilities.operations.has('keep-deleted'))
				this.justDeleted = { project: listed.id, documents: deleted, folder };
		});

	undoDelete = () => this.restoreDeleted(this.justDeleted?.documents ?? []);

	/** Where a document was is taken by now in some cases. Then it comes back beside that, with a number. */
	restoreDeleted = (documents: readonly { id: DocumentId; path: string }[]) =>
		this.#operate(async () => {
			let done = 0;
			for (const { id, path } of documents) {
				const { tree } = this;
				if (!tree) return;
				const place = freePathLike(tree, path);
				const answer = await this.#ask(
					this.storage.undeleteDocument({ project: tree.contents.id, document: id }, place),
				);
				if (answer.status === 'refused') break;
				done += 1;
				this.emptyFolders = this.emptyFolders.filter((empty) => !isInFolder(place, empty));
				await this.#readAgain();
			}
			if (done > 0 && done < documents.length) this.problem = { kind: 'partly', done, wanted: documents.length };
		});

	/** Null when it cannot be read. */
	async deletedDocuments(): Promise<DeletedDocument[] | null> {
		if (!this.contents) return null;
		const found = await this.#ask(this.storage.deletedDocuments(this.contents.id));
		return found.status === 'done' ? found.value : null;
	}

	deleteAsset = (path: string) =>
		this.#operate(async () => {
			const asset = this.contents?.assets.find((listed) => listed.path === path);
			if (!this.contents || !asset) return;
			await this.#ask(this.storage.deleteAsset(this.contents.id, asset.id));
			await this.#readAgain();
		});

	adoptFile = (path: string) => this.#adopt([path]);

	/** The unlisted files that can join under the name they have. */
	get adoptable(): string[] {
		return this.contents ? visibleUnlisted(this.contents).filter((path) => adoptabilityOf(path) === 'as-it-is') : [];
	}

	adoptAll = () => this.#adopt(this.adoptable);

	#adopt = (found: readonly string[]) =>
		this.#operate(async () => {
			let done = 0;
			for (const path of found) {
				const usable = usableDocumentPath(path);
				if (!this.tree || usable === null) break;
				const { contents, emptyFolders } = this.tree;
				const others = { ...contents, unlisted: contents.unlisted.filter((other) => other !== path) };
				const place = usable === path ? path : freePathLike({ contents: others, emptyFolders }, usable);
				const entry = { id: newDocumentId(), path: place };
				if ((await this.#ask(this.storage.adoptDocument(contents.id, entry, path))).status === 'refused') break;
				done += 1;
			}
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
