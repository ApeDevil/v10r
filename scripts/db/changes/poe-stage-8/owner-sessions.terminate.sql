-- End every session of the database OWNER except this one (runbook step 6), after its password
-- was rotated: a rotation does NOT end existing sessions, and a pooler keeps its server
-- connections (observed on Neon, 2026-12-01). Run as the owner with its NEW credential, then
-- confirm the old credential is refused on the direct and the pooled host (runbook step 7).
--   psql … -v ON_ERROR_STOP=1 -v rotated_at='<time the rotation completed>' -f owner-sessions.terminate.sql
\set ON_ERROR_STOP on
\if :{?rotated_at}
\else
DO $$ BEGIN RAISE EXCEPTION 'owner sessions: pass -v rotated_at=<time the rotation completed>'; END $$;
\endif
SELECT count(*) FILTER (WHERE terminated) AS terminated_sessions,
	count(*) FILTER (WHERE NOT terminated) AS not_terminated_sessions
FROM (
	SELECT pg_terminate_backend(pid) AS terminated
	FROM (SELECT pid FROM pg_stat_activity WHERE usename = current_user AND pid <> pg_backend_pid()
		AND backend_type = 'client backend' OFFSET 0) AS owner_sessions
) AS attempts;
SELECT pg_sleep(1);
SELECT count(*) AS owner_sessions_predating_rotation, count(*) > 0 AS survivors
FROM pg_stat_activity
WHERE usename = current_user AND pid <> pg_backend_pid() AND backend_type = 'client backend'
	AND backend_start < :'rotated_at'::timestamptz \gset
\if :survivors
DO $$ BEGIN RAISE EXCEPTION 'owner sessions: sessions from before the rotation are still alive'; END $$;
\endif
\echo owner sessions from before the rotation: 0
