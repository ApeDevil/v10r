-- POE Stage 8A (R-1): the retrieval document's graph mirror state, write lease and generation.
-- Manifest: docs/blueprint/architecture/pattern-ontology-engineering/migration-manifest.md (M1).
--
-- Additive. Existing rows keep graph_mirror NULL (legacy: possibly mirrored, never "nothing"),
-- graph_generation 0 and no lease. No data is converted.
--
-- Locks: ADD COLUMN with no default or a constant default is a catalog change (brief ACCESS
-- EXCLUSIVE). The CHECKs are added NOT VALID (no scan under that lock) and validated after
-- (SHARE UPDATE EXCLUSIVE: reads and writes continue). The partial index is small (no row is
-- pending yet) and is built inside the transaction.
--
-- Release order: apply BEFORE deploying the Stage 8A application (it writes these columns).
-- Recovery: the transaction is all-or-nothing; rerunning after success fails on the existing
-- type (preflight reports "already applied").

BEGIN;

CREATE TYPE "retrieval"."document_graph_mirror" AS ENUM('skipped', 'writing', 'written', 'failed', 'pending_removal', 'removed');
ALTER TABLE "retrieval"."document" ADD COLUMN "graph_mirror" "retrieval"."document_graph_mirror";
ALTER TABLE "retrieval"."document" ADD COLUMN "graph_write_lease_until" timestamp with time zone;
ALTER TABLE "retrieval"."document" ADD COLUMN "graph_generation" integer DEFAULT 0 NOT NULL;
CREATE INDEX "document_graph_pending_idx" ON "retrieval"."document" USING btree ("id") WHERE graph_mirror = 'pending_removal';
ALTER TABLE "retrieval"."document" ADD CONSTRAINT "document_graph_mirror_lifecycle" CHECK ("retrieval"."document"."graph_mirror" IS NULL OR ("retrieval"."document"."deleted_at" IS NULL AND "retrieval"."document"."graph_mirror" IN ('skipped', 'writing', 'written', 'failed')) OR ("retrieval"."document"."deleted_at" IS NOT NULL AND "retrieval"."document"."graph_mirror" IN ('skipped', 'pending_removal', 'removed'))) NOT VALID;
ALTER TABLE "retrieval"."document" ADD CONSTRAINT "document_graph_write_lease" CHECK ("retrieval"."document"."graph_write_lease_until" IS NULL OR "retrieval"."document"."graph_mirror" IN ('writing', 'pending_removal')) NOT VALID;

COMMIT;

ALTER TABLE "retrieval"."document" VALIDATE CONSTRAINT "document_graph_mirror_lifecycle";
ALTER TABLE "retrieval"."document" VALIDATE CONSTRAINT "document_graph_write_lease";
