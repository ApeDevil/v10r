-- Maintenance write fence: OPEN (Stage 8D; release procedure step 3).
--
-- An announcement asks people not to write; this makes the database refuse it. Every NEW session
-- of this database starts read-only, and every existing session but this one is terminated, so the
-- application (pooled connections included) reconnects into a read-only session. An INSERT,
-- UPDATE, DELETE or DDL from the application then fails with SQLSTATE 25006
-- (read_only_sql_transaction): a failed request, never a partial write.
--
-- The graph is fenced by the same switch: every Neo4j write is preceded by its document's
-- lease claim in Postgres (`openGraphWrite`, R-1), and a refused claim dispatches nothing.
--
-- Only the migration runner writes during the window, and it opts out explicitly per connection:
--   PGOPTIONS='-c default_transaction_read_only=off' psql … -f <migration>.sql
-- Run this file as the database owner, after the restore point is verified and the crons are
-- paused; then run write-fence.verify.sql. Close with write-fence.close.sql.
\set ON_ERROR_STOP on

DO $$
BEGIN
	EXECUTE format('ALTER DATABASE %I SET default_transaction_read_only = on', current_database());
END $$;

-- Existing sessions keep the setting they started with; end them so none writes on.
SELECT count(pg_terminate_backend(pid)) AS terminated_sessions
FROM (
	SELECT pid
	FROM pg_stat_activity
	WHERE datname = current_database()
		AND pid <> pg_backend_pid()
		AND backend_type = 'client backend'
	OFFSET 0 -- an optimization fence: the filter runs first, so this session is never terminated
) AS others;
