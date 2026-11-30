-- POE Stage 8B: append-only provenance (P-23) (M7). The same file every database gets.
-- Manifest: docs/blueprint/architecture/pattern-ontology-engineering/migration-manifest.md (M7).
--
-- Locks: CREATE TRIGGER takes SHARE ROW EXCLUSIVE on each table for a moment. Idempotent.
-- Release order: after M2 (the revision trigger names author_attribution) and after the Stage 8B
-- application (erasure writes the erase-only actor columns the trigger permits). Recovery: rerun;
-- to withdraw, DROP TRIGGER … and DROP FUNCTION admin.enforce_append_only().

SET client_min_messages = warning;
\ir ../../../../src/lib/server/db/supplements.sql
