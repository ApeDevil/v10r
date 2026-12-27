import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { createDirectIndexer, createWorkerIndexer, IndexerStopped, type IndexerWorker } from './document-indexer.ts';
import { newDocumentId } from './identity.ts';

const scope: { onmessage?: (event: { data: unknown }) => void; postMessage?: (answer: unknown) => void } = {};

beforeAll(async () => {
	vi.stubGlobal('self', scope);
	await import('./document-indexer.worker.ts');
});
afterAll(() => vi.unstubAllGlobals());

/** Runs the worker's own code here, with messages copied and delivered later as between threads. */
class WorkerHere implements IndexerWorker {
	onmessage: IndexerWorker['onmessage'] = null;
	onerror: IndexerWorker['onerror'] = null;
	onmessageerror: IndexerWorker['onmessageerror'] = null;
	terminated = false;
	terminate = () => {
		this.terminated = true;
	};
	postMessage = (message: unknown) => {
		const data = structuredClone(message);
		setTimeout(() => {
			if (this.terminated) return;
			scope.postMessage = (answer) =>
				this.onmessage?.call(this as unknown as Worker, { data: structuredClone(answer) } as MessageEvent);
			scope.onmessage?.({ data });
		}, 0);
	};
}

const document = newDocumentId();

describe.each([
	['directly', () => createDirectIndexer(3)],
	['in a worker', () => createWorkerIndexer(3, () => new WorkerHere())],
])('indexing %s', (_, create) => {
	it('finds what was added and says what did not fit', async () => {
		const indexer = create();
		expect(await indexer.add(document, 'one two')).toBe(true);
		expect(await indexer.add(newDocumentId(), 'three four')).toBe(false);
		expect(await indexer.search('two one')).toEqual([document]);
	});

	it('answers nothing after it was closed', async () => {
		const indexer = create();
		await indexer.add(document, 'one');
		indexer.close();
		await expect(indexer.search('one')).rejects.toThrow(IndexerStopped);
		await expect(indexer.add(document, 'two')).rejects.toThrow(IndexerStopped);
	});
});

it('ends the worker in the middle of a document, and whoever waits is told', async () => {
	const worker = new WorkerHere();
	const indexer = createWorkerIndexer(3, () => worker);
	const adding = indexer.add(document, 'one');
	indexer.close();
	await expect(adding).rejects.toThrow(IndexerStopped);
	expect(worker.terminated).toBe(true);
});

it('treats a broken worker as stopped and passes none of its message on', async () => {
	const worker = new WorkerHere();
	const indexer = createWorkerIndexer(3, () => worker);
	const adding = indexer.add(document, 'one');
	worker.onerror?.call(worker as unknown as Worker, { message: 'secret text' } as ErrorEvent);
	const error = await adding.catch((reason) => reason);
	expect(error).toBeInstanceOf(IndexerStopped);
	expect(String(error)).not.toContain('secret');
	expect(worker.terminated).toBe(true);
});
