-- Read-only preflight for M8. Aggregate counts only (no content, no identifiers).
SELECT 'docs_documents' AS check, count(*)::text AS value FROM retrieval.document WHERE source = 'docs'
UNION ALL SELECT 'docs_documents_live', count(*)::text FROM retrieval.document WHERE source = 'docs' AND deleted_at IS NULL
UNION ALL SELECT 'docs_keyed_as_doc', count(*)::text FROM retrieval.document WHERE source = 'docs' AND source_uri LIKE '/docs/%'
UNION ALL SELECT 'docs_keyed_as_page', count(*)::text FROM retrieval.document WHERE source = 'docs' AND source_uri LIKE '/workflows/%'
UNION ALL SELECT 'docs_generated_pattern_pages', count(*)::text FROM retrieval.document WHERE source = 'docs' AND deleted_at IS NULL AND source_uri LIKE '/docs/pattern-library/%'
UNION ALL SELECT 'violation_docs_without_derivable_key', count(*)::text FROM retrieval.document
	WHERE source = 'docs' AND (source_uri IS NULL OR (source_uri NOT LIKE '/docs/%' AND source_uri NOT LIKE '/workflows/%'))
UNION ALL SELECT 'corpus_maps', count(*)::text FROM retrieval.corpus_map;
