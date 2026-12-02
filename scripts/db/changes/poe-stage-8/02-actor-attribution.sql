-- POE Stage 8B: historical actors are nullable references with an attribution (known, system,
-- erased, unknown), never reassigned. Expiry of a grant request becomes its own status.
-- Manifest: docs/blueprint/architecture/pattern-ontology-engineering/migration-manifest.md (M2).
--
-- Conversion (recorded facts only, nothing inferred):
--   grant.granted_by          NOT NULL today                → 'known'
--   grant revoked, revoker    present                       → 'known'
--   grant revoked, no revoker (erased via SET NULL, or never recorded) → 'unknown'
--   grant_request pending                                   → attribution NULL
--   grant_request resolved, resolver present                → 'known'
--   grant_request resolved, no resolver (an expiry OR an erased admin; never recorded which)
--                                                           → 'unknown', status unchanged
--   blog.post.author_id       NOT NULL today                → 'known'
--   blog.revision without author (erased via SET NULL, or never recorded) → 'unknown'
-- A row that fits no rule (a revoker without revocation, a pending request with a resolver, a
-- resolved request without a time) aborts the transaction: the preflight lists them as violations.
--
-- Locks: the enum ADD VALUE commits first (it cannot be used in the transaction that adds it).
-- ADD COLUMN with a constant default is catalog-only; the UPDATEs touch the few rows of these
-- small admin tables; the CHECKs are added NOT VALID and validated after the commit. The FK
-- action changes (SET NULL → RESTRICT) drop and re-add the constraint NOT VALID, then validate.
--
-- Release order: apply BEFORE the Stage 8B application (it writes the attribution columns).
-- Recovery: the transaction is all-or-nothing. A rerun after success fails on the existing type.

ALTER TYPE "auth"."grant_request_status" ADD VALUE 'expired';

BEGIN;

DO $$
BEGIN
	IF EXISTS (SELECT 1 FROM auth."grant" WHERE revoked_at IS NULL AND revoked_by IS NOT NULL)
		OR EXISTS (SELECT 1 FROM auth.grant_request WHERE status = 'pending' AND (resolved_at IS NOT NULL OR resolved_by IS NOT NULL))
		OR EXISTS (SELECT 1 FROM auth.grant_request WHERE status <> 'pending' AND resolved_at IS NULL)
	THEN
		RAISE EXCEPTION 'M2: rows fit no attribution rule; see the preflight violations';
	END IF;
END $$;

CREATE TYPE "auth"."actor_attribution" AS ENUM('known', 'system', 'erased', 'unknown');

ALTER TABLE "auth"."grant" ALTER COLUMN "granted_by" DROP NOT NULL;
ALTER TABLE "auth"."grant" ADD COLUMN "granted_by_attribution" "auth"."actor_attribution" DEFAULT 'known' NOT NULL;
ALTER TABLE "auth"."grant" ADD COLUMN "revoked_by_attribution" "auth"."actor_attribution";
UPDATE "auth"."grant" SET "revoked_by_attribution" = CASE WHEN "revoked_by" IS NOT NULL THEN 'known' ELSE 'unknown' END::"auth"."actor_attribution"
	WHERE "revoked_at" IS NOT NULL;
ALTER TABLE "auth"."grant" DROP CONSTRAINT "grant_revoked_by_user_id_fk";
ALTER TABLE "auth"."grant" ADD CONSTRAINT "grant_revoked_by_user_id_fk" FOREIGN KEY ("revoked_by") REFERENCES "auth"."user"("id") ON DELETE restrict ON UPDATE no action NOT VALID;
CREATE INDEX "auth_grant_granted_by_idx" ON "auth"."grant" USING btree ("granted_by");
CREATE INDEX "auth_grant_revoked_by_idx" ON "auth"."grant" USING btree ("revoked_by");
ALTER TABLE "auth"."grant" ADD CONSTRAINT "auth_grant_granted_by_attribution" CHECK (("auth"."grant"."granted_by" IS NOT NULL) = ("auth"."grant"."granted_by_attribution" = 'known') AND "auth"."grant"."granted_by_attribution" <> 'system') NOT VALID;
ALTER TABLE "auth"."grant" ADD CONSTRAINT "auth_grant_revoked_by_attribution" CHECK (("auth"."grant"."revoked_at" IS NULL) = ("auth"."grant"."revoked_by_attribution" IS NULL) AND ("auth"."grant"."revoked_by" IS NOT NULL) = ("auth"."grant"."revoked_by_attribution" IS NOT DISTINCT FROM 'known') AND "auth"."grant"."revoked_by_attribution" IS DISTINCT FROM 'system') NOT VALID;

ALTER TABLE "auth"."grant_request" ADD COLUMN "resolved_by_attribution" "auth"."actor_attribution";
UPDATE "auth"."grant_request" SET "resolved_by_attribution" = CASE WHEN "resolved_by" IS NOT NULL THEN 'known' ELSE 'unknown' END::"auth"."actor_attribution"
	WHERE "status" <> 'pending';
ALTER TABLE "auth"."grant_request" DROP CONSTRAINT "grant_request_resolved_by_user_id_fk";
ALTER TABLE "auth"."grant_request" ADD CONSTRAINT "grant_request_resolved_by_user_id_fk" FOREIGN KEY ("resolved_by") REFERENCES "auth"."user"("id") ON DELETE restrict ON UPDATE no action NOT VALID;
CREATE INDEX "auth_grant_request_resolved_by_idx" ON "auth"."grant_request" USING btree ("resolved_by");
ALTER TABLE "auth"."grant_request" ADD CONSTRAINT "auth_grant_request_resolution" CHECK (("auth"."grant_request"."status" = 'pending') = ("auth"."grant_request"."resolved_at" IS NULL) AND ("auth"."grant_request"."resolved_at" IS NULL) = ("auth"."grant_request"."resolved_by_attribution" IS NULL) AND ("auth"."grant_request"."resolved_by" IS NOT NULL) = ("auth"."grant_request"."resolved_by_attribution" IS NOT DISTINCT FROM 'known') AND ("auth"."grant_request"."status" = 'expired') = ("auth"."grant_request"."resolved_by_attribution" IS NOT DISTINCT FROM 'system')) NOT VALID;

ALTER TABLE "blog"."post" ALTER COLUMN "author_id" DROP NOT NULL;
ALTER TABLE "blog"."post" ADD COLUMN "author_attribution" "auth"."actor_attribution" DEFAULT 'known' NOT NULL;
ALTER TABLE "blog"."post" ADD CONSTRAINT "blog_post_author_attribution" CHECK (("blog"."post"."author_id" IS NOT NULL) = ("blog"."post"."author_attribution" = 'known')) NOT VALID;
ALTER TABLE "blog"."post" ADD CONSTRAINT "blog_post_folder_needs_author" CHECK ("blog"."post"."folder_id" IS NULL OR "blog"."post"."author_id" IS NOT NULL) NOT VALID;

ALTER TABLE "blog"."revision" ADD COLUMN "author_attribution" "auth"."actor_attribution" DEFAULT 'known' NOT NULL;
UPDATE "blog"."revision" SET "author_attribution" = 'unknown' WHERE "author_id" IS NULL;
ALTER TABLE "blog"."revision" DROP CONSTRAINT "revision_author_id_user_id_fk";
ALTER TABLE "blog"."revision" ADD CONSTRAINT "revision_author_id_user_id_fk" FOREIGN KEY ("author_id") REFERENCES "auth"."user"("id") ON DELETE restrict ON UPDATE no action NOT VALID;
ALTER TABLE "blog"."revision" ADD CONSTRAINT "blog_revision_author_attribution" CHECK (("blog"."revision"."author_id" IS NOT NULL) = ("blog"."revision"."author_attribution" = 'known')) NOT VALID;

COMMIT;

ALTER TABLE "auth"."grant" VALIDATE CONSTRAINT "grant_revoked_by_user_id_fk";
ALTER TABLE "auth"."grant" VALIDATE CONSTRAINT "auth_grant_granted_by_attribution";
ALTER TABLE "auth"."grant" VALIDATE CONSTRAINT "auth_grant_revoked_by_attribution";
ALTER TABLE "auth"."grant_request" VALIDATE CONSTRAINT "grant_request_resolved_by_user_id_fk";
ALTER TABLE "auth"."grant_request" VALIDATE CONSTRAINT "auth_grant_request_resolution";
ALTER TABLE "blog"."post" VALIDATE CONSTRAINT "blog_post_author_attribution";
ALTER TABLE "blog"."post" VALIDATE CONSTRAINT "blog_post_folder_needs_author";
ALTER TABLE "blog"."revision" VALIDATE CONSTRAINT "revision_author_id_user_id_fk";
ALTER TABLE "blog"."revision" VALIDATE CONSTRAINT "blog_revision_author_attribution";
