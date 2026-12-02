SELECT 'retired_types_left', count(*)::text FROM pg_type WHERE typname IN ('delivery_status_retired', 'mcp_call_outcome_retired', 'agent_proposal_risk_tier_retired')
UNION ALL SELECT 'removed_labels_left', count(*)::text FROM pg_enum e JOIN pg_type t ON t.oid = e.enumtypid
	WHERE (t.typname = 'delivery_status' AND e.enumlabel IN ('skipped', 'retrying')) OR (t.typname = 'mcp_call_outcome' AND e.enumlabel = 'tool_error')
		OR (t.typname = 'agent_proposal_risk_tier' AND e.enumlabel = 'low');
