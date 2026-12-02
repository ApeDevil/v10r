-- Maintenance PRIVILEGE FENCE: CLOSE (runbook step 14). Restores EXACTLY the approved runtime
-- grant set (the manifest, with its audit-table exceptions), never "what was there before"
-- and never a schema-wide grant, then verifies it. Sessions need not reconnect: privileges are
-- checked per statement. Run as the database owner.
--   psql … -v ON_ERROR_STOP=1 [-v runtime_role=…] -f privilege-fence.close.sql
\set ON_ERROR_STOP on
\ir runtime-role.grant.sql
\set expect granted
\ir runtime-role.verify.sql
\echo privilege fence closed: the runtime role holds exactly the manifest
