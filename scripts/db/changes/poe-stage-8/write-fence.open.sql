-- Maintenance write fence: OPEN (Stage 8D, revised 8E; release runbook phase 4).
--
-- What it is: a CONNECTION DEFAULT, not a security boundary. `default_transaction_read_only = on`
-- for this database makes every NEW session start its transactions read-only, so a write by code
-- that does not override the default fails with SQLSTATE 25006 (a failed request, never a partial
-- write). Any session can still `SET default_transaction_read_only = off` or `BEGIN READ WRITE`:
-- the fence holds because (a) no application code of either release does that
-- (`write-fence.gate.test.ts` checks the working tree and the previous release), (b) only the
-- migration runner opts out, per connection, and (c) this file refuses to open when a role-level
-- setting would override the database default. It does NOT stop old deployments from writing
-- after the fence closes: that is the role switch (`write-fence.retire-role.sql`, runbook phase 6).
--
-- What it does, in order (run as the database owner, with `-v ON_ERROR_STOP=1`):
--   1. prints the PREVIOUS database-level value (`absent`, or the value) — record it: the close
--      restores exactly it (`write-fence.close.sql -v previous=…`), never an assumed default;
--   2. refuses if the running role cannot see and end other roles' sessions (pg_read_all_stats,
--      pg_signal_backend), if the fence is already open, or if any role has its own value for this database
--      or for all databases (a role setting outranks the database setting);
--   3. prints the sessions of this database by role, application and backend type (aggregates,
--      no query text), then sets the default and terminates every other client backend — pooled
--      server connections included (a pooler reconnects into a read-only session);
--   4. fails if any other session that began before the fence is still alive (a session the
--      owner may not terminate, e.g. another superuser's).
-- Then `write-fence.verify.sql` in a NEW session, and `write-fence.drain.sql`.
\set ON_ERROR_STOP on

SELECT coalesce((
	SELECT split_part(s, '=', 2)
	FROM pg_db_role_setting r CROSS JOIN LATERAL unnest(r.setconfig) AS s
	WHERE r.setdatabase = (SELECT oid FROM pg_database WHERE datname = current_database())
		AND r.setrole = 0 AND s LIKE 'default_transaction_read_only=%'
), 'absent') AS previous_database_setting \gset
\echo previous_database_setting = :previous_database_setting   (record it: the close restores it)

DO $$
DECLARE
	overriding text;
BEGIN
	-- The fence ends other roles' sessions and then proves none survived; a role that cannot SEE
	-- them (pg_stat_activity hides another role's backend type and start time without
	-- pg_read_all_stats) would count nothing and pass (found in the 8E rehearsal).
	IF NOT (SELECT rolsuper FROM pg_roles WHERE rolname = current_user) THEN
		IF NOT pg_has_role(current_user, 'pg_read_all_stats', 'USAGE') THEN
			RAISE EXCEPTION 'write fence: % cannot see other roles'' sessions (needs pg_read_all_stats)', current_user;
		END IF;
		IF NOT pg_has_role(current_user, 'pg_signal_backend', 'USAGE') THEN
			RAISE EXCEPTION 'write fence: % cannot end other roles'' sessions (needs pg_signal_backend)', current_user;
		END IF;
		-- Only a superuser may end a superuser's session; refuse before anything is set.
		IF EXISTS (
			SELECT 1 FROM pg_stat_activity a JOIN pg_roles r ON r.oid = a.usesysid
			WHERE a.datname = current_database() AND a.pid <> pg_backend_pid() AND r.rolsuper
		) THEN
			RAISE EXCEPTION 'write fence: a superuser session is connected to this database and % may not end it; end it first', current_user;
		END IF;
	END IF;
	IF EXISTS (
		SELECT 1 FROM pg_db_role_setting r CROSS JOIN LATERAL unnest(r.setconfig) AS s
		WHERE r.setdatabase = (SELECT oid FROM pg_database WHERE datname = current_database())
			AND r.setrole = 0 AND s = 'default_transaction_read_only=on'
	) THEN
		RAISE EXCEPTION 'write fence: already open (database default is on); close it or decide before re-opening';
	END IF;
	SELECT string_agg(DISTINCT coalesce(ro.rolname, '?') || CASE WHEN r.setdatabase = 0 THEN ' (all databases)' ELSE '' END, ', ')
	INTO overriding
	FROM pg_db_role_setting r
	CROSS JOIN LATERAL unnest(r.setconfig) AS s
	LEFT JOIN pg_roles ro ON ro.oid = r.setrole
	WHERE r.setrole <> 0
		AND r.setdatabase IN (0, (SELECT oid FROM pg_database WHERE datname = current_database()))
		AND s LIKE 'default_transaction_read_only=%';
	IF overriding IS NOT NULL THEN
		RAISE EXCEPTION 'write fence: role-level default_transaction_read_only outranks the database setting for: %', overriding;
	END IF;
END $$;

-- Who is connected, before the fence (aggregates only).
SELECT usename AS role, coalesce(nullif(application_name, ''), '-') AS application, backend_type, count(*) AS sessions
FROM pg_stat_activity
WHERE datname = current_database() AND pid <> pg_backend_pid()
GROUP BY 1, 2, 3 ORDER BY 1, 2, 3;

DO $$
BEGIN
	EXECUTE format('ALTER DATABASE %I SET default_transaction_read_only = on', current_database());
END $$;
-- Taken after the ALTER committed: every session that began later starts read-only.
SELECT clock_timestamp() AS fence_opened_at \gset
\echo fence_opened_at = :fence_opened_at   (pass it to write-fence.verify.sql -v opened_at=…)

-- Existing sessions keep the setting they started with; end them so none writes on.
-- count(*) FILTER: pg_terminate_backend answers false (with a warning) when it may not.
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
			-- a non-superuser may not end a superuser's session (an ERROR, not false): leave it
			-- to the survivor check below
			AND (usesysid NOT IN (SELECT oid FROM pg_roles WHERE rolsuper)
				OR (SELECT rolsuper FROM pg_roles WHERE rolname = current_user))
		OFFSET 0 -- an optimization fence: the filter runs first, so this session is never terminated
	) AS others
) AS attempts;

SELECT pg_sleep(1);
SELECT count(*) AS sessions_predating_fence, count(*) > 0 AS survivors
FROM pg_stat_activity
WHERE datname = current_database() AND pid <> pg_backend_pid()
	AND backend_type = 'client backend' AND backend_start < :'fence_opened_at'::timestamptz \gset
\if :survivors
DO $$ BEGIN RAISE EXCEPTION 'write fence: sessions from before the fence are still alive and may write; end them (or close the fence) before any migration'; END $$;
\endif
\echo fence open; sessions_predating_fence = 0
