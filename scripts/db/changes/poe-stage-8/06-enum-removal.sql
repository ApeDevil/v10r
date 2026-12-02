-- POE Stage 8B: remove enum members nothing produces (P-15) (M6).
-- Manifest: docs/blueprint/architecture/pattern-ontology-engineering/migration-manifest.md (M6).
--
-- Dispositions (each member inventoried by the preflight first):
--   notifications.delivery_status   skipped, retrying     REMOVED (no producer; a retry is `pending`)
--   mcp.mcp_call_outcome            tool_error            REMOVED (the classifier cannot produce it)
--   ai.agent_proposal_risk_tier     low                   REMOVED (riskTierOf answers medium | high)
--   retrieval.chunk_level           sentence              KEPT: a type swap rewrites chunk + HNSW
--   ai.message_role                 system, tool          KEPT: the message writer accepts them
--   notifications.notification_type mention, comment, follow  KEPT: the showcase produces them
--
-- Postgres cannot drop an enum label, so each type is swapped: rename the old type, create the
-- new one, convert the column through text, drop the old type. Partial indexes and CHECKs that
-- compare the column with a literal are dropped first and recreated after (the literal would
-- otherwise be cast to the old type). A row still carrying a removed member aborts the swap.
--
-- Locks: ALTER COLUMN TYPE rewrites the table under ACCESS EXCLUSIVE. Sizes: notification
-- deliveries (7–30 day retention), mcp.call_log (90 day retention), agent proposals (small).
-- Run in the release window. Recovery: one transaction; a failure leaves every type as it was.
-- Release order: after the Stage 8B application is deployed or together with it (the old code
-- never writes the removed members either, so either order is safe).

BEGIN;

DO $$
BEGIN
	IF EXISTS (SELECT 1 FROM notifications.notification_deliveries WHERE status::text IN ('skipped', 'retrying'))
		OR EXISTS (SELECT 1 FROM mcp.call_log WHERE outcome::text = 'tool_error')
		OR EXISTS (SELECT 1 FROM ai.agent_proposal WHERE risk_tier::text = 'low')
	THEN
		RAISE EXCEPTION 'M6: a member to be removed is still in use; see the preflight';
	END IF;
END $$;

-- notifications.delivery_status
DROP INDEX "notifications"."delivery_pending_idx";
DROP INDEX "notifications"."delivery_processing_idx";
DROP INDEX "notifications"."delivery_failed_idx";
DROP INDEX "notifications"."delivery_channel_recent_idx";
DROP INDEX "notifications"."delivery_dead_idx";
ALTER TYPE "notifications"."delivery_status" RENAME TO "delivery_status_retired";
CREATE TYPE "notifications"."delivery_status" AS ENUM('pending', 'processing', 'sent', 'failed', 'dead');
ALTER TABLE "notifications"."notification_deliveries" ALTER COLUMN "status" DROP DEFAULT;
ALTER TABLE "notifications"."notification_deliveries" ALTER COLUMN "status" SET DATA TYPE "notifications"."delivery_status" USING "status"::text::"notifications"."delivery_status";
ALTER TABLE "notifications"."notification_deliveries" ALTER COLUMN "status" SET DEFAULT 'pending';
DROP TYPE "notifications"."delivery_status_retired";
CREATE INDEX "delivery_pending_idx" ON "notifications"."notification_deliveries" USING btree ("next_attempt_at","created_at") WHERE status = 'pending';
CREATE INDEX "delivery_processing_idx" ON "notifications"."notification_deliveries" USING btree ("attempted_at") WHERE status = 'processing';
CREATE INDEX "delivery_failed_idx" ON "notifications"."notification_deliveries" USING btree ("created_at") WHERE status = 'failed';
CREATE INDEX "delivery_channel_recent_idx" ON "notifications"."notification_deliveries" USING btree ("channel","created_at" DESC NULLS LAST) WHERE status IN ('sent', 'failed', 'dead');
CREATE INDEX "delivery_dead_idx" ON "notifications"."notification_deliveries" USING btree ("channel","created_at" DESC NULLS LAST) WHERE status = 'dead';

-- mcp.mcp_call_outcome
ALTER TABLE "mcp"."call_log" DROP CONSTRAINT "mcp_call_stage_outcome";
ALTER TABLE "mcp"."call_log" DROP CONSTRAINT "mcp_call_query_scope";
ALTER TYPE "mcp"."mcp_call_outcome" RENAME TO "mcp_call_outcome_retired";
CREATE TYPE "mcp"."mcp_call_outcome" AS ENUM('ok', 'empty', 'invalid_args', 'not_found', 'snapshot_miss', 'conflict', 'unknown_tool', 'threw', 'unknown_method', 'bad_envelope', 'parse_error', 'unsupported_version', 'forbidden_origin', 'rate_limited', 'unauthorized', 'unconfigured', 'internal_error');
ALTER TABLE "mcp"."call_log" ALTER COLUMN "outcome" SET DATA TYPE "mcp"."mcp_call_outcome" USING "outcome"::text::"mcp"."mcp_call_outcome";
DROP TYPE "mcp"."mcp_call_outcome_retired";
ALTER TABLE "mcp"."call_log" ADD CONSTRAINT "mcp_call_stage_outcome" CHECK (CASE "mcp"."call_log"."stage"
				WHEN 'gate'     THEN "mcp"."call_log"."outcome" IN ('rate_limited','unauthorized','unconfigured','internal_error')
				WHEN 'envelope' THEN "mcp"."call_log"."outcome" IN ('forbidden_origin','unsupported_version','parse_error','bad_envelope','internal_error')
				WHEN 'protocol' THEN "mcp"."call_log"."outcome" IN ('ok','unknown_method','internal_error')
				WHEN 'tool'     THEN "mcp"."call_log"."outcome" IN ('ok','empty','invalid_args','not_found','snapshot_miss','conflict','unknown_tool','threw','internal_error')
			END);
ALTER TABLE "mcp"."call_log" ADD CONSTRAINT "mcp_call_query_scope" CHECK ("mcp"."call_log"."query_text" IS NULL OR "mcp"."call_log"."outcome" = 'empty' OR "mcp"."call_log"."surface" = 'private');

-- ai.agent_proposal_risk_tier
ALTER TYPE "ai"."agent_proposal_risk_tier" RENAME TO "agent_proposal_risk_tier_retired";
CREATE TYPE "ai"."agent_proposal_risk_tier" AS ENUM('medium', 'high');
ALTER TABLE "ai"."agent_proposal" ALTER COLUMN "risk_tier" DROP DEFAULT;
ALTER TABLE "ai"."agent_proposal" ALTER COLUMN "risk_tier" SET DATA TYPE "ai"."agent_proposal_risk_tier" USING "risk_tier"::text::"ai"."agent_proposal_risk_tier";
ALTER TABLE "ai"."agent_proposal" ALTER COLUMN "risk_tier" SET DEFAULT 'medium';
DROP TYPE "ai"."agent_proposal_risk_tier_retired";

COMMIT;
