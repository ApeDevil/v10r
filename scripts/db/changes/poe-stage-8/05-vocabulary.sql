-- POE Stage 8B: vocabularies and identities (M5).
-- Manifest: docs/blueprint/architecture/pattern-ontology-engineering/migration-manifest.md (M5).
--
-- - P-11: `ai.turn.outcome` / `ai.model_call.outcome` are closed sets (TurnOutcome,
--   ModelCallOutcome) stored as text: CHECK them. A value outside the set fails VALIDATE; the
--   preflight lists the distinct values first. No value is rewritten.
-- - P-21: `image.metadata.deleted_at` has no writer; drop it. Refuses if any row carries a value.
-- - R-10: `mcp.call_log.registry_version` always held the registry digest; rename it to
--   `registry_digest`. A rename keeps every historical row (and its length CHECK follows it).
--
-- Locks: CHECK NOT VALID + VALIDATE (no long write lock); DROP COLUMN and RENAME COLUMN are
-- catalog changes under a brief ACCESS EXCLUSIVE lock, no rewrite.
-- Release order: the rename and the drop must land together with the Stage 8B application (it
-- writes `registry_digest` and no longer reads `deleted_at`); the old application fails MCP call
-- logging after the rename. Apply M5 in the release window right before the deploy.
-- Recovery: all-or-nothing transaction; a failed VALIDATE leaves the CHECK NOT VALID (enforced
-- for new rows) until the listed values are decided on.

BEGIN;

DO $$
BEGIN
	IF EXISTS (SELECT 1 FROM image.metadata WHERE deleted_at IS NOT NULL) THEN
		RAISE EXCEPTION 'M5: image.metadata.deleted_at carries values; it was believed unwritten (P-21). Stop and investigate.';
	END IF;
END $$;

ALTER TABLE "ai"."turn" ADD CONSTRAINT "turn_outcome_known" CHECK ("ai"."turn"."outcome" IN ('ok', 'error', 'cancelled', 'awaiting_decision')) NOT VALID;
ALTER TABLE "ai"."model_call" ADD CONSTRAINT "model_call_outcome_known" CHECK ("ai"."model_call"."outcome" IN ('ok', 'error', 'cancelled')) NOT VALID;
ALTER TABLE "image"."metadata" DROP COLUMN "deleted_at";
ALTER TABLE "mcp"."call_log" RENAME COLUMN "registry_version" TO "registry_digest";

COMMIT;

ALTER TABLE "ai"."turn" VALIDATE CONSTRAINT "turn_outcome_known";
ALTER TABLE "ai"."model_call" VALIDATE CONSTRAINT "model_call_outcome_known";
