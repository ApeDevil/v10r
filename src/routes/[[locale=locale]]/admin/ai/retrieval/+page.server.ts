import { fail } from '@sveltejs/kit';
import { RETRIEVAL_PAGE_SIZE } from '#lib/server/admin/config.ts';
import { getAuditContext, recordAuditEvent } from '#lib/server/admin/index.ts';
import { adminResetDocument } from '#lib/server/db/retrieval/admin-mutations.ts';
import {
	getChunkCoverage,
	getCollectionsAdmin,
	getDocumentsAdmin,
	getDocumentsBySource,
	getErrorDocuments,
	getRetrievalOverviewStats,
} from '#lib/server/db/retrieval/admin-queries.ts';
import { describeFailure } from '#lib/server/errors/index.ts';
import { readCommandFields } from '#lib/server/http/command-form.ts';
import { safeDeferPromise } from '#lib/server/http/defer.ts';
import { requireAdmin } from '#lib/server/http/guards.ts';
import { readPage } from '#lib/server/http/pagination.ts';
import { SYSTEM_DOCS_USER_ID } from '#lib/server/retrieval/config.ts';
import { readRetrievalGraphStats } from '#lib/server/retrieval/graph-views.ts';
import { retireDocumentAsAdmin } from '#lib/server/retrieval/index.ts';
import { buildSearchIndex } from '#lib/server/search/index.ts';
import { withShownAddress } from '#lib/server/shown-address.ts';
import type { Actions, PageServerLoad } from './$types';

async function listDocuments(filters: Parameters<typeof getDocumentsAdmin>[0]) {
	const listed = await getDocumentsAdmin(filters);
	return { ...listed, entries: withShownAddress(listed.entries, 'userEmail') };
}

const listCollections = async () => withShownAddress(await getCollectionsAdmin(), 'userEmail');

export const load: PageServerLoad = async ({ url, locals }) => {
	const { user } = requireAdmin(locals);

	const status = url.searchParams.get('status') || 'all';
	const page = readPage(url);

	// Neo4j (Aura) is a separate connection — an Aura timeout must never 500 the
	// Postgres-backed page, so the graph stat degrades to null inside the parallel
	// wave (its rejection is caught locally and can't fail the other four reads).
	const [overview, errorDocs, bySource, coverage, graph] = await Promise.all([
		getRetrievalOverviewStats(),
		getErrorDocuments(),
		getDocumentsBySource(),
		getChunkCoverage(),
		readRetrievalGraphStats([user.id, SYSTEM_DOCS_USER_ID])
			.then((g) => ({ nodes: g.nodes, edges: g.edges }))
			.catch((err) => {
				console.error(`[admin:retrieval] graph stats unavailable ${describeFailure(err)}`);
				return null;
			}),
	]);

	return {
		title: 'Retrieval',
		overview,
		errorDocs: withShownAddress(errorDocs, 'userEmail'),
		bySource,
		// The catalog corpus is the in-process ⌘K index, not `retrieval.document` rows.
		catalogEntries: buildSearchIndex(locals.locale).length,
		coverage,
		graph,
		filters: { status, page },
		documents: safeDeferPromise(
			listDocuments({ status: status !== 'all' ? status : undefined, page, pageSize: RETRIEVAL_PAGE_SIZE }),
			{
				entries: [],
				total: 0,
				totalPages: 1,
			},
		),
		collections: safeDeferPromise(listCollections(), []),
	};
};

export const actions: Actions = {
	deleteDocument: async (event) => {
		requireAdmin(event.locals);
		const command = await readCommandFields(event.request, ['documentId']);
		if (!command.ok) return fail(400, { message: 'Document ID required' });
		const { documentId } = command.fields;

		const doc = await retireDocumentAsAdmin(documentId);
		if (!doc) return fail(404, { message: 'Document not found' });

		const ctx = getAuditContext(event.locals.user, event.getClientAddress());
		await recordAuditEvent({
			...ctx,
			action: 'retrieval.document.delete',
			targetType: 'document',
			targetId: documentId,
			detail: { title: doc.title },
		});

		return { success: true, message: `Deleted "${doc.title}".` };
	},

	resetDocument: async (event) => {
		requireAdmin(event.locals);
		const command = await readCommandFields(event.request, ['documentId']);
		if (!command.ok) return fail(400, { message: 'Document ID required' });
		const { documentId } = command.fields;

		const doc = await adminResetDocument(documentId);
		if (!doc) return fail(404, { message: 'Document not found' });

		const ctx = getAuditContext(event.locals.user, event.getClientAddress());
		await recordAuditEvent({
			...ctx,
			action: 'retrieval.document.reset',
			targetType: 'document',
			targetId: documentId,
			detail: { title: doc.title },
		});

		return { success: true, message: `Reset "${doc.title}" to pending.` };
	},
};
