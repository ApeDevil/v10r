SELECT 'constraints_not_validated', count(*)::text FROM pg_constraint WHERE conname IN ('turn_outcome_known', 'model_call_outcome_known') AND NOT convalidated
UNION ALL SELECT 'registry_digest_missing', (1 - count(*))::text FROM information_schema.columns WHERE table_schema = 'mcp' AND table_name = 'call_log' AND column_name = 'registry_digest';
