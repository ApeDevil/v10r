# Stage 8A — Security and privacy (Slice 8 reconciliation)

Branch `claude/cloud/pattern-ontology-engineering`, continuing from `e734d31`. Authorized by ApeDevil on
2026-11-30 ("POE — Slice 8 Inventory Approval and Reconciliation Authorization"). The work stops at the
**Stage 8A checkpoint**. Stages 8B–8E are planned below and not started.

Not done in this stage, and not authorized:
- no live database change;
- no Neo4j contact or sweep;
- no production deployment;
- no merge to `main`;
- no historical data rewrite.

Every claim is marked **observed** (read in code or measured), **inferred** (follows from what was
observed) or **proposed** (a design not yet built).

## 1. Outcome

| Finding | Ruling | State on the branch |
|---|---|---|
| R-1 Neo4j orphans | P0, release blocker | **Fixed on the branch.** One retirement lifecycle with a durable cleanup obligation, retired content excluded from graph reads, provenance-exact removal, fail-closed erasure. The reconciliation procedure is written and rehearsed locally. Production orphan count: **unknown** until an authorized read-only inventory |
| Row 26 logging | P0, release blocker | **Fixed on the branch.** Recognized codes instead of shapes; listed SDK types; owned context values; trusted frames only; `toJSON` without a message; 52 raw log sites converted; an AST gate with an empty allowance |
| R-3 two pattern freshnesses | Release blocker | **Fixed on the branch.** Generated pattern pages leave the docs corpus, and the read path refuses rows already there |
| A-1 shape-recognized approvals | Approved fix | **Fixed on the branch.** Only a server-issued request whose tool, call, actor and policy agree becomes a proposal |
| S-4 / S-5 | Consolidate | **Fixed.** One constant-time compare (digest first, no length branch); one credential-shape list |
| P-4–P-6, erasure | Review, escalate if critical | **Reviewed: nothing critical** (§8). Scheduled for 8B |

## 2. R-1 — one retrieval lifecycle

### Stages

Postgres and Neo4j cannot join one atomic transaction, so the lifecycle has four separate stages. Each
stage is durable before the next one starts. (Observed in code, verified by tests.)

| Stage | What happens | Where |
|---|---|---|
| 1. Logical retirement | One Postgres transaction tombstones the document (`deleted_at`), deletes its chunks and opens the cleanup obligation. From this commit on, the content has no influence on retrieval, even when Neo4j is down | `retireDocumentRows`, `db/retrieval/mutations.ts` |
| 2. Durable cleanup obligation | `retrieval.document.graph_mirror = 'pending_removal'`, found through the partial index `document_graph_pending_idx` | `db/schema/retrieval/document.ts` |
| 3. Physical deletion | The four idempotent `DOCUMENT_REMOVAL_STATEMENTS`, provenance-exact | `graph/retrieval/statements.ts`, `deleteDocumentGraph` |
| 4. Verified completion | `documentGraphRemains` must read back zero before `closeGraphCleanup` marks the document `removed` | `retrieval/retirement.ts` `settleGraphCleanup` |
| Retry | The daily `retrieval-graph-cleanup` job, which runs before `retrieval-retention`. Retention keeps every row whose obligation is still open | `jobs/retrieval-graph-cleanup.ts`, `jobs/retrieval-retention.ts` |

The obligation reuses the row the authority already owns. There is no outbox table and no new
infrastructure; the job runner is the existing one.

### Entry points

All nine entry points reach `retireDocuments` or its admin twin. (Observed.)

| Entry point | Path |
|---|---|
| REST deletion | `DELETE /api/retrieval/documents/[id]` → `retireDocuments({ ownerId, documentId })` |
| Desk unpin | `followAiContextChange(…, false)` → `removeDeskFileFromRetrieval` → by `sourceUri`, every copy |
| Desk file deletion | user route, approved bot delete (`desk-execute.ts`) and proposal revert (`revert-proposal.ts`): all three call `followAiContextChange(…, false)` |
| Empty-content removal | `syncDeskFileToRetrieval` retires by `sourceUri` |
| Replacement | `retireDocuments({ ownerId, sourceUri, keepDocumentId })` retires every older copy |
| Scheduled reconciliation | `desk-retrieval-sync` → `retireDocuments({ ownerId, documentId })` |
| Failed or withdrawn ingestion | The ingest checks `stillWanted()`, then publishes chunks and `status = ready` in one transaction, on condition that `deleted_at IS NULL`. An ingest that was overtaken throws `RetrievalError('withdrawn')` and retires its own row. A graph write that lands after retirement reopens the obligation (`recordGraphMirror` → `pending_removal`) |
| Account erasure | `deleteUserData` sweeps the graph **first** and fails closed (`GraphErasureUnavailableError` → 503), then deletes the relational rows. Retrying is safe because both halves are idempotent |
| Retention and admin cleanup | Retention never removes a row whose obligation is open. Admin deletion goes through `retireDocumentAsAdmin` |

The docs corpus (`scripts/db/ingest-docs.ts`) keeps its own retire step: it is a bare-Bun script and
cannot use the app's door. Docs are never mirrored to the graph, and the script now writes
`graph_mirror = 'skipped'`, so its tombstones open no obligation.

### Delayed ingestion cannot resurrect

Three tests show this (PGlite). (Observed.)
- A source withdrawn mid-ingest is retired and leaves no chunks.
- A retirement that lands between the check and the publish wins: the conditional publish finds
  `deleted_at` set.
- A graph write that finishes after retirement reopens the obligation and is cleaned twice.

### Desk documents and the graph

No consumer reads Desk documents from the graph. (Observed: the deskbot retrieves tier 1 only, and
`GRAPH_CORPORA` is upload, web, text and api.) So Desk documents are no longer mirrored: they are
written as `skipped`.

Residual Desk graph data from before this change is in scope for the reconciliation. Every Desk document
retired from now on is legacy (`graph_mirror` null) or `skipped`. A legacy one is treated as "possibly
mirrored" and gets an obligation.

### Graph provenance (R-2, R-7, R-12 reviewed)

Each entity carries three aligned lists: `sourceDocumentIds`, `sourceTypes` and `sourceDescriptions`.
Each `RELATED_TO` edge carries `sourceDocumentIds`.

How removal works:
- It strips one document's contribution.
- It rebuilds the type and description from the latest surviving contribution.
- It deletes only what no document supports any more.

It never deletes "every entity associated with" a document. A legacy entity (written before provenance
existed) is deleted only when no chunk mentions it any more. (Observed against a real Neo4j.)

**Reads before cleanup.** Every graph read takes the owner's `pending_removal` ids:
- the traversal, the entity reads, the neighbourhood, the shortest path and the stats (`graph-views.ts`);
- the `supported(v)` predicate drops a fact that only retired documents support;
- the `visibleNode(v)` projection shows a shared entity as the surviving document describes it.

Retired text therefore never appears, even while Neo4j still holds it. (Observed: real-Cypher
rehearsal.)

| Finding | Disposition |
|---|---|
| R-2 (no derivation identity; a failed mirror is invisible) | **Partly fixed.** A failed mirror is now recorded (`graph_mirror = 'failed'`) and the per-document provenance is the identity of each contribution. The extraction model and version are not recorded yet: **scheduled 8C** (derivation identity) |
| R-7 (corpus boundary not applied in tier 3) | **Fixed.** `getSeeds` takes `source`, and `fetchChunksByIds` checks `d.deleted_at IS NULL` and the source |
| R-12 (derivation key under-declares a degraded input) | **Scheduled 8C.** A degraded graph phase is now visible as `failed`, but the derivation key still does not include it, so an unchanged document is not re-derived |

### Owner and corpus scope

- Every graph statement binds `ownerId`.
- The reconciliation compares per `(ownerId, documentId)`, and never deletes when Postgres places the
  document under another owner.
- Tier 3 respects the source scope (R-7).

(Observed in the queries, and in the "never touches another owner's graph" rehearsal.)

## 3. Schema change for review (local only)

**Reported for review; not pushed to any database.** One enum and one column:

```sql
CREATE TYPE retrieval.document_graph_mirror AS ENUM ('skipped','written','failed','pending_removal','removed');
ALTER TABLE retrieval.document ADD COLUMN graph_mirror retrieval.document_graph_mirror;   -- nullable: legacy rows
CREATE INDEX document_graph_pending_idx ON retrieval.document (id) WHERE graph_mirror = 'pending_removal';
```

Facts about the change:
- `null` means a row from before the column existed, treated as "possibly mirrored".
- The change is additive. No existing row is rewritten, so the column does not backfill history.
- It is rehearsed on PGlite (the test database built from the Drizzle schema). No live `db:push` was run.

Release order: push the schema first, then deploy the code that writes the column. After that,
`db:ingest-docs` may run, because it writes `'skipped'`.

## 4. Reconciliation procedure

The procedure is [neo4j-reconciliation.md](./neo4j-reconciliation.md); the script is
`scripts/db/neo4j-reconcile.ts`. It covers:
- a read-only inventory;
- an owner-scoped comparison with Postgres;
- shared provenance and legacy facts;
- expected counts;
- a dry run whose digest is the authorization handle;
- idempotent apply with re-verification;
- interruption and resume;
- recovery by re-ingest.

Catalog and demo labels are never read or written. It was rehearsed **only** against a disposable local
Neo4j 5.26 (§10).

## 5. R-3 — one freshness for pattern knowledge

The simpler option is chosen: generated pattern pages are **not** part of the docs corpus.
- `ingest-docs` no longer accepts `docs/pattern-library/`. Its delete-not-seen reconcile retires the
  copies an earlier run embedded.
- The read path refuses those rows before the next ingest too. `sourceScope` excludes every system-docs
  document whose `source_uri` starts with `PATTERN_PAGES_DOCS_PATH`, so a reader cannot ignore the rule.
- Pattern questions go to `search_pattern_library`, which reads the live registry.

Two tests cover it, run on real tier SQL. (Observed.)
- A stale pattern page is refused by tier 1 and tier 2.
- A user's own document at a pattern-looking path is unaffected.

## 6. Row 26 — a permitted field is not a safe value

Slice 8 built diagnostics from permitted fields. Stage 8A also checks each field's **value**. (Observed,
`src/lib/server/errors/index.ts`.)

| Field | Slice 8 | Stage 8A |
|---|---|---|
| `code` | any value of a "closed shape" (5 alphanumerics, `E…`, an upper-case constant, a status) | **Recognized only.** Ours (a `ServerError`'s own code), a SQLSTATE of a real class from a database driver's error type, or a listed Node, DNS or undici code. The first recognized code down the cause chain counts (Drizzle wraps the pg error) |
| `kind` | any value of `[\w.:/-]` | Only a lower-case literal on our own `ServerError` |
| SDK types | `AI_*` by regex, plus `AISDKError.isInstance` | An explicit list (43 names) plus `isInstance`. The list is the installed SDK's own, and a test fails on drift |
| Context values | `[\w.:/-]{1,80}` | An owned identifier: no scheme, no credential format, no secret-length run. The key must also be an identifier |
| Stack frames | any frame-shaped line | Only trusted code locations: a `node:` module, or a source file under the application root (written relative to it), with an identifier-path function name. Each kept frame is credential-checked. At most 20 |
| `ServerError.toJSON()` | name, kind, **message**, code, status | The diagnostic, with no message |

Residual paths that were also handled:
- The **retrieval document REST endpoint** (GET and DELETE) logs `describeFailure`.
- **52 raw log sites** in server code were converted (a bare `err`, `.message`, `String(err)`), as were
  the monitoring `sanitizeError` (pattern redaction of the message, now retired) and its 8 callers.
- The **orchestrator's tool-call lead text** (model output that can echo tool arguments) is now logged
  as `chars=N`.

Persisted or public paths that carried external error text now carry the diagnostic or a fixed sentence:
- grounding errors in turn traces (`describeError` retired);
- content push actions;
- bot-range refresh failures;
- A2A transport refusals and peer cards;
- notification health;
- ingest-stream errors;
- the image-kit crop and embed responses;
- 28 public showcase responses.

**Gate.** `src/lib/server/errors/unsafe-logging.gate.test.ts` parses every server module with the
TypeScript compiler.
- It flags, inside any `console.*` call: a caught value logged bare or read (`err.code`), `.message`,
  `.stack` or `.cause`, `String(err)`, `JSON.stringify(err)` and `${err}`. An expression inside a safe
  builder passes.
- Its allowance is **empty**, and a stale entry fails.
- A negative control proves that each form is caught.

**Adversarial sentinels** (`errors/diagnostic.test.ts`, `ai/errors.test.ts`): each one has a shape the
Slice 8 rules accepted.
- a constant-shaped foreign code;
- a 5-character pseudo-SQLSTATE, and a real SQLSTATE on a non-driver error;
- a status-shaped code;
- a forged `kind`;
- context values holding an `sk-proj-…` key, a `ghp_…` token, a URL with userinfo, or a 43-character
  run;
- frame lines outside the root, a frame with a secret file name, a frame with a secret function name,
  a frame with a URL, and a stack rebuilt from a cause's message;
- an error merely *named* `AI_APICallError`.

**Not covered.** Browser consoles are not server logs, so client `.svelte` and worker code is out of
scope. Admin-only form responses that return our own domain messages are an accepted distinction (§11).

## 7. A-1 — approval requests are issued, not shaped

Before Stage 8A, any tool output with `requiresApproval: true` at its top level minted a proposal. (Observed.)

Now (`ai/proposals/approval-issue.ts`, `approval-boundary.ts`):
- **Issue.** Each gated tool returns `issueApprovalRequest(request, { policy, toolName, toolCallId, actorId })`.
  - This covers the four desk write tools, desk delete, the plan tool, delegated review and the
    external MCP tools.
  - The object is deep-frozen and recorded in a module-private WeakMap.
- **Recognize.** `approvalRequestOf(invocation, actorId)` accepts only an issued object, and only when
  its tool, its call and its actor agree with the step that carries it.
- **Policy.** Identity alone is not authorization:
  - a `desk` request must name a tool the approve route can replay;
  - a `plan` must come from the plan tool and list only replayable tools;
  - an `external` request cannot speak for a desk tool, and its prepared operation is still matched
    by `externalProposalOf`.
- **Execution** still runs only through the approve route, after a recorded human decision. That is
  unchanged.

Identity holds because the AI SDK hands the very object `execute` returned to `onStepFinish` and
`stopWhen`. (Observed, through a real `streamText` step with the SDK's mock model.)

**Negative tests:**
- a field-for-field look-alike;
- a structured clone and a JSON round trip of an issued request;
- the wrong tool, call or actor;
- a desk request for a non-replayable tool;
- a plan from another tool, and a plan smuggling a non-replayable step;
- an external request for a desk tool;
- an edit after issue;
- a relayed look-alike through a real SDK step, which neither stops the loop nor proposes.

The unwired `mcp-client/peer-tool-set.ts` was **not** enabled. Its sentinel is deliberately not issued,
so mounting it today could not mint a proposal (the comment names what wiring must do).

## 8. Security primitives and adjacent gaps

**S-4: one constant-time compare.** `secretsEqual` (`security/secret-compare.ts`, through the security
barrel) digests both sides before `timingSafeEqual`, the strongest of the four variants. It replaces the
length-branching copies:
- the cron guard;
- the Telegram webhook;
- the self-traffic marker;
- the MCP bearer check, which already digested first.

Comparison is no weaker anywhere.

**S-5: one credential list.** `#lib/security/credential-shapes.ts` has two tiers:
- precise credential formats, which are safe to refuse on;
- opaque secret-length runs, which redact free text and reject log fields.

It replaces four private lists: desk context, retrieval context, the external-operation content screen
and the MCP telemetry scrub. The desk list had no word boundary and redacted the middle of
"desk-awareness" (regression test added).

**P-4 to P-6 (reviewed, not remediated).**
- **P-4:** every writer of `folder_id` / `parent_id` goes through `db/desk/mutations.ts`, where
  `assertOwnedDestination` runs. No other writer was found. (Observed by search.)
- **P-5:** proposal, turn and revision cross-references are only written by server code from one
  conversation or post context.
- **P-6:** every retrieval read filters `c.user_id`, and chunks are written with the document's owner.

None of these is exploitable from untrusted input today, so none is critical. All three are
**scheduled 8B** (composite foreign keys).

**Erasure (reviewed).**
- It is now fail-closed on the graph (§2).
- Its comment no longer says "best-effort".
- Provenance rewriting (P-1, `granted_by`, `author_id`) is **scheduled 8B** per the persistence
  ontology ruling ("Erasure must not fabricate historical authorship or grant provenance"). It is
  **not critical**: it rewrites attribution and exposes nothing.

## 9. Verification

See §10 for the run results and §12 for the release checklist rows.

## 10. Verification results

| Check | Result |
|---|---|
| `bun run check` (svelte-check, two gates) | **passed**: 0 errors (app 13,719 files; service worker 278) |
| `bun run validate` (typecheck, biome, all tests, registry, i18n, content, quality) | **passed** (exit 0): 437 test files, 5,946 of 5,946 tests; registry, i18n, content and quality checks clean; evidence failing 0 |
| `bun run validate:build` (production build, performance ratchet) | **passed** (exit 0): all 5 ratchets within ceilings (route JS 526.7 / 530 KB, total client JS 2,568.3 / 2,600 KB) |
| MCP conformance (dev server on :5173) | **passed**: every protocol revision matches its baseline |
| `mcp:bench` (tools/list ceiling 2,695) / `patterns:bench` | **passed**: tools/list 2,653 tokens (ceiling 2,695); patterns:bench all scenarios ok, recall 100 |
| Claude Code compat kit (connectivity, not a paid evaluation) | **connected and called** in all 3 modes (connectivity only, no paid evaluation) |
| `bun run test:neo4j` against a disposable local Neo4j 5.26 | **10 of 10 passed** |
| Reconciliation rehearsal (local Neo4j) | dry run, stale-digest refusal, apply, verification, idempotent re-run and interrupted resume as recorded in [neo4j-reconciliation.md](./neo4j-reconciliation.md#rehearsal-record-2026-11-30-disposable-local-neo4j-526) |
| Browser lane (`browser-interop-lab`) | **passed** (interop-lab.spec.ts, 1 of 1) |

The first validate of the final cycle failed on the registry import scan: ingest now reads `graphConfigured()` from the graph barrel, so `retrieval-endpoints` and `derivation-key` use `graph-db`. Both now declare it (conditional, and implementation with its why); the re-run passed.

**What a mock shows and what it does not.** The PGlite tests of retirement and ingestion (16) use a
**Neo4j fake**. They verify the application orchestration: what is asked of the graph, what is recorded
and what is retried. They do **not** establish Cypher behaviour.

The Cypher is verified separately by `mutations.neo4j.test.ts` and the reconciliation rehearsal. Both ran
the real statements on a real Neo4j 5.26 engine, embedded behind a local HTTP shim that implements the
Query API v2 request and response shape. **The shim is not Aura's Query API endpoint.** The transport,
authentication and Aura-specific behaviour are unrehearsed, and the first production contact (the
read-only inventory) is where they will first be exercised.

## 11. Dispositions

Dispositions are: **fixed**, **scheduled** (stage), **coordinated** (with the Desk refactor),
**accepted distinction**, **deferred** (with reason) and **release blocker**.

### Persistence

| ID | Disposition |
|---|---|
| P-1 erasure rewrites provenance | Scheduled 8B (ownership, authorship, acting principal, grantor, administrator, authorization subject) |
| P-2 desk detail 1:1 by convention | Coordinated (Desk refactor) |
| P-3 desk details duplicate registry fields | Coordinated (Desk refactor) |
| P-4 cross-owner references app-enforced | Scheduled 8B (composite FKs); reviewed in 8A, not critical |
| P-5 child rows not tied to their parent's parent | Scheduled 8B; reviewed in 8A, not critical |
| P-6 denormalized owner columns | Scheduled 8B; reviewed in 8A, not critical |
| P-7 proposal ownership implicit | Scheduled 8B |
| P-8 file comment contradicts its constraint | Scheduled 8B |
| P-9 `kind` stores an outcome | Scheduled 8B (with naming.md) |
| P-10 outcome vocabulary fragmented | Scheduled 8B |
| P-11 status as free text without CHECK | Scheduled 8B |
| P-12 enumerations duplicated as free text | Scheduled 8B |
| P-13 same word, different concepts | Scheduled 8B |
| P-14 owner column spelled six ways | Scheduled 8B |
| P-15 inert enum members | Deferred: push cannot drop enum members; needs a migration ruling (8B decision) |
| P-16 documented members that do not exist | Scheduled 8B |
| P-17 state coherence in app code | Scheduled 8B |
| P-18 `grant_request` conflations | Scheduled 8B |
| P-19 untyped references | Scheduled 8B |
| P-20 retention coverage not asserted | Scheduled 8B |
| P-21 dead lifecycle column | Scheduled 8B |
| P-22 derived projections without source or freshness | Scheduled 8C (with R-2, R-8, R-12) |
| P-23 audit immutability by convention | Scheduled 8B |
| P-24 two `audit_log` tables | Scheduled 8B |
| P-25 timezone inconsistency | Scheduled 8B |
| P-26 `revoked` timestamp, off-switch vocabulary | Scheduled 8B |
| P-27 notification settings as columns | Deferred: works, low value against migration cost (8B decides) |
| P-28 docs name a missing table | Scheduled 8B |
| P-29 free-text closed sets | Scheduled 8B |
| P-30 explicit identity vs ownership (reference) | Accepted distinction (the model to keep) |

### Server and AI

| ID | Disposition |
|---|---|
| S-1 proposal lifecycle, two owners | Scheduled 8C |
| S-2 AI error-kind vocabulary header | Scheduled 8C |
| S-3 error class vocabulary split | Scheduled 8C |
| S-4 secret compare variants | **Fixed** (8A) |
| S-5 credential detectors | **Fixed** (8A) |
| S-6 cache authority bypassed | Scheduled 8C |
| S-7 durable-execution clocks | Scheduled 8C |
| S-8 `NotificationType` ×3 | Scheduled 8C |
| S-9 desk domain re-export | Coordinated (Desk refactor) |
| S-10 import past a barrel | **Fixed** for the retrieval and graph edges (the architecture allowance lost three entries); others scheduled 8C |
| S-11 request id per domain | Scheduled 8C |
| A-1 approvals by shape | **Fixed** (8A) |
| A-2 `grantedScopes` naming | Scheduled 8C |
| A-3 legacy MCP approval shim | Scheduled 8C |
| A-4 A2A vs MCP authority asymmetry | Scheduled 8C |
| A-5 external risk owners | Scheduled 8C |
| A-6 second scope/recovery source | Coordinated (Desk refactor) |
| A-7 approval expiry constants | Scheduled 8C |
| A-8 surface identity by message shape | Scheduled 8C |
| A-9 actor role ad hoc | Scheduled 8C |
| A-10 two replay authenticity mechanisms | Accepted distinction (layered; the ticket is subordinate to DB adoption), revisit in 8C |
| A-11 "claim" for two concepts | Scheduled 8C (naming) |
| A-12 external description and identity | Scheduled 8C |
| A-13 desk panels outside the untrusted boundary | Coordinated (Desk refactor) |

### Retrieval

| ID | Disposition |
|---|---|
| R-1 Neo4j orphans | **Fixed on the branch; release blocker** until shipped, schema applied and the authorized inventory/sweep run |
| R-2 graph derivation identity | Partly fixed (8A: mirror state, provenance); rest scheduled 8C |
| R-3 two pattern freshnesses | **Fixed on the branch; release blocker** until shipped and docs re-ingested |
| R-4 write-only graph vocabulary | Scheduled 8C |
| R-5 "same document" identity | Scheduled 8B (resource and retrieval identity model) |
| R-6 `NEXT_CHUNK` mis-ordered | Scheduled 8C |
| R-7 corpus scope in tier 3 | **Fixed** (8A) |
| R-8 corpus map identity | Scheduled 8C |
| R-9 independent vocabularies | Scheduled 8C |
| R-10 naming/registry identity | Scheduled 8B |
| R-11 citation model partly dead | Scheduled 8C |
| R-12 derivation key under-declares | Scheduled 8C |

### Frontend, controls, colors

| ID | Disposition |
|---|---|
| F-1 `panel` outside the Desk | Coordinated (Desk refactor) |
| F-2 `workspace` ×3 | Coordinated (Desk refactor) |
| F-3 nav registry not single | Scheduled 8D |
| F-4 three `focusedPanelId` authorities | Coordinated (Desk refactor) |
| F-5 desk layout persisted ×3 | Coordinated (Desk refactor) |
| F-6 sidebar width persisted twice | Scheduled 8D |
| F-7 state-file conventions | Scheduled 8D |
| F-8 "session" overloaded | Scheduled 8D (naming) |
| F-9 three "draft" concepts | Scheduled 8D (naming) |
| F-10 two form-validation approaches | Scheduled 8D |
| F-11 overlay model | Scheduled 8D |
| F-12 selection authorities | Scheduled 8D |
| F-13 duplicate `VizDemoCard` | Scheduled 8D |
| F-14 logic in `components/desk/` | Coordinated (Desk refactor) |
| F-15 `View` vs naming.md | Scheduled 8D |
| F-16 page/section/component naming | Scheduled 8D |
| Native controls (164 debt: 65 reuse, 99 missing component) | Scheduled 8D (component-first gate, D-33) |
| Hardcoded colors (≈118 should be tokens) | Scheduled 8D (color-token gate, D-33) |
| Per-route icon CSS | Scheduled 8D (experiment) |

## 12. Release checklist changes

[release-checklist.md](./release-checklist.md):
- **Row 28** becomes R-1 P0. It is fixed on the branch, and the production orphan count is unknown.
- **Row 30** is new: R-3.
- **Row 31** is new: the `graph_mirror` schema change and its order.
- **Row 32** is new: A-1.
- **Row 26** is extended with the Stage 8A value checks and the gate.

## 13. Execution backlog: stages 8B–8E (planned, not started)

Every item states its scope, its acceptance test, and what it needs from ApeDevil. Nothing below touches
a live system without its own authorization.

### 8B — Persistence and identity

*Built: [stage-8b.md](./stage-8b.md). The production step order below (8E) is superseded by the Stage 8 release
procedure in [release-checklist.md](./release-checklist.md).*

1. **Persistence ontology (P-1, P-7, P-14, P-30).**
   - *Scope:* name the six roles (owner, author, acting principal, grantor, administrator,
     authorization subject) in naming.md. Map every owner-like column to one role. Erasure keeps
     historical authorship and grant provenance as an erased-subject marker, never a fabricated actor.
   - *Accept:* a schema gate lists every owner column with its role. An erasure test asserts that
     `granted_by` and `author_id` are not reassigned.
   - *Needs:* the rule for an erased subject (null versus a tombstone principal).
2. **Composite ownership constraints (P-4, P-5, P-6, P-19).**
   - *Scope:* `(folder_id, user_id) → folder(id, user_id)`, `(parent_id, user_id)`, proposal/turn →
     conversation, `published_revision (revision_id, post_id, locale)`, `chunk.user_id` → its
     document's owner.
   - *Accept:* PGlite tests insert a cross-owner row and get a constraint violation.
   - *Needs:* a live `db:push` authorization and a pre-push orphan count, read-only.
3. **Resource and retrieval identity (R-5, R-10).**
   - *Scope:* one identity for "the same document" across Postgres, the graph, citations and Desk
     (`sourceUri` and kind). The retrieval document records its source revision.
   - *Accept:* a cross-layer test resolves one document identically on every surface.
4. **Vocabulary and constraints (P-8 to P-13, P-16 to P-18, P-20, P-21, P-23 to P-26, P-28, P-29).**
   - *Scope:* CHECK constraints for free-text status, enums for closed sets, retention coverage
     asserted per table, audit-table immutability through a trigger or a gate, naming.md rows.
   - *Accept:* the schema gate.
   - *Needs:* a ruling on P-15 (enum members push cannot drop) and P-27.

### 8C — Domain and knowledge

1. **Derivation identity (R-2, R-8, R-12, P-22).**
   - *Scope:* graph extraction model and version, plus the mirror state, enter the derivation key. The
     corpus map records its sources. A degraded graph phase re-derives.
   - *Accept:* changing the extraction version re-derives the documents it touched.
2. **Graph hygiene (R-4, R-6, R-9, R-11).**
   - *Scope:* delete write-only vocabulary or give it a reader; fix `NEXT_CHUNK` order; give citations
     one model.
   - *Accept:* real-Cypher tests in the `neo4j` lane.
3. **Proposal and approval domain (S-1, A-2 to A-5, A-7 to A-9, A-11, A-12).**
   - *Scope:* one state machine owner. `grantedScopes` renamed for what it is (client consent). Remove
     the MCP approval compat shim. One external-risk owner that keeps the strongest signal. One expiry
     clock. Surface identity by route. A typed actor role.
   - *Accept:* the existing approval suites plus a negative test for each.
4. **Server platform (S-2, S-3, S-6 to S-8, S-10, S-11).**
   - *Scope:* the error vocabulary, cache authority, the durable-execution clock, one
     `NotificationType`, barrel imports, one request id.
   - *Accept:* the architecture allowance shrinks, never grows.

### 8D — Frontend and performance

1. **Component-first gate (controls, D-33).**
   - *Scope:* first `IconButton` (46 uses) and `Select` gaining `name`. Then a syntax-aware gate with
     per-file counts that only ratchet down.
   - *Accept:* the gate's positive and negative controls. A browser check of the touched pages.
2. **Color-token gate (D-33).** Add about 7 tokens first (≈45 occurrences), then the gate with
   path-allowed data colors and one email-theme module.
3. **Per-route icon CSS experiment.** Measure the first-route CSS before and after, under the existing
   performance ratchet. Keep it only if it improves.
4. **Frontend semantics (F-3, F-6 to F-13, F-15, F-16).** One nav registry, state-file conventions,
   naming rows, one form approach, the overlay model, selection.
   *Accept:* naming gate rows and component tests.

### 8E — Integration

1. A cross-stage consistency pass: the correspondence matrix (slice-8.md §5) re-measured, and every
   disposition above closed or re-dispositioned.
2. The full release checklist walked with ApeDevil. The authorized production steps, in this order:
   1. schema push;
   2. deploy;
   3. `db:ingest-docs`;
   4. read-only Neo4j inventory;
   5. reviewed sweep;
   6. post-deploy verifications (rows 10, 21, 23, 25 to 28, 30 to 32).

### Cross-stage adjustments made in 8A

| Adjustment | Why | Affects |
|---|---|---|
| `graph_mirror` column added in 8A, not 8B | R-1's durable obligation needs it, and ApeDevil allowed local schema changes "required specifically for the security and retirement mechanism" | 8B builds the identity model on it, and does not replace it |
| Retrieval and graph barrels widened (`retireDocuments`, the graph statements) | The architecture gate refused the new cross-domain edges. Three old allowance entries were retired with them | Part of S-10, done early |
| `#lib/security/credential-shapes.ts` lives outside the server tree | `errors/` may import nothing from the server tree, and the bare-Bun scripts reach it | 8C's error-vocabulary work builds on it |
| `sanitizeError` (monitoring) and `describeError` (profile) retired | One name for one concept: `describeFailure` | Admin health and monitoring now show diagnostics, not messages |
| Public showcase responses carry fixed sentences | An equivalent residual path of row 26 | 8D may add per-page logging if wanted |

## 14. Limits

- Production state is unknown: the orphan count, how many documents are legacy-mirrored, and the
  number of stale docs-corpus pattern rows. Each needs an authorized read-only run.
- The Aura Query API transport is unrehearsed (§10).
- The context-value check rejects credential formats and secret-length runs. A short bespoke secret
  passed by our own code as a context value would still be logged. Context values are our own
  identifiers by construction, and the gate keeps external values out of `console` arguments.
- A kept stack frame's function name is an identifier path. A word-only fragment from a library that
  rebuilds `stack` from a message could survive, but only on a frame under the application root and
  only if it carries no credential shape.
- Admin form actions still return our own domain messages to admins (accepted distinction).
- Client-side consoles are out of scope.
