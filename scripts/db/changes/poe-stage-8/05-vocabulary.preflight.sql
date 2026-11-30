-- Read-only preflight for M5. Distinct values only (closed vocabularies, no content).
SELECT 'turn_outcomes' AS check, coalesce(string_agg(outcome || '=' || n, ',' ORDER BY outcome), '') AS value
	FROM (SELECT outcome, count(*) AS n FROM ai.turn GROUP BY outcome) s
UNION ALL SELECT 'model_call_outcomes', coalesce(string_agg(outcome || '=' || n, ',' ORDER BY outcome), '')
	FROM (SELECT outcome, count(*) AS n FROM ai.model_call GROUP BY outcome) s
UNION ALL SELECT 'violation_turn_outcome_unknown', count(*)::text FROM ai.turn WHERE outcome NOT IN ('ok', 'error', 'cancelled', 'awaiting_decision')
UNION ALL SELECT 'violation_model_call_outcome_unknown', count(*)::text FROM ai.model_call WHERE outcome NOT IN ('ok', 'error', 'cancelled')
UNION ALL SELECT 'violation_image_metadata_deleted', count(*)::text FROM image.metadata WHERE deleted_at IS NOT NULL
UNION ALL SELECT 'call_log_rows', count(*)::text FROM mcp.call_log;
