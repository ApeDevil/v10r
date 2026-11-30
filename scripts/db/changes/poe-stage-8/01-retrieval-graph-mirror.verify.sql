-- After M1: every existing row is legacy (null), generation 0, no lease; constraints validated.
SELECT 'rows_not_legacy' AS check, count(*)::text AS value FROM retrieval.document
  WHERE graph_mirror IS NOT NULL OR graph_generation <> 0 OR graph_write_lease_until IS NOT NULL
UNION ALL SELECT 'constraints_not_validated', count(*)::text FROM pg_constraint
  WHERE conname IN ('document_graph_mirror_lifecycle', 'document_graph_write_lease') AND NOT convalidated;
