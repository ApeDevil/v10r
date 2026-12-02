SELECT 'invalid_indexes', count(*)::text FROM pg_index i JOIN pg_class c ON c.oid = i.indexrelid WHERE NOT i.indisvalid
UNION ALL SELECT 'keys_missing', (9 - count(*))::text FROM pg_constraint WHERE contype = 'u' AND conname IN ('conversation_id_owner_key',
	'message_id_conversation_key', 'document_id_owner_key', 'collection_id_owner_key', 'desk_folder_id_owner_key', 'desk_workspace_id_owner_key',
	'blog_post_folder_id_owner_key', 'blog_asset_folder_id_owner_key', 'blog_revision_post_locale_key');
