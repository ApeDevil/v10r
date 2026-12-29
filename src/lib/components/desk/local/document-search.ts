import { createWorkerIndexer } from '#lib/workspace/document-indexer.ts';
import type { DocumentId, ProjectId } from '#lib/workspace/identity.ts';
import { indexProject, MAX_INDEX_WORDS } from '#lib/workspace/index-project.ts';
import type { ProjectContents, WorkspaceStorage } from '#lib/workspace/storage.ts';

/** Finds the documents whose text or path holds the beginnings of all these words. Null when it did not finish. */
export async function findDocuments(
	storage: WorkspaceStorage,
	{ id, documents }: ProjectContents,
	words: string,
	signal: AbortSignal,
): Promise<DocumentId[] | null> {
	const indexer = createWorkerIndexer(MAX_INDEX_WORDS);
	const project: ProjectId = id;
	try {
		const outcome = await indexProject({ storage, project, indexer, signal });
		if (outcome.status !== 'indexed') return null;
		const found = new Set(await indexer.search(words));
		const typed = words.trim().toLowerCase();
		return documents.flatMap((entry) =>
			found.has(entry.id) || entry.path.toLowerCase().includes(typed) ? [entry.id] : [],
		);
	} catch {
		return null;
	} finally {
		indexer.close();
	}
}
