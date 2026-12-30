import { afterEach, describe, expect, it, vi } from 'vitest';
import { createDirectIndexer, type DocumentIndexer } from './document-indexer.ts';
import { newDocumentId, newProjectId, newWorkspaceId } from './identity.ts';
import { INDEXING_LIMITS, indexProject, type JobProgress, type ProjectIndexing } from './index-project.ts';
import { createMemoryStorage } from './memory-storage.ts';

const project = newProjectId();

async function storageWith(texts: string[]) {
	const storage = createMemoryStorage({ workspace: newWorkspaceId() });
	await storage.createProject({ id: project, name: 'Private project' });
	const documents = texts.map(() => newDocumentId());
	for (const [at, text] of texts.entries())
		await storage.createDocument(project, { id: documents[at], path: `note-${at}.md` }, text);
	return { storage, documents };
}

/** An indexer whose documents never finish, as with one far too large. */
function stuckIndexer(): DocumentIndexer & { closed: boolean } {
	const indexer = {
		closed: false,
		add: () => new Promise<never>(() => {}),
		remove: async () => {},
		search: async () => [],
		close: () => {
			indexer.closed = true;
		},
	};
	return indexer;
}

const run = (indexing: Omit<ProjectIndexing, 'project' | 'signal'> & { signal?: AbortSignal }) =>
	indexProject({ project, signal: new AbortController().signal, ...indexing });

afterEach(() => vi.unstubAllGlobals());

describe('indexing a project', () => {
	it('makes its documents searchable, reports progress and touches no network', async () => {
		const network = vi.fn();
		vi.stubGlobal('fetch', network);
		const { storage, documents } = await storageWith(['red apple', 'green apple', 'red brick']);
		const indexer = createDirectIndexer(100);
		const seen: JobProgress[] = [];
		const outcome = await run({ storage, indexer, onProgress: (progress) => seen.push(progress) });
		expect(outcome).toEqual({ status: 'indexed', indexed: 3, leftOut: [] });
		expect(await indexer.search('red')).toEqual([documents[0], documents[2]]);
		expect(seen[0]).toEqual({ done: 0, total: 3 });
		expect(seen.at(-1)).toEqual({ done: 3, total: 3 });
		expect(network).not.toHaveBeenCalled();
	});

	it('names every document it left out and why', async () => {
		const { storage, documents } = await storageWith(['12345678', 'one two three', 'four', 'five', 'six']);
		const readDocument: typeof storage.readDocument = async (ref) =>
			ref.document === documents[2]
				? { status: 'refused', reason: 'access-lost', stored: 'unchanged' }
				: storage.readDocument(ref);
		const outcome = await run({
			storage: { openProject: storage.openProject, readDocument },
			indexer: createDirectIndexer(100),
			limits: { ...INDEXING_LIMITS, documentBytes: 8, totalBytes: 12, documents: 4 },
		});
		expect(outcome).toEqual({
			status: 'indexed',
			indexed: 2,
			leftOut: [
				{ document: documents[1], reason: 'too-large' },
				{ document: documents[2], reason: 'unreadable' },
				{ document: documents[4], reason: 'limit' },
			],
		});
	});

	it('leaves out what does not fit the index', async () => {
		const { storage, documents } = await storageWith(['one two', 'three']);
		const outcome = await run({ storage, indexer: createDirectIndexer(2) });
		expect(outcome).toEqual({
			status: 'indexed',
			indexed: 1,
			leftOut: [{ document: documents[1], reason: 'limit' }],
		});
	});
});

describe('stopping', () => {
	it('answers a cancel in the middle of a document and closes the indexer', async () => {
		const { storage } = await storageWith(['one']);
		const cancel = new AbortController();
		const indexer = stuckIndexer();
		const running = run({ storage, indexer, signal: cancel.signal });
		setTimeout(() => cancel.abort(), 5);
		expect(await running).toEqual({ status: 'cancelled' });
		expect(indexer.closed).toBe(true);
	});

	it('reads nothing more and reports no progress after a cancel', async () => {
		const { storage } = await storageWith(['one', 'two', 'three']);
		const cancel = new AbortController();
		const readDocument = vi.fn(async (ref: Parameters<typeof storage.readDocument>[0]) => {
			const answer = await storage.readDocument(ref);
			cancel.abort();
			return answer;
		});
		const onProgress = vi.fn();
		const outcome = await run({
			storage: { openProject: storage.openProject, readDocument },
			indexer: createDirectIndexer(100),
			signal: cancel.signal,
			onProgress,
		});
		await new Promise((later) => setTimeout(later, 5));
		expect(outcome).toEqual({ status: 'cancelled' });
		expect(readDocument).toHaveBeenCalledTimes(1);
		expect(onProgress).toHaveBeenCalledTimes(1);
	});

	it('reads no document when it was cancelled before it began', async () => {
		const { storage } = await storageWith(['one']);
		const readDocument = vi.fn(storage.readDocument);
		const outcome = await run({
			storage: { openProject: storage.openProject, readDocument },
			indexer: createDirectIndexer(100),
			signal: AbortSignal.abort(),
		});
		expect(outcome).toEqual({ status: 'cancelled' });
		expect(readDocument).not.toHaveBeenCalled();
	});

	it('gives up when its time is over', async () => {
		const { storage } = await storageWith(['one']);
		const indexer = stuckIndexer();
		const outcome = await run({ storage, indexer, limits: { ...INDEXING_LIMITS, milliseconds: 10 } });
		expect(outcome).toEqual({ status: 'timed-out' });
		expect(indexer.closed).toBe(true);
	});

	it('fails for a project that is not there', async () => {
		const storage = createMemoryStorage({ workspace: newWorkspaceId() });
		expect(await run({ storage, indexer: createDirectIndexer(1) })).toEqual({ status: 'failed' });
	});
});
