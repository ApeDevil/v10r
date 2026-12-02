-- Read-only preflight for M1. Counts only; no content.
SELECT 'already_applied' AS check, (to_regtype('retrieval.document_graph_mirror') IS NOT NULL)::text AS value
UNION ALL SELECT 'documents_total', count(*)::text FROM retrieval.document
UNION ALL SELECT 'documents_live', count(*) FILTER (WHERE deleted_at IS NULL)::text FROM retrieval.document
UNION ALL SELECT 'documents_retired', count(*) FILTER (WHERE deleted_at IS NOT NULL)::text FROM retrieval.document
UNION ALL SELECT 'documents_by_source', coalesce(string_agg(source::text || '=' || n, ',' ORDER BY source::text), '')
  FROM (SELECT source, count(*) AS n FROM retrieval.document GROUP BY source) s;
