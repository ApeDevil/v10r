-- Maintenance fence: DRAIN (runbook step 10). Read-only: run it as the database owner in a
-- read-only session (`PGOPTIONS='-c default_transaction_read_only=on'`). Counts only, no identifiers.
--
-- The fence refuses NEW writes; it cancels nothing already outside the database. Run this before
-- opening the fence (repeat until every in-flight count is 0, with crons paused and no ingest
-- running), and again right after the open: a count that is still above 0 there names work that
-- began before the fence and that the fence cannot stop.
--   graph_writes_in_flight        a document whose graph write lease, plus the 5-minute settle
--                                 margin (GRAPH_WRITE_SETTLE_MS), has not run out: a Neo4j write
--                                 may still land. Wait it out; never sweep before it reads 0.
--                                 `unknown` before M1: the previous application writes the graph
--                                 without a lease, so wait the settle rule instead (runbook phase 4:
--                                 longest function duration + the Neo4j transaction timeout).
--   external_operations_in_flight `claimed` / `dispatched` MCP or A2A calls: the peer may act no
--                                 matter what this database refuses. After the fence their outcome
--                                 cannot be written back; the status door settles them from their
--                                 own row afterwards (never a re-run) — record each, never clear it.
--   proposals_executing           desk runs inside their lease (healed to failed('interrupted')).
--   job_claims_held               a job run inside its claim (`absent` before M9).
--   deliveries_processing         notification deliveries a worker holds.
--   other_client_sessions         every other session of this database.
SELECT
	EXISTS (SELECT 1 FROM information_schema.columns
		WHERE table_schema = 'retrieval' AND table_name = 'document' AND column_name = 'graph_write_lease_until') AS has_lease,
	to_regclass('ai.agent_external_operation') IS NOT NULL AS has_external,
	to_regclass('ai.agent_proposal') IS NOT NULL AS has_proposal,
	to_regclass('jobs.job_claim') IS NOT NULL AS has_claim,
	to_regclass('notifications.notification_deliveries') IS NOT NULL AS has_delivery \gset

\if :has_lease
SELECT 'graph_writes_in_flight' AS check, count(*)::text AS value FROM retrieval.document
WHERE graph_write_lease_until IS NOT NULL AND graph_write_lease_until + interval '5 minutes' > now();
\else
SELECT 'graph_writes_in_flight' AS check, 'unknown (pre-M1: unleased writer; apply the settle rule)' AS value;
\endif
\if :has_external
SELECT 'external_operations_in_flight' AS check, count(*)::text AS value FROM ai.agent_external_operation
WHERE status IN ('claimed', 'dispatched');
\else
SELECT 'external_operations_in_flight' AS check, 'absent' AS value;
\endif
\if :has_proposal
SELECT 'proposals_executing' AS check, count(*)::text AS value FROM ai.agent_proposal WHERE status = 'executing';
\else
SELECT 'proposals_executing' AS check, 'absent' AS value;
\endif
\if :has_claim
SELECT 'job_claims_held' AS check, count(*)::text AS value FROM jobs.job_claim WHERE lease_until > now();
\else
SELECT 'job_claims_held' AS check, 'absent (pre-M9)' AS value;
\endif
\if :has_delivery
SELECT 'deliveries_processing' AS check, count(*)::text AS value FROM notifications.notification_deliveries
WHERE status = 'processing';
\else
SELECT 'deliveries_processing' AS check, 'absent' AS value;
\endif
SELECT 'other_client_sessions' AS check, count(*)::text AS value FROM pg_stat_activity
WHERE datname = current_database() AND pid <> pg_backend_pid() AND backend_type = 'client backend';
