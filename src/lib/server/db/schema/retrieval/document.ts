/**
 * DOCUMENT — Source documents ingested into the retrieval pipeline.
 * Soft-deletable. A document is the ingestion unit that gets chunked.
 */

import { sql } from 'drizzle-orm';
import { check, index, integer, text, timestamp, unique } from 'drizzle-orm/pg-core';
import { user } from '../auth/_better-auth';
import { retrievalSchema } from './embedding-model';

// 'upload' / 'web' / 'text' / 'api' = a user's own content, the graph corpora (GRAPH_CORPORA).
// 'docs' = a project documentation file (docs/**/*.md) ingested into the retrieval corpus;
// sourceUri carries the canonical /docs path. Owned by SYSTEM_DOCS_USER_ID.
// 'desk' = a user's own desk file (markdown/spreadsheet) opted into AI context; sourceUri
// carries `desk_file_<id>`. Owned by the REAL user — the deskbot retrieval corpus.
export const documentSourceEnum = retrievalSchema.enum('document_source', [
	'upload',
	'web',
	'text',
	'api',
	'docs',
	'desk',
]);

export const documentStatusEnum = retrievalSchema.enum('document_status', ['pending', 'processing', 'ready', 'error']);

/**
 * The document's Neo4j representation, tracked apart from the ingest `status` because the two
 * stores never share a transaction (Postgres is the authority, Neo4j a derived mirror).
 * - `skipped`: never mirrored (a corpus with no graph consumer, e.g. `desk`, `docs`).
 * - `writing`: a graph corpus whose graph write has not finished (or not started). A writer
 *   holds `graph_write_lease_until` while it may still write.
 * - `written`: the graph write finished.
 * - `failed`: the graph write did not finish; it may have left data behind.
 * - `pending_removal`: the document is retired and its graph data is an open cleanup obligation.
 * - `removed`: cleanup ran and a read-back found nothing of this document left.
 * Null = recorded before this column existed (legacy): nothing is known, so it is treated as
 * possibly mirrored. New rows never write null.
 */
export const documentGraphMirrorEnum = retrievalSchema.enum('document_graph_mirror', [
	'skipped',
	'writing',
	'written',
	'failed',
	'pending_removal',
	'removed',
]);

export const document = retrievalSchema.table(
	'document',
	{
		id: text('id').primaryKey(),
		// Owner is mandatory so every document is tenant-scoped and CASCADE-erasable.
		// System-generated corpora (docs/catalog) are owned by SYSTEM_DOCS_USER_ID.
		userId: text('user_id')
			.notNull()
			.references(() => user.id, { onDelete: 'cascade' }),
		title: text('title').notNull(),
		source: documentSourceEnum('source').notNull(),
		sourceUri: text('source_uri'),
		mimeType: text('mime_type'),
		status: documentStatusEnum('status').notNull().default('pending'),
		totalChunks: integer('total_chunks').notNull().default(0),
		totalTokens: integer('total_tokens').notNull().default(0),
		errorMessage: text('error_message'),
		contentHash: text('content_hash').notNull(),
		// derivationKey(transform@version, inputs) of the chunks + embeddings below. The rows
		// are current while a recomputed key matches; a content hash alone misses a chunker or
		// embedding-model change. Null = derived before keys existed, i.e. stale.
		derivationKey: text('derivation_key'),
		graphMirror: documentGraphMirrorEnum('graph_mirror'),
		// The graph writer's lease: while it is in the future a writer may still write this
		// document's graph data, so no cleanup may close the obligation (retirement.ts).
		graphWriteLeaseUntil: timestamp('graph_write_lease_until', { withTimezone: true }),
		// Bumped by every graph-write claim and outcome. A cleanup closes an obligation only at
		// the generation it observed, so an earlier observation never settles a newer write.
		graphGeneration: integer('graph_generation').notNull().default(0),
		deletedAt: timestamp('deleted_at', { withTimezone: true }),
		createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
		updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
	},
	(table) => [
		index('document_user_idx').on(table.userId),
		// Target of chunk's composite owner FK: a chunk's owner is its document's owner.
		unique('document_id_owner_key').on(table.id, table.userId),
		index('document_status_idx').on(table.status),
		index('document_content_hash_idx').on(table.contentHash),
		index('document_active_idx').on(table.createdAt).where(sql`deleted_at IS NULL`),
		// The open cleanup obligations: small, and the retirement sweep reads nothing else.
		index('document_graph_pending_idx').on(table.id).where(sql`graph_mirror = 'pending_removal'`),
		// The mirror state follows the document lifecycle: a live document can be written or
		// waiting for a write, a retired one only skipped, awaiting cleanup or cleaned. Null is
		// the legacy unknown on either side.
		check(
			'document_graph_mirror_lifecycle',
			sql`${table.graphMirror} IS NULL OR (${table.deletedAt} IS NULL AND ${table.graphMirror} IN ('skipped', 'writing', 'written', 'failed')) OR (${table.deletedAt} IS NOT NULL AND ${table.graphMirror} IN ('skipped', 'pending_removal', 'removed'))`,
		),
		// A lease exists only while a write may be in flight: on a live document being written,
		// or on one retired during its write (the lease then holds the cleanup back).
		check(
			'document_graph_write_lease',
			sql`${table.graphWriteLeaseUntil} IS NULL OR ${table.graphMirror} IN ('writing', 'pending_removal')`,
		),
	],
);
