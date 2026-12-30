import { createWorkerIndexer, type DocumentIndexer } from '#lib/workspace/document-indexer.ts';
import type { DocumentId, ProjectId } from '#lib/workspace/identity.ts';
import { indexProject, MAX_INDEX_WORDS } from '#lib/workspace/index-project.ts';
import type { WorkspaceStorage } from '#lib/workspace/storage.ts';

/** Keeps the words of one project in memory while it is open, and reads a document again only when its file was written. */
export class DocumentSearch {
	readonly project: ProjectId;
	readonly #storage: WorkspaceStorage;
	readonly #createIndexer: () => DocumentIndexer;
	readonly #closed = new AbortController();
	#indexer: DocumentIndexer | null = null;
	#marks = new Map<DocumentId, string>();
	#updating: Promise<boolean> | null = null;
	#isCurrent = false;

	constructor(
		storage: WorkspaceStorage,
		project: ProjectId,
		createIndexer = () => createWorkerIndexer(MAX_INDEX_WORDS),
	) {
		this.project = project;
		this.#storage = storage;
		this.#createIndexer = createIndexer;
	}

	/** Something in the folder may have changed, so the next search compares first. */
	expectChanges() {
		this.#isCurrent = false;
	}

	/** Null when it did not finish. */
	async find(words: string): Promise<DocumentId[] | null> {
		while (this.#updating || !this.#isCurrent) {
			this.#updating ??= this.#update().finally(() => {
				this.#updating = null;
			});
			if (!(await this.#updating)) return null;
		}
		return this.#indexer?.search(words).catch(() => null) ?? null;
	}

	async #update(): Promise<boolean> {
		this.#isCurrent = true;
		const found = await this.#storage.documentMarks(this.project).catch(() => null);
		if (found?.status !== 'done' || this.#closed.signal.aborted) return this.#startOver();
		const marks = new Map(found.value.map(({ id, mark }) => [id, mark]));
		const only = new Set([...marks].flatMap(([id, mark]) => (this.#marks.get(id) === mark ? [] : [id])));
		this.#indexer ??= this.#createIndexer();
		const indexer = this.#indexer;
		try {
			for (const id of this.#marks.keys()) if (!marks.has(id)) await indexer.remove(id);
		} catch {
			return this.#startOver();
		}
		if (only.size > 0) {
			const { signal } = this.#closed;
			const outcome = await indexProject({ storage: this.#storage, project: this.project, indexer, only, signal });
			if (outcome.status !== 'indexed') return this.#startOver();
		}
		this.#marks = marks;
		return true;
	}

	#startOver(): false {
		this.#indexer?.close();
		this.#indexer = null;
		this.#marks = new Map();
		this.#isCurrent = false;
		return false;
	}

	close() {
		this.#closed.abort();
		this.#startOver();
	}
}
