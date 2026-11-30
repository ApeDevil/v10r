SELECT 'constraints_not_validated', count(*)::text FROM pg_constraint
	WHERE conname IN ('agent_proposal_approval_coherent', 'agent_proposal_execution_coherent', 'agent_proposal_failure_coherent',
		'agent_proposal_rejection_coherent', 'agent_proposal_revert_coherent', 'agent_external_operation_claim_coherent',
		'agent_external_operation_settlement_coherent') AND NOT convalidated
UNION ALL SELECT 'consent_scopes_missing', (1 - count(*))::text FROM information_schema.columns WHERE table_schema = 'ai' AND table_name = 'agent_proposal' AND column_name = 'consent_scopes'
UNION ALL SELECT 'job_claims', count(*)::text FROM jobs.job_claim;
