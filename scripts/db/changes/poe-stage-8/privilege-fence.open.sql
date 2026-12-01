-- Maintenance PRIVILEGE FENCE: OPEN (runbook step 9). The authoritative application fence:
-- the runtime role loses every write privilege, so no session of it can write, whatever it
-- sets (a session CAN override `default_transaction_read_only`; it cannot grant itself a
-- privilege). Privileges are checked per statement, so existing sessions are fenced for every
-- new statement; the open still ends them, so a transaction that wrote before the fence cannot
-- commit after it. CONFIG-CHANGING: on production it needs its own authorization.
--
--   psql … -v ON_ERROR_STOP=1 [-v runtime_role=…] -f privilege-fence.open.sql
--
-- What it does NOT fence: the database owner (`neondb_owner`), which the PREVIOUS deployment
-- still logs in as until its credential is rotated and its sessions ended (runbook steps 4–7),
-- and the migration runner, which uses the owner's NEW credential. Run as the owner.
-- Order: verify the approved grant set (refuse on any drift: the close restores the manifest,
-- so an unapproved privilege would otherwise be silently dropped or kept) → revoke every write
-- privilege → end the runtime role's sessions → verify `fenced`.
\set ON_ERROR_STOP on
\set expect granted
\ir runtime-role.verify.sql
\echo approved grant set confirmed (the close restores exactly the manifest)

SELECT format('REVOKE INSERT, UPDATE, DELETE, TRUNCATE ON ALL TABLES IN SCHEMA %I FROM %I', schema_name, :'runtime_role')
FROM runtime_schema ORDER BY 1 \gexec
SELECT format('REVOKE USAGE, UPDATE ON ALL SEQUENCES IN SCHEMA %I FROM %I', schema_name, :'runtime_role')
FROM runtime_schema ORDER BY 1 \gexec
SELECT clock_timestamp() AS fence_opened_at \gset
\echo fence_opened_at = :fence_opened_at

SELECT count(*) FILTER (WHERE terminated) AS terminated_sessions,
	count(*) FILTER (WHERE NOT terminated) AS not_terminated_sessions
FROM (
	SELECT pg_terminate_backend(pid) AS terminated
	FROM (SELECT pid FROM pg_stat_activity WHERE usename = :'runtime_role' AND pid <> pg_backend_pid() OFFSET 0) AS runtime
) AS attempts;
SELECT pg_sleep(1);
SELECT count(*) AS runtime_sessions_predating_fence, count(*) > 0 AS survivors
FROM pg_stat_activity WHERE usename = :'runtime_role' AND backend_start < :'fence_opened_at'::timestamptz \gset
\if :survivors
DO $$ BEGIN RAISE EXCEPTION 'privilege fence: runtime sessions from before the fence are still alive'; END $$;
\endif

\set expect fenced
\ir runtime-role.verify.sql
\echo privilege fence open: the runtime role can read and cannot write
