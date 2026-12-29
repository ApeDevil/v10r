import { EXAMPLE_PLANS } from '#lib/workspace/example-service.ts';
import { createWorkspaceIn, openWorkspaceFolder } from '#lib/workspace/folder-connection.ts';
import { createFolderStorage } from '#lib/workspace/folder-storage.ts';
import type { DocumentId, DocumentRef, ProjectId, WorkspaceId } from '#lib/workspace/identity.ts';
import { newDocumentId, newWorkspaceId } from '#lib/workspace/identity.ts';
import { createManagedReference } from '#lib/workspace/managed-reference.ts';
import { connectManagedStorage, type ManagedService } from '#lib/workspace/managed-storage.ts';
import { createResourceAccount } from '#lib/workspace/resource-account.ts';
import type { StorageAnswer, WorkspaceStorage } from '#lib/workspace/storage.ts';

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

const pause = (ms: number) => new Promise((done) => setTimeout(done, ms));

/** The stand-in service behind a pretended journey: it counts calls and the text in them, and every answer is late. */
async function distantService(journeyMs: number) {
	const seen = { calls: 0, bytes: 0 };
	const reference = createManagedReference({
		workspace: newWorkspaceId(),
		account: createResourceAccount({ plans: EXAMPLE_PLANS }),
		maxDocumentBytes: 5_000_000,
		historyBytes: 5_000_000,
	});
	const service: ManagedService = {
		...reference,
		async call(call) {
			seen.calls++;
			seen.bytes += new TextEncoder().encode(JSON.stringify(call)).length;
			await pause(journeyMs);
			return reference.call(call);
		},
	};
	return { seen, storage: (await connectManagedStorage(service)).storage };
}

async function timedOperations(storage: WorkspaceStorage, rounds: number, seen = { calls: 0, bytes: 0 }) {
	const times: Record<string, { ms: number; calls: number; bytes: number }[]> = {};
	async function timed<T>(name: string, work: () => Promise<StorageAnswer<T>>): Promise<T> {
		const [{ calls, bytes }, began] = [{ ...seen }, performance.now()];
		const answer = await work();
		times[name] ??= [];
		times[name].push({ ms: performance.now() - began, calls: seen.calls - calls, bytes: seen.bytes - bytes });
		if (answer.status !== 'done') throw new Error(`${name}: ${answer.reason}`);
		return answer.value;
	}
	const created = await storage.createProject({ id: ref.project, name: 'Plans' });
	if (created.status !== 'done') throw new Error(created.reason);
	for (const [size, bytes] of [
		['20 kB', 20_000],
		['1 MB', 1_000_000],
	] as const) {
		const at = { project: ref.project, document: newDocumentId() };
		const line = 'A line of forty characters in this text\n';
		const place = { id: at.document, path: `${bytes}.md` };
		let revision = await timed(`create ${size}`, () => storage.createDocument(ref.project, place, line));
		for (let round = 0; round < rounds; round++) {
			const text = `${round}\n${line.repeat(bytes / line.length)}`;
			const before = revision;
			revision = await timed(`save ${size}`, () => storage.saveDocument(at, text, before));
			const read = await timed(`open ${size}`, () => storage.readDocument(at));
			if (read.content !== text) throw new Error('another text came back');
		}
	}
	for (let round = 0; round < rounds; round++) {
		await timed('list projects', () => storage.projects());
		await timed('open project', () => storage.openProject(ref.project));
	}
	return times;
}

const lab = {
	async timeFolder(name: string, rounds: number) {
		return timedOperations(await lab.storageIn(name), rounds);
	},
	async timeService(journeyMs: number, rounds: number) {
		const { storage, seen } = await distantService(journeyMs);
		return timedOperations(storage, rounds, seen);
	},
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
		const connection = found.status === 'refused' ? await createWorkspaceIn(folder, 'Mine') : found;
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
		await pause(Math.max(0, startAt - Date.now()));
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
