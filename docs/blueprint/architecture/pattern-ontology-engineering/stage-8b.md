# Stage 8B — Persistence and identity

Stage 8B, authorized 2026-11-30 ("POE — Stage 8A Review and Stage 8B Authorization"). It builds on
the corrected Stage 8A. **Governing objective:** unknown provenance is not valid provenance. A
cleanup observation must not authorize a newer state. Historical attribution must not be fabricated.
Persistence constraints must enforce genuine domain relationships.

**What this stage did not do.** Nothing here touched a live database, Neo4j, a deployment or `main`.
The production migrations are written and rehearsed, not applied. "No production enum migration is
authorized yet." Stage 8C has not started.

## 0. Stage 8A corrections (commit `5ea3c32`)

ApeDevil's review of Stage 8A found five integrity gaps. Each was corrected before 8B began.

| Review point | Correction |
|---|---|
| A graph fact needed only "not retired" to be read | Reads admit a fact only through a contribution of a **live, published, eligible document of the fact's own owner** (the `$live` allow-list, `liveGraphDocuments`). Legacy facts without provenance are invisible. No traversal passes through an unsupported node. Shortest path is one statement |
| A cleanup observation could close over a newer write | **Write fence:** `claimGraphWrite` takes a lease, and each claim or record bumps `graph_generation`. `closeGraphCleanup` closes only at the observed generation with no live lease. CHECKs tie the mirror state to the lifecycle and the lease |
| Relationship weights could survive their contributors | Relationships are MERGEd by explicit type, and weights derive from surviving contributions only. A malformed read-back throws instead of reading as zero |
| Erasure could pass a graph it could not see | The withdrawal fence runs first. "Graph unconfigured" is not "no data". `ErasureIncompleteError` reports a partial erasure honestly |
| Reconciliation mixed categories | Categories are reported separately. Inventory shapes fail closed. The digest is bound to the scope. A legacy purge happens only by reviewed plan. Verification re-reads both stores |

M1 (`01-retrieval-graph-mirror.sql`) now carries the corrected columns (`graph_write_lease_until`,
`graph_generation`, two CHECKs). It is part of the single plan below. The 8A rehearsal record is in
[neo4j-reconciliation.md](./neo4j-reconciliation.md). No Cypher changed in 8B.

## 1. Outcome

| Requirement | Result |
|---|---|
| Persistence ontology map | Every user reference has a role (§2). No column was renamed for consistency alone |
| Erased historical actors | Nullable RESTRICT reference plus `actor attribution` (`known` · `system` · `erased` · `unknown`). No synthetic user, and no reassignment to an admin. The sole-admin restriction is removed (§3) |
| Composite constraints P-4, P-5, P-6, P-7, P-19 | 19 single-column FKs replaced by composites on `(id, owner)` and `(id, parent)` keys. Unconstrained `*_id` columns are registered and gated (§4) |
| Vocabularies | CHECKs only on genuine closed sets stored as text. Misleading docs and dead declarations are fixed. A retention coverage gate is added. Append-only is an explicit policy, enforced by a trigger (§5) |
| P-15 | Inventoried. Three types are swapped by an explicit migration; three members are kept with a reason. Rehearsed, **not authorized for production** (§5.4) |
| P-27 | Deferred, recorded as D-46 |
| R-5, R-10 | Canonical identity model defined (§6). The registry digest column is renamed and the snapshot carries the digest, preserving history. R-5's implementation is coordinated with 8C |
| One migration plan | [migration-manifest.md](./migration-manifest.md): M1–M7, each with preflight, verify, locks, recovery and order. The rehearsal shows the migrated `origin/main` equals the target schema |
| Release checklist | 7-step procedure, rows 33–37 ([release-checklist.md](./release-checklist.md)) |

## 2. Persistence ontology map

The six roles come from the Stage 8A backlog. A role says what the reference **means**, which decides
what erasure may do with it. The spelling of the column stays as it is (P-14): `author_id` and
`uploader_id` name the role better than a uniform `user_id` would, and renaming stored columns
for uniformity is churn against stored data.

| Role | Meaning | Erasure rule |
|---|---|---|
| **owner** | Whose row it is; authorization reads it | Cascades with the account |
| **author** | Who wrote or supplied the content | The content may outlive its author. The reference is erased and the act kept |
| **acting principal** | Who performed a recorded act | Erased with the actor; the record survives |
| **grantor** | Who conferred an authorization on someone else | Erased, never reassigned |
| **administrator** | Who decided (revoked, resolved, approved, hid, configured) | Erased, never reassigned |
| **authorization subject** | Whom an authorization is about | Cascades (the grant ends with its subject) |

### Every reference to `auth.user`

| Column | Role | FK on delete | Attribution | Notes |
|---|---|---|---|---|
| `auth.grant.user_id` | authorization subject | cascade | — | |
| `auth.grant.granted_by` | grantor | **restrict**, nullable | `granted_by_attribution` (known, erased, unknown; never system) | P-1 |
| `auth.grant.revoked_by` | administrator | **restrict** (was set null) | `revoked_by_attribution` (null while active) | P-1 |
| `auth.grant_request.user_id` | authorization subject | cascade | — | |
| `auth.grant_request.resolved_by` | administrator | **restrict** (was set null) | `resolved_by_attribution`: `system` only for `expired` | P-18 |
| `blog.post.author_id` | author | **restrict**, nullable | `author_attribution` | P-1. A post is also authorized by its author: an erased author's post is admin-managed |
| `blog.revision.author_id` | author | **restrict** (was set null) | `author_attribution` | Append-only; the author may only become NULL |
| `blog.comment.author_id` | author | restrict | — | The user's own speech: erasure hard-deletes it |
| `blog.asset.uploader_id` | author | set null | — | The asset outlives the uploader. It makes no provenance claim, and a folder placement needs an uploader (CHECK) |
| `blog.comment.hidden_by` | administrator | set null | — | A moderation trace, not provenance of the content |
| `blog.post_folder.user_id`, `blog.asset_folder.user_id` | owner | cascade | — | |
| `ai.conversation.user_id` | owner | cascade | — | Turns, proposals and model calls inherit it through composite FKs |
| `ai.turn.user_id`, `ai.agent_proposal.user_id`, `ai.agent_external_operation.user_id` | owner (denormalized) | composite → parent `(id, user_id)` | — | P-6, P-7. `agent_proposal.user_id` is new |
| `ai.agent_proposal.approved_by`, `reverted_by` | acting principal | set null | — | CHECK: it equals the owner, so it cascades with the owner in practice |
| `ai.mcp_peer.updated_by`, `ai.mcp_peer_tool.reviewed_by`, `ai.provider_connection.updated_by`, `name_check.source_connection.updated_by` | administrator | set null | — | Configuration "last changed by": not history, so nothing is fabricated when it clears |
| `image.metadata.approved_by` | administrator | set null | — | Showcase review state |
| `notifications.notifications.actor_id` | acting principal | set null | — | The originator of a notification addressed to someone else |
| `analytics.events.debug_owner_id`, `analytics.sessions.debug_owner_id`, `paired_admin_user_id` | administrator (debug pairing) | set null | — | Debug attribution only |
| `analytics.pairing_codes.admin_user_id` | owner | cascade | — | |
| `personalization.custom_palettes.created_by` | owner | cascade | — | Named `created_by`, means owner (P-13, recorded) |
| `retrieval.document.user_id`, `collection.user_id`, `corpus_map.user_id`, `chunk.user_id` | owner | cascade; chunk and corpus map via composite | — | P-6 |
| `desk.*.user_id` (folder, file, file_revision, markdown, record, spreadsheet, theme, theme_preset, workspace, workspace_active) | owner | cascade; placement and active workspace via composite | — | D-14: detail-table 1:1 (P-2) waits for the Desk refactor |
| All other `user_id` columns (sessions, accounts, passkeys, two-factor, OAuth, notifications, preferences, analytics user events, feedback, image assets, announcement dismissals) | owner | cascade | — | Feedback splits by status (`eraseSubmitterFeedback`) |
| `admin.audit_log.actor_id`, `dbops.operation.actor_id` | acting principal | soft reference (no FK) + email snapshot | — | The audit record outlives the actor (append-only) |

**The rule (D-41).**
- A **role whose history matters** (grantor, a revoking or resolving administrator, an author of kept content) is a nullable RESTRICT reference with an attribution. RESTRICT makes an erasure path that forgets the column fail instead of silently dropping who acted.
- A **trace that is not history** (who last edited a configuration row, a debug pairing) stays SET NULL.
- **Owners** cascade.

## 3. Erased historical actors

`auth.actor_attribution`:

| Value | Reference | Meaning |
|---|---|---|
| `known` | present | The actor is recorded and resolvable |
| `system` | NULL | No person acted: the system did (grant-request expiry only) |
| `erased` | NULL | A person acted, and their account was erased (Art 17). Set by erasure |
| `unknown` | NULL | History never recorded who acted (legacy rows only, set by M2) |

- **NULL never means two things.** A CHECK ties each reference to its attribution. Erasure writes
  `erased` explicitly, and the expiry job writes `system` with the new status `expired`. Before 8B,
  expiry wrote `denied` with a NULL resolver, which made an expiry indistinguishable from an erased
  admin's denial (P-18).
- **No synthetic user.** A tombstone principal would be a row that pretends to be an actor. It would
  join as a real user, could hold grants, and would make "who granted this?" answer with a fiction.
  The attribution says what is known instead.
- **Never an admin.** Erasure used to hand posts and grant provenance to another admin
  (`referencesNeedingReassignment`). That fabricated authorship ("admin X wrote this") and grant
  provenance ("admin X granted this"). Both are removed.
- **Legacy rows are not guessed.** M2 marks a historical NULL as `unknown`: a revocation without a
  revoker, a resolution without a resolver, a revision without an author. It does not infer
  `system` or `erased`, because neither was recorded.
- **Sole-admin restriction: removed.** It existed only because reassignment needed another admin
  (`SoleAdminBlockedError`). Erasure no longer needs an admin. Admin authority is the
  `ADMIN_USER_ID` list, not a column, so erasing the only configured admin removes no data the
  system depends on. The operator updates the list. Both account-deletion routes dropped their
  409 path.

**Tests.**
- `privacy/mutations.pglite.test.ts` covers erasure:
  - actors are erased, not reassigned;
  - the sole admin is erased;
  - folders are emptied before their cascade.
- `persistence-constraints.pglite.test.ts` → "Actor attribution" covers the database side:
  - every illegal shape is refused, and every legal shape is accepted;
  - deleting a user without erasing the attribution fails (RESTRICT).
- `grants.pglite.test.ts` covers expiry: `expired` + `system`.

## 4. Composite constraints (P-4, P-5, P-6, P-7, P-19)

**Keys.** Nine UNIQUE keys make `(id, owner)` or `(id, parent)` referenceable (M3). Each is a
superset of a primary key, so it cannot fail on data.

**Relations.** The full list is in the [manifest, M4](./migration-manifest.md#m4--composite-ownership-8b-p-4-to-p-7-p-19):
- **P-4 placements:** a file, post or asset sits in a folder of its own owner. A folder's parent is a folder of the same owner. The active workspace is the owner's own.
- **P-5:** a published revision is a revision of **that** post and locale.
- **P-6:** a chunk's owner is its document's owner, and a corpus map's owner is its collection's owner.
- **P-7:** a proposal carries its owner (`user_id`, new), equal to its conversation's owner, and its message belongs to that conversation. An external operation and a turn carry their parent's owner. A model call's message is in its conversation.

**FK deletion behaviour, reviewed.**
- **Hierarchy and ownership edges cascade,** as their single-column forms did.
- **Placement edges** (file, post, asset → folder) were SET NULL and are now NO ACTION.
  - Postgres 15+ can null one column of a composite FK (`SET NULL (folder_id)`), but drizzle-kit push drops that form and re-adds it on every push. The same happens to DEFERRABLE (probed).
  - A rule that flaps on every push is not a rule, so the application moves a folder's rows to root before deleting it: `deleteFolder`, `deletePostFolder`, `deleteAssetFolder`, and account erasure.
  - A path that forgets this fails (NO ACTION), and does not orphan rows.
- **Published revision → revision** stays RESTRICT: a published revision cannot vanish.

**Nullability.** A composite FK with MATCH SIMPLE skips the check when any column is NULL. Two
placements have a nullable owner (`post.author_id` after erasure, `asset.uploader_id`). For those,
a CHECK says a folder placement needs the owner (`blog_post_folder_needs_author`,
`blog_asset_folder_needs_uploader`), and erasure moves those rows to root.

**Indexes and ordering.**
- New supporting indexes: `desk_file_folder_idx`, `desk_workspace_active_workspace_idx`, `model_call_message_idx`, `agent_proposal_user_idx`, `agent_proposal_message_idx`, and three actor-reference indexes on grants and grant requests. RESTRICT and NO ACTION checks need them on user and folder deletes.
- The redundant `agent_proposal_exec_unique_idx` is dropped (P-8).
- Order: keys before FKs (M3 before M4); FKs added NOT VALID, then validated after the commit.

**App-level checks kept.** `updatePostMetadata` and `updateAssetMetadata` still check that the
destination folder belongs to the row's owner, so a user gets a clear refusal instead of a
constraint error. The database is the authority.

**P-19 untyped references.** `db/soft-references.ts` registers every `*_id` column without an FK:
51 entries, kinds `soft`, `discriminated`, `catalog`, `external` and `minted`, each with its referent
and reason. `soft-references.gate.test.ts` fails on a new unconstrained `*_id` without an entry, and
on an entry that outlives its column. Lifetimes are stated where a reference dangles by design: tool
calls after 180 days, analytics sessions after 60.

**D-14 coordination.** The Desk refactor is pending (D-14). 8B adds only constraints that hold
for any Desk shape (owner placement, active workspace). It leaves alone:
- the detail-table 1:1 (P-2);
- the duplicated registry fields (P-3);
- `desk.theme.active_preset_id`, which mixes a built-in key and a row id, is registered as a `catalog` soft reference with finding P-19, and is split with the refactor.

**Tests.** `persistence-constraints.pglite.test.ts` (40 tests) covers P-4, P-5, P-6 and P-7. It
inserts and updates a cross-owner or cross-parent row for every relation and asserts the refusal.
It also asserts that the owner's own row is accepted, that a non-empty folder cannot be deleted,
and that a subtree still cascades.

## 5. Vocabularies

### 5.1 CHECKs and enums only where genuine (D-43)

| Finding | Disposition |
|---|---|
| P-11 `ai.turn.outcome`, `ai.model_call.outcome` | **CHECK** on the closed `TurnOutcome` / `ModelCallOutcome` sets (M5) |
| P-11 `ai.mcp_peer.last_test_outcome`, showcase `cycle_run.status/trigger`, `type_specimen_history.change_type`, `revision.translated_by`, `admin.audit_log.action/target_type` | **No CHECK.** The showcase columns are specimens. `translated_by` is a model or tool name (open). `audit_log.action` is an open, growing verb list; a CHECK would force a migration for every new audited action |
| P-17 `grant_request` status ↔ resolution | **CHECK** `auth_grant_request_resolution` (pending ⇔ unresolved ⇔ no attribution; `expired` ⇔ `system`) |
| P-17 proposal lifecycle columns, `notifications.is_read`/`read_at`, `user.banned`/`banned_at`, external-operation claim columns | **Deferred to 8C**, with the proposal state machine (S-1, one owner). `banned*` are Better Auth columns |
| P-18 | Done (§3) |
| P-29 `published_revision.locale` | **Enforced transitively:** the P-5 FK points at `revision (id, post_id, locale)`, and `revision.locale` carries the locale CHECK |
| P-29 preference locale/timezone, quiet hours, palette id | Deferred, low. Validated at the boundary |
| P-10 outcome words, P-12 duplicated provider enums, P-13 collisions, P-26 off-switch words | **No universal outcome enum.** Different tables record different processes, and one enum would erase real differences (D-34). The stored names stay. The collisions that misled readers have naming.md rows: the role words, `kind` vs outcome (P-9), and `created_by` as owner |
| P-24 two `audit_log` tables | `showcase.audit_log.actor_id` is registered as a type specimen, not an identity |
| P-25 `user.banned_at` without time zone | Vendor table (Better Auth). Left as is, low |

### 5.2 Misleading docs and dead declarations

| Finding | Fix |
|---|---|
| P-8 proposal header claimed the partial unique index guarantees exactly-once | Header and `markExecuting` comment corrected (the conditional UPDATE does); the redundant index is dropped |
| P-9 naming.md taught `kind` with `agent_proposal_step.kind`, which stores an outcome | Example corrected; the stored name stays |
| P-16 `retrieval.document` documented a `'catalog'` source | Comment fixed |
| P-16 consent events said "withdrawal" | Comment fixed: a withdrawal is a `change` to a lower tier |
| P-21 `image.metadata.deleted_at`, never written, read by the privacy report | Column dropped (M5); report filters removed |
| P-28 docs named `dbops.run` | `neon-branch-refresh.md` and two hub READMEs now say `dbops.operation` |
| R-10 naming.md named `RetrievalEngine`, absent from code | Row corrected to `RetrieverId` |
| R-10 four docs cited the retired `graph/rag/` path | Now `graph/retrieval/` |
| Notification delivery doc listed `skipped`, `retrying` | Updated with the removal |

### 5.3 Retention coverage (P-20)

`retention/coverage.ts` (`tableEndings`) states how every table ends when the schedule does not age
it out and no cascade binds it. There are 28 entries:

| Kind | Count | Meaning |
|---|---|---|
| bounded | 17 | Configuration or reference data |
| editorial | 4 | Content that lives until an editor deletes it |
| erasure | 3 | Ends only with account erasure |
| swept | 3 | A job outside the schedule removes rows |
| unbounded | 5 | Nothing ends it; each is named and reasoned |

The five unbounded tables are `auth.verification` and `auth.oauth_client_assertion` (vendor, flagged
P-20), `dbops.operation`, `showcase.audit_log` and `showcase.cycle_run`.

`coverage.gate.test.ts` fails when a table is in none of {scheduled, cascade-bound, listed}, or when
an entry outlives its table. The unbounded entries are the audit's result. They are visible
decisions, not fixes.

### 5.4 Audit immutability (P-23, D-44)

**Policy.** A provenance record is append-only. Once written, it changes only by deletion, which
belongs to retention or erasure. The policy covers:
- `admin.audit_log`;
- `jobs.job_execution`;
- `ai.agent_proposal_step` and `ai.agent_proposal_revert_step` (receipts);
- `blog.revision` (content history).

**Database enforcement, investigated and chosen.**
- **Role grants (REVOKE UPDATE)** were rejected. The application connects with one connection
  string (`NEON_DATABASE_URL_PROD`) whose role owns the tables, and an owner can grant itself the
  privilege back, so a revoke is not a boundary. A separate writer role would be an infrastructure
  change, which this initiative does not make.
- **A BEFORE UPDATE trigger** was chosen. `admin.enforce_append_only()` raises on any change,
  with per-table exemptions:
  - `col` may change freely;
  - `col:erase` may only change to NULL.

  `blog.revision` exempts `search_vector` (derived) and `author_attribution`, and allows
  `author_id` only to become NULL. Erasure is the one permitted rewrite, and it cannot reassign.
- DELETE stays allowed.

Drizzle cannot declare triggers, so they live in **schema supplements**
(`src/lib/server/db/supplements.sql`). The file is applied by:
- `db:supplements` (part of `db:setup`);
- the PGlite test setup;
- the rehearsal harness;
- M7 in production.

Tests refuse an update of each record type and still allow retention to delete it.

### 5.5 P-15 inert enum members

Inventory and dispositions are in the [manifest, M6](./migration-manifest.md#m6--enum-member-removal-8b-p-15) (D-45):
- **Removed:**
  - `delivery_status` `skipped` and `retrying`;
  - `mcp_call_outcome` `tool_error`;
  - `agent_proposal_risk_tier` `low`.
- **Kept, with reasons:**
  - `chunk_level` `sentence`: a type swap rewrites the chunk table and its HNSW index, beyond the 512 MB Neon cap;
  - `message_role` `system` and `tool`: the writer accepts them;
  - `notification_type` `mention`, `comment` and `follow`: the showcase produces them.

The swap runs only after the preflight counts zero rows. It was rehearsed, including a negative run
that refused a row in use. It is **not authorized for production**: the release checklist carries
it as a separately approved step.

### 5.6 P-27 notification settings as columns

**Deferred, recorded as D-46.** The 18 boolean columns work: the router reads `key in settings`, and the
matrix has three intentional gaps. Turning them into a `(user, type, channel)` table means:
- a data migration of every settings row;
- a router change;
- parity tests.

That buys nothing a user sees, and it is not a persistence-integrity defect (no wrong state is
representable that a constraint would refuse). Revisit when a notification type or channel is
added.

## 6. R-5 and R-10 — identity

### Canonical identity model (D-47)

| Identity | What it names | Canonical form | Where |
|---|---|---|---|
| **Resource key** | A public thing: a docs page, a pattern, a showcase | Locale-bare: `doc:/docs/<section>/<slug>`, `pattern:<id>`, `showcase:/<path>` | Target for `retrieval.document.source_uri` (docs corpus), `:Resource.id`, citation `itemId` |
| **Document id** | One ingestion of a source into one owner's corpus | `retrieval.document.id`, unique with its owner `(id, user_id)` | Postgres, Neo4j provenance (`documentId`, owner-scoped) |
| **Source identity** | "The same document" across re-ingests | `(user_id, source, source_uri)` | Re-ingest tombstones the previous document of the same source identity |
| **Content identity** | What was ingested | `content_hash` | Unchanged-content skip |
| **Derivation identity** | How it was derived | `derivation_key` | Re-derive on a changed key (R-12 extends it in 8C) |
| **Registry digest** | Which authored registry a snapshot or a call was served from | `registryDigest(REGISTRY)` | `mcp.call_log.registry_digest`, `SNAPSHOT.registryDigest` |

**R-10, done in 8B.**
- The call-log column `registry_version` always stored the digest. It is renamed `registry_digest`
  (M5, a rename, so every historical row is preserved). Telemetry queries, the observer and the
  three MCP routes use `registryDigest`.
- The excerpt snapshot shipped no identity: it wrote `REGISTRY.version`, which is `undefined`. It
  now stamps `registryDigest`. `SNAPSHOT_MATCHES_REGISTRY` compares it with the bundled registry
  at load. A snapshot built from another registry serves nothing, and the call answers
  `snapshot_miss` instead of stale text.
- The snapshot was regenerated. `mcp:excerpts:check` gates it, and the excerpts test asserts the
  match.

**R-5, coordinated with 8C.** The model above is the decision. Applying it is 8C's derivation and
citation work:
- the docs corpus's `source_uri` → resource key;
- `:Resource` ids made locale-bare;
- citation `itemId` from one scheme.

The reason is that it changes Neo4j and the docs corpus, and it needs the re-ingest that release
step 5 runs anyway. Historical telemetry is not rewritten: `mcp.call_log.subject` keeps the ids
recorded at call time (release-checklist row 1).

## 7. Validation

See §7.1, filled from the runs on the final tree. The rules:
- **Real engine vs shim vs Aura.**
  - Postgres rehearsals ran on a real Postgres 16.
  - PGlite runs the unit and constraint suites.
  - Neo4j: no Cypher changed in 8B, so the 8A real-engine record (local Neo4j 5) stands. The Aura Query API is unrehearsed.
- **No paid agent evaluation** was run.

### 7.1 Results

| Check | Result |
|---|---|
| `bun run check` | **passed**: 0 errors (app 13,727 files; service worker 278) |
| `bun run validate` | **passed** as the documented flow: `check`, `biome ci`, `test` (442 files, **6,036 of 6,036**), then `patterns:evidence` recorded that run (50 observations), pages, skills, bundles and excerpts rebuilt, and every remaining gate re-run clean (`test:mcp`, evidence `--check`, remediation, bundle, apps, registry, skills, excerpts, i18n, content, opacity). The first run caught two gate failures from 8B, both fixed: a stale architecture allowance (`privacy → auth/admin-ids`, gone with reassignment) and the ownership-predicate gate (erasure clears placements, it never writes a caller-supplied folder: allowlisted with that reason) |
| `bun run validate:build` | **passed**: 5 ratchets within ceilings (route JS 526.7 / 530 KB, total client JS 2,568.3 / 2,600 KB, document HTML 3.8 / 5 KB) |
| Constraint suite (PGlite) | 40 of 40: invalid inserts and updates refused for P-4–P-7, attribution, outcome CHECKs, append-only |
| Migration rehearsal (real Postgres 16) | M1–M7 on the populated seed: every verify 0, migrated `origin/main` **equals** the target schema. Negative runs: M4 refuses a cross-owner post, M6 refuses a member in use ([manifest](./migration-manifest.md#rehearsal-record-2026-11-30)) |
| `test:neo4j` (real Neo4j 5.26 engine, local Query API shim) | **21 of 21**. No Cypher changed in 8B; the lane re-ran on the final tree. Aura's transport is not rehearsed |
| MCP conformance (dev server) | **passed**: every protocol revision matches its baseline |
| `mcp:bench` / `patterns:bench` | tools/list **2,653** tokens (ceiling 2,695); all patterns-bench scenarios ok |
| Hosted/offline parity, generated artifacts | `mcp:bundle:check`, `mcp:apps:check`, `mcp:excerpts:check`, parity tests in `test:mcp`: passed. The stdio bundle is byte-identical to 8A's |
| Claude Code compat kit | **Not re-run.** It drives headless Claude Code turns against the stdio bundle, which is byte-identical to the one 8A connected and called in all three modes; tools/list is unchanged |
| Evidence freshness | Ledger recorded from this stage's full run; derived maturity: 82 implemented, 88 demonstrated, **0 proven** (the intended baseline) |
| Browser suite | **Not affected, not run**: 8B changes no `.svelte` file and no client code; the account-deletion change is a server error path |
| Paid agent evaluation | Not run (not authorized) |

## 8. Release checklist changes

[release-checklist.md](./release-checklist.md):
- rows 33–37 are new: actor attribution (M2), composite ownership (M3, M4), vocabulary and identity (M5), enum removal (M6, separately authorized), append-only (M7);
- row 31 now points to the manifest;
- the **Stage 8 release procedure** replaces the 8E step list.

## 9. Limits

- **Production state is unknown.** That includes owner anomalies, legacy NULL actors, unknown outcomes and enum members in use. The read-only preflights measure them; none has run against production.
- Lock durations are measured at rehearsal size only. Validating `chunk` against the document key scans the chunk table in production.
- The old application is incompatible with M2, M4, M5 and M7. The window between those migrations and the deploy must be short (manifest, "Release order").
- P-17 (proposal lifecycle), R-5's implementation and P-27 are deliberately not done here.
