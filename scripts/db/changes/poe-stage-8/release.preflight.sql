-- Release preflight: what the fence, the role switch and the pattern-identity checks need to know
-- (runbook phase 2). Catalog facts and aggregates only; run read-only by production-preflight.sh.
-- `:'retired_ids'` is a Postgres array literal of the pattern ids the reconciliation manifest
-- retired or renamed (public registry identifiers), supplied by the script.
SELECT 'fence_database_setting' AS check, coalesce((
	SELECT split_part(s, '=', 2) FROM pg_db_role_setting r CROSS JOIN LATERAL unnest(r.setconfig) AS s
	WHERE r.setdatabase = (SELECT oid FROM pg_database WHERE datname = current_database())
		AND r.setrole = 0 AND s LIKE 'default_transaction_read_only=%'), 'absent') AS value
UNION ALL SELECT 'fence_role_overrides', count(*)::text
	FROM pg_db_role_setting r CROSS JOIN LATERAL unnest(r.setconfig) AS s
	WHERE r.setrole <> 0 AND r.setdatabase IN (0, (SELECT oid FROM pg_database WHERE datname = current_database()))
		AND s LIKE 'default_transaction_read_only=%'
UNION ALL SELECT 'database_owner', (SELECT pg_get_userbyid(datdba) FROM pg_database WHERE datname = current_database())
UNION ALL SELECT 'owner_can_see_sessions', (SELECT rolsuper OR pg_has_role(oid, 'pg_read_all_stats', 'USAGE') FROM pg_roles
	WHERE oid = (SELECT datdba FROM pg_database WHERE datname = current_database()))::text
UNION ALL SELECT 'owner_can_end_sessions', (SELECT rolsuper OR pg_has_role(oid, 'pg_signal_backend', 'USAGE') FROM pg_roles
	WHERE oid = (SELECT datdba FROM pg_database WHERE datname = current_database()))::text
UNION ALL SELECT 'superuser_sessions_in_database', count(*)::text FROM pg_stat_activity a JOIN pg_roles r ON r.oid = a.usesysid
	WHERE a.datname = current_database() AND r.rolsuper AND a.pid <> pg_backend_pid()
UNION ALL SELECT 'login_roles_connected', coalesce(string_agg(DISTINCT usename, ','), '') FROM pg_stat_activity
	WHERE datname = current_database() AND backend_type = 'client backend' AND pid <> pg_backend_pid()
UNION ALL SELECT 'schema_owner_app_tables', coalesce((SELECT string_agg(DISTINCT pg_get_userbyid(relowner), ',') FROM pg_class c
	JOIN pg_namespace n ON n.oid = c.relnamespace WHERE n.nspname IN ('retrieval', 'ai', 'auth', 'mcp') AND c.relkind = 'r'), '')
UNION ALL SELECT 'stale_embedded_pattern_pages', count(*)::text FROM retrieval.document
	WHERE source = 'docs' AND deleted_at IS NULL AND source_uri LIKE '/docs/pattern-library/%'
UNION ALL SELECT 'historical_pattern_identity_calls', count(*)::text FROM mcp.call_log WHERE subject = ANY (:'retired_ids'::text[])
UNION ALL SELECT 'historical_pattern_identity_ids', count(DISTINCT subject)::text FROM mcp.call_log WHERE subject = ANY (:'retired_ids'::text[]);
