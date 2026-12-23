/**
 * Alias-free with the database passed in, like `db/ai/provider-connections.ts`: the bare-Bun
 * `scripts/db/ingest-docs.ts` reaches it by relative path.
 */
import { and, desc, eq, inArray, isNull, sql } from 'drizzle-orm';
import { chunk, document } from '../schema/retrieval';
import type { Database } from '../types';

export interface DocsCorpusCopy {
	id: string;
	sourceUri: string | null;
	derivationKey: string | null;
}

export type DocsCorpusDocument = Pick<
	typeof document.$inferInsert,
	'id' | 'userId' | 'title' | 'sourceUri' | 'resourceKey' | 'locale' | 'totalTokens' | 'contentHash' | 'derivationKey'
>;

export type DocsCorpusChunk = Omit<typeof chunk.$inferInsert, 'documentId' | 'userId' | 'createdAt'>;

type Transaction = Parameters<Parameters<Database['transaction']>[0]>[0];

const CHUNKS_PER_INSERT = 50;

/** Every live copy, newest first: a run cut short may have left two for one page. */
export function listDocsCorpusCopies(database: Database): Promise<DocsCorpusCopy[]> {
	return database
		.select({ id: document.id, sourceUri: document.sourceUri, derivationKey: document.derivationKey })
		.from(document)
		.where(and(eq(document.source, 'docs'), isNull(document.deletedAt)))
		.orderBy(desc(document.createdAt), desc(document.id));
}

/**
 * The document with its derivation key, its chunks and the retirement of the copies it replaces
 * commit together: a key is only ever read beside the whole derivation it names.
 */
export async function publishDocsDocument(
	database: Database,
	fresh: DocsCorpusDocument,
	chunks: DocsCorpusChunk[],
	replacedIds: string[],
): Promise<void> {
	await database.transaction(async (tx) => {
		await tx.insert(document).values({
			...fresh,
			source: 'docs',
			status: 'ready',
			totalChunks: chunks.length,
			derivationOutcome: 'complete',
			graphMirror: 'skipped',
		});
		for (let i = 0; i < chunks.length; i += CHUNKS_PER_INSERT) {
			const rows = chunks.slice(i, i + CHUNKS_PER_INSERT);
			await tx
				.insert(chunk)
				.values(rows.map((row) => ({ ...row, documentId: fresh.id, userId: fresh.userId })))
				.onConflictDoNothing();
		}
		await retireIn(tx, replacedIds);
	});
}

export async function retireDocsDocuments(database: Database, ids: string[]): Promise<void> {
	await database.transaction((tx) => retireIn(tx, ids));
}

async function retireIn(tx: Transaction, ids: string[]): Promise<void> {
	if (ids.length === 0) return;
	await tx.update(document).set({ deletedAt: sql`now()`, updatedAt: sql`now()` }).where(inArray(document.id, ids));
	await tx.delete(chunk).where(inArray(chunk.documentId, ids));
}
