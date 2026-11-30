-- POE Stage 8B: composite ownership and parent constraints (P-4, P-5, P-6, P-7) (M4).
-- Manifest: docs/blueprint/architecture/pattern-ontology-engineering/migration-manifest.md (M4).
--
-- Prerequisite: M3 (the referenced unique keys) and M2 (blog_post_folder_needs_author).
--
-- Conversion: one column is added and filled, `ai.agent_proposal.user_id`, from the proposal's
-- conversation (a recorded fact: the conversation's owner). Nothing else is rewritten. A row
-- whose stored owner or parent disagrees with its referent (the preflight's violation_* counts)
-- makes VALIDATE fail: an owner anomaly is investigated and decided on, never silently accepted.
--
-- Each single-column FK is replaced by its composite. Placement FKs whose single-column form was
-- ON DELETE SET NULL become NO ACTION (desk.file, blog.post, blog.asset): Postgres cannot null
-- only one column of a composite FK in a form drizzle-kit keeps, so the application moves a
-- folder's rows to root before deleting it (deleteFolder, deletePostFolder, deleteAssetFolder,
-- account erasure).
--
-- Locks: ADD CONSTRAINT … NOT VALID takes SHARE ROW EXCLUSIVE on both tables for a moment, no
-- scan. VALIDATE runs after the commit under SHARE UPDATE EXCLUSIVE (reads and writes continue).
-- The proposal backfill updates every proposal row (small table) inside the transaction.
-- Window: between COMMIT and the last VALIDATE, the old single-column FKs are already gone and
-- the new ones are enforced for new writes (NOT VALID only skips the existing-row scan).
-- Release order: after M3; BEFORE the Stage 8B application (it writes agent_proposal.user_id and
-- relies on the composite FKs). The old application keeps working on this schema except for
-- proposal inserts (user_id NOT NULL): deploy the application immediately after M4, or run M4
-- in the maintenance window of the release.
-- Recovery: the transaction is all-or-nothing. A failed VALIDATE leaves that constraint NOT VALID
-- (still enforced for new rows); resolve the anomaly, then rerun the VALIDATE statements.

BEGIN;

-- P-7: the proposal's owner, explicit.
ALTER TABLE "ai"."agent_proposal" ADD COLUMN "user_id" text;
UPDATE "ai"."agent_proposal" p SET "user_id" = c."user_id" FROM "ai"."conversation" c WHERE c."id" = p."conversation_id";
ALTER TABLE "ai"."agent_proposal" ALTER COLUMN "user_id" SET NOT NULL;
ALTER TABLE "ai"."agent_proposal" ADD CONSTRAINT "agent_proposal_id_owner_key" UNIQUE ("id", "user_id");
CREATE INDEX "agent_proposal_user_idx" ON "ai"."agent_proposal" USING btree ("user_id");
CREATE INDEX "agent_proposal_message_idx" ON "ai"."agent_proposal" USING btree ("message_id");
-- P-8: redundant with the primary key; exactly-once is markExecuting's conditional UPDATE.
DROP INDEX "ai"."agent_proposal_exec_unique_idx";

ALTER TABLE "ai"."agent_proposal" DROP CONSTRAINT "agent_proposal_conversation_id_conversation_id_fk";
ALTER TABLE "ai"."agent_proposal" DROP CONSTRAINT "agent_proposal_message_id_message_id_fk";
ALTER TABLE "ai"."agent_proposal" ADD CONSTRAINT "agent_proposal_conversation_owner_fk" FOREIGN KEY ("conversation_id","user_id") REFERENCES "ai"."conversation"("id","user_id") ON DELETE cascade ON UPDATE no action NOT VALID;
ALTER TABLE "ai"."agent_proposal" ADD CONSTRAINT "agent_proposal_message_conversation_fk" FOREIGN KEY ("message_id","conversation_id") REFERENCES "ai"."message"("id","conversation_id") ON DELETE cascade ON UPDATE no action NOT VALID;
ALTER TABLE "ai"."agent_proposal" ADD CONSTRAINT "agent_proposal_owner_acts" CHECK (("ai"."agent_proposal"."approved_by" IS NULL OR "ai"."agent_proposal"."approved_by" = "ai"."agent_proposal"."user_id") AND ("ai"."agent_proposal"."reverted_by" IS NULL OR "ai"."agent_proposal"."reverted_by" = "ai"."agent_proposal"."user_id")) NOT VALID;

ALTER TABLE "ai"."agent_external_operation" DROP CONSTRAINT "agent_external_operation_proposal_id_agent_proposal_id_fk";
ALTER TABLE "ai"."agent_external_operation" DROP CONSTRAINT "agent_external_operation_user_id_user_id_fk";
ALTER TABLE "ai"."agent_external_operation" ADD CONSTRAINT "agent_external_operation_proposal_owner_fk" FOREIGN KEY ("proposal_id","user_id") REFERENCES "ai"."agent_proposal"("id","user_id") ON DELETE cascade ON UPDATE no action NOT VALID;

ALTER TABLE "ai"."turn" DROP CONSTRAINT "turn_message_id_message_id_fk";
ALTER TABLE "ai"."turn" DROP CONSTRAINT "turn_conversation_id_conversation_id_fk";
ALTER TABLE "ai"."turn" DROP CONSTRAINT "turn_user_id_user_id_fk";
ALTER TABLE "ai"."turn" ADD CONSTRAINT "turn_message_conversation_fk" FOREIGN KEY ("message_id","conversation_id") REFERENCES "ai"."message"("id","conversation_id") ON DELETE cascade ON UPDATE no action NOT VALID;
ALTER TABLE "ai"."turn" ADD CONSTRAINT "turn_conversation_owner_fk" FOREIGN KEY ("conversation_id","user_id") REFERENCES "ai"."conversation"("id","user_id") ON DELETE cascade ON UPDATE no action NOT VALID;

ALTER TABLE "ai"."model_call" DROP CONSTRAINT "model_call_conversation_id_conversation_id_fk";
ALTER TABLE "ai"."model_call" DROP CONSTRAINT "model_call_message_id_message_id_fk";
ALTER TABLE "ai"."model_call" ADD CONSTRAINT "model_call_message_conversation_fk" FOREIGN KEY ("message_id","conversation_id") REFERENCES "ai"."message"("id","conversation_id") ON DELETE cascade ON UPDATE no action NOT VALID;

ALTER TABLE "retrieval"."chunk" DROP CONSTRAINT "chunk_document_id_document_id_fk";
ALTER TABLE "retrieval"."chunk" ADD CONSTRAINT "chunk_document_owner_fk" FOREIGN KEY ("document_id","user_id") REFERENCES "retrieval"."document"("id","user_id") ON DELETE cascade ON UPDATE no action NOT VALID;
ALTER TABLE "retrieval"."corpus_map" DROP CONSTRAINT "corpus_map_collection_id_collection_id_fk";
ALTER TABLE "retrieval"."corpus_map" ADD CONSTRAINT "corpus_map_collection_owner_fk" FOREIGN KEY ("collection_id","user_id") REFERENCES "retrieval"."collection"("id","user_id") ON DELETE cascade ON UPDATE no action NOT VALID;

ALTER TABLE "blog"."published_revision" DROP CONSTRAINT "published_revision_revision_id_revision_id_fk";
ALTER TABLE "blog"."published_revision" ADD CONSTRAINT "blog_published_revision_revision_fk" FOREIGN KEY ("revision_id","post_id","locale") REFERENCES "blog"."revision"("id","post_id","locale") ON DELETE restrict ON UPDATE no action NOT VALID;

ALTER TABLE "desk"."folder" DROP CONSTRAINT "folder_parent_id_folder_id_fk";
ALTER TABLE "desk"."folder" ADD CONSTRAINT "desk_folder_parent_owner_fk" FOREIGN KEY ("parent_id","user_id") REFERENCES "desk"."folder"("id","user_id") ON DELETE cascade ON UPDATE no action NOT VALID;
ALTER TABLE "desk"."file" DROP CONSTRAINT "file_folder_id_folder_id_fk";
ALTER TABLE "desk"."file" ADD CONSTRAINT "desk_file_folder_owner_fk" FOREIGN KEY ("folder_id","user_id") REFERENCES "desk"."folder"("id","user_id") ON DELETE no action ON UPDATE no action NOT VALID;
ALTER TABLE "desk"."workspace_active" DROP CONSTRAINT "workspace_active_workspace_id_workspace_id_fk";
ALTER TABLE "desk"."workspace_active" ADD CONSTRAINT "desk_workspace_active_workspace_owner_fk" FOREIGN KEY ("workspace_id","user_id") REFERENCES "desk"."workspace"("id","user_id") ON DELETE cascade ON UPDATE no action NOT VALID;

ALTER TABLE "blog"."post_folder" DROP CONSTRAINT "post_folder_parent_id_post_folder_id_fk";
ALTER TABLE "blog"."post_folder" ADD CONSTRAINT "blog_post_folder_parent_owner_fk" FOREIGN KEY ("parent_id","user_id") REFERENCES "blog"."post_folder"("id","user_id") ON DELETE cascade ON UPDATE no action NOT VALID;
ALTER TABLE "blog"."asset_folder" DROP CONSTRAINT "asset_folder_parent_id_asset_folder_id_fk";
ALTER TABLE "blog"."asset_folder" ADD CONSTRAINT "blog_asset_folder_parent_owner_fk" FOREIGN KEY ("parent_id","user_id") REFERENCES "blog"."asset_folder"("id","user_id") ON DELETE cascade ON UPDATE no action NOT VALID;
ALTER TABLE "blog"."post" DROP CONSTRAINT "post_folder_id_post_folder_id_fk";
ALTER TABLE "blog"."post" ADD CONSTRAINT "blog_post_folder_owner_fk" FOREIGN KEY ("folder_id","author_id") REFERENCES "blog"."post_folder"("id","user_id") ON DELETE no action ON UPDATE no action NOT VALID;
ALTER TABLE "blog"."asset" DROP CONSTRAINT "asset_folder_id_asset_folder_id_fk";
ALTER TABLE "blog"."asset" ADD CONSTRAINT "blog_asset_folder_owner_fk" FOREIGN KEY ("folder_id","uploader_id") REFERENCES "blog"."asset_folder"("id","user_id") ON DELETE no action ON UPDATE no action NOT VALID;
ALTER TABLE "blog"."asset" ADD CONSTRAINT "blog_asset_folder_needs_uploader" CHECK ("blog"."asset"."folder_id" IS NULL OR "blog"."asset"."uploader_id" IS NOT NULL) NOT VALID;

COMMIT;

ALTER TABLE "ai"."agent_proposal" VALIDATE CONSTRAINT "agent_proposal_conversation_owner_fk";
ALTER TABLE "ai"."agent_proposal" VALIDATE CONSTRAINT "agent_proposal_message_conversation_fk";
ALTER TABLE "ai"."agent_proposal" VALIDATE CONSTRAINT "agent_proposal_owner_acts";
ALTER TABLE "ai"."agent_external_operation" VALIDATE CONSTRAINT "agent_external_operation_proposal_owner_fk";
ALTER TABLE "ai"."turn" VALIDATE CONSTRAINT "turn_message_conversation_fk";
ALTER TABLE "ai"."turn" VALIDATE CONSTRAINT "turn_conversation_owner_fk";
ALTER TABLE "ai"."model_call" VALIDATE CONSTRAINT "model_call_message_conversation_fk";
ALTER TABLE "retrieval"."chunk" VALIDATE CONSTRAINT "chunk_document_owner_fk";
ALTER TABLE "retrieval"."corpus_map" VALIDATE CONSTRAINT "corpus_map_collection_owner_fk";
ALTER TABLE "blog"."published_revision" VALIDATE CONSTRAINT "blog_published_revision_revision_fk";
ALTER TABLE "desk"."folder" VALIDATE CONSTRAINT "desk_folder_parent_owner_fk";
ALTER TABLE "desk"."file" VALIDATE CONSTRAINT "desk_file_folder_owner_fk";
ALTER TABLE "desk"."workspace_active" VALIDATE CONSTRAINT "desk_workspace_active_workspace_owner_fk";
ALTER TABLE "blog"."post_folder" VALIDATE CONSTRAINT "blog_post_folder_parent_owner_fk";
ALTER TABLE "blog"."asset_folder" VALIDATE CONSTRAINT "blog_asset_folder_parent_owner_fk";
ALTER TABLE "blog"."post" VALIDATE CONSTRAINT "blog_post_folder_owner_fk";
ALTER TABLE "blog"."asset" VALIDATE CONSTRAINT "blog_asset_folder_owner_fk";
ALTER TABLE "blog"."asset" VALIDATE CONSTRAINT "blog_asset_folder_needs_uploader";
