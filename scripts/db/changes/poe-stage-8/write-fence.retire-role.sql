-- Retire the PREVIOUS deployment's database login (runbook phase 6, at promotion, before the
-- fence closes). CONFIG-CHANGING: it needs its own authorization.
--
-- Why: closing the fence makes the database writable for every session again, including the
-- previous deployment's instances and its generated deployment URLs, which run the previous
-- application against the new schema (an unleased graph writer, the old erasure, the old MCP
-- logging). The fence cannot tell them apart from the new release; a login can. The release
-- candidate is built with its OWN login role (`-v new_role`, a member of the role that owns the
-- schema, created before the candidate is built); this file turns the previous role's login off
-- and ends its sessions, so no instance of the previous deployment can connect at all.
--
--   PGOPTIONS='-c default_transaction_read_only=off' \
--     psql … -v old_role=<previous login> -v new_role=<candidate login> -f write-fence.retire-role.sql
--
-- Recovery (restore point + previous deployment) turns it back on: `ALTER ROLE <old> LOGIN`.
-- Never run it while the migration runner is connected as `old_role`.
\set ON_ERROR_STOP on
SELECT :'old_role' <> :'new_role' AS distinct_roles,
	EXISTS (SELECT 1 FROM pg_roles WHERE rolname = :'new_role' AND rolcanlogin) AS new_role_can_login,
	:'old_role' <> current_user AS not_self \gset
\if :distinct_roles
\else
DO $$ BEGIN RAISE EXCEPTION 'retire-role: old_role and new_role must differ'; END $$;
\endif
\if :new_role_can_login
\else
DO $$ BEGIN RAISE EXCEPTION 'retire-role: new_role does not exist or cannot log in; the candidate would lose its database'; END $$;
\endif
\if :not_self
\else
DO $$ BEGIN RAISE EXCEPTION 'retire-role: run it as another role than old_role'; END $$;
\endif

ALTER ROLE :"old_role" NOLOGIN;
SELECT count(*) FILTER (WHERE terminated) AS terminated_sessions,
	count(*) FILTER (WHERE NOT terminated) AS not_terminated_sessions
FROM (
	SELECT pg_terminate_backend(pid) AS terminated
	FROM (SELECT pid FROM pg_stat_activity WHERE usename = :'old_role' AND pid <> pg_backend_pid() OFFSET 0) AS old
) AS attempts;
SELECT pg_sleep(1);
SELECT NOT rolcanlogin AS old_role_retired,
	(SELECT count(*) FROM pg_stat_activity WHERE usename = :'old_role') AS old_role_sessions
FROM pg_roles WHERE rolname = :'old_role';
