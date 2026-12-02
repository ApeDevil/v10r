-- POE Stage 8C: proposal lifecycle coherence, consent scopes, job-run claim (M9).
-- Manifest: docs/blueprint/architecture/pattern-ontology-engineering/migration-manifest.md (M9).
--
-- - P-17: each lifecycle fact of a proposal (approved_at, executed_at, failure_message,
--   rejected_reason, the revert facts) and of its external operation (claim, dispatch,
--   settlement, delivery) exists exactly in the states that imply it. The transitions live in
--   `ai/proposals/lifecycle.ts`; these CHECKs refuse a row no transition makes. No value is
--   written: a historical row that violates one fails VALIDATE, the constraint stays NOT VALID
--   (enforced for new rows) and the preflight's counts go to ApeDevil. A missing timestamp is
--   never invented.
-- - A-2: `agent_proposal.granted_scopes` held the scopes the user CONSENTED to when the plan
--   was shown, not an authorization grant: rename it `consent_scopes`. The rename keeps every row.
-- - S-7: `jobs.job_claim` holds at most one run of a job at a time (lease on the database clock).
--   New and empty; a missing table only means no claims yet.
--
-- Not rewritten: stored external disclosures keep the key `grant: 'once'` under which they
-- were shown (the new vocabulary is `approvalSpan`). A disclosure is the record of the card
-- the user saw; nothing reads that key back.
--
-- Locks: RENAME COLUMN and CREATE TABLE are catalog changes under a brief ACCESS EXCLUSIVE
-- lock, no rewrite. CHECK NOT VALID + VALIDATE (no write block).
-- Release order: the rename must land together with the 8C application (it writes
-- `consent_scopes`); the old application fails creating proposals after the rename. Drain the
-- approve/execute doors (no proposal `executing`, no external operation `claimed` or
-- `dispatched`) before applying, so no in-flight transition crosses the change.
-- Recovery: all-or-nothing transaction; the reverse rename restores the old application.

BEGIN;

ALTER TABLE "ai"."agent_proposal" RENAME COLUMN "granted_scopes" TO "consent_scopes";

CREATE TABLE "jobs"."job_claim" (
	"job_slug" text PRIMARY KEY NOT NULL,
	"claim_token" text NOT NULL,
	"claimed_at" timestamp with time zone DEFAULT now() NOT NULL,
	"lease_until" timestamp with time zone NOT NULL
);

ALTER TABLE "ai"."agent_proposal" ADD CONSTRAINT "agent_proposal_approval_coherent" CHECK (("ai"."agent_proposal"."approved_at" IS NOT NULL) = ("ai"."agent_proposal"."status" IN ('approved', 'executing', 'executed', 'failed'))) NOT VALID;
ALTER TABLE "ai"."agent_proposal" ADD CONSTRAINT "agent_proposal_execution_coherent" CHECK (("ai"."agent_proposal"."executed_at" IS NOT NULL) = ("ai"."agent_proposal"."status" = 'executed')) NOT VALID;
ALTER TABLE "ai"."agent_proposal" ADD CONSTRAINT "agent_proposal_failure_coherent" CHECK (("ai"."agent_proposal"."failure_message" IS NOT NULL) = ("ai"."agent_proposal"."status" = 'failed')) NOT VALID;
ALTER TABLE "ai"."agent_proposal" ADD CONSTRAINT "agent_proposal_rejection_coherent" CHECK ("ai"."agent_proposal"."rejected_reason" IS NULL OR "ai"."agent_proposal"."status" = 'rejected') NOT VALID;
ALTER TABLE "ai"."agent_proposal" ADD CONSTRAINT "agent_proposal_revert_coherent" CHECK (("ai"."agent_proposal"."revert_status" IS NULL OR "ai"."agent_proposal"."status" IN ('executed', 'failed'))
	AND ("ai"."agent_proposal"."reverted_by" IS NULL OR "ai"."agent_proposal"."revert_status" IS NOT NULL)
	AND (("ai"."agent_proposal"."reverted_at" IS NOT NULL) = COALESCE("ai"."agent_proposal"."revert_status" IN ('reverted', 'revert_failed'), false))) NOT VALID;
ALTER TABLE "ai"."agent_external_operation" ADD CONSTRAINT "agent_external_operation_claim_coherent" CHECK ((("ai"."agent_external_operation"."claim_token" IS NULL) = ("ai"."agent_external_operation"."claimed_at" IS NULL))
	AND ("ai"."agent_external_operation"."claimed_at" IS NOT NULL OR "ai"."agent_external_operation"."status" IN ('pending', 'refused'))
	AND ("ai"."agent_external_operation"."status" <> 'pending' OR "ai"."agent_external_operation"."claimed_at" IS NULL)
	AND ("ai"."agent_external_operation"."dispatched_at" IS NULL OR "ai"."agent_external_operation"."claimed_at" IS NOT NULL)
	AND ("ai"."agent_external_operation"."status" <> 'dispatched' OR "ai"."agent_external_operation"."dispatched_at" IS NOT NULL)) NOT VALID;
ALTER TABLE "ai"."agent_external_operation" ADD CONSTRAINT "agent_external_operation_settlement_coherent" CHECK ((("ai"."agent_external_operation"."settled_at" IS NOT NULL) = ("ai"."agent_external_operation"."status" IN ('succeeded', 'failed', 'unknown', 'refused')))
	AND (("ai"."agent_external_operation"."delivery" IS NOT NULL) = ("ai"."agent_external_operation"."status" IN ('succeeded', 'failed', 'unknown', 'refused')))
	AND ("ai"."agent_external_operation"."status" <> 'succeeded' OR ("ai"."agent_external_operation"."dispatched_at" IS NOT NULL AND "ai"."agent_external_operation"."delivery" = 'sent'))
	AND ("ai"."agent_external_operation"."status" <> 'refused' OR "ai"."agent_external_operation"."delivery" = 'not_sent')) NOT VALID;

COMMIT;

ALTER TABLE "ai"."agent_proposal" VALIDATE CONSTRAINT "agent_proposal_approval_coherent";
ALTER TABLE "ai"."agent_proposal" VALIDATE CONSTRAINT "agent_proposal_execution_coherent";
ALTER TABLE "ai"."agent_proposal" VALIDATE CONSTRAINT "agent_proposal_failure_coherent";
ALTER TABLE "ai"."agent_proposal" VALIDATE CONSTRAINT "agent_proposal_rejection_coherent";
ALTER TABLE "ai"."agent_proposal" VALIDATE CONSTRAINT "agent_proposal_revert_coherent";
ALTER TABLE "ai"."agent_external_operation" VALIDATE CONSTRAINT "agent_external_operation_claim_coherent";
ALTER TABLE "ai"."agent_external_operation" VALIDATE CONSTRAINT "agent_external_operation_settlement_coherent";
