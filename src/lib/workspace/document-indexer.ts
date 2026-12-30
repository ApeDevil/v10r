import { DocumentIndex } from './document-index.ts';
import type { IndexerAnswer, IndexerRequest } from './document-indexer.worker.ts';
import type { DocumentId } from './identity.ts';

export interface DocumentIndexer {
	/** Takes the place of what was indexed of this document. False when it was left out because the index is full. */
	add(document: DocumentId, text: string): Promise<boolean>;
	remove(document: DocumentId): Promise<void>;
	search(query: string): Promise<DocumentId[]>;
	/** Ends work in progress at once and forgets everything indexed. */
	close(): void;
}

export class IndexerStopped extends Error {
	override name = 'IndexerStopped';
}

/** Works where it is called, so a large document holds up the page. */
export function createDirectIndexer(maxWords: number): DocumentIndexer {
	let index: DocumentIndex | null = new DocumentIndex(maxWords);
	const held = () => {
		if (!index) throw new IndexerStopped();
		return index;
	};
	return {
		add: async (document, text) => held().add(document, text),
		remove: async (document) => held().remove(document),
		search: async (query) => held().search(query),
		close: () => {
			index = null;
		},
	};
}

export type IndexerWorker = Pick<Worker, 'postMessage' | 'terminate' | 'onmessage' | 'onerror' | 'onmessageerror'>;

const startWorker = (): IndexerWorker =>
	new Worker(new URL('./document-indexer.worker.ts', import.meta.url), { type: 'module' });

export function createWorkerIndexer(maxWords: number, start = startWorker): DocumentIndexer {
	let worker: IndexerWorker | null = start();
	let lastId = 0;
	const waiting = new Map<number, { resolve: (value: never) => void; reject: (reason: IndexerStopped) => void }>();

	function close() {
		worker?.terminate();
		worker = null;
		for (const { reject } of waiting.values()) reject(new IndexerStopped());
		waiting.clear();
	}
	worker.onmessage = ({ data }: MessageEvent<IndexerAnswer>) => {
		waiting.get(data.id)?.resolve(data.value as never);
		waiting.delete(data.id);
	};
	worker.onerror = close;
	worker.onmessageerror = close;

	function ask<T>(request: IndexerRequest['ask']): Promise<T> {
		return new Promise<T>((resolve, reject) => {
			if (!worker) return reject(new IndexerStopped());
			const id = ++lastId;
			waiting.set(id, { resolve, reject });
			worker.postMessage({ id, ask: request } satisfies IndexerRequest);
		});
	}
	void ask({ open: maxWords }).catch(() => {});

	return {
		add: (document, text) => ask({ add: document, text }),
		remove: async (document) => void (await ask({ remove: document })),
		search: (query) => ask({ search: query }),
		close,
	};
}
