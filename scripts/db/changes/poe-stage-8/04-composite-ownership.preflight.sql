-- Read-only preflight for M4. Every `violation_*` counts rows whose stored owner or parent
-- disagrees with the referenced row today; any non-zero value stops M4 at VALIDATE. Such a row is
-- an owner anomaly to investigate and decide on, never something the migration rewrites.
SELECT 'violation_desk_file_foreign_folder' AS check, count(*)::text AS value FROM desk.file f JOIN desk.folder d ON d.id = f.folder_id WHERE d.user_id <> f.user_id
UNION ALL SELECT 'violation_desk_folder_foreign_parent', count(*)::text FROM desk.folder f JOIN desk.folder p ON p.id = f.parent_id WHERE p.user_id <> f.user_id
UNION ALL SELECT 'violation_post_folder_foreign_parent', count(*)::text FROM blog.post_folder f JOIN blog.post_folder p ON p.id = f.parent_id WHERE p.user_id <> f.user_id
UNION ALL SELECT 'violation_asset_folder_foreign_parent', count(*)::text FROM blog.asset_folder f JOIN blog.asset_folder p ON p.id = f.parent_id WHERE p.user_id <> f.user_id
UNION ALL SELECT 'violation_post_foreign_folder', count(*)::text FROM blog.post x JOIN blog.post_folder f ON f.id = x.folder_id WHERE f.user_id IS DISTINCT FROM x.author_id
UNION ALL SELECT 'violation_asset_foreign_folder', count(*)::text FROM blog.asset x JOIN blog.asset_folder f ON f.id = x.folder_id WHERE f.user_id IS DISTINCT FROM x.uploader_id
UNION ALL SELECT 'violation_asset_folder_without_uploader', count(*)::text FROM blog.asset WHERE folder_id IS NOT NULL AND uploader_id IS NULL
UNION ALL SELECT 'violation_active_foreign_workspace', count(*)::text FROM desk.workspace_active a JOIN desk.workspace w ON w.id = a.workspace_id WHERE w.user_id <> a.user_id
UNION ALL SELECT 'violation_published_foreign_revision', count(*)::text FROM blog.published_revision p JOIN blog.revision r ON r.id = p.revision_id WHERE r.post_id <> p.post_id OR r.locale <> p.locale
UNION ALL SELECT 'violation_chunk_foreign_owner', count(*)::text FROM retrieval.chunk c JOIN retrieval.document d ON d.id = c.document_id WHERE d.user_id <> c.user_id
UNION ALL SELECT 'violation_corpus_map_foreign_owner', count(*)::text FROM retrieval.corpus_map m JOIN retrieval.collection c ON c.id = m.collection_id WHERE c.user_id <> m.user_id
UNION ALL SELECT 'violation_proposal_foreign_message', count(*)::text FROM ai.agent_proposal p JOIN ai.message m ON m.id = p.message_id WHERE m.conversation_id <> p.conversation_id
UNION ALL SELECT 'violation_proposal_approver_not_owner', count(*)::text FROM ai.agent_proposal p JOIN ai.conversation c ON c.id = p.conversation_id
	WHERE (p.approved_by IS NOT NULL AND p.approved_by <> c.user_id) OR (p.reverted_by IS NOT NULL AND p.reverted_by <> c.user_id)
UNION ALL SELECT 'violation_turn_foreign_message', count(*)::text FROM ai.turn t JOIN ai.message m ON m.id = t.message_id WHERE m.conversation_id <> t.conversation_id
UNION ALL SELECT 'violation_turn_foreign_owner', count(*)::text FROM ai.turn t JOIN ai.conversation c ON c.id = t.conversation_id WHERE c.user_id <> t.user_id
UNION ALL SELECT 'violation_model_call_foreign_message', count(*)::text FROM ai.model_call x JOIN ai.message m ON m.id = x.message_id WHERE m.conversation_id <> x.conversation_id
UNION ALL SELECT 'violation_external_operation_foreign_owner', count(*)::text FROM ai.agent_external_operation o JOIN ai.agent_proposal p ON p.id = o.proposal_id
	JOIN ai.conversation c ON c.id = p.conversation_id WHERE c.user_id <> o.user_id
UNION ALL SELECT 'proposals_total', count(*)::text FROM ai.agent_proposal
UNION ALL SELECT 'chunks_total', count(*)::text FROM retrieval.chunk;
