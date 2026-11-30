-- Maintenance write fence: CLOSE (release procedure step 6, before the writers resume).
-- New sessions are writable again; sessions opened during the window stay read-only until they
-- reconnect, so end them too (the application reconnects on its next query). The fence refuses
-- this file's own ALTER too, so run it with the same opt-out as the migrations:
--   PGOPTIONS='-c default_transaction_read_only=off' psql … -f write-fence.close.sql
\set ON_ERROR_STOP on

DO $$
BEGIN
	EXECUTE format('ALTER DATABASE %I RESET default_transaction_read_only', current_database());
END $$;

SELECT count(pg_terminate_backend(pid)) AS terminated_sessions
FROM (
	SELECT pid
	FROM pg_stat_activity
	WHERE datname = current_database()
		AND pid <> pg_backend_pid()
		AND backend_type = 'client backend'
	OFFSET 0 -- an optimization fence: the filter runs first, so this session is never terminated
) AS others;
