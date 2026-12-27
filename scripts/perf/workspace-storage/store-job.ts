import { RARE_WORD } from './fixtures.ts';
import { SqliteFile } from './sqlite-file.ts';
import { StructuredFiles, type WorkspaceStore } from './structured-files.ts';

export type StoreName = 'files' | 'sqlite';
export type StoreStep =
	| 'open'
	| 'reconcile'
	| 'read'
	| 'edit'
	| 'save'
	| 'listing'
	| 'scan'
	| 'first search'
	| 'search'
	| 'rebuild';
export interface StoreJob {
	store: StoreName;
	folder: FileSystemDirectoryHandle;
	step: StoreStep;
	path: string;
	edit: number;
}
export interface JobAnswer {
	ms: number;
	value: number;
	wasmBytes: number;
}

let store: WorkspaceStore | null = null;

async function take({ step, path, edit }: StoreJob, held: WorkspaceStore): Promise<number> {
	switch (step) {
		case 'open':
			return held.open();
		case 'read':
			return (await held.read(path)).length;
		case 'edit':
			await held.edit(path, edit);
			return edit;
		case 'save':
			return held.save(path);
		case 'scan':
			return (await (held as StructuredFiles).scan(RARE_WORD)).length;
		case 'first search':
		case 'search':
			return (await held.search(RARE_WORD)).length;
		case 'rebuild':
			return held.rebuild();
		case 'reconcile':
			return (held as StructuredFiles).reconcile();
		case 'listing':
			return (held as StructuredFiles).writeListing();
	}
}

/** `open` starts from nothing; every later step uses the store it made. */
export async function performJob(job: StoreJob): Promise<JobAnswer> {
	if (job.step === 'open') store = job.store === 'files' ? new StructuredFiles(job.folder) : new SqliteFile(job.folder);
	if (!store) throw new Error('the workspace is not open');
	const started = performance.now();
	const value = await take(job, store);
	return { ms: performance.now() - started, value, wasmBytes: store.wasmBytes() };
}
