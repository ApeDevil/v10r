-- Maintenance write fence: VERIFY. Run in a NEW session WITHOUT the opt-out, as the application
-- would connect. While the window is open it prints `fence_open = t` and the notice
-- `write_refused = true`; after write-fence.close.sql, `f` and `false`. It never writes: the
-- probe is a DDL statement the fence refuses, and without the fence the transaction rolls back.
SELECT current_setting('default_transaction_read_only') = 'on' AS fence_open;
BEGIN;
DO $$
BEGIN
	EXECUTE 'CREATE TABLE public.write_fence_probe (x int)';
	RAISE NOTICE 'write_refused = false';
EXCEPTION WHEN read_only_sql_transaction THEN
	RAISE NOTICE 'write_refused = true';
END $$;
ROLLBACK;
