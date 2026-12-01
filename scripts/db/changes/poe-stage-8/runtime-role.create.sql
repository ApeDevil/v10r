-- Create the application's restricted database login (runbook step 1). CONFIG-CHANGING: on
-- production it needs its own authorization. Run as the database owner (`neondb_owner` on Neon:
-- a role created in SQL gets no `neon_superuser` membership, unlike one made through the Neon
-- API). The privileges come from runtime-role.grant.sql, run after the migrations.
--
--   V10R_RUNTIME_PASSWORD_VERIFIER=<SCRAM-SHA-256 verifier> \
--     psql … -v ON_ERROR_STOP=1 [-v runtime_role=…] -f runtime-role.create.sql
--
-- The password reaches the server only as a SCRAM verifier (scripts/db/scram-verifier.ts makes
-- one from a password in the environment), so no plaintext password is ever in a statement,
-- the server log or psql's history. The verifier is read with \getenv, never typed.
\set ON_ERROR_STOP on
\ir runtime-role.manifest.sql
\getenv runtime_verifier V10R_RUNTIME_PASSWORD_VERIFIER
\if :{?runtime_verifier}
\else
DO $$ BEGIN RAISE EXCEPTION 'runtime-role: set V10R_RUNTIME_PASSWORD_VERIFIER (a SCRAM-SHA-256 verifier)'; END $$;
\endif
SELECT :'runtime_verifier' LIKE 'SCRAM-SHA-256$%' AS verifier_ok,
	EXISTS (SELECT 1 FROM pg_roles WHERE rolname = :'runtime_role') AS role_exists \gset
\if :verifier_ok
\else
DO $$ BEGIN RAISE EXCEPTION 'runtime-role: the verifier is not a SCRAM-SHA-256 verifier'; END $$;
\endif
\if :role_exists
DO $$ BEGIN RAISE EXCEPTION 'runtime-role: % already exists; never re-create it in place', current_setting('v10r.runtime_role'); END $$;
\endif

CREATE ROLE :"runtime_role" LOGIN NOINHERIT NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS
	PASSWORD :'runtime_verifier';

-- Database: CONNECT for the runtime role only; nothing for PUBLIC (any later role would
-- otherwise inherit CONNECT and TEMPORARY from it).
SELECT format('REVOKE CONNECT, TEMPORARY ON DATABASE %I FROM PUBLIC', current_database()) \gexec
SELECT format('GRANT CONNECT ON DATABASE %I TO %I', current_database(), :'runtime_role') \gexec
-- Schemas: USAGE only; `public` keeps its PUBLIC USAGE (pgvector) and no CREATE (PostgreSQL 15+).
SELECT format('GRANT USAGE ON SCHEMA %I TO %I', schema_name, :'runtime_role') FROM runtime_schema ORDER BY 1 \gexec
-- pgvector registers `hnsw.iterative_scan` (0.8+) when its library loads; a non-superuser may set
-- it for a role only once it is registered, so load it first (casting to the type loads it).
-- Production requires it. Only a loopback rehearsal on an older pgvector may skip it, by name.
SELECT '[1]'::public.vector IS NOT NULL AS pgvector_loaded,
	current_setting('hnsw.iterative_scan', true) IS NOT NULL AS has_iterative_scan \gset
\if :has_iterative_scan
ALTER ROLE :"runtime_role" SET hnsw.iterative_scan = 'relaxed_order';
\elif :{?rehearsal_pgvector_without_iterative_scan}
\echo rehearsal: this pgvector has no hnsw.iterative_scan; the role setting is skipped
\else
DO $$ BEGIN RAISE EXCEPTION 'runtime-role: pgvector exposes no hnsw.iterative_scan (needs 0.8+); the role needs relaxed_order'; END $$;
\endif
\echo runtime role created; run runtime-role.grant.sql after the migrations, then runtime-role.verify.sql
