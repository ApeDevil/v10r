-- schema-facts.sql — the production schema as a sorted set of facts (the dump of
-- scripts/db/rehearse-changes.sh, one line per fact, newlines escaped, C order). Read-only.
SELECT replace(line, E'\n', '\n') FROM (
	SELECT 'column ' || table_schema || '.' || table_name || '.' || column_name || ' ' || data_type || ' ' ||
		coalesce(udt_schema || '.' || udt_name, '') || ' null=' || is_nullable || ' default=' || coalesce(column_default, '') ||
		' generated=' || coalesce(generation_expression, '')
	FROM information_schema.columns WHERE table_schema NOT IN ('pg_catalog', 'information_schema')
	UNION ALL
	SELECT 'constraint ' || n.nspname || '.' || t.relname || '.' || c.conname || ' ' || pg_get_constraintdef(c.oid)
	FROM pg_constraint c JOIN pg_class t ON t.oid = c.conrelid JOIN pg_namespace n ON n.oid = t.relnamespace
	WHERE n.nspname NOT IN ('pg_catalog', 'information_schema')
	UNION ALL
	SELECT 'index ' || schemaname || '.' || indexname || ' ' || indexdef FROM pg_indexes
	WHERE schemaname NOT IN ('pg_catalog', 'information_schema')
	UNION ALL
	SELECT 'enum ' || n.nspname || '.' || t.typname || ' ' || string_agg(e.enumlabel, ',' ORDER BY e.enumsortorder)
	FROM pg_type t JOIN pg_enum e ON e.enumtypid = t.oid JOIN pg_namespace n ON n.oid = t.typnamespace
	GROUP BY n.nspname, t.typname
	UNION ALL
	SELECT 'trigger ' || event_object_schema || '.' || event_object_table || '.' || trigger_name || ' ' || action_timing || ' ' ||
		event_manipulation || ' ' || action_statement
	FROM information_schema.triggers
	UNION ALL
	SELECT 'function ' || n.nspname || '.' || p.proname || ' ' || md5(pg_get_functiondef(p.oid))
	FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
	WHERE n.nspname NOT IN ('pg_catalog', 'information_schema', 'public')
) AS f(line) ORDER BY line COLLATE "C";
