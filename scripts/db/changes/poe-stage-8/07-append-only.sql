-- POE Stage 8B: append-only provenance (P-23) and, since Stage 8C, actor-attribution transitions
-- (M7). The same file every database gets.
-- Manifest: docs/blueprint/architecture/pattern-ontology-engineering/migration-manifest.md (M7).
--
-- Locks: CREATE TRIGGER takes SHARE ROW EXCLUSIVE on each table for a moment. Idempotent.
-- Release order: after M2 (the triggers name the attribution columns) and after the Stage 8B
-- application (erasure writes the erase-only actor columns the trigger permits). Recovery: rerun;
-- to withdraw, DROP TRIGGER … and DROP FUNCTION admin.enforce_append_only().

SET client_min_messages = warning;
\ir ../../../../src/lib/server/db/supplements.sql
