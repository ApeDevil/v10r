-- POE Stage 8B: the unique keys that composite ownership FKs reference (M3).
-- Manifest: docs/blueprint/architecture/pattern-ontology-engineering/migration-manifest.md (M3).
--
-- Additive. Each key is a superset of an existing primary key, so it cannot fail on data.
-- Locks: CREATE UNIQUE INDEX CONCURRENTLY (no write lock; cannot run in a transaction, so each
-- statement stands alone), then ADD CONSTRAINT … USING INDEX (a brief catalog lock).
-- Recovery: an interrupted CONCURRENTLY build leaves an INVALID index; drop it and rerun that
-- statement. Every statement is guarded with IF NOT EXISTS where Postgres allows it.

CREATE UNIQUE INDEX CONCURRENTLY IF NOT EXISTS "conversation_id_owner_key" ON "ai"."conversation" ("id", "user_id");
ALTER TABLE "ai"."conversation" ADD CONSTRAINT "conversation_id_owner_key" UNIQUE USING INDEX "conversation_id_owner_key";
CREATE UNIQUE INDEX CONCURRENTLY IF NOT EXISTS "message_id_conversation_key" ON "ai"."message" ("id", "conversation_id");
ALTER TABLE "ai"."message" ADD CONSTRAINT "message_id_conversation_key" UNIQUE USING INDEX "message_id_conversation_key";
CREATE UNIQUE INDEX CONCURRENTLY IF NOT EXISTS "document_id_owner_key" ON "retrieval"."document" ("id", "user_id");
ALTER TABLE "retrieval"."document" ADD CONSTRAINT "document_id_owner_key" UNIQUE USING INDEX "document_id_owner_key";
CREATE UNIQUE INDEX CONCURRENTLY IF NOT EXISTS "collection_id_owner_key" ON "retrieval"."collection" ("id", "user_id");
ALTER TABLE "retrieval"."collection" ADD CONSTRAINT "collection_id_owner_key" UNIQUE USING INDEX "collection_id_owner_key";
CREATE UNIQUE INDEX CONCURRENTLY IF NOT EXISTS "desk_folder_id_owner_key" ON "desk"."folder" ("id", "user_id");
ALTER TABLE "desk"."folder" ADD CONSTRAINT "desk_folder_id_owner_key" UNIQUE USING INDEX "desk_folder_id_owner_key";
CREATE UNIQUE INDEX CONCURRENTLY IF NOT EXISTS "desk_workspace_id_owner_key" ON "desk"."workspace" ("id", "user_id");
ALTER TABLE "desk"."workspace" ADD CONSTRAINT "desk_workspace_id_owner_key" UNIQUE USING INDEX "desk_workspace_id_owner_key";
CREATE UNIQUE INDEX CONCURRENTLY IF NOT EXISTS "blog_post_folder_id_owner_key" ON "blog"."post_folder" ("id", "user_id");
ALTER TABLE "blog"."post_folder" ADD CONSTRAINT "blog_post_folder_id_owner_key" UNIQUE USING INDEX "blog_post_folder_id_owner_key";
CREATE UNIQUE INDEX CONCURRENTLY IF NOT EXISTS "blog_asset_folder_id_owner_key" ON "blog"."asset_folder" ("id", "user_id");
ALTER TABLE "blog"."asset_folder" ADD CONSTRAINT "blog_asset_folder_id_owner_key" UNIQUE USING INDEX "blog_asset_folder_id_owner_key";
CREATE UNIQUE INDEX CONCURRENTLY IF NOT EXISTS "blog_revision_post_locale_key" ON "blog"."revision" ("id", "post_id", "locale");
ALTER TABLE "blog"."revision" ADD CONSTRAINT "blog_revision_post_locale_key" UNIQUE USING INDEX "blog_revision_post_locale_key";
CREATE INDEX CONCURRENTLY IF NOT EXISTS "desk_file_folder_idx" ON "desk"."file" USING btree ("folder_id");
CREATE INDEX CONCURRENTLY IF NOT EXISTS "desk_workspace_active_workspace_idx" ON "desk"."workspace_active" USING btree ("workspace_id");
CREATE INDEX CONCURRENTLY IF NOT EXISTS "model_call_message_idx" ON "ai"."model_call" USING btree ("message_id");
