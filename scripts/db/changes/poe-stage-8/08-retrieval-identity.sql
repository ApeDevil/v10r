-- POE Stage 8C: retrieval identity and derivation outcome (M8).
-- Manifest: docs/blueprint/architecture/pattern-ontology-engineering/migration-manifest.md (M8).
--
-- - R-5: a docs document indexes one public resource. `resource_key` names it (locale-bare,
--   `#lib/search/resource-key.ts`), apart from `source_uri` (where the source is read from) and
--   the document id (one ingestion). The backfill is deterministic from what each docs row
--   already holds: `/docs/…` → `doc:/docs/…`, `/workflows/…` → `page:/workflows/…`. A docs row
--   whose `source_uri` fits neither is NOT guessed at: the change refuses and the preflight
--   lists the count. `locale` is the language of the indexed text: `en` for the docs corpus
--   (the corpus is English by construction, `scripts/db/ingest-docs.ts`), null (unknown)
--   everywhere else.
-- - R-2/R-8: `derivation_outcome` records how a derivation actually went (`complete` /
--   `degraded`), apart from the inputs its `derivation_key` names. Existing rows stay null:
--   their outcome was never recorded, and unknown is not complete.
-- - R-12: `corpus_map.derivation_key` keys the map from its contributing sources. Existing
--   maps stay null (built before keys), so the next refresh rebuilds them.
--
-- Locks: CREATE TYPE and ADD COLUMN (nullable, no default) are catalog changes under a brief
-- ACCESS EXCLUSIVE lock, no rewrite. The backfill updates the docs corpus only (a few hundred
-- rows, row locks). CHECK NOT VALID + VALIDATE (SHARE UPDATE EXCLUSIVE, no write block).
-- Release order: apply right before the 8C deploy, with no docs ingest running. After M8 an
-- old-application docs ingest fails the CHECK (it writes no key): it refuses, never corrupts.
-- Recovery: all-or-nothing transaction; the added columns are nullable and the old
-- application never reads them, so app rollback stays compatible while the CHECKs are
-- dropped first (`ALTER TABLE … DROP CONSTRAINT document_docs_resource_key`).

BEGIN;

DO $$
BEGIN
	IF EXISTS (
		SELECT 1 FROM retrieval.document
		WHERE source = 'docs' AND (source_uri IS NULL OR (source_uri NOT LIKE '/docs/%' AND source_uri NOT LIKE '/workflows/%'))
	) THEN
		RAISE EXCEPTION 'M8: a docs document has no derivable resource key (source_uri outside /docs and /workflows). Stop: no key is guessed.';
	END IF;
END $$;

CREATE TYPE "retrieval"."document_derivation_outcome" AS ENUM('complete', 'degraded');
ALTER TABLE "retrieval"."document" ADD COLUMN "resource_key" text;
ALTER TABLE "retrieval"."document" ADD COLUMN "locale" text;
ALTER TABLE "retrieval"."document" ADD COLUMN "derivation_outcome" "retrieval"."document_derivation_outcome";
ALTER TABLE "retrieval"."corpus_map" ADD COLUMN "derivation_key" text;

UPDATE retrieval.document
SET resource_key = CASE WHEN source_uri LIKE '/docs/%' THEN 'doc:' ELSE 'page:' END || source_uri,
	locale = 'en'
WHERE source = 'docs';

ALTER TABLE "retrieval"."document" ADD CONSTRAINT "document_docs_resource_key" CHECK ("retrieval"."document"."source" <> 'docs' OR "retrieval"."document"."resource_key" IS NOT NULL) NOT VALID;
ALTER TABLE "retrieval"."document" ADD CONSTRAINT "document_derivation_outcome_ready" CHECK ("retrieval"."document"."derivation_outcome" IS NULL OR "retrieval"."document"."status" = 'ready') NOT VALID;

COMMIT;

ALTER TABLE "retrieval"."document" VALIDATE CONSTRAINT "document_docs_resource_key";
ALTER TABLE "retrieval"."document" VALIDATE CONSTRAINT "document_derivation_outcome_ready";
