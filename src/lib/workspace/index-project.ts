import type { DocumentIndexer } from './document-indexer.ts';
import { encodeDocumentText } from './document-text.ts';
import type { DocumentId, ProjectId } from './identity.ts';
import type { WorkspaceStorage } from './storage.ts';
import { untilAborted } from './until-aborted.ts';

export interface IndexingLimits {
	documents: number;
	documentBytes: number;
	totalBytes: number;
	milliseconds: number;
}

export const INDEXING_LIMITS: IndexingLimits = {
	documents: 10_000,
	documentBytes: 10_000_000,
	totalBytes: 100_000_000,
	milliseconds: 60_000,
};
export const MAX_INDEX_WORDS = 500_000;

const PROGRESS_INTERVAL_MS = 100;

export interface JobProgress {
	done: number;
	total: number;
}

export interface LeftOutDocument {
	document: DocumentId;
	reason: 'unreadable' | 'too-large' | 'limit';
}

/** Unless it is `indexed`, the indexer is closed and nothing of the project is left in it. */
export type IndexingOutcome =
	| { status: 'indexed'; indexed: number; leftOut: readonly LeftOutDocument[] }
	| { status: 'cancelled' | 'timed-out' | 'failed' };

export interface ProjectIndexing {
	storage: Pick<WorkspaceStorage, 'openProject' | 'readDocument'>;
	project: ProjectId;
	indexer: DocumentIndexer;
	/** Only these of the project's documents. */
	only?: ReadonlySet<DocumentId>;
	limits?: IndexingLimits;
	signal: AbortSignal;
	onProgress?: (progress: JobProgress) => void;
}

/** Reads one document at a time, so at most one is on its way to the indexer. Has no means to send anything. */
export async function indexProject(indexing: ProjectIndexing): Promise<IndexingOutcome> {
	const { storage, project, indexer, only, limits = INDEXING_LIMITS, signal, onProgress } = indexing;
	const deadline = new AbortController();
	const timer = setTimeout(() => deadline.abort(), limits.milliseconds);
	const stop = AbortSignal.any([signal, deadline.signal]);

	async function work(): Promise<IndexingOutcome> {
		const opened = await storage.openProject(project);
		stop.throwIfAborted();
		if (opened.status !== 'done') return { status: 'failed' };
		const documents = opened.value.documents.filter(({ id }) => only?.has(id) ?? true);
		const leftOut: LeftOutDocument[] = [];
		let indexed = 0;
		let bytes = 0;
		let reported = performance.now();
		onProgress?.({ done: 0, total: documents.length });
		for (const [at, { id }] of documents.entries()) {
			stop.throwIfAborted();
			const leave = (reason: LeftOutDocument['reason']) => leftOut.push({ document: id, reason });
			if (at >= limits.documents || bytes >= limits.totalBytes) leave('limit');
			else {
				const read = await storage.readDocument({ project, document: id });
				stop.throwIfAborted();
				const size = read.status === 'done' ? encodeDocumentText(read.value.content)?.length : undefined;
				if (read.status !== 'done' || size === undefined) leave('unreadable');
				else if (size > limits.documentBytes) leave('too-large');
				else if (bytes + size > limits.totalBytes) leave('limit');
				else {
					bytes += size;
					if (await indexer.add(id, read.value.content)) indexed++;
					else leave('limit');
				}
			}
			const now = performance.now();
			if (at + 1 === documents.length || now - reported >= PROGRESS_INTERVAL_MS) {
				stop.throwIfAborted();
				reported = now;
				onProgress?.({ done: at + 1, total: documents.length });
			}
		}
		return { status: 'indexed', indexed, leftOut };
	}

	let outcome: IndexingOutcome;
	try {
		outcome = await untilAborted(stop, work());
	} catch {
		outcome = { status: signal.aborted ? 'cancelled' : stop.aborted ? 'timed-out' : 'failed' };
	} finally {
		clearTimeout(timer);
	}
	if (outcome.status !== 'indexed') indexer.close();
	return outcome;
}
