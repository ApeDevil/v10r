-- Rehearsal seed: rows in the shapes PRODUCTION holds at origin/main's schema (before the POE
-- Stage 8 changes), so every change is rehearsed on a populated table, never an empty one.
-- Synthetic data only. Used by scripts/db/rehearse-changes.sh; never run against a real database.

-- Accounts: a system owner, an admin, ordinary users.
INSERT INTO auth."user" (id, name, email) VALUES
	('system-docs', 'System docs', 'system-docs@rehearsal.invalid'),
	('usr_admin', 'Admin', 'admin@rehearsal.invalid'),
	('usr_author', 'Author', 'author@rehearsal.invalid');
INSERT INTO auth."user" (id, name, email)
SELECT 'usr_' || g, 'User ' || g, 'user' || g || '@rehearsal.invalid' FROM generate_series(1, 200) g;

-- Retrieval documents across every source and state: live and retired (soft-deleted), ready,
-- processing and errored. 20,000 rows so the constraints and indexes are built on a real table.
INSERT INTO retrieval.document (id, user_id, title, source, source_uri, status, total_chunks, total_tokens, content_hash, deleted_at, created_at)
SELECT
	'doc_' || g,
	CASE WHEN g % 10 = 0 THEN 'system-docs' ELSE 'usr_' || (1 + g % 200) END,
	'Document ' || g,
	(ARRAY['upload', 'web', 'text', 'api', 'docs', 'desk'])[1 + g % 6]::retrieval.document_source,
	CASE WHEN g % 6 = 5 THEN 'desk_file_' || g WHEN g % 6 = 4 THEN '/docs/rehearsal/' || g ELSE NULL END,
	(ARRAY['ready', 'ready', 'ready', 'processing', 'error'])[1 + g % 5]::retrieval.document_status,
	3,
	300,
	'hash_' || g,
	CASE WHEN g % 7 = 0 THEN now() - (g % 60) * interval '1 day' ELSE NULL END,
	now() - (g % 365) * interval '1 day'
FROM generate_series(1, 20000) g;

INSERT INTO retrieval.chunk (id, document_id, user_id, level, position, content, token_count, content_hash)
SELECT 'chk_' || d.id || '_' || p, d.id, d.user_id, 'paragraph', p, 'synthetic text ' || p, 100, 'ch_' || d.id || '_' || p
FROM retrieval.document d, generate_series(0, 2) p
WHERE d.deleted_at IS NULL AND d.status = 'ready';
