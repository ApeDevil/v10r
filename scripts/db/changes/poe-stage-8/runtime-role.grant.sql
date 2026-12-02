-- Apply EXACTLY the runtime-role manifest (runbook steps 1 and 14; also the privilege fence's
-- close). Idempotent and exact: it first revokes every table and sequence privilege the role
-- holds in any non-system schema, and every default privilege naming it, then grants the
-- manifest rows whose table exists. Run as the database owner, then runtime-role.verify.sql.
--   psql … -v ON_ERROR_STOP=1 [-v runtime_role=…] -f runtime-role.grant.sql
\set ON_ERROR_STOP on
\ir runtime-role.manifest.sql

-- 1. strip
SELECT format('REVOKE ALL ON ALL TABLES IN SCHEMA %I FROM %I', nspname, :'runtime_role')
FROM pg_namespace
WHERE nspname NOT IN ('pg_catalog', 'information_schema') AND nspname NOT LIKE 'pg\_%' ORDER BY 1 \gexec
SELECT format('REVOKE ALL ON ALL SEQUENCES IN SCHEMA %I FROM %I', nspname, :'runtime_role')
FROM pg_namespace
WHERE nspname NOT IN ('pg_catalog', 'information_schema') AND nspname NOT LIKE 'pg\_%' ORDER BY 1 \gexec
-- Default privileges would hand a new table to the role without this manifest.
SELECT format('ALTER DEFAULT PRIVILEGES FOR ROLE %I%s REVOKE ALL ON %s FROM %I',
	d.defaclrole::regrole, CASE WHEN d.defaclnamespace = 0 THEN '' ELSE format(' IN SCHEMA %I', d.defaclnamespace::regnamespace) END,
	CASE d.defaclobjtype WHEN 'r' THEN 'TABLES' WHEN 'S' THEN 'SEQUENCES' WHEN 'f' THEN 'FUNCTIONS' WHEN 'T' THEN 'TYPES' ELSE 'SCHEMAS' END,
	:'runtime_role')
FROM pg_default_acl d CROSS JOIN LATERAL aclexplode(d.defaclacl) a
WHERE a.grantee = (SELECT oid FROM pg_roles WHERE rolname = :'runtime_role') \gexec

-- 2. grant the manifest
SELECT format('GRANT %s ON TABLE %s TO %I', privileges, relation, :'runtime_role')
FROM runtime_manifest WHERE to_regclass(relation) IS NOT NULL ORDER BY relation \gexec
SELECT format('GRANT USAGE ON SEQUENCE %s TO %I', sequence_name, :'runtime_role')
FROM runtime_sequence WHERE to_regclass(sequence_name) IS NOT NULL ORDER BY 1 \gexec

SELECT count(*) FILTER (WHERE to_regclass(relation) IS NOT NULL) AS manifest_tables_granted,
	count(*) FILTER (WHERE to_regclass(relation) IS NULL) AS manifest_tables_absent
FROM runtime_manifest;
