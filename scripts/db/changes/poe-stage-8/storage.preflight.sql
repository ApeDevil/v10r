-- Storage headroom for the table rewrites (M6 type swaps; M4/M5 rewrite nothing). Sizes only.
-- An ALTER COLUMN TYPE writes a full new copy of the table and its indexes before the old one is
-- dropped: free storage must exceed the largest rewrite. Neon's cap is a plan limit, read from the
-- console, not from SQL: compare it with `database_bytes` + the largest `rewrite_bytes`.
SELECT 'database_bytes' AS check, pg_database_size(current_database())::text AS value
UNION ALL SELECT 'rewrite_bytes_notification_deliveries', pg_total_relation_size('notifications.notification_deliveries')::text
UNION ALL SELECT 'rewrite_bytes_mcp_call_log', pg_total_relation_size('mcp.call_log')::text
UNION ALL SELECT 'rewrite_bytes_agent_proposal', pg_total_relation_size('ai.agent_proposal')::text
UNION ALL SELECT 'kept_not_rewritten_retrieval_chunk', pg_total_relation_size('retrieval.chunk')::text
UNION ALL SELECT 'validate_scan_bytes_retrieval_chunk_m4', pg_relation_size('retrieval.chunk')::text;
