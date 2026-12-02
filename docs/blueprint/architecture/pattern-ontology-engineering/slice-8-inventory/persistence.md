# Slice 8 — Persistence ontology inventory

Read-only investigation of `/home/user/v10r` (Postgres via Drizzle, push-only). Paths are relative to
`src/lib/server/db/schema/` unless prefixed. "Observed" = read in the file at file:line. "Inferred" = my
reading of risk; not verified against a live database (no DB connection was made).

Scope counts: **16 Postgres schemas** in `drizzle.config.ts:13-30` (`admin, showcase, image, auth, ai,
retrieval, jobs, mcp, name_check, notifications, analytics, personalization, blog, dbops, desk,
feedback`), **96 tables**, **58 pgEnums**. No table or enum is declared on `public`. Prior record:
`docs/blueprint/architecture/pattern-ontology-engineering/findings.md` F28 already lists some of the
vocabulary drift; this inventory supplies the evidence and widens it.

Legend for (A): PK `text` = app-minted prefixed/random id (`db/id.ts`); `ident` = `integer GENERATED
ALWAYS AS IDENTITY`; `serial`; `uuid` = `uuid defaultRandom`; `cpk` = composite PK. FK actions: C =
cascade, SN = set null, R = restrict, `—` = no FK. Retention: **S:<id>** = rule in
`retention/schedule.ts`; **GC** = swept by a job outside the schedule; **cascade** = dies with a parent;
**acct** = lives until account erasure only; **∞** = nothing ages it out.

---

## (A) Entity table — every table

### admin (`admin/`)
| schema.table | identity | owner column(s) | key relationships | lifecycle / state | authority / derived | retention |
|---|---|---|---|---|---|---|
| admin.announcements | text `ann_…` (announcements.ts:19) | `created_by` text, **no FK** (:38) | — | `active` bool kill switch (:29), `starts_at`/`ends_at` window, `severity` enum | authority | ∞ |
| admin.announcement_dismissals | cpk (announcement_id,user_id) (:67) | `user_id` →user C (:56-58) | →announcements C | `acknowledged_at` NOT NULL, `dismissed_at` NULL for critical (:61-64) — rule app-only | authority | cascade / acct |
| admin.audit_log | ident (audit-log.ts:13) | `actor_id` text **no FK** + `actor_email` denormalized (:19-22) | polymorphic `target_type`/`target_id` free text (:25-28) | insert-only by comment (:2-4), no DB enforcement | provenance record | S:admin-audit-log 365d |

### auth (`auth/`) — Better Auth tables are vendor-shaped (`_better-auth.ts:1-5`)
| schema.table | identity | owner | key relationships | lifecycle / state | authority / derived | retention |
|---|---|---|---|---|---|---|
| auth.user | text (_better-auth.ts:11) | (root) | email UNIQUE (:13) | `banned` nullable bool, `banned_at` **no tz** (:23-25), `two_factor_enabled` mirror | authority; `two_factor_enabled` mirrors `two_factor` row | erasure |
| auth.session | text | `user_id` C (:40-42) | token UNIQUE | `expires_at` no tz | authority | GC `session-cleanup` (jobs/session-cleanup.ts:6) |
| auth.account | text | `user_id` C (:58-60) | (provider_id, account_id) **not unique** | token expiries no tz | authority | acct |
| auth.verification | text | — | `identifier` | `expires_at` no tz; `created_at` nullable | authority | ∞ (no app sweep found) |
| auth.grant | text (grant.ts:16) | `user_id` C; `granted_by` R (:24-26); `revoked_by` SN | partial UNIQUE (user_id,kind) WHERE revoked_at IS NULL (:32) | `revoked_at`, `notified_at` | authority (authz input) | acct |
| auth.grant_request | text | `user_id` C; `resolved_by` SN (:28) | partial UNIQUE (user_id,kind) WHERE pending (:31) | `status` enum; `requested_at`/`resolved_at`; expiry soft-denies with resolved_by NULL (:6-7) | authority | GC soft-deny, rows ∞ |
| auth.jwks | text | — | — | `expires_at` nullable, no tz | authority | ∞ |
| auth.oauth_client | text; `client_id` UNIQUE (oauth-provider.ts:40) | `user_id` C nullable (:49) | | `disabled` bool (:43) | authority | ∞ |
| auth.oauth_resource | text; `identifier` UNIQUE | — | | `disabled` bool, `policy_version` int (:90-93) | authority | ∞ |
| auth.oauth_client_resource | text + UNIQUE(client_id,resource_id) (:111) | — | →oauth_client.client_id C, →oauth_resource.identifier C (FK to non-PK unique) | | authority | cascade |
| auth.oauth_refresh_token | text; token UNIQUE | `user_id` C | →client C, →session SN | `revoked` **timestamp named as bool** (:135), `rotated_at`, `expires_at` no tz | authority | ∞ (expired rows not swept by app) |
| auth.oauth_access_token | text; token UNIQUE | `user_id` C nullable | →client C, →session SN, →refresh C | `revoked` timestamp (:168) | authority | ∞ |
| auth.oauth_consent | text | `user_id` C nullable | →client C | created/updated NOT NULL | authority ("application authorization", naming.md:287) | acct; revoke deletes (auth/application-authorizations.ts:127) |
| auth.oauth_client_assertion | text | — | — | `expires_at` | replay ledger | ∞ (app) |
| auth.passkey | text; UNIQUE credential_id (passkey.ts:37) | `user_id` C | | `last_used_at` tz, `created_at` no tz (mixed in one table) | authority | acct |
| auth.two_factor | text | `user_id` C (**not unique**) (two-factor.ts:19-22) | | `verified`, `locked_until` no tz | authority | acct |

### ai (`ai/`)
| schema.table | identity | owner | key relationships | lifecycle / state | authority / derived | retention |
|---|---|---|---|---|---|---|
| ai.conversation | text (conversation.ts:32) | `user_id` C (:33-35) | | `surface` enum nullable (:42) | authority; `total_input/output_tokens` **cached derived** from model_call (:43-46) | acct / user delete; ∞ otherwise (jobs/ai-telemetry-retention.ts:16) |
| ai.message | text | implicit via conversation | →conversation C | `role` enum, `parts` jsonb | authority (content) | cascade; ∞ |
| ai.agent_proposal | text `prp_` (proposal.ts:81) | **none** — implicit via conversation; `approved_by`/`reverted_by` SN | →conversation C, →message C (message not constrained to same conversation) | `status` 7-state, `revert_status` 3-state, `expires_at`, `approved_at`, `executed_at`, `reverted_at` | authority (state machine) | cascade with message; ∞ |
| ai.agent_proposal_step | cpk (proposal_id,step_index) (proposal-step.ts:59) | via proposal | →proposal C; `created_file_id` untyped ref (:54) | `kind` = outcome ok/failed/conflict (:49) | receipt / provenance | cascade |
| ai.agent_proposal_revert_step | cpk (proposal_id,step_index) | via proposal | composite FK →step C (:81-85) | `kind` reused | receipt | cascade |
| ai.agent_external_operation | PK = proposal_id →proposal C (external-operation.ts:49-51) | `user_id` C (:53-55) **denormalized**, not tied to proposal's conversation owner | `peer_id` text **no FK** (:57) | `status` 7-state, `delivery`, claim/dispatch/settle timestamps, `expires_at` | receipt + execution claim | cascade; ∞ |
| ai.mcp_peer | text slug + CHECK shape (mcp-peer.ts:34,54) | `updated_by` SN | | `revoked_at` (:45), `last_test_outcome` free text (:47) | authority (operator config) | ∞ |
| ai.mcp_peer_tool | cpk (peer_id,remote_name) (:100) | `reviewed_by` SN | →mcp_peer C | `activated_fingerprint` NULL = not active (:90) | authority | cascade |
| ai.provider_connection | PK = `ai_provider` enum (provider-connection.ts:21) | `updated_by` SN | | `enabled`, `is_default` partial UNIQUE + CHECK usable (:32-36); `version` OCC int default 1 | authority | ∞ (config) |
| ai.turn | PK = message_id →message C (turn.ts:47-49) | `user_id` C **denormalized** (:53-56) | →conversation C (not constrained to message's conversation), →proposal SN | `outcome` **text, TS-typed, no CHECK** (:61), `redacted_at` | provenance / derived trace | S:ai-turn-bodies 30d redact, S:ai-turns 180d |
| ai.model_call | text | via conversation | →conversation C, →message C | `outcome` text no CHECK (:123); `provider_id` text (:113) duplicates `ai_provider` enum | derived trace; `surface` **denormalized** (:109) | S:ai-model-calls 180d |
| ai.tool_call | text | via message | →message C, →model_call SN | `status` enum | derived trace | S:ai-tool-calls 180d |

### analytics (`analytics/`)
| schema.table | identity | owner | key relationships | lifecycle / state | authority / derived | retention |
|---|---|---|---|---|---|---|
| analytics.events | ident; `event_id` UNIQUE (events.ts:49) | `visitor_id` hash; `debug_owner_id` SN (:45) | `session_id` **no FK by design** (:27-30) | `event_type`, `consent_tier`; time col `timestamp` | authority (raw) | S:analytics-events 60d |
| analytics.sessions | text | `visitor_id`; `paired_admin_user_id` SN (sessions.ts:45); `debug_owner_id` SN (:67) | | `started_at`/`ended_at`, `human_confirmed_at`, `ip_class` | `page_count`/`exit_path` derived from events; `debug_owner_id` permanent copy of pairing | S:analytics-sessions 60d; pairing NULLed after 2h (jobs/analytics-cleanup.ts:70-73) |
| analytics.user_events | ident; `event_id` UNIQUE | `user_id` C (user-events.ts:58-60) | wall: no visitor_id (:11-19) | `surface`, `event_type` | authority | S:analytics-user-events 180d |
| analytics.consent_events | ident | `visitor_id` | | `action` grant/change, tier before/after | provenance (GDPR Art 7) | S:consent-events 395d |
| analytics.bot_hits | ident | none (by design) | | `status` = **HTTP status int** (bot-hits.ts:121), CHECKs (:134-137) | authority | S:bot-hits 180d |
| analytics.bot_ip_ranges | ident; UNIQUE(source,prefix) | — | | `fetched_at` | **source of a Redis projection** (:141-148) | GC refresh swap (jobs/bot-ranges-refresh.ts:110) |
| analytics.datacenter_ip_ranges | ident; UNIQUE(source,prefix) | — | | `fetched_at` | reference data; `sessions.ip_class` derived from it | GC refresh swap (:139) |
| analytics.daily_page_stats | ident; UNIQUE(date,path) (aggregates.ts:29) | — | none to events (projection) | `date` (string mode) | **derived rollup** of events+sessions; source only in comment | S:analytics-aggregates 365d |
| analytics.pairing_codes | text code + CHECK format (pairing-codes.ts:16,27) | `admin_user_id` C (:17-19) | →sessions SN | `expires_at`, `consumed_at`, `attempt_count` CHECK ≤5 | authority (ephemeral) | GC 1h/7d (analytics-cleanup.ts:63-67) |

### blog (`blog/`)
| schema.table | identity | owner | key relationships | lifecycle / state | authority / derived | retention |
|---|---|---|---|---|---|---|
| blog.domain | text; slug UNIQUE+CHECK (post.ts:31-32) | — | | — | taxonomy | ∞ |
| blog.post | text; slug UNIQUE WHERE deleted_at IS NULL (:63) | `author_id` R (:44-46) — **owner and byline at once** | →domain SN, →post_folder SN | `status` draft/published/archived + `deleted_at` + `published_at`; `source_path` file-as-source (:58) | authority (or file-derived when source_path set) | ∞ (soft delete never swept) |
| blog.post_folder | text; UNIQUE(user_id,parent_id,name) NND (post-folder.ts:29) | `user_id` C | self-FK C | — | authority | acct |
| blog.revision | text; UNIQUE(post_id,locale,revision_number) (revision.ts:55) | `author_id` SN | →post C | immutable by comment (:2-3); `content_hash`, `source_content_hash`, `translated_by` free text (:42) | authority; `rendered_html`, `search_vector` **derived caches** (:29,50) | ∞ |
| blog.published_revision | cpk (post_id,locale) (published-revision.ts:23) | via post | →post C, →revision R — **revision not constrained to same post/locale** | pointer | derived pointer (authority for "what is live") | cascade |
| blog.comment | text; UNIQUE(author_id,post_id,client_nonce) (comment.ts:51) | `author_id` R (:32-34); `hidden_by` SN | composite FK (post_id,locale)→published_revision R (:46-50) | `status` visible/hidden/removed + `deleted_at` + `hidden_at` + `edited_at` | authority | erasure hard-deletes (privacy/mutations.ts:148) |
| blog.tag | text; slug UNIQUE+CHECK | — | | — | taxonomy | ∞ |
| blog.post_tag | cpk | via post | →post C, →tag C | | junction | cascade |
| blog.asset | text; storage_key UNIQUE (asset.ts:30) | `uploader_id` SN (:17) | →asset_folder SN | `created_at` only | authority (blob metadata) | ∞; R2 orphans GC (jobs/blog-orphan-reaper.ts) |
| blog.asset_folder | text; UNIQUE(user_id,parent_id,name) NND | `user_id` C | self-FK C | | authority | acct |
| blog.post_asset | cpk | via post | →post C, →asset R | | junction | cascade |

### dbops / jobs / mcp / name_check
| schema.table | identity | owner | key relationships | lifecycle / state | authority / derived | retention |
|---|---|---|---|---|---|---|
| dbops.operation | text `dbr_` (operation.ts:30) | `actor_id`/`actor_email` text **no FK** (:45-46) | Neon ids text | `status` 5-state default `running` (:32), partial UNIQUE active per kind (:62-64), idempotency UNIQUE (:66-68), lease | process ledger | ∞ (reaper fails, never deletes) |
| jobs.job_execution | ident | — | `job_slug` text (registry key, no FK) | `status` success/failure, `trigger`; insert-only by comment | provenance log | S:job-executions 90d |
| mcp.call_log | ident | none (by design, call-log.ts:15-29) | — | `stage`/`outcome` tagged-union CHECK (:412-420) + 18 more CHECKs | telemetry | S:mcp-call-text 30d redact, S:mcp-call-log 90d |
| mcp.demo_state | text singleton + CHECK (demo-state.ts:25,46) | `updated_by` text no FK | history in admin.audit_log | `version` monotonic | authority | ∞ (one row) |
| name_check.source_connection | PK = `name_source_vendor` enum (source-connection.ts:24) | `updated_by` SN | | `enabled`, `version` OCC default 1, CHECKs (:38-50) | authority | ∞ (config) |

### desk (`desk/`)
| schema.table | identity | owner | key relationships | lifecycle / state | authority / derived | retention |
|---|---|---|---|---|---|---|
| desk.file | text (file.ts:19) | `user_id` C | →folder SN (folder not constrained to same user); `origin_tool_call_id` **untyped ref** (:44) | `type` enum, `deleted_at` soft delete | authority (registry) | S:desk-trash 30d (trashed only) |
| desk.folder | text; UNIQUE(user_id,parent_id,name) NND (folder.ts:33) | `user_id` C | self-FK C (parent not constrained to same user) | | authority | acct |
| desk.spreadsheet | text | `user_id` C **duplicate of file.user_id** | →file C; `file_id` **index only, not UNIQUE** (spreadsheet.ts:27-29,47) | `version` OCC default 0; `deleted_at` **mirror of file.deleted_at** (:40-41); `name` duplicates file.name (:33) | detail (content authority) | cascade |
| desk.markdown | text | `user_id` C dup | →file C; not UNIQUE (markdown.ts:17-19,33) | `version` default 0; `deleted_at` mirror (:27-28) | detail | cascade |
| desk.record | text `rcd_` | `user_id` C dup | →file C; not UNIQUE (record.ts:26-28,42) | `version` default 0; `deleted_at` mirror (:36-37) | detail | cascade |
| desk.file_revision | text `drv_` | `user_id` C | `file_id` **untyped ref by design** (revision.ts:10-16,37) | `source` ai/user, `reason` overwrite/delete; `file_type` copied | pre-image provenance | S:desk-revisions 90d |
| desk.theme | PK = user_id C (theme.ts:24-26) | `user_id` | `active_preset_id` text **no FK** (polymorphic: built-in code preset or theme_preset row) (:29) | | authority (prefs) | acct |
| desk.theme_preset | text | `user_id` C | | | authority | acct |
| desk.workspace | text; UNIQUE(user_id,sort_order), CHECK 0-8 (workspace.ts:35-37) | `user_id` C | | | authority | acct |
| desk.workspace_active | PK = user_id C | `user_id` | →workspace C (**workspace not constrained to same user**) (:47-49) | | pointer | acct |

### feedback (`feedback/index.ts`)
| schema.table | identity | owner | key relationships | lifecycle / state | authority / derived | retention |
|---|---|---|---|---|---|---|
| feedback.feedback | text; nonce UNIQUE (:99) | `user_id` C nullable (:71) | `session_id` text **no FK** to analytics.sessions (:82); `duplicate_of` self SN | `status` 8-state + `close_reason` (CHECK iff closed :123), global single-slot partial UNIQUE (:108-110), `erased_at`, `status_changed_at` | authority; `development_attempts` duplicates development.attempt (:95) | on-demand purge (`purgeClosedFeedback`); never auto-expires (:7-8) |
| feedback.development | PK = feedback_id C (:148-150) | `approved_by`, `release_approved_by` **text no FK** (:158,169) | | report/approve/release CHECK chain (:193-206) | provenance + authority for Gate 2 | cascade |

### notifications (`notifications/`)
| schema.table | identity | owner | key relationships | lifecycle / state | authority / derived | retention |
|---|---|---|---|---|---|---|
| notifications.notifications | text | `user_id` C; `actor_id` SN (notifications.ts:34-37) | | `is_read` bool **and** `read_at` (no CHECK pairing) (:42-43), `archived_at` (:45) | authority | S:notifications-archive 30d, S:notifications-delete 90d |
| notifications.notification_deliveries | text | via notification | →notifications C | `status` 7 values (2 inert), `attempts` fence, `next_attempt_at` | outbox | cascade |
| notifications.notification_settings | PK = user_id C | `user_id` | | 18 `<channel>_<type>` bool columns encode the type×channel matrix (:22-47); `quiet_start/end` free text HH:MM (:59-60) | authority | acct |
| notifications.push_subscriptions | text; endpoint UNIQUE | `user_id` C | | `last_used_at` | authority | acct |
| notifications.user_telegram_accounts | text; user_id UNIQUE, chat_id UNIQUE | `user_id` C | | `is_active` bool, `linked_at` | authority | acct |
| notifications.telegram_verification_tokens | text; token UNIQUE | `user_id` C | | `expires_at`, `used_at` | ephemeral | GC 1d (jobs/telegram-token-cleanup.ts) |
| notifications.user_discord_accounts | text; user_id UNIQUE, discord_user_id UNIQUE | `user_id` C | | `is_active`, `linked_at` | authority | acct |

### personalization
| schema.table | identity | owner | key relationships | lifecycle / state | authority / derived | retention |
|---|---|---|---|---|---|---|
| personalization.user_preferences | PK = user_id C | `user_id` | `palette_id`/`typography_id`/`radius_id` text, no FK (user-preferences.ts:32-34) | `locale`, `timezone` free text no CHECK (:24-25), `transparency_seen_at` | authority | acct |
| personalization.custom_palettes | text `CP_…` | `created_by` C (custom-palettes.ts:18-20) — **owner named created_by** | `base_palette_id` text 'P0-P7' no CHECK (:14) | | authority | acct |

### retrieval
| schema.table | identity | owner | key relationships | lifecycle / state | authority / derived | retention |
|---|---|---|---|---|---|---|
| retrieval.embedding_model | text; UNIQUE(provider,model_name); partial UNIQUE is_default (embedding-model.ts:23-24) | — | | `provider` free text (:15) | reference | ∞ |
| retrieval.collection | text | `user_id` C | **no membership** (documents have no collection_id) (collection.ts:4-6) | `deleted_at` | authority | ∞ (no trash sweep) |
| retrieval.document | text | `user_id` C (document.ts:34-36) | — | `status` enum, `deleted_at`, `content_hash`, `derivation_key` | authority for ingest; `total_chunks/tokens` cached | S:retrieval-trash 7d |
| retrieval.chunk | text; UNIQUE(document_id,content_hash,level) (chunk.ts:59) | `user_id` text **no FK at all**, denormalized (:34) | →document C, self parent C, →embedding_model R | `level` enum | **derived** from document (content_hash; `search_vector` generated) | cascade |
| retrieval.corpus_map | text; UNIQUE(collection_id) (corpus-map.ts:32) | `user_id` C, denormalized from collection (:20-24) | →collection C | `built_at` | **derived** projection; **no derivation key/content hash** | cascade |

### showcase (demo namespace)
| schema.table | identity | owner | key relationships | lifecycle / state | authority / derived | retention |
|---|---|---|---|---|---|---|
| showcase.type_specimen | serial + `external_id` uuid UNIQUE + `code` UNIQUE (type-specimen.ts:32-41) | — | | `is_active` | demo | seed TRUNCATE (db/showcase/seed.ts:15) |
| showcase.type_specimen_history | serial `history_id` | `changed_by` text default 'system' | →type_specimen C | `version` int, `change_type` free text (:97-98) | history (no UNIQUE on (specimen_id,version)) | seed |
| showcase.audit_log | serial + bigserial `sequence_num` UNIQUE (audit-log.ts:37-40) | `actor_id` text default 'system' | →type_specimen SN | `action`, `severity` enums | demo audit | seed |
| showcase.collection_shelf | serial | — | | | demo | seed |
| showcase.cycle_run | serial | — | | `trigger`, `status` **free text** (cycle-run.ts:17,32) | demo telemetry | row-limit check only (showcases/row-limit.ts) |
| showcase.document_vault | uuid | — | | `deleted_at` | demo | seed |
| showcase.network_registry | serial | — | | `registered_at` | demo | seed |
| showcase.range_booking | serial | — | | CHECK priority 1-10 | demo | seed |
| showcase.temporal_record | serial | — | | bi-temporal valid_from/valid_to CHECK (temporal-record.ts:42); one `timestamp` without tz by design | demo | seed |

### image (declared in `showcase/image-metadata.ts`)
| schema.table | identity | owner | key relationships | lifecycle / state | authority / derived | retention |
|---|---|---|---|---|---|---|
| image.asset | text uuid via `$defaultFn` (image-metadata.ts:53-55) | `user_id` C (:57-59) | storage_key UNIQUE | `created_at` | authority | acct |
| image.metadata | text uuid; UNIQUE(image_id) 1:1 (:103) | via asset; `approved_by` SN (:96) | →asset C | `approved_at`, `deleted_at` (:98) **never written** (no writer in src/lib/server/imagemeta/handlers.ts; read by privacy/report.ts:438) | authority + per-field provenance jsonb | acct |
| image.ai_proposal | text uuid | via asset | →asset C | append-only; `provider_id` free text (:126) | provenance / telemetry | acct; ∞ growth |
| image.tag | text uuid; label UNIQUE | — (global vocabulary) | | | taxonomy | ∞ |
| image.metadata_tag | cpk | via metadata | →metadata C, →tag C | | junction | cascade |

Totals per schema: admin 3, auth 16, ai 12, analytics 9, blog 11, dbops 1, desk 10, feedback 2, jobs 1,
mcp 2, name_check 1, notifications 7, personalization 2, retrieval 5, showcase 9, image 5 = **96**.

Retention coverage summary: **16 tables** named by the schedule; **6** swept by GC outside it
(auth.session, telegram_verification_tokens, pairing_codes, bot_ip_ranges, datacenter_ip_ranges,
grant_request soft-deny); the rest are cascade, account-lifetime, seed-reset or **∞**. Notable ∞ growth:
ai.conversation/message, ai.agent_proposal(+step/revert/external_operation), image.ai_proposal,
showcase.cycle_run (row-limit only), blog.post soft-deleted rows, retrieval.collection soft-deleted rows,
dbops.operation, auth.verification / oauth tokens / oauth_client_assertion / jwks (no app sweep; Better
Auth may self-clean — not verified).

---

## (B) Vocabulary inventory

"Unused" = no production writer found in `src/` / `scripts/` outside schema and tests (targeted rg; generic
words like `pending` were checked in context, not by raw count).

| enum / status word | where | members | unused / inert members | conflicts |
|---|---|---|---|---|
| announcement_severity | admin/announcements.ts:13 | info, warning, critical | — | overlaps showcase `audit_severity` |
| grant_kind | auth/grant.ts:13 | blog-author | — | kebab-case among snake_case (kept, naming.md:482) |
| grant_request_status | auth/grant-request.ts:14 | pending, approved, denied | — | `denied` means both admin denial and 14-day auto-expiry (grant-request.ts:6-7) |
| message_role | ai/conversation.ts:16 | user, assistant, system, tool | system, tool: likely never persisted (writers only push user/assistant, ai/chat-orchestrator.ts:510-514; mutations cast, db/ai/mutations.ts:75) | `system` also a notification_type; `tool` also a bot_category |
| ai_surface | ai/conversation.ts:19 | chatbot, deskbot | — | "surface" also `user_surface`, `mcp_surface`, `bot_hits.agent_surface` — 4 meanings |
| agent_external_protocol | ai/external-operation.ts:24 | mcp, a2a | — | |
| agent_external_operation_status | ai/external-operation.ts:26 | pending, claimed, dispatched, succeeded, failed, unknown, refused | — | `dispatched` is in naming.md:99's retired list for client actions; `unknown` ≠ other `unknown`s |
| agent_external_delivery | ai/external-operation.ts:36 | not_sent, sent, possibly_sent | — | `sent` also delivery_status |
| mcp_peer_audience | ai/mcp-peer.ts:18 | admin, user | — | |
| external_reversibility | ai/mcp-peer.ts:20 | reversible, compensatable, irreversible, unknown | — | `unknown` = "not reviewed" |
| agent_proposal_status | ai/proposal.ts:25 | pending, approved, rejected, executing, executed, failed, expired | — | grant_request uses `denied` for the same human "no"; `executed` vs `succeeded` elsewhere |
| agent_proposal_risk_tier | ai/proposal.ts:35 | low, medium, high | **low** (only producers return medium/high: ai/proposals/approval-boundary.ts:119, chat-orchestrator.ts:931) | |
| agent_proposal_revert_status | ai/proposal.ts:42 | reverting, reverted, revert_failed | — | |
| agent_proposal_step_kind | ai/proposal-step.ts:17 | ok, failed, conflict | — | **`kind` stores an outcome**; naming.md:412 cites it as the model `kind` (shape) |
| ai_provider | ai/provider-connection.ts:16 | groq, openai, google | — | same set stored as free text in `ai.model_call.provider_id` (turn.ts:113), `image.ai_proposal.provider_id`, `retrieval.embedding_model.provider` |
| tool_call_status | ai/turn.ts:41 | success, error, requires_approval | — | `success/error` vs job `success/failure` vs `succeeded/failed` |
| ai.turn.outcome (text) | ai/turn.ts:61 | TS `TurnOutcome` ok, error, cancelled, awaiting_decision (types/turn-trace.ts:362) | n/a | **free text, no CHECK**; `cancelled` vs dbops `canceled` |
| ai.model_call.outcome (text) | ai/turn.ts:123 | TS ok, error, cancelled (turn-trace.ts:271) | n/a | free text, no CHECK |
| ai.mcp_peer.last_test_outcome (text) | ai/mcp-peer.ts:47 | `ok` or machine reason | n/a | free text |
| bot_category | analytics/bot-hits.ts:44 | ai_training, ai_search, ai_agent, search, seo, social, monitor, scanner, tool, unclassified | — (classifier-owned) | |
| bot_verification | analytics/bot-hits.ts:71 | verified, spoofed, unpublished, unchecked | — | |
| bot_range_source | analytics/bot-hits.ts:79 | openai, anthropic, google, bing, perplexity | — | "source" = operator (4th meaning of `source`) |
| dc_range_source | analytics/dc-ranges.ts:24 | aws, gcp, oracle, digitalocean, cloudflare, icloud_relay | — | `icloud_relay` duplicated in ip_class |
| consent_action | analytics/consent-events.ts:8 | grant, change | (no `withdraw` although header says "withdrawal", :3) | **`grant`** collides with canonical `auth.grant` (naming.md:280,286,287) |
| event_type | analytics/events.ts:11 | pageview, action, error, timing | — | shared by events and user_events (good) |
| consent_tier | analytics/events.ts:19 | necessary, analytics | — | |
| ip_class | analytics/sessions.ts:28 | datacenter, icloud_relay, unknown | — | `unknown` = "checked, no match" while NULL = unchecked |
| user_surface | analytics/user-events.ts:50 | account, desk | — | see ai_surface |
| comment_status | blog/comment.ts:24 | visible, hidden, removed | — | plus separate `deleted_at` for self-delete |
| post_status | blog/post.ts:37 | draft, published, archived | — | `archived` = post hidden; feedback close_reason `archived`; notifications `archived_at` — 3 meanings |
| blog.revision.translated_by (text) | blog/revision.ts:42 | 'human', 'claude-code', NULL | n/a | free text no CHECK; provenance vocabulary unique to blog |
| dbops_operation_status | dbops/operation.ts:15 | queued, running, succeeded, failed, canceled | — | `canceled` (US) vs `cancelled` in TurnOutcome / engines |
| dbops_operation_kind | dbops/operation.ts:23 | reset_from_parent | — | |
| dbops_operation_trigger | dbops/operation.ts:25 | manual, scheduled | — | job_trigger says `cron`/`scheduler` for the same idea |
| file_type | desk/file.ts:14 | spreadsheet, markdown, record | — | |
| revision_source | desk/revision.ts:23 | ai, user | — | "source" = author kind; `ai`/`user` ≠ `revision.translated_by` |
| revision_reason | desk/revision.ts:26 | overwrite, delete | — | |
| feedback_category | feedback/index.ts:30 (feedback/category.ts:31) | feature, bug, improvement, general | — | |
| feedback_status | feedback/index.ts:36 (feedback/status.ts:6-15) | received, deferred, accepted, in_development, ready_for_review, release_approved, released, closed | — | second, coarse "submitter status" vocabulary (status.ts:24) not stored |
| feedback_close_reason | feedback/index.ts:38 | rejected, duplicate, archived | — | `rejected` also proposal status; `archived` see above |
| feedback_release_verification | feedback/index.ts:133 | live_version, maintainer | — | |
| job_execution_status | jobs/job-execution.ts:12 | success, failure | — | only table using `failure` |
| job_trigger | jobs/job-execution.ts:14 | cron, scheduler, manual | — | vs dbops trigger; cycle_run.trigger text |
| mcp_surface | mcp/call-log.ts:93 | public, admin, private | — | |
| mcp_traffic | mcp/call-log.ts:112 | external, self, preview, test | — | |
| mcp_call_stage | mcp/call-log.ts:122 | gate, envelope, protocol, tool | — | |
| mcp_call_outcome | mcp/call-log.ts:144 | ok, empty, invalid_args, not_found, snapshot_miss, conflict, unknown_tool, threw, tool_error, unknown_method, bad_envelope, parse_error, unsupported_version, forbidden_origin, rate_limited, unauthorized, unconfigured, internal_error | **tool_error** inert by comment (:154-158) | |
| mcp_method | mcp/call-log.ts:179 | initialize, ping, tools/list, tools/call, notification, server/discover, subscriptions/listen, other | server/discover, subscriptions/listen pre-seeded (:176-177) | |
| mcp.demo_state.color (text+CHECK) | mcp/demo-state.ts:31,47 | blue, red, green, yellow, orange, purple | n/a | CHECK list duplicated by hand with DEMO_COLORS |
| name_source_vendor | name-check/source-connection.ts:19 | euipo, tavily, brave | — | |
| delivery_status | notifications/deliveries.ts:10 | pending, processing, sent, failed, skipped, retrying, dead | **skipped, retrying** inert by comment (:15-18) | |
| notification_channel | notifications/deliveries.ts:24 | email, telegram, discord, push | push has no outbox rows (:28-30) | also hard-coded as column prefixes in notification_settings |
| digest_frequency | notifications/notification-settings.ts:9 | instant, daily, weekly, never | — | |
| notification_type | notifications/notifications.ts:18 | mention, comment, system, success, security, follow | mention, comment, follow: only the showcase sender produces them (routes/(public)/showcases/notifications/send/+page.svelte:12-17) | `success` is an outcome word used as a type |
| theme | personalization/user-preferences.ts:10 | light, dark, system | — | `theme` is also `desk.theme` table |
| display_density | personalization/user-preferences.ts:11 | compact, comfortable, spacious | — | |
| date_format | personalization/user-preferences.ts:12 | relative, absolute, iso | — | |
| chunk_level | retrieval/chunk.ts:18 | sentence, paragraph, section | **sentence** inert by comment (:14-17) | |
| document_source | retrieval/document.ts:17 | upload, web, text, api, docs, desk | upload/web/api are client self-declared labels (routes/api/retrieval/ingest/+server.ts:22); header comment documents a **`catalog`** member that does not exist (:11-12) | hand-copied as `DocumentSource` union (server/retrieval/types.ts:70), not in the drift test |
| document_status | retrieval/document.ts:26 | pending, processing, ready, error | — | `error` vs `failed` elsewhere |
| audit_action (showcase) | showcase/audit-log.ts:14 | create, update, delete, restore, export, import, login, logout | demo | admin.audit_log.action is free text with a different vocabulary ('user.ban', …) |
| audit_severity (showcase) | showcase/audit-log.ts:25 | debug, info, warning, error, critical | demo | |
| showcase.cycle_run.status/trigger (text) | showcase/cycle-run.ts:17,32 | success/error; form/api/ai | n/a | free text no CHECK |
| image_category | showcase/image-metadata.ts:39 | photo, illustration, screenshot, diagram, document, other | — (model output) | "keep in sync" by comment with IMAGE_CATEGORIES (:38) |

Cross-cutting vocabulary clusters (observed):
- **Terminal success**: `success` (job, tool_call), `succeeded` (dbops, external op), `executed` (proposal), `ok` (step kind, turn, call_log), `sent` (delivery), `ready` (document), `released` (feedback).
- **Terminal failure**: `failure` (job), `failed` (proposal, dbops, external op, delivery, step), `error` (tool_call, document_status, turn), `dead` (delivery), `revert_failed`, `threw`/`internal_error`.
- **Abandon**: `canceled` (dbops) vs `cancelled` (turn/model_call TS types); `expired` (proposal) vs `denied` (grant-request expiry).
- **Unknown**: 5 different meanings (ip_class, external op, reversibility, `bot_verification.unchecked` ≈ ip_class NULL).
- **pending** begins 5 lifecycles (proposal, external op, grant_request, delivery, document).
- **Off-switch markers**: `revoked_at` (grant, mcp_peer), `revoked` timestamp (oauth tokens), `disabled` bool (oauth_client/resource), `enabled` bool (provider/source connection), `active` (announcements), `is_active` (telegram, discord, type_specimen), `deleted_at` (post, comment, desk ×4, collection, document, image.metadata, document_vault), `archived_at`, `erased_at`, `redacted_at`, `hidden_at`.
- **Single-use consumption**: `used_at` (telegram tokens) vs `consumed_at` (pairing codes) vs `rotated_at` (refresh tokens).
- **Event time**: `timestamp` (events, user_events, consent_events, bot_hits), `occurred_at` (both audit logs), `started_at` (call_log, job_execution, sessions), `created_at` elsewhere, `submitted_at`/`requested_at`/`linked_at`/`registered_at`/`fetched_at`/`built_at`.
- **Owner column spellings**: `user_id` (most), `author_id` (post, revision, comment), `uploader_id` (blog.asset), `created_by` (custom_palettes = owner; announcements = audit actor), `admin_user_id` (pairing_codes), `paired_admin_user_id`/`debug_owner_id` (sessions, events), `actor_id` (audit logs, dbops = performer; notifications = event originator).
- **`version`**: OCC counter default 0 (desk ×3) vs default 1 (provider/source connection, mcp demo); content version (`type_specimen_history.version`); `policy_version` (oauth_resource); `registry_version`/`profile_version` text; `revision_number`, `report_revision`, `attempt`.
- **`source`**: document origin (`document_source`), author kind (`revision_source`), range operator (`bot_range_source`, `dc_range_source`), retrieval method (`'vector'|'bm25'|'graph'`, retrieval/types.ts:11), `source_path`, `source_uri`, `source_content_hash`.

---

## (C) Findings

Format: **Observed** (fact, file:line) / **Inferred risk** / **Target** / severity.

**P-1 — Erasure rewrites provenance on `auth.grant.granted_by` and `blog.post.author_id`.**
Observed: both are `onDelete: 'restrict'` (auth/grant.ts:24-26, blog/post.ts:44-46); erasure reassigns
them to another admin (privacy/mutations.ts:12-15, 134-135). Inferred: "who granted this" and "who wrote
this" become false facts after any erasure; `author_id` is simultaneously owner (authz), byline and
audit actor, so one column cannot satisfy erasure and provenance at once. Target: separate ownership
(`owner_id`/`user_id`, reassignable) from authorship/actor (nullable SN or text snapshot like
admin.audit_log); `granted_by` → SN + `granted_by_email` snapshot, or record grants in audit_log.
**high**.

**P-2 — Desk detail tables are 1:1 by convention only.**
Observed: `spreadsheet.file_id`, `markdown.file_id`, `record.file_id` carry only a plain index
(spreadsheet.ts:47, markdown.ts:33, record.ts:42); no CHECK ties a detail row to `file.type`. Inferred: two
content rows for one file, or a spreadsheet row under a markdown file, are representable; reads pick an
arbitrary row. Target: `UNIQUE(file_id)` (or `file_id` as PK) on each detail table, plus a
`(file_id, type)` composite FK to `file(id, type)` with a constant `type` column. **high**.

**P-3 — Desk details duplicate owner, trash state and name of the registry row.**
Observed: each detail has its own `user_id` FK (spreadsheet.ts:30-32 etc.), `deleted_at` "kept in sync
with file.deletedAt" (spreadsheet.ts:40, markdown.ts:27, record.ts:36) by five hand-written updates
(db/desk/mutations.ts:113,131,149,609-613), and `spreadsheet.name` beside `file.name` (spreadsheet.ts:33).
Inferred: a derived projection acting as an independent authority; a missed sync makes a file both
trashed and live, or owned by two users. Target: drop detail `deleted_at`/`name`; if `user_id` stays for
index locality, enforce with composite FK `(file_id, user_id) → file(id, user_id)`. **high**.

**P-4 — Cross-owner references are app-enforced only.**
Observed: `desk.file.folder_id`, `desk.folder.parent_id`, `blog.post.folder_id`, `blog.asset.folder_id`,
`desk.workspace_active.workspace_id` FK to the target id only (file.ts:26, folder.ts:22, post.ts:49,
asset.ts:26, workspace.ts:47-49); ownership is checked by `assertOwnedDestination`
(db/shared/folder-tree.ts:203-212) at each call site (db/desk/mutations.ts:49,160,493,642). Inferred: any
new writer (bulk import, AI tool, SQL console) can place a row under another user's folder/workspace.
Target: composite FKs `(folder_id, user_id) → folder(id, user_id)` (and `(parent_id,user_id)`); for blog,
first unify the owner column (post uses `author_id`, asset `uploader_id`, folders `user_id`). **medium**.

**P-5 — Child rows not constrained to their parent's parent.**
Observed: `agent_proposal` has `conversation_id` and `message_id` as independent FKs (proposal.ts:82-88);
`ai.turn` and `ai.model_call` likewise (turn.ts:47-52, 96-102); `blog.published_revision.revision_id`
→ `revision.id` only, while the row is keyed `(post_id, locale)` (published-revision.ts:14-20) and
revision carries its own `post_id`/`locale` (revision.ts:21-28). Inferred: a post/locale can publish
another post's or another locale's revision; a proposal can cite a message from another conversation.
Target: composite FKs `(revision_id, post_id, locale) → revision(id, post_id, locale)`;
`(message_id, conversation_id) → message(id, conversation_id)`. **medium** (published_revision: **high**
for content integrity).

**P-6 — Denormalized owner columns with no consistency constraint.**
Observed: `retrieval.chunk.user_id` has **no FK at all** (chunk.ts:34); `corpus_map.user_id`
(corpus-map.ts:20-24), `ai.turn.user_id` (turn.ts:53-56), `ai.agent_external_operation.user_id`
(external-operation.ts:52-55) are FKs to user but not to the parent's owner. These are the columns the
read paths authorize on ("the read route checks one column", turn.ts:53). Inferred: the authorization
input can disagree with the conceptual owner (conversation/collection/document), and chunk rows survive
nothing but the document cascade. Target: composite FK to parent `(id, user_id)` for each; at minimum a FK
on `chunk.user_id`. **high** (authorization input).

**P-7 — Ownership of `ai.agent_proposal` is implicit and checked two different ways.**
Observed: no owner column (proposal.ts:77-125); approve route reads proposal then conversation
(routes/api/ai/proposals/[id]/approve/+server.ts:110-115); `claimRevert` embeds the ownership predicate in
SQL (db/ai/proposals.ts:341-342); `approveProposal` itself takes any user id (db/ai/proposals.ts:154-164).
Inferred: each new door must re-derive ownership; `approved_by` is not constrained to the owner. Target:
either an owner column with composite FK to conversation, or a single domain function used by every
transition; optionally CHECK-free rule "approved_by = owner" via composite FK. **medium**.

**P-8 — File-local documentation contradicts the constraint it describes.**
Observed: proposal.ts:9-12 says exactly-once is enforced by the partial unique index; proposal.ts:130-133
says that index is redundant and exactly-once comes from the conditional UPDATE; db/ai/proposals.ts:182-186
(`markExecuting`) still says "Protected by the partial unique index". Inferred: a reader trusts a
non-existent guarantee. Target: drop the index on the next deliberate push and fix both comments.
**medium**.

**P-9 — `kind` stores an outcome; naming.md cites it as the model of `kind`.**
Observed: `agent_proposal_step_kind` = ok/failed/conflict (proposal-step.ts:17,49), reused on revert_step
(:75); naming.md:412 lists it as "fundamentally different shape". Inferred: the discriminator rule is
taught with a counter-example. Target: column `outcome` (stored-name rename needs DDL per naming.md:525-527)
or correct naming.md's example. **low**.

**P-10 — Outcome/termination vocabulary is fragmented (7 success words, 6 failure words).**
Observed: see (B) clusters; `canceled` (dbops/operation.ts:20) vs `cancelled` (types/turn-trace.ts:271,362);
`failure` only in jobs (job-execution.ts:12). Inferred: cross-table dashboards and "is terminal?" helpers
re-learn each table; spelling split invites typos that compile (text columns). Target: one canonical
outcome vocabulary in naming.md (e.g. `succeeded`/`failed`/`canceled`) for new work; rename at rest only
where cheap (jobs, turn/model_call text). **medium**.

**P-11 — Status/outcome stored as free text without CHECK.**
Observed: `ai.turn.outcome`, `ai.model_call.outcome` (turn.ts:61,123), `ai.mcp_peer.last_test_outcome`
(mcp-peer.ts:47), `showcase.cycle_run.status/trigger` (cycle-run.ts:17,32),
`showcase.type_specimen_history.change_type` (type-specimen.ts:98), `blog.revision.translated_by`
(revision.ts:42), `admin.audit_log.action/target_type` (audit-log.ts:16,25). Inferred: the closed set lives
only in a TS type. Target: CHECK (… IN …) — the repo's own doctrine for mcp.call_log/feedback — or pgEnum.
**medium** (turn/model_call), **low** (showcase).

**P-12 — Enumerated domains duplicated as free text in sibling tables.**
Observed: `ai_provider` enum (provider-connection.ts:16) vs text `model_call.provider_id` (turn.ts:113,
comment lists the same three values), `image.ai_proposal.provider_id` (image-metadata.ts:126),
`embedding_model.provider` (embedding-model.ts:15). `document_source` re-declared by hand as
`DocumentSource` (server/retrieval/types.ts:70) and as a valibot picklist (routes/api/retrieval/ingest/
+server.ts:22), outside `db-enums.drift.test.ts` (:54-73). Inferred: one concept, several authorities.
Target: reuse the enum type in the columns; add `document_source` to db-enums + drift test. **medium**.

**P-13 — Same word, different concepts (naming-integrity collisions in persisted names).**
Observed: `consent_action.grant` (consent-events.ts:8) vs canonical `auth.grant` (naming.md:280-287);
`archived` = post visibility (post.ts:37), feedback close reason (feedback/status.ts:19), notification
list-exit (notifications.ts:45); `surface` ×4 (conversation.ts:19, user-events.ts:50, call-log.ts:93,
bot-hits.ts:118); `source` ×5 (see B); `unknown` ×4; `session` = auth.session (singular) vs
analytics.sessions (plural) vs feedback.session_id (analytics); `created_by` = owner (custom-palettes.ts:18)
vs audit actor (announcements.ts:38); `actor_id` = performer (audit_log, dbops) vs notification originator
(notifications.ts:37); `version` = OCC counter vs content version (see B). Inferred: violates One Name, One
Concept for stored identifiers. Target: record each in naming.md as canonical/qualified; for new work
`consent_action.granted`, qualify `surface` (`ai_surface` already does). **medium**.

**P-14 — Owner column spelled six ways.**
Observed: `user_id`, `author_id`, `uploader_id`, `created_by`, `admin_user_id`, `paired_admin_user_id`/
`debug_owner_id` (see A). Within blog alone: folders `user_id`, post `author_id`, asset `uploader_id`.
Inferred: ownership-based authorization and erasure code must know a per-table spelling;
`privacy/mutations.ts` special-cases each. Target: canonical `owner`/`user_id` term in naming.md; keep
role words (`author`, `uploader`) only where they are not the authorization input. **medium**.

**P-15 — Inert enum members kept because push cannot drop them.**
Observed: `delivery_status.skipped/retrying` (deliveries.ts:15-21), `mcp_call_outcome.tool_error`
(call-log.ts:154-158), `chunk_level.sentence` (chunk.ts:14-18); unwritten: `agent_proposal_risk_tier.low`
(approval-boundary.ts:119), `notification_type.mention/comment/follow` (showcase-only producer),
`message_role.system/tool` (likely; writers at chat-orchestrator.ts:510-514). Inferred: the schema
advertises states the system never enters; CLAUDE.md's "no backward compatibility" is blocked by the
push-only tool, not by policy. Target: a scripted ALTER TYPE path (scripts/db/changes/ already exists for
feedback) and a gate listing allowed inert members. **low**.

**P-16 — Comment-documented members that do not exist / missing members.**
Observed: document.ts:11-12 documents `'catalog'` absent from the enum (:17-24); consent-events.ts:3 says
"withdrawal" but the enum is grant/change (:8). Inferred: readers model states that cannot be stored.
Target: fix comments, or add the member if withdrawal must be evidenced (GDPR Art 7(3)). **low** (catalog),
**medium** (withdrawal — verify whether withdrawal is logged as `change`).

**P-17 — State coherence rules left to application code.**
Observed (no CHECK): `grant_request` resolved_at/resolved_by vs status (grant-request.ts:24-28);
`agent_proposal` approved_at/approved_by iff status ≥ approved, executed_at iff executed, revert columns
(proposal.ts:89-120); `notifications.is_read` vs `read_at` (notifications.ts:42-43); `auth.user.banned` vs
`banned_at`/`ban_reason` (_better-auth.ts:23-25); `agent_external_operation` claim_token/claimed_at vs
status (external-operation.ts:70-79); announcement "critical cannot be dismissed" (announcements.ts:4,
63). Contrast: feedback.* and provider_connection express exactly these rules as CHECKs
(feedback/index.ts:123-128,193-206; provider-connection.ts:33-36). Inferred: inconsistent boundary for the
same kind of rule. Target: iff-CHECKs on the listed pairs; drop `is_read` (derive from `read_at`).
**medium**.

**P-18 — `grant_request` conflates expiry with denial and system with erased admin.**
Observed: expiry "soft-denies … with resolvedBy = NULL as the system sentinel" (grant-request.ts:6-7);
`resolved_by` is also `onDelete: 'set null'` (:28). Inferred: after an admin's erasure their denials read
as system expiries; "expired" is not distinguishable from "denied". Target: add `expired` status (as
agent_proposal has) and keep NULL meaning only "actor erased". **medium**.

**P-19 — Untyped references (no FK) that point at live tables.**
Observed: `desk.file.origin_tool_call_id` (file.ts:41-44, "integrity is maintained in code"),
`agent_proposal_step.created_file_id` (proposal-step.ts:54), `agent_external_operation.peer_id`
(external-operation.ts:57; MCP peers are rows in ai.mcp_peer, A2A peers come from config
`loadDelegationPeers`), `feedback.session_id` (feedback/index.ts:82), `desk.theme.active_preset_id`
(theme.ts:29; built-in presets are code), `user_preferences.palette_id` (user-preferences.ts:32).
Deliberate and documented: `desk.file_revision.file_id` (revision.ts:10-16), `analytics.events.session_id`
(events.ts:27-30). Inferred: feedback (never expires) dangles once analytics.sessions ages out at 60 days;
`origin_tool_call_id` dangles after tool_call's 180-day delete, so the "blast radius" query decays silently.
Target: name these "soft references" in naming.md with their expected lifetime; split polymorphic ones
(`peer_kind` + id; preset `builtin_id` vs `preset_id` FK). **medium**.

**P-20 — Retention schedule does not assert table coverage.**
Observed: schedule.gate.test.ts:30-101 checks job names, ids, windows, hard-coded constants; nothing
asserts every table is either scheduled, GC'd, cascade-bound or explicitly exempt. 16/96 tables are
scheduled. GC windows outside the schedule are hard-coded (analytics-cleanup.ts:33-35,
telegram-token-cleanup.ts:15-17). ∞-growth tables listed in (A) summary, e.g. ai.agent_proposal,
image.ai_proposal (append-only telemetry with model output), showcase.cycle_run, soft-deleted blog.post and
retrieval.collection, dbops.operation. ai.message keeps conversation content indefinitely while ai.turn
bodies are redacted at 30 days (ai-telemetry-retention.ts:16). Inferred: the privacy page's "single
authority" (schedule.ts:4) is complete only for what it lists. Target: a gate enumerating every
`pgTable` in `schema/index.ts` against {rule, gc, cascade, account-lifetime, exempt-with-reason}. **high**.

**P-21 — Dead lifecycle column read by the privacy report.**
Observed: `image.metadata.deleted_at` (image-metadata.ts:98) has no writer in src/lib/server/imagemeta/
handlers.ts; `privacy/report.ts:438,446` filters on it. Inferred: a soft-delete lifecycle exists only as a
filter; users cannot actually delete image metadata short of erasure, and GPS stays. Target: implement or
remove the column (no-compat rule). **medium**.

**P-22 — Derived projections without declared source/freshness.**
Observed: `retrieval.corpus_map` has `built_at` but no derivation key/content hash (corpus-map.ts:28-30),
whereas `retrieval.document.derivation_key` exists for the same purpose (document.ts:46-49);
`analytics.daily_page_stats` (aggregates.ts:16-31) declares its source in prose only;
`conversation.total_*_tokens` "recalculated on each turn" (conversation.ts:43-46);
`document.total_chunks/total_tokens` (document.ts:42-43); `feedback.development_attempts` vs
`development.attempt` (feedback/index.ts:95,153); `blog.revision.rendered_html`/`search_vector`
(revision.ts:29,50, app-populated). Inferred: projections can silently diverge and nothing says which is
authoritative. Target: `derivation_key` (the canonical term, naming.md:201) on every derived table/column
group, or compute on read. **medium**.

**P-23 — Immutability of audit/receipt tables is convention only.**
Observed: admin.audit_log "inserted and NEVER modified" (audit-log.ts:2-4), jobs.job_execution
(job-execution.ts:2-3), blog.revision (revision.ts:2), showcase.audit_log, agent_proposal_step receipts —
no trigger, no REVOKE UPDATE, no `occurred_at`-only shape guarantee. Inferred: provenance can be edited by
any writer with table access. Target: a BEFORE UPDATE trigger raising, or role grants, declared in schema
(push-only caveat: triggers need the scripts/db/changes path). **low**.

**P-24 — Two `audit_log` tables; demo state mutations use the admin one.**
Observed: `admin.audit_log` (free-text action) and `showcase.audit_log` (enum action, serial+bigserial)
(audit-log.ts both); mcp demo history lives in admin.audit_log (demo-state.ts:9-11). Inferred: same name,
different contract; acceptable as showcase specimen but should be marked. Target: naming.md entry
("showcase.audit_log is a type specimen, not an audit trail"). **low**.

**P-25 — Timezone inconsistency inside app-owned columns.**
Observed: `auth.user.banned_at` is app-owned (_better-auth.ts:19-25) yet `timestamp` without tz, while
passkey.ts:31-33 states app-owned columns use tz; all Better Auth/oauth/two_factor timestamps are without
tz (vendor shape); `passkey` mixes both in one table (:30,33). Inferred: comparisons across
`banned_at` and tz columns depend on server TZ. Target: `withTimezone: true` on `banned_at` (app-owned);
document the vendor exemption. **low**.

**P-26 — OAuth `revoked` is a timestamp named like a boolean; off-switch vocabulary ×6.**
Observed: `oauth_refresh_token.revoked` / `oauth_access_token.revoked` timestamps (oauth-provider.ts:135,168)
next to app `revoked_at` (grant.ts:27, mcp-peer.ts:45); plus `disabled`, `enabled`, `active`, `is_active`
(see B). Inferred: vendor-owned names can't move, but app tables also split (`is_active` on telegram/
discord vs `revoked_at`). Target: canonical `revoked_at` for app-owned off-switches with actor; booleans
only for pure toggles; naming.md row. **low**.

**P-27 — notification_settings encodes the type×channel matrix as columns.**
Observed: 18 booleans `<channel>_<type>` (notification-settings.ts:22-47), with `success`/`follow` absent
for three channels by design (:41-43); router relies on `key in settings`. Inferred: adding a
notification_type or channel needs a schema change and hand-kept parity with two enums. Target: a
`(user_id, type, channel, enabled)` table FK'd to both enums, or a CHECK-validated jsonb. **low**.

**P-28 — Docs name a table that does not exist.**
Observed: docs/blueprint/data/neon-branch-refresh.md:78,105 and docs/blueprint/README.md:102 say
`dbops.run`; the table is `dbops.operation` (dbops/operation.ts:27; its id prefix `dbr_` also predates the
rename, :30). Already in findings.md F28. Target: fix docs. **low**.

**P-29 — Free-text identifiers that are closed sets at the boundary.**
Observed: `user_preferences.locale`/`timezone` (user-preferences.ts:24-25) and `published_revision.locale`
(published-revision.ts:17) lack the locale CHECK that `revision`/`comment` carry (revision.ts:58,
comment.ts:58); `notification_settings.quiet_start/end` 'HH:MM' text (:58-60);
`custom_palettes.base_palette_id` 'P0-P7' (custom-palettes.ts:14). Target: reuse the locale CHECK; `time`
type for quiet hours; CHECK for palette id. **low**.

**P-30 — Authorization identity vs ownership is explicit in good places (keep as reference).**
Observed: admin authority is an env list, deliberately not a column (_better-auth.ts:19-22);
`mcp.call_log` forbids identity columns (call-log.ts:15-29); `analytics.user_events`/`events` wall
(user-events.ts:9-19); provider_connection default rule as CHECK (provider-connection.ts:7-9,32-36);
feedback single development slot as partial UNIQUE (feedback/index.ts:105-110). These are the in-repo
precedent for P-2..P-6/P-17 targets. **info**.

### Facts vs inferences
Every "Observed" line above is a direct read at the cited location. "Inferred" lines are risk readings;
not run: any query against Neon (actual row counts, whether inert members have rows, whether Better Auth
sweeps its own expired rows, whether `withdrawal` is logged as `change`).
