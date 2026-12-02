SELECT 'constraints_not_validated', count(*)::text FROM pg_constraint WHERE conname IN ('document_docs_resource_key', 'document_derivation_outcome_ready') AND NOT convalidated
UNION ALL SELECT 'docs_without_key', count(*)::text FROM retrieval.document WHERE source = 'docs' AND resource_key IS NULL
UNION ALL SELECT 'key_not_from_source', count(*)::text FROM retrieval.document
	WHERE source = 'docs' AND resource_key <> (CASE WHEN source_uri LIKE '/docs/%' THEN 'doc:' ELSE 'page:' END || source_uri)
UNION ALL SELECT 'keys_outside_docs', count(*)::text FROM retrieval.document WHERE source <> 'docs' AND (resource_key IS NOT NULL OR locale IS NOT NULL)
UNION ALL SELECT 'outcomes_fabricated', count(*)::text FROM retrieval.document WHERE derivation_outcome IS NOT NULL
UNION ALL SELECT 'map_keys_fabricated', count(*)::text FROM retrieval.corpus_map WHERE derivation_key IS NOT NULL;
