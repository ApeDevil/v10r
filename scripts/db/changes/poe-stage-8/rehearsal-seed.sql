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

-- ── Stage 8B shapes ─────────────────────────────────────────────────────────────────────────
-- Grants: granted by the admin, some revoked by the admin, one revoked with the revoker erased
-- (SET NULL left revoked_by NULL: M2 converts it to 'unknown').
INSERT INTO auth."grant" (id, user_id, kind, granted_by, revoked_at, revoked_by)
SELECT 'grt_' || g, 'usr_' || g, 'blog-author', 'usr_admin',
	CASE WHEN g % 4 = 0 THEN now() END,
	CASE WHEN g % 4 = 0 AND g <> 40 THEN 'usr_admin' END
FROM generate_series(1, 60) g;
-- Grant requests: pending, approved, denied, a resolved one whose resolver was erased, and an
-- expired one that the old code marked `denied` with no resolver (M2: stays denied, 'unknown').
INSERT INTO auth.grant_request (id, user_id, kind, status, resolved_at, resolved_by)
SELECT 'grq_' || g, 'usr_' || g, 'blog-author',
	(ARRAY['pending', 'approved', 'denied', 'denied'])[1 + g % 4]::auth.grant_request_status,
	CASE WHEN g % 4 <> 0 THEN now() END,
	CASE WHEN g % 4 IN (1, 2) THEN 'usr_admin' END
FROM generate_series(1, 40) g;

-- Blog: folders (one nested), posts in and out of folders, revisions with and without author
-- (legacy NULL author: M2 converts to 'unknown'), published revisions, assets in folders.
INSERT INTO blog.post_folder (id, user_id, name, parent_id) VALUES
	('pf_root', 'usr_author', 'Root', NULL), ('pf_child', 'usr_author', 'Child', 'pf_root');
INSERT INTO blog.asset_folder (id, user_id, name, parent_id) VALUES ('af_root', 'usr_author', 'Images', NULL);
INSERT INTO blog.post (id, slug, author_id, folder_id)
SELECT 'post_' || g, 'post-' || g, CASE WHEN g % 3 = 0 THEN 'usr_admin' ELSE 'usr_author' END,
	CASE WHEN g % 3 = 1 THEN 'pf_child' END
FROM generate_series(1, 30) g;
INSERT INTO blog.revision (id, post_id, revision_number, title, markdown, locale, content_hash, author_id)
SELECT 'rev_' || g || '_' || r, 'post_' || g, r, 'Title', 'Body', 'en', 'h' || g || r,
	CASE WHEN r = 1 THEN NULL WHEN g % 3 = 0 THEN 'usr_admin' ELSE 'usr_author' END
FROM generate_series(1, 30) g, generate_series(1, 2) r;
INSERT INTO blog.published_revision (post_id, locale, revision_id)
SELECT 'post_' || g, 'en', 'rev_' || g || '_2' FROM generate_series(1, 30, 2) g;
INSERT INTO blog.asset (id, uploader_id, file_name, mime_type, file_size, storage_key, folder_id)
SELECT 'ast_' || g, CASE WHEN g = 5 THEN NULL ELSE 'usr_author' END, 'a.png', 'image/png', 10, 'k' || g,
	CASE WHEN g % 2 = 0 THEN 'af_root' END
FROM generate_series(1, 10) g;

-- Desk: folders, files in them, workspaces with an active one.
INSERT INTO desk.folder (id, user_id, name) SELECT 'dfo_' || g, 'usr_' || g, 'F' FROM generate_series(1, 20) g;
INSERT INTO desk.file (id, user_id, type, name, folder_id)
SELECT 'dfi_' || g, 'usr_' || (1 + g % 20), 'markdown', 'N', CASE WHEN g % 2 = 0 THEN 'dfo_' || (1 + g % 20) END
FROM generate_series(1, 80) g;
INSERT INTO desk.workspace (id, user_id, name, layout, sort_order)
SELECT 'dws_' || g, 'usr_' || g, 'W', '{}'::jsonb, 0 FROM generate_series(1, 20) g;
INSERT INTO desk.workspace_active (user_id, workspace_id) SELECT 'usr_' || g, 'dws_' || g FROM generate_series(1, 20) g;

-- Retrieval collections with their corpus maps.
INSERT INTO retrieval.collection (id, user_id, name) SELECT 'col_' || g, 'usr_' || g, 'C' FROM generate_series(1, 20) g;
INSERT INTO retrieval.corpus_map (id, user_id, collection_id, title, body)
SELECT 'cmap_' || g, 'usr_' || g, 'col_' || g, 'Map', 'Body' FROM generate_series(1, 20) g;

-- AI: conversations, messages, turns, model calls (every outcome), proposals (both tiers in use,
-- approved by their owner), external operations.
INSERT INTO ai.conversation (id, user_id) SELECT 'cnv_' || g, 'usr_' || g FROM generate_series(1, 50) g;
INSERT INTO ai.message (id, conversation_id, role, content)
SELECT 'msg_' || g || '_' || m, 'cnv_' || g, (ARRAY['user', 'assistant'])[m]::ai.message_role, 'hi'
FROM generate_series(1, 50) g, generate_series(1, 2) m;
INSERT INTO ai.turn (message_id, conversation_id, user_id, surface, request_id, profile_version, outcome,
	timings, awareness, activations, grounding, attempts, citations)
SELECT 'msg_' || g || '_2', 'cnv_' || g, 'usr_' || g, 'chatbot', 'req_' || g, 'v1',
	(ARRAY['ok', 'error', 'cancelled', 'awaiting_decision'])[1 + g % 4],
	'{}', '{}', '[]', '{}', '[]', '[]'
FROM generate_series(1, 50) g;
INSERT INTO ai.model_call (id, conversation_id, message_id, step_index, outcome)
SELECT 'mc_' || g, 'cnv_' || g, 'msg_' || g || '_2', 0, (ARRAY['ok', 'error', 'cancelled'])[1 + g % 3]
FROM generate_series(1, 50) g;
-- Proposals as the transitions write them: an executed one carries its approval and execution time.
INSERT INTO ai.agent_proposal (id, conversation_id, message_id, status, risk_tier, payload, approved_by, approved_at, executed_at, expires_at)
SELECT 'prp_' || g, 'cnv_' || g, 'msg_' || g || '_2',
	(ARRAY['pending', 'executed'])[1 + g % 2]::ai.agent_proposal_status,
	(ARRAY['medium', 'high'])[1 + g % 2]::ai.agent_proposal_risk_tier, '{}',
	CASE WHEN g % 2 = 1 THEN 'usr_' || g END,
	CASE WHEN g % 2 = 1 THEN now() - interval '1 hour' END,
	CASE WHEN g % 2 = 1 THEN now() - interval '59 minutes' END,
	now() + interval '1 day'
FROM generate_series(1, 20) g;
-- External operations: a pending one, and a sent one settled under the old disclosure key `grant`.
INSERT INTO ai.agent_external_operation (proposal_id, user_id, protocol, peer_id, operation, tool_name, endpoint, contract_digest,
	policy_digest, arguments_digest, arguments, disclosure, status, delivery, claim_token, claimed_at, dispatched_at, settled_at, expires_at)
SELECT 'prp_' || g, 'usr_' || g, 'mcp', 'peer', 'op', 'peer__op', 'https://peer.invalid/mcp', 'c', 'p', 'a', '{}',
	'{"grant": "once"}',
	(ARRAY['pending', 'succeeded'])[1 + g % 2]::ai.agent_external_operation_status,
	CASE WHEN g % 2 = 1 THEN 'sent'::ai.agent_external_delivery END,
	CASE WHEN g % 2 = 1 THEN 'tok_' || g END,
	CASE WHEN g % 2 = 1 THEN now() - interval '59 minutes' END,
	CASE WHEN g % 2 = 1 THEN now() - interval '59 minutes' END,
	CASE WHEN g % 2 = 1 THEN now() - interval '58 minutes' END,
	now() + interval '1 day'
FROM generate_series(1, 4) g;

-- Notifications and deliveries in every produced status.
INSERT INTO notifications.notifications (id, user_id, type, message_key)
SELECT 'ntf_' || g, 'usr_' || g, 'system', 'notifications_system' FROM generate_series(1, 40) g;
INSERT INTO notifications.notification_deliveries (id, notification_id, channel, status)
SELECT 'dlv_' || g, 'ntf_' || g, 'email', (ARRAY['pending', 'processing', 'sent', 'failed', 'dead'])[1 + g % 5]::notifications.delivery_status
FROM generate_series(1, 40) g;

-- MCP call log: tool and gate rows under the old column name.
INSERT INTO mcp.call_log (surface, traffic, stage, outcome, method, tool_name, client_family, registry_version, total_ms, gate_ms)
SELECT 'public', 'external', 'tool', (ARRAY['ok', 'empty', 'not_found'])[1 + g % 3]::mcp.mcp_call_outcome, 'tools/call', 'search_patterns',
	'claude', 'digest_' || (g % 3), 5, 1
FROM generate_series(1, 300) g;
INSERT INTO mcp.call_log (surface, traffic, stage, outcome, client_family, registry_version, total_ms, gate_ms)
SELECT 'public', 'external', 'gate', 'rate_limited', 'unknown', 'digest_0', 1, 1 FROM generate_series(1, 20) g;

-- Showcase image metadata, deleted_at never written.
INSERT INTO image.asset (id, user_id, storage_key, mime_type, file_size) SELECT 'img_' || g, 'usr_1', 'i' || g, 'image/png', 1 FROM generate_series(1, 10) g;
INSERT INTO image.metadata (id, image_id, title, alt_text, category, field_provenance)
SELECT 'imd_' || g, 'img_' || g, 'T', 'A', (enum_range(NULL::image.image_category))[1], '{}' FROM generate_series(1, 10) g;

-- ── Stage 8C shapes ─────────────────────────────────────────────────────────────────────────
-- A docs document indexing a workflow page (keyed `page:`); the corpus maps above predate keys.
INSERT INTO retrieval.document (id, user_id, title, source, source_uri, status, total_chunks, total_tokens, content_hash)
VALUES ('doc_workflow', 'system-docs', 'PIM Excel', 'docs', '/workflows/pim-excel', 'ready', 1, 100, 'hash_workflow');
