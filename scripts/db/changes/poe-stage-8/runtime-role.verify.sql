-- Verify the runtime role's EFFECTIVE privileges against the manifest. Read-only; run as the
-- database owner. Fails (an exception, exit 3 under ON_ERROR_STOP) on any difference.
--   psql … -v expect=granted -f runtime-role.verify.sql   # normal operation (and fence closed)
--   psql … -v expect=fenced  -f runtime-role.verify.sql   # privilege fence open: SELECT only
--   add -v allow_absent=1 before the migrations (manifest tables that do not exist yet)
--
-- Effective means has_*_privilege(): direct grants, PUBLIC grants and role membership all count,
-- so a write privilege that reaches the role by any route is a difference. Checked:
--   attributes  LOGIN, NOINHERIT, no SUPERUSER, CREATEDB, CREATEROLE, REPLICATION, BYPASSRLS
--   membership  member of no role (nothing to inherit or SET ROLE to)
--   ownership   owns no relation, schema, function, type or large object
--   defaults    no default privilege names it
--   database    CONNECT; no CREATE, no TEMPORARY
--   schemas     USAGE on the application schemas and public; CREATE on none
--   tables      every relation outside pg_catalog/information_schema equals its manifest row
--               (fenced: SELECT where the manifest grants it, nothing else); no TRUNCATE,
--               REFERENCES or TRIGGER anywhere
--   sequences   USAGE on the manifest's serial sequences only (fenced: none); no UPDATE
--   functions   no SECURITY DEFINER function outside pg_catalog it may execute
--   setting     hnsw.iterative_scan = relaxed_order
\set ON_ERROR_STOP on
\if :{?expect}
\else
DO $$ BEGIN RAISE EXCEPTION 'runtime-role verify: pass -v expect=granted or -v expect=fenced'; END $$;
\endif
\ir runtime-role.manifest.sql
SELECT set_config('v10r.expect', :'expect', false) IS NOT NULL AS expect_set,
	set_config('v10r.allow_absent', CASE WHEN :{?allow_absent} THEN 'on' ELSE 'off' END, false) IS NOT NULL AS absent_set,
	-- only a loopback rehearsal on a pgvector older than 0.8 (runtime-role.create.sql)
	set_config('v10r.skip_iterative_scan', CASE WHEN :{?rehearsal_pgvector_without_iterative_scan} THEN 'on' ELSE 'off' END, false) IS NOT NULL AS skip_set \gset

SET client_min_messages = warning;
DROP TABLE IF EXISTS pg_temp.runtime_difference;
RESET client_min_messages;
CREATE TEMP TABLE runtime_difference (area text, detail text);

DO $$
DECLARE
	r name := current_setting('v10r.runtime_role');
	fenced boolean := current_setting('v10r.expect') = 'fenced';
	oid_r oid := (SELECT oid FROM pg_roles WHERE rolname = r);
BEGIN
	IF current_setting('v10r.expect') NOT IN ('granted', 'fenced') THEN
		RAISE EXCEPTION 'runtime-role verify: expect must be granted or fenced';
	END IF;
	IF oid_r IS NULL THEN
		RAISE EXCEPTION 'runtime-role verify: role % does not exist', r;
	END IF;

	INSERT INTO runtime_difference
	SELECT 'attributes', format('super=%s inherit=%s createrole=%s createdb=%s replication=%s bypassrls=%s login=%s',
		rolsuper, rolinherit, rolcreaterole, rolcreatedb, rolreplication, rolbypassrls, rolcanlogin)
	FROM pg_roles WHERE oid = oid_r
		AND (rolsuper OR rolinherit OR rolcreaterole OR rolcreatedb OR rolreplication OR rolbypassrls OR NOT rolcanlogin);

	INSERT INTO runtime_difference
	SELECT 'membership', 'member of ' || roleid::regrole FROM pg_auth_members WHERE member = oid_r;

	INSERT INTO runtime_difference
	SELECT 'ownership', kind || ' ' || name FROM (
		SELECT 'relation' AS kind, oid::regclass::text AS name FROM pg_class WHERE relowner = oid_r
		UNION ALL SELECT 'schema', nspname FROM pg_namespace WHERE nspowner = oid_r
		UNION ALL SELECT 'function', oid::regprocedure::text FROM pg_proc WHERE proowner = oid_r
		UNION ALL SELECT 'type', oid::regtype::text FROM pg_type WHERE typowner = oid_r
		UNION ALL SELECT 'large object', oid::text FROM pg_largeobject_metadata WHERE lomowner = oid_r
	) owned;

	INSERT INTO runtime_difference
	SELECT 'defaults', format('%s in %s', d.defaclobjtype, coalesce(d.defaclnamespace::regnamespace::text, 'all'))
	FROM pg_default_acl d CROSS JOIN LATERAL aclexplode(d.defaclacl) a WHERE a.grantee = oid_r;

	INSERT INTO runtime_difference
	SELECT 'database', p || CASE WHEN has_database_privilege(r, current_database(), p) THEN ' held' ELSE ' missing' END
	FROM unnest(ARRAY['CONNECT', 'CREATE', 'TEMPORARY']) AS p
	WHERE has_database_privilege(r, current_database(), p) <> (p = 'CONNECT');

	INSERT INTO runtime_difference
	SELECT 'schema', format('%s %s', n.nspname, p)
	FROM pg_namespace n CROSS JOIN unnest(ARRAY['USAGE', 'CREATE']) AS p
	WHERE n.nspname NOT IN ('pg_catalog', 'information_schema') AND n.nspname NOT LIKE 'pg\_%'
		AND has_schema_privilege(r, n.oid, p) <> (p = 'USAGE' AND (n.nspname = 'public' OR n.nspname IN (SELECT schema_name FROM runtime_schema)));

	-- Tables: effective privileges vs the manifest (fenced: only SELECT may remain).
	INSERT INTO runtime_difference
	SELECT 'table', format('%s holds {%s}, expected {%s}', t.relation, t.held, t.expected)
	FROM (
		SELECT c.oid::regclass::text AS relation,
			array_to_string(ARRAY(SELECT p FROM unnest(ARRAY['SELECT', 'INSERT', 'UPDATE', 'DELETE', 'TRUNCATE', 'REFERENCES', 'TRIGGER']) p
				WHERE has_table_privilege(r, c.oid, p) ORDER BY p), ',') AS held,
			array_to_string(ARRAY(SELECT p FROM unnest(string_to_array(coalesce(m.privileges, ''), ',')) p
				WHERE p <> '' AND (NOT fenced OR p = 'SELECT') ORDER BY p), ',') AS expected
		FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
		LEFT JOIN runtime_manifest m ON to_regclass(m.relation) = c.oid
		WHERE c.relkind IN ('r', 'p', 'v', 'm', 'f')
			AND n.nspname NOT IN ('pg_catalog', 'information_schema') AND n.nspname NOT LIKE 'pg\_%'
	) t WHERE t.held <> t.expected;

	IF current_setting('v10r.allow_absent') = 'off' THEN
		INSERT INTO runtime_difference
		SELECT 'table', relation || ' is in the manifest but does not exist' FROM runtime_manifest WHERE to_regclass(relation) IS NULL;
	END IF;

	INSERT INTO runtime_difference
	SELECT 'sequence', format('%s %s', c.oid::regclass, p)
	FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace CROSS JOIN unnest(ARRAY['USAGE', 'UPDATE', 'SELECT']) AS p
	WHERE c.relkind = 'S' AND n.nspname NOT IN ('pg_catalog', 'information_schema')
		AND has_sequence_privilege(r, c.oid, p) <> (p = 'USAGE' AND NOT fenced
			AND c.oid IN (SELECT to_regclass(sequence_name) FROM runtime_sequence));

	INSERT INTO runtime_difference
	SELECT 'function', p.oid::regprocedure::text || ' is SECURITY DEFINER and executable'
	FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
	WHERE p.prosecdef AND n.nspname NOT IN ('pg_catalog', 'information_schema')
		AND has_function_privilege(r, p.oid, 'EXECUTE');

	INSERT INTO runtime_difference
	SELECT 'setting', 'hnsw.iterative_scan=relaxed_order is not set for the role'
	WHERE current_setting('v10r.skip_iterative_scan') = 'off' AND NOT EXISTS (
		SELECT 1 FROM pg_db_role_setting s CROSS JOIN LATERAL unnest(s.setconfig) AS c
		WHERE s.setrole = oid_r AND s.setdatabase IN (0, (SELECT oid FROM pg_database WHERE datname = current_database()))
			AND c = 'hnsw.iterative_scan=relaxed_order'
	);
END $$;

SELECT area, detail FROM runtime_difference ORDER BY 1, 2;
SELECT :'expect' AS expected_state, count(*) AS differences FROM runtime_difference;
DO $$
BEGIN
	IF EXISTS (SELECT 1 FROM runtime_difference) THEN
		RAISE EXCEPTION 'runtime-role verify: % difference(s) from the manifest (expect=%)',
			(SELECT count(*) FROM runtime_difference), current_setting('v10r.expect');
	END IF;
END $$;
