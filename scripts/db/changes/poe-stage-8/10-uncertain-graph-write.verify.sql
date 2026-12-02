-- M10 verification: the widened lease CHECK is present and validated.
SELECT 'lease_check_not_validated', count(*)::text FROM pg_constraint
	WHERE conname = 'document_graph_write_lease' AND NOT convalidated
UNION ALL SELECT 'lease_check_not_widened', (1 - count(*))::text FROM pg_constraint
	WHERE conname = 'document_graph_write_lease' AND pg_get_constraintdef(oid) LIKE '%failed%';
