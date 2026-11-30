-- POE Stage 8D: a graph write whose answer was lost keeps its lease (M10).
-- Manifest: docs/blueprint/architecture/pattern-ontology-engineering/migration-manifest.md (M10).
--
-- R-1 refinement: a failed transport response does not prove the remote Neo4j statement
-- stopped. The 8D application records such a write as `failed` and KEEPS its lease, so cleanup,
-- account erasure and a retry still wait out the settle margin. M1's CHECK allowed a lease only
-- on `writing` and `pending_removal`; this widens it to `failed`. Widening only: every row that
-- satisfied M1's CHECK satisfies this one, and no value is written.
--
-- Locks: DROP/ADD CONSTRAINT take a brief ACCESS EXCLUSIVE lock; NOT VALID + VALIDATE scans
-- under SHARE UPDATE EXCLUSIVE (no write block).
-- Release order: independent of the application version (the old application never writes a
-- lease on `failed`); applied with M8–M9 in the window. Recovery: all-or-nothing transaction;
-- the reverse is M1's CHECK, valid again once no `failed` row holds a lease.

BEGIN;

ALTER TABLE "retrieval"."document" DROP CONSTRAINT IF EXISTS "document_graph_write_lease";
ALTER TABLE "retrieval"."document" ADD CONSTRAINT "document_graph_write_lease" CHECK ("retrieval"."document"."graph_write_lease_until" IS NULL OR "retrieval"."document"."graph_mirror" IN ('writing', 'failed', 'pending_removal')) NOT VALID;

COMMIT;

ALTER TABLE "retrieval"."document" VALIDATE CONSTRAINT "document_graph_write_lease";
