/**
 * The corpus boundary inside a tenant, as a chunk predicate. `chunk` carries no `source`
 * column, so the scope is a semi-join on the LIMITed vector walk's own filter list: the
 * documents of that source, alive. Empty when no source was asked for — user queries keep
 * their exact shape (and plan), only the deskbot pays the subquery.
 *
 * The system docs corpus also refuses the generated pattern pages (R-3): an embedded copy
 * cannot follow the registry, so rows an older ingest left behind are never returned, even
 * before the next ingest retires them. Both representations are refused: a legacy row knows
 * only its page path (`source_uri`), a current one also its resource key.
 */
import { type SQL, sql } from 'drizzle-orm';
import { resourceKey } from '#lib/search/resource-key.ts';
import { PATTERN_PAGES_DOCS_PATH, SYSTEM_DOCS_USER_ID } from '../config';
import type { DocumentSource } from '../types';

export function sourceScope(userId: string, source: DocumentSource | undefined): SQL {
	const corpus = source
		? sql`AND c.document_id IN (
		SELECT d.id FROM retrieval.document d
		WHERE d.user_id = ${userId} AND d.source = ${source} AND d.deleted_at IS NULL
	)`
		: sql``;
	if (userId !== SYSTEM_DOCS_USER_ID) return corpus;
	return sql`${corpus} AND c.document_id NOT IN (
		SELECT d.id FROM retrieval.document d
		WHERE d.user_id = ${SYSTEM_DOCS_USER_ID}
			AND (d.source_uri LIKE ${`${PATTERN_PAGES_DOCS_PATH}%`} OR d.resource_key LIKE ${`${resourceKey('doc', PATTERN_PAGES_DOCS_PATH)}%`})
	)`;
}
