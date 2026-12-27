import { createWorkspaceIn, openWorkspaceFolder } from '#lib/workspace/folder-connection.ts';
import { createFolderStorage } from '#lib/workspace/folder-storage.ts';
import type { DocumentId, DocumentRef, ProjectId, WorkspaceId } from '#lib/workspace/identity.ts';

const ref: DocumentRef = { project: 'project-one' as ProjectId, document: 'document-one' as DocumentId };
const noTurns = { request: (_: string, work: () => Promise<unknown>) => work() } as unknown as LockManager;

let dropped: Promise<FileSystemHandle | null> | undefined;
document.addEventListener('dragover', (event) => event.preventDefault());
document.addEventListener('drop', (event) => {
	event.preventDefault();
	const item = event.dataTransfer?.items[0] as unknown as { getAsFileSystemHandle(): Promise<FileSystemHandle> };
	dropped = item.getAsFileSystemHandle();
});

const database = () =>
	new Promise<IDBDatabase>((done, fail) => {
		const opening = indexedDB.open('folder-saves', 1);
		opening.onupgradeneeded = () => opening.result.createObjectStore('handles');
		opening.onsuccess = () => done(opening.result);
		opening.onerror = () => fail(opening.error);
	});

async function handles<T>(mode: IDBTransactionMode, use: (store: IDBObjectStore) => IDBRequest<T>) {
	const store = (await database()).transaction('handles', mode).objectStore('handles');
	return new Promise<T>((done, fail) => {
		const request = use(store);
		request.onsuccess = () => done(request.result);
		request.onerror = () => fail(request.error);
	});
}

const pickedFolder = () => handles<FileSystemDirectoryHandle>('readonly', (store) => store.get('folder'));

const lab = {
	async keepDropped() {
		const handle = await dropped;
		if (!handle) return false;
		await handles('readwrite', (store) => store.put(handle, 'folder'));
		return true;
	},
	async askToWrite() {
		const folder = (await pickedFolder()) as FileSystemDirectoryHandle & {
			requestPermission(options: { mode: 'readwrite' }): Promise<string>;
		};
		return folder.requestPermission({ mode: 'readwrite' });
	},
	async storageIn(name: string, turns = true) {
		const folder = await (await pickedFolder()).getDirectoryHandle(name);
		const found = await openWorkspaceFolder(folder);
		const connection = found.status === 'refused' ? await createWorkspaceIn(folder) : found;
		if (connection.status !== 'connected') throw new Error(JSON.stringify(connection));
		const { workspace }: { workspace: WorkspaceId } = connection;
		return createFolderStorage(connection.folder, workspace, {}, turns ? navigator.locks : noTurns);
	},
	async begin(name: string, content: string) {
		const storage = await lab.storageIn(name);
		await storage.createProject({ id: ref.project, name: 'Plans' });
		return storage.createDocument(ref.project, { id: ref.document, path: 'plan.md' }, content);
	},
	/** `text` is repeated here, so a long document does not have to travel to the page. */
	async save(name: string, text: string, times: number, startAt = 0, turns = true) {
		const storage = await lab.storageIn(name, turns);
		const opened = await storage.readDocument(ref);
		if (opened.status !== 'done') return opened;
		await new Promise((done) => setTimeout(done, Math.max(0, startAt - Date.now())));
		return storage.saveDocument(ref, text.repeat(times), opened.value.revision);
	},
	async saveForever(name: string, times: number, from: number) {
		const storage = await lab.storageIn(name);
		const opened = await storage.readDocument(ref);
		if (opened.status !== 'done') throw new Error(opened.reason);
		let { revision } = opened.value;
		for (let version = from; ; version++) {
			const answer = await storage.saveDocument(ref, `${version}\n`.repeat(times), revision);
			if (answer.status !== 'done') throw new Error(answer.reason);
			revision = answer.value;
			console.info(`saved ${version}`);
		}
	},
	async look(name: string) {
		const storage = await lab.storageIn(name);
		const [document, check, earlier, project] = [
			await storage.readDocument(ref),
			await storage.checkDocument(ref),
			await storage.earlierRevisions(ref),
			await storage.openProject(ref.project),
		];
		const texts: string[] = [];
		if (earlier.status === 'done')
			for (const { revision } of earlier.value) {
				const kept = await storage.readRevision(ref, revision);
				if (kept.status === 'done') texts.push(kept.value);
			}
		return { document, check, texts, project };
	},
	async restore(name: string, content: string) {
		return (await lab.storageIn(name)).restoreDocument(ref, content);
	},
	async restoreProject(name: string) {
		return (await lab.storageIn(name)).restoreProject(ref.project);
	},
};

export type FolderSavesLab = typeof lab;
Object.assign(globalThis, { lab });
