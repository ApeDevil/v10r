-- Read-only preflight for M6 (P-15): rows per enum member. A removed member must count 0.
SELECT 'delivery_status' AS check, coalesce(string_agg(status::text || '=' || n, ',' ORDER BY status::text), '') AS value
	FROM (SELECT status, count(*) AS n FROM notifications.notification_deliveries GROUP BY status) s
UNION ALL SELECT 'mcp_call_outcome_tool_error', count(*)::text FROM mcp.call_log WHERE outcome::text = 'tool_error'
UNION ALL SELECT 'risk_tier', coalesce(string_agg(risk_tier::text || '=' || n, ',' ORDER BY risk_tier::text), '')
	FROM (SELECT risk_tier, count(*) AS n FROM ai.agent_proposal GROUP BY risk_tier) s
UNION ALL SELECT 'violation_removed_members_in_use', (
	(SELECT count(*) FROM notifications.notification_deliveries WHERE status::text IN ('skipped', 'retrying'))
	+ (SELECT count(*) FROM mcp.call_log WHERE outcome::text = 'tool_error')
	+ (SELECT count(*) FROM ai.agent_proposal WHERE risk_tier::text = 'low'))::text
UNION ALL SELECT 'kept_chunk_level_sentence_rows', count(*)::text FROM retrieval.chunk WHERE level::text = 'sentence'
UNION ALL SELECT 'kept_message_role_system_tool_rows', count(*)::text FROM ai.message WHERE role::text IN ('system', 'tool');
