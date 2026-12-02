# Stage 8 migration manifest (8A–8D)

One plan for every production schema change of Stage 8. Each migration is a hand-written SQL file in
`scripts/db/changes/poe-stage-8/` with a read-only `.preflight.sql` and a `.verify.sql` beside it.
The Drizzle schema in the tree is the target. The rehearsal proves that `origin/main` (the
production schema) plus M1–M10 equals that target, fact for fact.

**Authorization.** Nothing here has been applied to a live database. Every step that writes needs
ApeDevil's explicit operational approval at the time it runs. "No production enum migration is
authorized yet" (M6). The preflights are read-only and can run before that approval (the release
checklist, step 1).

**Why hand-written.** Stage 8 cannot use `db:push` for production:
- drizzle-kit cannot add a NOT VALID constraint;
- it cannot convert existing rows (M2, M4);
- it cannot remove an enum label (M6);
- it cannot rename a column without an interactive prompt (M5);
- it does not manage triggers (M7).

`db:push` stays the tool for development and PGlite. The migrated database must equal what
`db:push` + `db:supplements` builds, and the rehearsal checks this.

## Order and dependencies

| # | File | Stage | Finding | Depends on | Transaction | Old app on the new schema |
|---|---|---|---|---|---|---|
| M1 | `01-retrieval-graph-mirror.sql` | 8A | R-1 | — | one, then VALIDATE | Works (additive) |
| M2 | `02-actor-attribution.sql` | 8B | P-1, P-14 | — | ADD VALUE, then one, then VALIDATE | **Breaks:** erasure reassignment and request expiry violate the new CHECKs |
| M3 | `03-ownership-keys.sql` | 8B | P-4–P-7 | — | none (CONCURRENTLY) | Works (additive) |
| M4 | `04-composite-ownership.sql` | 8B | P-4–P-7, P-19 | M3, M2 | one, then VALIDATE | **Breaks:** proposal inserts (`user_id` NOT NULL); deleting a non-empty folder is refused |
| M5 | `05-vocabulary.sql` | 8B | P-11, P-21, R-10 | — | one, then VALIDATE | **Breaks:** MCP call logging (column renamed) |
| M6 | `06-enum-removal.sql` | 8B | P-15 | — | one | Works (the old code never writes the removed members) |
| M7 | `07-append-only.sql` | 8B | P-23 | M2 | per statement, idempotent | **Breaks:** the old erasure reassigns `revision.author_id`, which the trigger refuses |
| M8 | `08-retrieval-identity.sql` | 8C | R-5, R-2, R-8, R-12 | M1 | one, then VALIDATE | **Breaks:** an old docs ingest (it writes no `resource_key`); everything else works (nullable additions) |
| M9 | `09-lifecycle-coherence.sql` | 8C | P-17, A-2, S-7 | M4 | one, then VALIDATE | **Breaks:** proposal creation (column renamed `consent_scopes`) |
| M10 | `10-uncertain-graph-write.sql` | 8D | R-1 | M1 | one, then VALIDATE | Works (widening only: the old application never leaves a lease on `failed`) |

**Release order.** M1 goes before the 8A application, as it did in 8A. M2–M5, M7, M8, M9 and M10 go in one maintenance
window (M6 only on its own approval), followed **immediately** by the deploy of the corrected application, because the old
application is incompatible with M2, M4, M5, M7, M8 and M9. In the window, the old application can fail:
- grant-request expiry;
- proposal creation;
- MCP call logging;
- the deletion of a non-empty folder;
- an account erasure;
- a docs ingest (no resource key).

None of these failures corrupts data, because each one is refused by a constraint. Keep the window
short: apply M2–M10 without M6 (about 0.7 s in the rehearsal), then promote the deploy. The window's
procedure — draining, failures, recovery — is the release checklist's step 3.

## M1 — retrieval graph mirror (8A, R-1)

- **Delta:**
  - enum `retrieval.document_graph_mirror`;
  - columns `graph_mirror` (nullable), `graph_write_lease_until` and `graph_generation` (default 0);
  - partial index `document_graph_pending_idx`;
  - CHECKs `document_graph_mirror_lifecycle` and `document_graph_write_lease`.
- **Prerequisites:** none.
- **Preflight:** `already_applied`, the document count by state and source.
- **Effects:** catalog changes. The CHECKs are added NOT VALID and then validated.
- **Conversion:** none. Existing rows stay NULL (legacy, "possibly mirrored", never "nothing").
- **Locks:** a brief ACCESS EXCLUSIVE for ADD COLUMN. VALIDATE takes SHARE UPDATE EXCLUSIVE.
- **Failure and recovery:** all-or-nothing. A rerun after success stops at the existing type.
- **Verify:** `rows_not_legacy = 0`, `constraints_not_validated = 0`.

## M2 — actor attribution (8B, P-1, P-14)

- **Delta:**
  - enum `auth.actor_attribution` (`known`, `system`, `erased`, `unknown`), and `grant_request_status` + `expired`;
  - attribution columns `grant.granted_by_attribution` (NOT NULL, default `known`), `grant.revoked_by_attribution`, `grant_request.resolved_by_attribution`, `post.author_attribution` (NOT NULL, default `known`) and `revision.author_attribution` (NOT NULL, default `known`);
  - `grant.granted_by` and `post.author_id` become nullable;
  - `granted_by` and `post.author_id` keep their RESTRICT FKs; `revoked_by`, `resolved_by` and `revision.author_id` change from SET NULL to `ON DELETE RESTRICT`, re-added NOT VALID, then validated;
  - CHECKs tie each reference to its attribution, plus `blog_post_folder_needs_author`;
  - indexes on `granted_by`, `revoked_by` and `resolved_by`.
- **Prerequisites:** none.
- **Preflight:** totals; revoked with and without a revoker; requests by status; resolved without a resolver; revisions without an author. Any `violation_*` other than 0 stops the release.
- **Conversion rules** (recorded facts only):
  - a revocation without a revoker becomes `unknown`;
  - a resolved request without a resolver becomes `unknown`, and its status is unchanged (an expiry and an erased admin are indistinguishable in history);
  - a revision without an author becomes `unknown`;
  - every present reference becomes `known`.
  - Nothing becomes `system` or `erased` retroactively, because neither was recorded.
- **Effects:** small UPDATEs on admin-sized tables (grants, grant requests, posts, revisions).
- **Locks:**
  - `ALTER TYPE … ADD VALUE` commits first, on its own.
  - ADD COLUMN with a constant default is catalog-only.
  - Each FK swap takes SHARE ROW EXCLUSIVE on both tables for a moment.
  - VALIDATE runs after the commit.
- **Failure and recovery:** the DO block raises on any violation before anything is written. The transaction is all-or-nothing; `expired` remains as an unused label.
- **Verify:** no grant outside its attribution rule; no request attributed to `system` (history has none); every post `known`; all constraints validated.

## M3 — ownership keys (8B)

- **Delta:** nine UNIQUE `(id, owner)` or `(id, parent)` keys that the composite FKs reference:
  - `conversation_id_owner_key`
  - `message_id_conversation_key`
  - `document_id_owner_key`
  - `collection_id_owner_key`
  - the `id_owner_key` of the desk folder, desk workspace, post folder and asset folder
  - `blog_revision_post_locale_key`

  Plus three supporting indexes for the new FKs.
- **Prerequisites:** none.
- **Preflight:** none. Each key is a superset of a primary key, so it cannot fail on data.
- **Effects:** index builds. `retrieval.document` and `ai.message` are the largest.
- **Locks:** `CREATE UNIQUE INDEX CONCURRENTLY` takes no write lock and cannot run inside a transaction. `ADD CONSTRAINT … USING INDEX` is a brief catalog lock.
- **Failure and recovery:** an interrupted CONCURRENTLY build leaves an INVALID index. Drop it and rerun the statement. Each statement has an `IF NOT EXISTS` guard where Postgres allows one.
- **Verify:** `invalid_indexes = 0`, `keys_missing = 0`.

## M4 — composite ownership (8B, P-4 to P-7, P-19)

- **Delta:**
  - new column `ai.agent_proposal.user_id`, backfilled from the proposal's conversation;
  - unique key `agent_proposal_id_owner_key` and indexes;
  - drop of the redundant `agent_proposal_exec_unique_idx`;
  - CHECKs `agent_proposal_owner_acts` (an approver or reverter is the owner) and `blog_asset_folder_needs_uploader`.
  - Nineteen single-column FKs are replaced by composites:

| Relation | Composite FK | On delete |
|---|---|---|
| desk folder parent, post folder parent, asset folder parent | `(parent_id, user_id)` → folder `(id, user_id)` | cascade |
| desk file, blog post, blog asset → folder | `(folder_id, owner)` → folder `(id, user_id)` | NO ACTION (the app moves rows to root first) |
| active workspace | `(workspace_id, user_id)` → workspace | cascade |
| proposal → conversation, → message | `(conversation_id, user_id)`, `(message_id, conversation_id)` | cascade |
| external operation → proposal | `(proposal_id, user_id)` | cascade |
| turn → message, → conversation owner | `(message_id, conversation_id)`, `(conversation_id, user_id)` | cascade |
| model call → message | `(message_id, conversation_id)` | cascade |
| chunk → document owner | `(document_id, user_id)` | cascade |
| corpus map → collection owner | `(collection_id, user_id)` | cascade |
| published revision → revision of that post and locale | `(revision_id, post_id, locale)` | restrict |

- **Prerequisites:** M3 for the keys, and M2 for `blog_post_folder_needs_author`.
- **Preflight:** one `violation_*` count per relation: the stored owner or parent disagrees with the referent, or an asset in a folder has no uploader. Totals for proposals and chunks.
- **Conversion:** only the proposal `user_id` backfill, which records the conversation's owner. **An owner anomaly is never converted.** VALIDATE fails, and the release stops for a decision ("Do not silently accept … owner anomalies").
- **Effects:** an UPDATE of every proposal row (a small table). FK swaps.
- **Locks:**
  - ADD CONSTRAINT NOT VALID takes SHARE ROW EXCLUSIVE on both tables, with no scan.
  - VALIDATE takes SHARE UPDATE EXCLUSIVE. The longest is `chunk`: it scans the chunk table against the document key; reads and writes continue.
- **Window:** after the COMMIT, new writes are already checked by the composites.
- **Failure and recovery:** the transaction is all-or-nothing. A failed VALIDATE leaves that FK NOT VALID: it is enforced for new rows, and the existing anomaly is listed. Decide on the row, then rerun the VALIDATE statements.
- **Negative rehearsal:** a post filed in another user's folder. The preflight reported `violation_post_foreign_folder = 1` and VALIDATE refused the row.
- **Verify:** `proposals_without_owner = 0`, `constraints_not_validated = 0`, `single_column_fks_left = 0`.

## M5 — vocabularies and identities (8B, P-11, P-21, R-10)

- **Delta:**
  - CHECKs `turn_outcome_known` (`ok`, `error`, `cancelled`, `awaiting_decision`) and `model_call_outcome_known` (`ok`, `error`, `cancelled`);
  - drop `image.metadata.deleted_at`, which no code writes or reads;
  - rename `mcp.call_log.registry_version` → `registry_digest`.
- **Prerequisites:** none.
- **Preflight:** the distinct outcomes with counts; `violation_turn_outcome_unknown`, `violation_model_call_outcome_unknown` and `violation_image_metadata_deleted`; the call-log row count.
- **Conversion:** none. The rename keeps every historical row: the column always held the digest, as the R-10 identity in [stage-8b.md](./stage-8b.md) §6 explains. An unknown outcome is not rewritten; VALIDATE fails and lists it for a decision.
- **Locks:** CHECK NOT VALID then VALIDATE. DROP and RENAME COLUMN are brief catalog locks with no rewrite.
- **Failure and recovery:** the DO block refuses if any `deleted_at` holds a value. The transaction is all-or-nothing.
- **Verify:** `constraints_not_validated = 0`, `registry_digest_missing = 0`.

## M6 — enum member removal (8B, P-15)

**Not authorized for production yet.** Rehearsed only.

**Inventory and disposition.** The preflight counts each member first.

| Enum | Member | Disposition | Why |
|---|---|---|---|
| `notifications.delivery_status` | `skipped`, `retrying` | **Removed** | No producer: a retry is `pending` with `next_attempt_at` |
| `mcp.mcp_call_outcome` | `tool_error` | **Removed** (and from the `mcp_call_stage_outcome` CHECK) | The classifier cannot produce it |
| `ai.agent_proposal_risk_tier` | `low` | **Removed** | `riskTierOf` answers `medium` or `high` only |
| `retrieval.chunk_level` | `sentence` | **Kept** | A type swap rewrites `chunk` and its HNSW index. About 180 MB of rewrite would exceed the 512 MB Neon cap with both copies alive. Marked in the schema |
| `ai.message_role` | `system`, `tool` | **Kept** | The message writer accepts them (AI SDK roles) |
| `notifications.notification_type` | `mention`, `comment`, `follow` | **Kept** | The showcase produces them |

- **Delta:** for each removed member, swap the type:
  - rename the old type to `*_retired`;
  - create the new type;
  - `ALTER COLUMN … TYPE … USING col::text::new`;
  - restore the default;
  - drop the old type.

  Partial indexes and CHECKs that compare the column with a literal are dropped first and recreated after. These are five delivery indexes, plus `mcp_call_stage_outcome` and `mcp_call_query_scope`.
- **Prerequisites:** none. The preflight must show `violation_removed_members_in_use = 0`.
- **Conversion:** none. A row that still carries a removed member aborts the swap; it is never mapped to another member.
- **Effects and locks:** `ALTER COLUMN TYPE` **rewrites** the table under ACCESS EXCLUSIVE:
  - `notification_deliveries` (7–30 day retention);
  - `mcp.call_log` (90 day retention);
  - `agent_proposal` (small).

  Reads and writes on those tables wait during the rewrite.
- **Failure and recovery:** one transaction, so a failure leaves every type as it was.
- **Negative rehearsal:** one `skipped` delivery. The preflight reported `violation_removed_members_in_use = 1` and the migration raised.
- **Verify:** `retired_types_left = 0`, `removed_labels_left = 0`.

## M7 — append-only provenance (8B, P-23)

- **Delta:** runs `src/lib/server/db/supplements.sql` (`\ir`), the same file every database gets:
  - function `admin.enforce_append_only()`;
  - BEFORE UPDATE triggers on `admin.audit_log`, `jobs.job_execution`, `ai.agent_proposal_step`, `ai.agent_proposal_revert_step` and `blog.revision`.
  - `blog.revision` exempts `search_vector` and `author_attribution`, and allows `author_id` only to become NULL (erasure).
  - DELETE stays allowed, because retention and erasure delete rows.
- **Prerequisites:** M2 (the revision trigger names `author_attribution`).
- **Preflight:** none. The file only creates the function and triggers.
- **Effects:** none on data.
- **Locks:** CREATE TRIGGER takes SHARE ROW EXCLUSIVE on each table for a moment.
- **Failure and recovery:** idempotent (`CREATE OR REPLACE`, `DROP TRIGGER IF EXISTS`), so a rerun is safe. To withdraw, `DROP TRIGGER …` and `DROP FUNCTION admin.enforce_append_only()`.
- **Verify:** `triggers_missing = 0`.

## M8 — retrieval identity and derivation outcome (8C, R-5, R-2, R-8, R-12)

- **Delta:** enum `retrieval.document_derivation_outcome` (`complete`, `degraded`); nullable
  `document.resource_key`, `document.locale`, `document.derivation_outcome`,
  `corpus_map.derivation_key`; CHECKs `document_docs_resource_key` (a docs document has a key) and
  `document_derivation_outcome_ready` (an outcome only on a `ready` document).
- **Conversion (deterministic, docs corpus only):** `source_uri` `/docs/…` → `doc:/docs/…`,
  `/workflows/…` → `page:/workflows/…` (the same function the ingest uses,
  `#lib/search/resource-key.ts`), `locale = 'en'` (the corpus is English by construction). Every
  other source keeps null: private content is no public resource, and its language was never
  recorded.
- **Not converted:** `derivation_outcome` and `corpus_map.derivation_key` stay null. Their facts
  were never recorded; null reads as unknown, and the next ingest or map refresh derives again.
  Nothing is written that the past did not record.
- **Refusal:** a docs row whose `source_uri` is null or outside `/docs` and `/workflows` stops the
  change before any DDL (`violation_docs_without_derivable_key`). It is decided row by row.
- **Effects and locks:** catalog changes (brief ACCESS EXCLUSIVE, no rewrite); the backfill updates
  the docs corpus rows only; VALIDATE takes SHARE UPDATE EXCLUSIVE.
- **Release order:** in the window, with no docs ingest running; the 8C application writes the key.
- **Failure and recovery:** one transaction; a failed VALIDATE leaves the CHECK NOT VALID. The old
  application never reads the new columns, so an app rollback is compatible once
  `document_docs_resource_key` is dropped.
- **Verify:** `constraints_not_validated`, `docs_without_key`, `key_not_from_source`,
  `keys_outside_docs`, `outcomes_fabricated`, `map_keys_fabricated` all 0.

## M9 — lifecycle coherence, consent scopes, job claim (8C, P-17, A-2, S-7)

- **Delta:** five `agent_proposal_*_coherent` CHECKs and two `agent_external_operation_*_coherent`
  CHECKs (each lifecycle fact exists exactly in the states that imply it); `granted_scopes` renamed
  `consent_scopes`; table `jobs.job_claim`.
- **Conversion:** none. A historical row that violates a CHECK fails VALIDATE; the constraint stays
  NOT VALID (enforced for new rows) and the preflight's `violation_*` counts go to ApeDevil. A
  missing timestamp is never invented.
- **Not rewritten:** stored external disclosures keep the key `grant: 'once'` they were shown under
  (`disclosures_with_grant_key` counts them). The current word is `approvalSpan`; no reader reads
  the key back, and a disclosure is the record of the card the user saw.
- **Before applying:** drain the approval doors. The preflight's `in_flight_proposals` and
  `in_flight_external_operations` are 0, so no transition crosses the rename.
- **Effects and locks:** catalog changes under a brief ACCESS EXCLUSIVE; no rewrite.
- **Failure and recovery:** one transaction; the reverse rename restores the old application.
- **Verify:** `constraints_not_validated = 0`, `consent_scopes_missing = 0`, `job_claims = 0`.

## M10 — an uncertain graph write keeps its lease (8D, R-1)

`10-uncertain-graph-write.sql` widens M1's `document_graph_write_lease` CHECK from `writing`,
`pending_removal` to `writing`, `failed`, `pending_removal`: a write whose answer was lost (timeout,
transport failure, 5xx) is recorded `failed` and keeps its lease, so cleanup, erasure and a retry
still wait the settle margin (D-61). Widening only, so every existing row passes; no value is
written. Locks: brief ACCESS EXCLUSIVE for DROP/ADD, VALIDATE under SHARE UPDATE EXCLUSIVE.
Recovery: the transaction is all-or-nothing; the reverse is M1's CHECK once no `failed` row holds a
lease. The schema-version preflight reports it as `m10_uncertain_lease`.

## Rehearsal record (2026-11-30)

The rehearsal used the harness `scripts/db/rehearse-changes.sh` on a disposable, loopback Postgres 16. Inputs:
- `from` = `origin/main` (the production schema);
- seed = `rehearsal-seed.sql`, which holds production-shaped synthetic rows. That means 20,000 documents and about 30,900 chunks, plus grants, requests, posts, revisions, folders, desk files, workspaces, conversations, turns, model calls, proposals, deliveries, call log and image metadata. It includes the legacy shapes: revoked without a revoker, resolved without a resolver, revisions without an author, and an asset without an uploader.

| Run | Result |
|---|---|
| M1–M7 on the populated seed | Every preflight printed, every verify 0. Apply times: 45, 60, 110, 120, 52, 75 and 38 ms. **The migrated database equals the target schema** (columns, constraints, indexes, enum labels in order, triggers, function bodies) |
| M1–M7 on `rehearsal-seed-anomalies.sql` | Stops at M4: `violation_post_foreign_folder = 1`, and VALIDATE refuses `blog_post_folder_owner_fk` |
| M6 alone on the anomaly seed | `violation_removed_members_in_use = 1`, raises `M6: a member to be removed is still in use` |
| M1–M9 on the populated seed (8C) | Every preflight printed, every verify 0. Apply times 56, 73, 139, 121, 54, 105, 61, 145 and 62 ms. **The migrated database equals the target schema.** The seed gained the 8C shapes: executed proposals with their approval and execution times (as the transitions write them), external operations pending and settled under the old `grant` disclosure key, and a workflow docs row |
| M1–M9 on `rehearsal-seed-anomalies-8c.sql` | Stops at M8: `violation_docs_without_derivable_key = 1`, raises `M8: a docs document has no derivable resource key` |
| M1–M10 on the populated seed (8D) | Every preflight printed, every verify 0; **the migrated database equals the target schema** (2026-11-30, from `origin/main`) |
| M1–M7 and M9 on the same seed | Stops at M9's VALIDATE: `violation_execution = 1`, `agent_proposal_execution_coherent` refused |

### Stage 8E: the declared sequence and both release variants (2026-12-01)

The 8D reproduce command selected the migrations with the glob `0*.sql`, which does not match
`10-uncertain-graph-write.sql`: anyone rerunning it rehearsed M1–M9 and missed M10. (The 8D run
itself passed the files explicitly, so its record above stands; the documented command was wrong.)
The sequence is now declared, never discovered by a name pattern:

- `scripts/db/changes/poe-stage-8/migrations.manifest` lists `M1`…`M10` in release order with their
  files; M6 alone carries `deferrable`.
- `sequence.sh` prints that list (`--defer M6` holds M6 back; deferring any other id is refused).
- `migrations-manifest.gate.test.ts` holds the manifest equal to the directory (every `NN-*.sql`
  once, in number order, id = number), classifies every other file (preflight, verify, fixture,
  declared drift, write fence, maintenance script) and fails on an unknown one, and forbids a
  filename glob in this document and the release checklist.
- The harness takes `REHEARSAL_EXPECTED_DRIFT=<file>`: the run passes only if the schema difference
  from the target is exactly the declared one, line for line. Without it, any difference fails.

| Run (from `origin/main`) | Result |
|---|---|
| Variant A: M1–M10 with M6, populated seed | Every preflight printed, every verify 0; **the migrated database equals the target schema** |
| Variant B: M1–M10 with M6 deferred, populated seed, `REHEARSAL_EXPECTED_DRIFT=06-enum-removal.deferred-drift.txt` | Every verify 0; **the schema differs from the target exactly as declared** (8 lines, below) and in nothing else |
| Negative control: variant B without M10 (what the old glob selected) | Fails: the schema differs (M10's widened lease CHECK is missing) |
| M1–M10 on `rehearsal-seed-anomalies.sql` | Stops at M4: `violation_post_foreign_folder = 1`, VALIDATE refuses `blog_post_folder_owner_fk` |
| M1–M10 on `rehearsal-seed-anomalies-8c.sql` | Stops at M8: `violation_docs_without_derivable_key = 1` |
| M6 alone on the anomaly seed | `violation_removed_members_in_use = 1`; raises `M6: a member to be removed is still in use` |

**Variant B is not schema equality.** With M6 deferred the database keeps, on purpose:

| Object | Kept in the database | The target (and the application's types) |
|---|---|---|
| `notifications.delivery_status` | `pending, processing, sent, failed, skipped, retrying, dead` | without `skipped`, `retrying` |
| `mcp.mcp_call_outcome` | … `threw, tool_error, unknown_method` … | without `tool_error` |
| `ai.agent_proposal_risk_tier` | `low, medium, high` | `medium, high` |
| CHECK `mcp_call_stage_outcome` (tool stage) | admits `tool_error` | does not |

Compatibility: the database accepts a superset of what the application writes. No code path
produces a removed member (P-15 inventory; the classifier, `riskTierOf` and the delivery worker
are the only producers), so the extra labels are unreachable from the application; a row that
held one would be read as a value outside the TypeScript union, which is why M6's preflight
`violation_removed_members_in_use` must read 0 before and after the release. Drizzle's `db:push` would try to
reconcile the enums itself: it must not be run against a variant-B database (it never is in
production; the release applies the manifest). M6 applied later closes the drift to equality.

To reproduce (loopback Postgres only):

```bash
export V10R_REHEARSAL_ADMIN_URL=postgres://postgres@127.0.0.1:55432/postgres
D=scripts/db/changes/poe-stage-8
# Variant A: M1–M10 with M6
bash scripts/db/rehearse-changes.sh origin/main $D/rehearsal-seed.sql $(bash $D/sequence.sh)
# Variant B: M6 deferred, the drift declared
REHEARSAL_EXPECTED_DRIFT=$D/06-enum-removal.deferred-drift.txt \
  bash scripts/db/rehearse-changes.sh origin/main $D/rehearsal-seed.sql $(bash $D/sequence.sh --defer M6)
# Negative fixtures: each must STOP at the change named above
bash scripts/db/rehearse-changes.sh origin/main $D/rehearsal-seed-anomalies.sql $(bash $D/sequence.sh)
bash scripts/db/rehearse-changes.sh origin/main $D/rehearsal-seed-anomalies-8c.sql $(bash $D/sequence.sh)
```

**What the rehearsal does not prove.** The rehearsal does not show production's real row counts, the anomalies production actually holds, or the lock durations at production size. The read-only preflights in step 1 of the release checklist measure these. Neon-specific behavior (connection pooler, branch storage) is not rehearsed.
