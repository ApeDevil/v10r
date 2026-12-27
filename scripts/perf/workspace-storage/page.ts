import StoreWorker from './store.worker.ts?worker';
import { type JobAnswer, performJob, type StoreJob } from './store-job.ts';
import { replaceFile } from './structured-files.ts';

export type StorePlace = 'page' | 'worker';
export interface StepTimes extends JobAnswer {
	/** Longest time the page could not run a timer, less the 4 ms between timers. */
	blockedMs: number;
}

const handleStore = () =>
	new Promise<IDBDatabase>((resolve, reject) => {
		const request = indexedDB.open('folder-handle', 1);
		request.onupgradeneeded = () => request.result.createObjectStore('handle');
		request.onsuccess = () => resolve(request.result);
		request.onerror = () => reject(request.error);
	});

let dropped: FileSystemDirectoryHandle | null = null;
let worker: Worker | null = null;

document.body.addEventListener('dragover', (event) => event.preventDefault());
document.body.addEventListener('drop', async (event) => {
	event.preventDefault();
	const item = event.dataTransfer?.items[0] as DataTransferItem & {
		getAsFileSystemHandle(): Promise<FileSystemDirectoryHandle>;
	};
	dropped = await item.getAsFileSystemHandle();
});

function inWorker(job: StoreJob): Promise<JobAnswer> {
	if (job.step === 'open') {
		worker?.terminate();
		worker = new StoreWorker();
	}
	const target = worker as Worker;
	return new Promise((resolve, reject) => {
		target.onmessage = ({ data }) => (data.failed ? reject(new Error(data.failed)) : resolve(data.done));
		target.onerror = (event) => reject(new Error(event.message));
		target.postMessage(job);
	});
}

async function rootFolder(): Promise<FileSystemDirectoryHandle> {
	const database = await handleStore();
	return new Promise((resolve, reject) => {
		const request = database.transaction('handle').objectStore('handle').get('root');
		request.onsuccess = () => resolve(request.result);
		request.onerror = () => reject(request.error);
	});
}

const lab = {
	async keepDropped() {
		if (!dropped) return false;
		const database = await handleStore();
		database.transaction('handle', 'readwrite').objectStore('handle').put(dropped, 'root');
		return true;
	},
	async askToWrite() {
		const folder = (await rootFolder()) as FileSystemDirectoryHandle & {
			requestPermission(asked: { mode: 'readwrite' }): Promise<PermissionState>;
		};
		return folder.requestPermission({ mode: 'readwrite' });
	},
	async step(place: StorePlace, workspace: string, job: Omit<StoreJob, 'folder'>): Promise<StepTimes> {
		const folder = await (await rootFolder()).getDirectoryHandle(workspace);
		let last = performance.now();
		let longest = 0;
		const beat = () => {
			const now = performance.now();
			longest = Math.max(longest, now - last);
			last = now;
		};
		const timer = setInterval(beat, 1);
		const started = performance.now();
		const answer = await (place === 'page' ? performJob : inWorker)({ ...job, folder });
		const ms = performance.now() - started;
		beat();
		clearInterval(timer);
		return { ...answer, ms, blockedMs: Math.max(0, longest - 4) };
	},
	/** The cost of changing 4 KB inside a file that already holds `bytes`. */
	async changeInside(workspace: string, bytes: number, rounds: number) {
		const folder = await (await rootFolder()).getDirectoryHandle(workspace);
		await replaceFile(folder, 'large.txt', new Uint8Array(bytes).fill(7));
		const handle = await folder.getFileHandle('large.txt');
		const patch = new Uint8Array(4096).fill(9);
		const times: number[] = [];
		for (let round = 0; round < rounds; round++) {
			const started = performance.now();
			const writable = await handle.createWritable({ keepExistingData: true });
			await writable.write({ type: 'write', position: Math.floor(bytes / 2), data: patch });
			await writable.close();
			times.push(performance.now() - started);
		}
		await folder.removeEntry('large.txt');
		return times;
	},
	/** Asked in a worker, the only place where the browser offers in-place access at all. */
	async openInPlace(workspace: string, pickedFolder: boolean): Promise<string> {
		const folder = pickedFolder
			? await (await rootFolder()).getDirectoryHandle(workspace)
			: await navigator.storage.getDirectory();
		const file = await folder.getFileHandle('in-place.txt', { create: true });
		const source = `onmessage = async ({ data }) => {
			try { const access = await data.createSyncAccessHandle(); access.close(); postMessage('opened'); }
			catch (error) { postMessage(String(error)); }
		};`;
		const asked = new Worker(URL.createObjectURL(new Blob([source], { type: 'text/javascript' })));
		const answer = await new Promise<string>((resolve) => {
			asked.onmessage = ({ data }) => resolve(data);
			asked.postMessage(file);
		});
		asked.terminate();
		await folder.removeEntry('in-place.txt');
		return answer;
	},
	/** The same small text written under one name after another. */
	async writeAs(workspace: string, name: string, rounds: number) {
		const folder = await (await rootFolder()).getDirectoryHandle(workspace);
		const times: number[] = [];
		for (let round = 0; round < rounds; round++) {
			const started = performance.now();
			await replaceFile(folder, name, `round ${round}`);
			times.push(performance.now() - started);
		}
		await folder.removeEntry(name);
		return times;
	},
	async saveWithoutEnd(
		workspace: string,
		job: Omit<StoreJob, 'folder' | 'step' | 'edit'>,
		saved: (edit: number) => void,
	) {
		const folder = await (await rootFolder()).getDirectoryHandle(workspace);
		await performJob({ ...job, folder, step: 'open', edit: 0 });
		await performJob({ ...job, folder, step: 'read', edit: 0 });
		for (let edit = 1; ; edit++) {
			await performJob({ ...job, folder, step: 'edit', edit });
			await performJob({ ...job, folder, step: 'save', edit });
			saved(edit);
		}
	},
};

export type WorkspaceLab = typeof lab;
Object.assign(globalThis, { lab });
