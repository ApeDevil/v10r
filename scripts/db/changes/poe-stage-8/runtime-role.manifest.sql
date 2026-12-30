-- Runtime role privilege MANIFEST: the exact, approved effective privileges of the application's
-- database login after the Stage 8 migrations (ApeDevil's rulings, 2026-12-01). Included (\ir) by
-- runtime-role.grant.sql, runtime-role.verify.sql and the privilege fence; never run alone.
--
-- One row per application table, nothing implied by a schema-wide grant: the grant script
-- revokes everything first and grants exactly these rows, and the verify script fails on any
-- table whose EFFECTIVE privileges (has_table_privilege, so PUBLIC and inherited grants count)
-- differ, including a table that is missing here. TRUNCATE, REFERENCES and TRIGGER are never
-- granted. No default privileges: a table a later migration adds gets nothing until it is added
-- here and the grant script runs (privilege-fence.gate.test.ts keeps this list equal to the
-- Drizzle schema).
--
-- Exceptions to SELECT, INSERT, UPDATE, DELETE (rulings 2026-12-01):
--   admin.audit_log     SELECT, INSERT, DELETE: append-only for UPDATE (trigger kept); DELETE
--                       stays for the weekly retention job (jobs/audit-log-retention.ts, 365 days).
--                       Ruled by ApeDevil 2026-12-01 (decision card); same deferral as below.
--   jobs.job_execution  SELECT, INSERT, DELETE: append-only for UPDATE (trigger kept); DELETE
--                       stays for the retention job (jobs/log-cleanup.ts). The runtime role can
--                       therefore delete rows OUTSIDE the retention window too: an age-limited
--                       delete or a restricted retention operation is deferred to a later
--                       security-hardening initiative.
-- Sequences: USAGE only on the sequences behind `serial` columns (identity columns need none).
-- Schemas: USAGE on the application schemas and `public` (pgvector's type and operators live
-- there); CREATE nowhere. Database: CONNECT only (TEMPORARY and CONNECT are revoked from PUBLIC).
\if :{?runtime_role}
\else
\set runtime_role v10r_app_poe_20261201
\endif
SELECT set_config('v10r.runtime_role', :'runtime_role', false) IS NOT NULL AS runtime_role_set \gset

SET client_min_messages = warning;
DROP TABLE IF EXISTS pg_temp.runtime_schema, pg_temp.runtime_manifest, pg_temp.runtime_sequence;
RESET client_min_messages;
CREATE TEMP TABLE runtime_schema (schema_name text PRIMARY KEY);
INSERT INTO runtime_schema VALUES
	('admin'), ('ai'), ('analytics'), ('auth'), ('blog'), ('dbops'), ('desk'), ('feedback'), ('image'), ('jobs'),
	('mcp'), ('name_check'), ('notifications'), ('personalization'), ('retrieval'), ('showcase'),
	('tribe');

CREATE TEMP TABLE runtime_manifest (relation text PRIMARY KEY, privileges text NOT NULL);
INSERT INTO runtime_manifest (relation, privileges) VALUES
	('admin.announcement_dismissals', 'SELECT,INSERT,UPDATE,DELETE'),
	('admin.announcements', 'SELECT,INSERT,UPDATE,DELETE'),
	('admin.audit_log', 'SELECT,INSERT,DELETE'),
	('ai.agent_external_operation', 'SELECT,INSERT,UPDATE,DELETE'),
	('ai.agent_proposal', 'SELECT,INSERT,UPDATE,DELETE'),
	('ai.agent_proposal_revert_step', 'SELECT,INSERT,UPDATE,DELETE'),
	('ai.agent_proposal_step', 'SELECT,INSERT,UPDATE,DELETE'),
	('ai.conversation', 'SELECT,INSERT,UPDATE,DELETE'),
	('ai.mcp_peer', 'SELECT,INSERT,UPDATE,DELETE'),
	('ai.mcp_peer_tool', 'SELECT,INSERT,UPDATE,DELETE'),
	('ai.message', 'SELECT,INSERT,UPDATE,DELETE'),
	('ai.model_call', 'SELECT,INSERT,UPDATE,DELETE'),
	('ai.provider_connection', 'SELECT,INSERT,UPDATE,DELETE'),
	('ai.tool_call', 'SELECT,INSERT,UPDATE,DELETE'),
	('ai.turn', 'SELECT,INSERT,UPDATE,DELETE'),
	('analytics.bot_hits', 'SELECT,INSERT,UPDATE,DELETE'),
	('analytics.bot_ip_ranges', 'SELECT,INSERT,UPDATE,DELETE'),
	('analytics.consent_events', 'SELECT,INSERT,UPDATE,DELETE'),
	('analytics.crawler_census', 'SELECT,INSERT,UPDATE,DELETE'),
	('analytics.daily_page_stats', 'SELECT,INSERT,UPDATE,DELETE'),
	('analytics.datacenter_ip_ranges', 'SELECT,INSERT,UPDATE,DELETE'),
	('analytics.events', 'SELECT,INSERT,UPDATE,DELETE'),
	('analytics.page_request_counts', 'SELECT,INSERT,UPDATE,DELETE'),
	('analytics.pairing_codes', 'SELECT,INSERT,UPDATE,DELETE'),
	('analytics.sessions', 'SELECT,INSERT,UPDATE,DELETE'),
	('analytics.user_events', 'SELECT,INSERT,UPDATE,DELETE'),
	('analytics.visitor_day_salts', 'SELECT,INSERT,DELETE'),
	('auth.account', 'SELECT,INSERT,UPDATE,DELETE'),
	('auth.account_recovery_code', 'SELECT,INSERT,DELETE'),
	('auth.device_sign_in', 'SELECT,INSERT,UPDATE,DELETE'),
	('auth.grant', 'SELECT,INSERT,UPDATE,DELETE'),
	('auth.grant_request', 'SELECT,INSERT,UPDATE,DELETE'),
	('auth.jwks', 'SELECT,INSERT,UPDATE,DELETE'),
	('auth.oauth_access_token', 'SELECT,INSERT,UPDATE,DELETE'),
	('auth.oauth_client', 'SELECT,INSERT,UPDATE,DELETE'),
	('auth.oauth_client_assertion', 'SELECT,INSERT,UPDATE,DELETE'),
	('auth.oauth_client_resource', 'SELECT,INSERT,UPDATE,DELETE'),
	('auth.oauth_consent', 'SELECT,INSERT,UPDATE,DELETE'),
	('auth.oauth_refresh_token', 'SELECT,INSERT,UPDATE,DELETE'),
	('auth.oauth_resource', 'SELECT,INSERT,UPDATE,DELETE'),
	('auth.passkey', 'SELECT,INSERT,UPDATE,DELETE'),
	('auth.session', 'SELECT,INSERT,UPDATE,DELETE'),
	('auth.two_factor', 'SELECT,INSERT,UPDATE,DELETE'),
	('auth.user', 'SELECT,INSERT,UPDATE,DELETE'),
	('auth.verification', 'SELECT,INSERT,UPDATE,DELETE'),
	('blog.asset', 'SELECT,INSERT,UPDATE,DELETE'),
	('blog.asset_folder', 'SELECT,INSERT,UPDATE,DELETE'),
	('blog.comment', 'SELECT,INSERT,UPDATE,DELETE'),
	('blog.domain', 'SELECT,INSERT,UPDATE,DELETE'),
	('blog.post', 'SELECT,INSERT,UPDATE,DELETE'),
	('blog.post_asset', 'SELECT,INSERT,UPDATE,DELETE'),
	('blog.post_folder', 'SELECT,INSERT,UPDATE,DELETE'),
	('blog.post_tag', 'SELECT,INSERT,UPDATE,DELETE'),
	('blog.published_revision', 'SELECT,INSERT,UPDATE,DELETE'),
	('blog.revision', 'SELECT,INSERT,UPDATE,DELETE'),
	('blog.tag', 'SELECT,INSERT,UPDATE,DELETE'),
	('dbops.operation', 'SELECT,INSERT,UPDATE,DELETE'),
	('desk.file', 'SELECT,INSERT,UPDATE,DELETE'),
	('desk.file_revision', 'SELECT,INSERT,UPDATE,DELETE'),
	('desk.folder', 'SELECT,INSERT,UPDATE,DELETE'),
	('desk.markdown', 'SELECT,INSERT,UPDATE,DELETE'),
	('desk.record', 'SELECT,INSERT,UPDATE,DELETE'),
	('desk.spreadsheet', 'SELECT,INSERT,UPDATE,DELETE'),
	('desk.theme', 'SELECT,INSERT,UPDATE,DELETE'),
	('desk.theme_preset', 'SELECT,INSERT,UPDATE,DELETE'),
	('desk.workspace', 'SELECT,INSERT,UPDATE,DELETE'),
	('desk.workspace_active', 'SELECT,INSERT,UPDATE,DELETE'),
	('feedback.development', 'SELECT,INSERT,UPDATE,DELETE'),
	('feedback.feedback', 'SELECT,INSERT,UPDATE,DELETE'),
	('image.ai_proposal', 'SELECT,INSERT,UPDATE,DELETE'),
	('image.asset', 'SELECT,INSERT,UPDATE,DELETE'),
	('image.metadata', 'SELECT,INSERT,UPDATE,DELETE'),
	('image.metadata_tag', 'SELECT,INSERT,UPDATE,DELETE'),
	('image.tag', 'SELECT,INSERT,UPDATE,DELETE'),
	('jobs.job_claim', 'SELECT,INSERT,UPDATE,DELETE'),
	('jobs.job_execution', 'SELECT,INSERT,DELETE'),
	('mcp.call_log', 'SELECT,INSERT,UPDATE,DELETE'),
	('mcp.demo_state', 'SELECT,INSERT,UPDATE,DELETE'),
	('name_check.source_connection', 'SELECT,INSERT,UPDATE,DELETE'),
	('notifications.notification_deliveries', 'SELECT,INSERT,UPDATE,DELETE'),
	('notifications.notification_settings', 'SELECT,INSERT,UPDATE,DELETE'),
	('notifications.notifications', 'SELECT,INSERT,UPDATE,DELETE'),
	('notifications.push_subscriptions', 'SELECT,INSERT,UPDATE,DELETE'),
	('notifications.telegram_verification_tokens', 'SELECT,INSERT,UPDATE,DELETE'),
	('notifications.user_discord_accounts', 'SELECT,INSERT,UPDATE,DELETE'),
	('notifications.user_telegram_accounts', 'SELECT,INSERT,UPDATE,DELETE'),
	('personalization.custom_palettes', 'SELECT,INSERT,UPDATE,DELETE'),
	('personalization.user_preferences', 'SELECT,INSERT,UPDATE,DELETE'),
	('retrieval.chunk', 'SELECT,INSERT,UPDATE,DELETE'),
	('retrieval.collection', 'SELECT,INSERT,UPDATE,DELETE'),
	('retrieval.corpus_map', 'SELECT,INSERT,UPDATE,DELETE'),
	('retrieval.document', 'SELECT,INSERT,UPDATE,DELETE'),
	('retrieval.embedding_model', 'SELECT,INSERT,UPDATE,DELETE'),
	('showcase.audit_log', 'SELECT,INSERT,UPDATE,DELETE'),
	('showcase.collection_shelf', 'SELECT,INSERT,UPDATE,DELETE'),
	('showcase.cross_device_account', 'SELECT,INSERT,UPDATE,DELETE'),
	('showcase.cross_device_challenge', 'SELECT,INSERT,UPDATE,DELETE'),
	('showcase.cross_device_passkey', 'SELECT,INSERT,UPDATE,DELETE'),
	('showcase.cross_device_session', 'SELECT,INSERT,UPDATE,DELETE'),
	('showcase.cross_device_transfer', 'SELECT,INSERT,UPDATE,DELETE'),
	('showcase.cycle_run', 'SELECT,INSERT,UPDATE,DELETE'),
	('showcase.document_vault', 'SELECT,INSERT,UPDATE,DELETE'),
	('showcase.network_registry', 'SELECT,INSERT,UPDATE,DELETE'),
	('showcase.range_booking', 'SELECT,INSERT,UPDATE,DELETE'),
	('showcase.temporal_record', 'SELECT,INSERT,UPDATE,DELETE'),
	('showcase.type_specimen', 'SELECT,INSERT,UPDATE,DELETE'),
	('showcase.type_specimen_history', 'SELECT,INSERT,UPDATE,DELETE'),
	('tribe.age_vote', 'SELECT,INSERT,UPDATE,DELETE'),
	('tribe.decision', 'SELECT,INSERT,UPDATE,DELETE'),
	('tribe.follow', 'SELECT,INSERT,UPDATE,DELETE'),
	('tribe.member', 'SELECT,INSERT,UPDATE,DELETE'),
	('tribe.post', 'SELECT,INSERT,UPDATE,DELETE'),
	('tribe.rating', 'SELECT,INSERT,UPDATE,DELETE'),
	('tribe.report', 'SELECT,INSERT,UPDATE,DELETE'),
	('tribe.tribe', 'SELECT,INSERT,UPDATE,DELETE');

CREATE TEMP TABLE runtime_sequence (sequence_name text PRIMARY KEY);
INSERT INTO runtime_sequence VALUES
	('showcase.audit_log_id_seq'), ('showcase.audit_log_sequence_num_seq'), ('showcase.collection_shelf_id_seq'),
	('showcase.cycle_run_id_seq'), ('showcase.network_registry_id_seq'), ('showcase.range_booking_id_seq'),
	('showcase.temporal_record_id_seq'), ('showcase.type_specimen_history_history_id_seq'),
	('showcase.type_specimen_id_seq');
