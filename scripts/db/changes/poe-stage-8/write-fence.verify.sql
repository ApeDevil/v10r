-- Maintenance write fence: VERIFY. Run in a NEW session WITHOUT the opt-out, as the application
-- would connect. Optional: `-v opened_at='<fence_opened_at from the open>'`.
--
-- Classification: a WRITE-ATTEMPTING PROBE, not a read-only check. It issues a DDL statement
-- (`CREATE TABLE public.write_fence_probe`) inside a transaction that is always rolled back: with
-- the fence open the statement is refused (25006); with the fence closed it SUCCEEDS and is rolled
-- back, having briefly taken a lock on the schema and consumed a transaction id; a role without
-- CREATE on `public` gets past the read-only check and is refused by privilege instead, which
-- also means `write_refused = false`. Nothing persists.
--
-- Fence open:   fence_open = t, session_read_only = on, sessions_predating_fence = 0, write_refused = true
-- Fence closed: fence_open = f, session_read_only = off,                              write_refused = false
SELECT EXISTS (
	SELECT 1 FROM pg_db_role_setting r CROSS JOIN LATERAL unnest(r.setconfig) AS s
	WHERE r.setdatabase = (SELECT oid FROM pg_database WHERE datname = current_database())
		AND r.setrole = 0 AND s = 'default_transaction_read_only=on'
) AS fence_open,
	current_setting('default_transaction_read_only') AS session_read_only;
\if :{?opened_at}
SELECT count(*) AS sessions_predating_fence
FROM pg_stat_activity
WHERE datname = current_database() AND pid <> pg_backend_pid()
	AND backend_type = 'client backend' AND backend_start < :'opened_at'::timestamptz;
\endif
BEGIN;
DO $$
BEGIN
	EXECUTE 'CREATE TABLE public.write_fence_probe (x int)';
	RAISE NOTICE 'write_refused = false';
EXCEPTION
	WHEN read_only_sql_transaction THEN
		RAISE NOTICE 'write_refused = true';
	-- The read-only check precedes the privilege check, so a role that may not create in
	-- `public` (the default since PostgreSQL 15) is NOT under the fence when it gets here.
	WHEN insufficient_privilege THEN
		RAISE NOTICE 'write_refused = false';
END $$;
ROLLBACK;
