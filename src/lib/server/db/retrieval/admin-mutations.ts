import { and, eq, isNull } from 'drizzle-orm';
import { db } from '../index';
import { document } from '../schema/retrieval';

/** Reset a document's error state so it can be retried (admin — no userId scope). */
export async function adminResetDocument(documentId: string) {
	const [doc] = await db
		.update(document)
		.set({
			status: 'pending',
			errorMessage: null,
			totalChunks: 0,
			totalTokens: 0,
			updatedAt: new Date(),
		})
		.where(and(eq(document.id, documentId), isNull(document.deletedAt)))
		.returning({ id: document.id, title: document.title, status: document.status });

	return doc ?? null;
}
