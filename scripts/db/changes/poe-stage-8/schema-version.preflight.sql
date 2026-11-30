-- Which Stage 8 migrations a database already carries (catalog reads only). Run first: each
-- `NN-*.preflight.sql` inspects the schema its migration starts from, so only the preflights of
-- migrations not yet applied are meaningful.
SELECT 'm1_graph_mirror' AS check, (count(*) = 3)::text AS value FROM information_schema.columns
	WHERE table_schema = 'retrieval' AND table_name = 'document' AND column_name IN ('graph_mirror', 'graph_write_lease_until', 'graph_generation')
UNION ALL SELECT 'm1_partial', (count(*) BETWEEN 1 AND 2)::text FROM information_schema.columns
	WHERE table_schema = 'retrieval' AND table_name = 'document' AND column_name IN ('graph_mirror', 'graph_write_lease_until', 'graph_generation')
UNION ALL SELECT 'm2_actor_attribution', (count(*) = 1)::text FROM pg_type t JOIN pg_namespace n ON n.oid = t.typnamespace
	WHERE n.nspname = 'auth' AND t.typname = 'actor_attribution'
UNION ALL SELECT 'm3_ownership_keys', (count(*) = 9)::text FROM pg_constraint WHERE contype = 'u' AND conname IN (
	'conversation_id_owner_key', 'message_id_conversation_key', 'document_id_owner_key', 'collection_id_owner_key',
	'desk_folder_id_owner_key', 'desk_workspace_id_owner_key', 'blog_post_folder_id_owner_key',
	'blog_asset_folder_id_owner_key', 'blog_revision_post_locale_key')
UNION ALL SELECT 'm4_proposal_owner', (count(*) = 1)::text FROM information_schema.columns
	WHERE table_schema = 'ai' AND table_name = 'agent_proposal' AND column_name = 'user_id'
UNION ALL SELECT 'm5_registry_digest', (count(*) = 1)::text FROM information_schema.columns
	WHERE table_schema = 'mcp' AND table_name = 'call_log' AND column_name = 'registry_digest'
UNION ALL SELECT 'm6_enum_swapped', (count(*) = 0)::text FROM pg_enum e JOIN pg_type t ON t.oid = e.enumtypid
	WHERE t.typname = 'delivery_status' AND e.enumlabel IN ('skipped', 'retrying')
UNION ALL SELECT 'm7_triggers', (count(*) > 0)::text FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
	WHERE n.nspname = 'admin' AND p.proname = 'enforce_append_only'
UNION ALL SELECT 'm8_resource_key', (count(*) = 1)::text FROM information_schema.columns
	WHERE table_schema = 'retrieval' AND table_name = 'document' AND column_name = 'resource_key'
UNION ALL SELECT 'm9_consent_scopes', (count(*) = 1)::text FROM information_schema.columns
	WHERE table_schema = 'ai' AND table_name = 'agent_proposal' AND column_name = 'consent_scopes'
UNION ALL SELECT 'm10_uncertain_lease', (count(*) = 1)::text FROM pg_constraint
	WHERE conname = 'document_graph_write_lease' AND pg_get_constraintdef(oid) LIKE '%failed%';
