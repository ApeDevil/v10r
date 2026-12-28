import { SvelteMap } from 'svelte/reactivity';
import { relativeLink } from '#lib/workspace/document-links.ts';
import { type FolderConnection, type FolderProblem, reconnectWorkspace } from '#lib/workspace/folder-connection.ts';
import {
	type DocumentId,
	newDocumentId,
	newProjectId,
	type ProjectId,
	type WorkspaceId,
} from '#lib/workspace/identity.ts';
import { pathCollisionKey } from '#lib/workspace/portable-path.ts';
import { noteFolderBackup, rememberedFolder } from '#lib/workspace/remembered-folders.ts';
import type {
	ProjectContents,
	ProjectSummary,
	StorageAnswer,
	StorageRefusal,
	StorageRefusalReason,
	WorkspaceStorage,
} from '#lib/workspace/storage.ts';
import type { TabWorkspace, WorkspacePlace } from '#lib/workspace/tab-workspace.ts';
import type { StartedBackup, WorkspaceSession } from '#lib/workspace/workspace-session.ts';
import { ExplorerState } from '../panels/explorer/explorer.state.svelte.ts';
import { LocalDocument } from './local-document.svelte.ts';
import { LOCAL_ROOT } from './local-nodes.ts';
import {
	endingOf,
	folderOf,
	foldersOf,
	freeDocumentPath,
	freeFolderPath,
	isInFolder,
	nameOf,
	type ProjectTree,
	planDocumentMove,
	planFolderMove,
	type RearrangePlan,
	type RearrangeProblem,
} from './project-tree.ts';

/** Why the last thing a person asked for did not happen, or happened only in part. */
export type LocalProblem =
	| { kind: 'refused'; reason: StorageRefusalReason; doubtful: boolean }
	| { kind: 'name'; problem: RearrangeProblem }
	| { kind: 'reconnect'; problem: FolderProblem }
	| { kind: 'partly'; done: number; wanted: number };

type ConnectedFolder = Omit<FolderConnection, 'status'>;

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
	readonly documents = new SvelteMap<DocumentId, LocalDocument>();
	/** Which folders are unfolded and what is chosen, kept while the Explorer is closed. */
	readonly explorer = new ExplorerState();

	#unwatchTab: (() => void) | undefined;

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

	/** Text that is still unsaved belongs to the old folder, so it survives only when this is the same workspace. */
	async connect({ folder, workspace, storage }: ConnectedFolder): Promise<void> {
		const same = this.connection?.workspace === workspace;
		if (!same) this.disconnect();
		this.connection = { folder, workspace, storage };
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

	/** Changes nothing in a folder; a workspace that exists only in this tab ends. */
	disconnect() {
		for (const document of this.documents.values()) document.drop();
		this.documents.clear();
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
		this.problem = null;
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
		const ready = found.value.flatMap((project) => (project.state === 'ready' ? [project.id] : []));
		const chosen = ready.find((id) => id === this.contents?.id) ?? ready[0];
		if (chosen) await this.#readProject(chosen);
		else this.contents = null;
	}

	async #readProject(project: ProjectId): Promise<void> {
		const opened = await this.#ask(this.storage.openProject(project));
		if (opened.status === 'refused') return;
		if (this.contents?.id !== project) this.emptyFolders = [];
		this.contents = opened.value;
		for (const { id, path } of opened.value.documents) {
			const document = this.documents.get(id);
			if (document) document.path = path;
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
		return this.documents.get(id) ?? new LocalDocument({ project: this.contents.id, document: id }, path, this);
	}

	openDocument(id: DocumentId): LocalDocument | null {
		const open = this.documents.get(id);
		if (open) return open;
		const entry = this.contents?.documents.find((listed) => listed.id === id);
		const document = entry ? this.#documentFor(id, entry.path) : null;
		if (!document) return null;
		this.documents.set(id, document);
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
		if (!document.holdsUnsavedText && !isShown()) this.discardDocument(id);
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

	async duplicateDocument(id: DocumentId, copyName: (name: string) => string): Promise<void> {
		const { contents } = this;
		const entry = contents?.documents.find((listed) => listed.id === id);
		if (!contents || !entry || this.busy) return;
		const ending = nameOf(entry.path).slice(-(endingOf(entry.path) ?? '').length);
		const read = await this.#ask(this.storage.readDocument({ project: contents.id, document: id }));
		if (read.status === 'refused') return;
		const base = copyName(nameOf(entry.path).slice(0, -ending.length));
		await this.createDocument(folderOf(entry.path), base, read.value.content, ending);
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
			let done = 0;
			for (const { document: id, path } of plan.moves) {
				const document = this.#documentFor(id, path);
				if (!document || (await this.#ask(document.move(path))).status === 'refused') break;
				done += 1;
			}
			const complete = done === plan.moves.length;
			if (complete) this.emptyFolders = plan.emptyFolders;
			else if (done > 0) this.problem = { kind: 'partly', done, wanted: plan.moves.length };
			await this.#readAgain();
			this.#keepEmptied(before, complete ? movedFolder : undefined);
		});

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
		const others = [...contents.assets.map(({ path }) => path), ...contents.unlisted];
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
			let done = 0;
			for (const id of ids) {
				const document = this.#documentFor(id, '');
				if (!document || (await this.#ask(document.delete())).status === 'refused') break;
				this.discardDocument(id);
				done += 1;
			}
			const complete = done === ids.length;
			if (!complete && done > 0) this.problem = { kind: 'partly', done, wanted: ids.length };
			if (complete && folder)
				this.emptyFolders = this.emptyFolders.filter((empty) => empty !== folder && !isInFolder(empty, folder));
			await this.#readAgain();
			this.#keepEmptied(before, complete ? folder : undefined);
		});

	deleteAsset = (path: string) =>
		this.#operate(async () => {
			const asset = this.contents?.assets.find((listed) => listed.path === path);
			if (!this.contents || !asset) return;
			await this.#ask(this.storage.deleteAsset(this.contents.id, asset.id));
			await this.#readAgain();
		});

	adoptFile = (path: string) =>
		this.#operate(async () => {
			if (!this.contents) return;
			await this.#ask(this.storage.adoptDocument(this.contents.id, { id: newDocumentId(), path }));
			await this.#readAgain();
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

/** This tab's session. Nothing in it is written to browser storage. */
export function localWorkspaceSession(): LocalWorkspaceSession {
	if (!session) {
		session = new LocalWorkspaceSession();
		watchLeaving(session);
	}
	return session;
}
