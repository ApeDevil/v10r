-- Maintenance write fence: CLOSE (runbook phase 6, after promotion and the role switch, before
-- the writers resume). Restores EXACTLY the database-level value the open recorded:
--   PGOPTIONS='-c default_transaction_read_only=off' \
--     psql … -v previous=absent -f write-fence.close.sql      # the open printed `absent`
--     psql … -v previous=off    -f write-fence.close.sql      # the open printed `off`
-- `previous` is required: the close never assumes the default. The fence refuses this file's own
-- ALTER, hence the opt-out. Sessions opened during the window stay read-only until they
-- reconnect, so they are ended too (the application reconnects on its next query).
\set ON_ERROR_STOP on
\if :{?previous}
\else
DO $$ BEGIN RAISE EXCEPTION 'write fence: pass -v previous=<the value the open printed> (absent | off); the close never assumes the default'; END $$;
\endif

SELECT :'previous' = 'absent' AS restore_absent, :'previous' = 'off' AS restore_off \gset
\if :restore_absent
SELECT format('ALTER DATABASE %I RESET default_transaction_read_only', current_database()) \gexec
\elif :restore_off
SELECT format('ALTER DATABASE %I SET default_transaction_read_only = off', current_database()) \gexec
\else
DO $$ BEGIN RAISE EXCEPTION 'write fence: previous must be absent or off'; END $$;
\endif

SELECT coalesce((
	SELECT split_part(s, '=', 2)
	FROM pg_db_role_setting r CROSS JOIN LATERAL unnest(r.setconfig) AS s
	WHERE r.setdatabase = (SELECT oid FROM pg_database WHERE datname = current_database())
		AND r.setrole = 0 AND s LIKE 'default_transaction_read_only=%'
), 'absent') = :'previous' AS previous_setting_restored;

SELECT count(*) FILTER (WHERE terminated) AS terminated_sessions,
	count(*) FILTER (WHERE NOT terminated) AS not_terminated_sessions
FROM (
	SELECT pg_terminate_backend(pid) AS terminated
	FROM (
		SELECT pid
		FROM pg_stat_activity
		WHERE datname = current_database()
			AND pid <> pg_backend_pid()
			AND backend_type = 'client backend'
		OFFSET 0 -- an optimization fence: the filter runs first, so this session is never terminated
	) AS others
) AS attempts;
