-- Read-only preflight for M9. Status counts and violation counts only (no content).
SELECT 'proposal_statuses' AS check, coalesce(string_agg(status || '=' || n, ',' ORDER BY status), '') AS value
	FROM (SELECT status::text, count(*) AS n FROM ai.agent_proposal GROUP BY status) s
UNION ALL SELECT 'external_operation_statuses', coalesce(string_agg(status || '=' || n, ',' ORDER BY status), '')
	FROM (SELECT status::text, count(*) AS n FROM ai.agent_external_operation GROUP BY status) s
UNION ALL SELECT 'in_flight_proposals', count(*)::text FROM ai.agent_proposal WHERE status = 'executing' OR revert_status = 'reverting'
UNION ALL SELECT 'in_flight_external_operations', count(*)::text FROM ai.agent_external_operation WHERE status IN ('claimed', 'dispatched')
UNION ALL SELECT 'violation_approval', count(*)::text FROM ai.agent_proposal WHERE (approved_at IS NOT NULL) <> (status IN ('approved', 'executing', 'executed', 'failed'))
UNION ALL SELECT 'violation_execution', count(*)::text FROM ai.agent_proposal WHERE (executed_at IS NOT NULL) <> (status = 'executed')
UNION ALL SELECT 'violation_failure', count(*)::text FROM ai.agent_proposal WHERE (failure_message IS NOT NULL) <> (status = 'failed')
UNION ALL SELECT 'violation_rejection', count(*)::text FROM ai.agent_proposal WHERE rejected_reason IS NOT NULL AND status <> 'rejected'
UNION ALL SELECT 'violation_revert', count(*)::text FROM ai.agent_proposal
	WHERE NOT ((revert_status IS NULL OR status IN ('executed', 'failed')) AND (reverted_by IS NULL OR revert_status IS NOT NULL)
		AND ((reverted_at IS NOT NULL) = COALESCE(revert_status IN ('reverted', 'revert_failed'), false)))
UNION ALL SELECT 'violation_external_claim', count(*)::text FROM ai.agent_external_operation
	WHERE NOT (((claim_token IS NULL) = (claimed_at IS NULL)) AND (claimed_at IS NOT NULL OR status IN ('pending', 'refused'))
		AND (status <> 'pending' OR claimed_at IS NULL) AND (dispatched_at IS NULL OR claimed_at IS NOT NULL)
		AND (status <> 'dispatched' OR dispatched_at IS NOT NULL))
UNION ALL SELECT 'violation_external_settlement', count(*)::text FROM ai.agent_external_operation
	WHERE NOT (((settled_at IS NOT NULL) = (status IN ('succeeded', 'failed', 'unknown', 'refused')))
		AND ((delivery IS NOT NULL) = (status IN ('succeeded', 'failed', 'unknown', 'refused')))
		AND (status <> 'succeeded' OR (dispatched_at IS NOT NULL AND delivery = 'sent'))
		AND (status <> 'refused' OR delivery = 'not_sent'))
UNION ALL SELECT 'disclosures_with_grant_key', count(*)::text FROM ai.agent_external_operation WHERE disclosure ? 'grant';
