SELECT 'proposals_without_owner', count(*)::text FROM ai.agent_proposal p JOIN ai.conversation c ON c.id = p.conversation_id WHERE p.user_id IS DISTINCT FROM c.user_id
UNION ALL SELECT 'constraints_not_validated', count(*)::text FROM pg_constraint WHERE NOT convalidated AND connamespace::regnamespace::text IN ('ai', 'blog', 'desk', 'retrieval')
UNION ALL SELECT 'single_column_fks_left', count(*)::text FROM pg_constraint WHERE conname IN ('chunk_document_id_document_id_fk', 'file_folder_id_folder_id_fk',
	'turn_user_id_user_id_fk', 'post_folder_id_post_folder_id_fk', 'agent_proposal_message_id_message_id_fk');
