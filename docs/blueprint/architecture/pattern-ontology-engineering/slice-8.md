# Slice 8 — Platform-wide semantic integrity: inventory and target architecture

Authorized by ApeDevil on 2026-11-30 together with the Slice 7 acceptance (`9db8eae`). Built on
`claude/cloud/pattern-ontology-engineering`; stops at the **Slice 8 inventory and target-architecture review
checkpoint**. No schema change, destructive reconciliation, broad refactor, merge, deploy, database or Neo4j
contact, production log access or paid agent evaluation happened.

What this slice did:

1. **Corrected the P0 release blocker** (release checklist row 26): provider and other external errors no longer
   reach logs, traces, persisted records or responses as raw text (§1).
2. **Corrected evidence attribution** where an existing check genuinely verifies an invariant (§2).
3. **Inventoried the platform** beyond the pattern library: persistence, server domains, AI and agent concepts,
   retrieval and Neo4j, frontend, native controls and hardcoded colors ([slice-8-inventory/](./slice-8-inventory/README.md)).
4. **Proposed** a cross-layer correspondence, a target ontology, a per-finding reconciliation plan, and the
   component-first and color-token gates (§4–§8). Proposals are not implemented.

Every statement below is marked as one of three things: **observed** (a fact in the tree, with file:line), **inferred** (a risk that follows from
observed facts, not reproduced at runtime), or **proposed** (a target that needs ApeDevil's word).

## 1. P0: provider-error logging (row 26), corrected on the branch, not released

### The contract

The fix stays on the existing architecture, `classifyAiError()` / `safeAiMessage()` and the `ServerError`
family. No logging framework was added: the existing classifiers already owned the kind decision, and what was
missing was a rule about what a diagnostic may carry.

| Layer | What it holds | Who may read it |
|---|---|---|
| **External error data** | The SDK error object: message, response body, request headers, URL, `requestBodyValues`, arbitrary nested `cause` | The classifier only, which reads it to decide a kind and drops it |
| **Internal diagnostic event** | `ErrorDiagnostic`: closed fields only (see below) | Logs, traces, persisted failure records |
| **User-facing message** | `safeAiMessage(kind)` / a fixed per-domain message | Responses, stream frames, chat history |

`ErrorDiagnostic` (`src/lib/server/errors/index.ts`) is **built from permitted fields**, not redacted from
the original. A field that is not on this list is never copied:

| Field | Rule |
|---|---|
| `type` | A name from a closed set: built-in JS errors, `ServerError` subclasses (`/^[A-Z][A-Za-z]{0,39}Error$/` *and* `instanceof ServerError`), AI SDK names (`AI_*`, verified by `AISDKError.isInstance`). Anything else reads `Error` |
| `kind` | The `ServerError` kind (a closed union per domain) |
| `code` | Only a closed shape: SQLSTATE (5 chars), `E` + errno letters, an upper-case constant, or an HTTP status |
| `status` | An integer between 100 and 599 |
| `causes` | The cause chain as type names only (5 at most, cycle-safe) |
| context | Caller values (`requestId`, `provider`, `phase`, …) that must match `/^[\w.:/-]{1,80}$/`, else `?` |
| `stack` | `stackFrames()`: the `Name: message` header is cut exactly, and only lines shaped `at …:line:col` are kept |

This list is the guarantee. Regex is used to check the *shape* of an allowed field, never to scrub a free one, so
an unanticipated credential format cannot slip through. The classifiers (`classifyAiError`, `classifyDbError`,
`classifyCacheError`) may read the provider's message to choose a kind (`context_length`, `rate_limit`, …).
They then build their own error from `safeAiMessage(kind)` or a fixed message, and keep a code only if it has a closed shape.

`describeAiFailure(err, context)` adds `aiKind` and `retryable` to the diagnostic for AI paths. For example:
`provider=google requestId=r-1 aiKind=authentication retryable=false type=AI_APICallError status=401 causes=Error`.

### Paths reviewed and converted (observed)

| Area | Sites |
|---|---|
| Chatbot and Desk orchestration (`ai/chat-orchestrator.ts`) | stream errors (`classifyStreamError`), the chatbot `onError`, rotation and fallback attempt lines, finalize failures (chatbot and Desk), proposal persistence, the DB failure before the stream, tool errors persisted in the trace and message parts (`aiErrorFrameText`) |
| AI support | `_shared/streaming-turn.ts`, `profile/profile.ts`, `connection-settings.ts`, `proposals/revert-proposal.ts` (persisted `Undo failed.`), `proposals/execute-proposal.ts` (persisted fixed text), `provider-usage.ts`, `trace/recorder.ts`, `capabilities/external-tools.ts`, the search tools, `tools/desk-execute.ts` (returns `Tool execution failed.`) |
| Error classes | `ai/errors.ts`, `db/errors.ts` (SQLSTATE kept, message fixed), `cache/errors.ts`, `graph/index.ts` |
| Request pipeline | `http/error-report.ts` (diagnostic + frames; SvelteKit's own message only for framework errors), `http/defer.ts`, `http/rate-limit.ts` |
| Durable work | `jobs/runner.ts` (persisted job error), `jobs/notification-delivery.ts`, the email, telegram, discord and web-push channels (persisted delivery errors) |
| Retrieval | `retrieval/embed.ts`, `retrieval/index.ts` (tier events), `retrieval/ingest/index.ts` (persisted document error, graph event), `entity-extract.ts`, `contextual-prep.ts` |
| Other domains | `external-operations/execution.ts`, `mcp/demo/state.ts`, `desk/file-tree.ts`, `search/query.ts`, `auth/revocation.ts`, `privacy/mutations.ts`, `imagemeta/extract.ts`, `showcases/image-kit/vision.ts`, `pim/recipe-proposal.ts`, `showcases/cycle/ai-handlers.ts` |

**Reviewed and left as they are (observed):** `generative-ui/compile-surface.ts`, `eval/run-eval.ts`,
`jobs/bot-ranges-refresh.ts`, `content/push.ts`, `store/errors.ts`, `a2a/delegate.ts`, `a2a/peer-card.ts`,
`notifications/health.ts`. They log or persist only errors the code composes itself, compiler diagnostics on
code the developer wrote, or developer-run tooling. None of them carries provider or third-party response text.
**Telemetry:** there is no OpenTelemetry exception recording, AI SDK `experimental_telemetry` or error tracker in
`src/`. The turn trace (`trace/recorder.ts`) is the only trace, and it now receives the safe message.

### Regression evidence (observed, all pass)

Every test plants one sentinel credential in the error message, response body, request headers, URL and a nested
cause. It then asserts that the sentinel is absent from what the test observes, and that the useful
diagnostic survives.

| Test | What it proves |
|---|---|
| `src/lib/server/errors/diagnostic.test.ts` | Closed fields only; unknown names read `Error`; codes and statuses of the wrong shape are dropped; cause cycles terminate; an unsafe context value reads `?`; stack frames keep no message |
| `src/lib/server/ai/errors.test.ts` → "provider error hygiene (release blocker row 26)" | `classifyAiError` on an `APICallError` keeps kind, retryability and status and drops the provider prose and any foreign code |
| `src/lib/server/db/errors.test.ts` | SQLSTATE kept; the driver message (which can quote row values) dropped |
| `src/lib/server/ai/chat-orchestrator.test.ts` → "provider and persistence errors never carry external text" (5) | Chatbot final failure; rotation followed by a finalize failure; Desk proposal-persistence, finalize and provider failures; a DB failure before the stream. Console output, persisted trace and message parts, and the response stream are checked. **Cooldown and fallback still rotate** (the attempt line names provider, kind and `willRetry`) |
| `src/routes/api/ai/ag-ui/deskbot/server.test.ts` | The AG-UI run ends on a generic `RUN_ERROR`; neither the events nor the server log carry the provider's text |
| `src/lib/server/http/error-report.test.ts`, `ai/tools/desk-execute.test.ts`, `ai/trace/recorder.test.ts`, `jobs/notification-delivery.pglite.test.ts`, `ai/proposals/execute-proposal.pglite.test.ts` | Error report, tool results, trace rows and persisted delivery and step errors carry the diagnostic, not the message |

**Limits.** No production log, secret or trace was read or exported. Whether any credential was ever echoed into
production logs is unknown. This slice does not establish an exposure, and nothing here suggests one happened. If later evidence shows one,
it is a separate incident report. **Row 26 stays a release blocker until this tree is shipped and verified.**

## 2. Evidence attribution (observed)

Two existing checks genuinely verify a `multi-client-core` invariant and were not attributed. The coverage is
`partial` where the check does not assert the whole clause.

| Evidence id | Check | Covers | Why partial |
|---|---|---|---|
| `architecture-gate-framework-free` | `src/lib/architecture.gate.test.ts` › "domain modules import no SvelteKit or $app surface" | `domains-framework-free` (partial) | The gate exempts the `$app/environment` reads it counts (26 today) and cannot assert adapter shapes |
| `profile-manifest-equivalence` | `src/lib/server/ai/profile/profile.test.ts` › "each profile, fully granted, mounts exactly the manifest tools of its surface" | `manifest-fail-closed` (partial) | The narrower-permission clause is not asserted |

No invariant's scope changed and no claim was widened. The derivation decides the effect: §9 gives the
counts after recording.

## 3. The inventories (observed)

| Area | File | Headline |
|---|---|---|
| Persistence | [persistence.md](./slice-8-inventory/persistence.md) | 96 tables in 16 schemas, 58 enums; P-1…P-30 |
| Server domains and AI | [server-ai.md](./slice-8-inventory/server-ai.md) | responsibility map and authority traces; S-1…S-11, A-1…A-13 |
| Retrieval and Neo4j | [retrieval.md](./slice-8-inventory/retrieval.md) | documents, chunks, labels, citations, derivation identities; R-1…R-12; tenant boundary holds |
| Frontend | [frontend.md](./slice-8-inventory/frontend.md) | routes, panels, state authorities, forms; F-1…F-16 |
| Native controls | [controls.md](./slice-8-inventory/controls.md) | 428 occurrences, 253 excluding hidden inputs, classified |
| Colors | [colors.md](./slice-8-inventory/colors.md) | 615 occurrences, about 118 that should be tokens |

**Vocabulary (item 14).** The canonical names stay in `docs/naming.md`. No second naming authority was created.
The inventories cite naming.md rows wherever they find a collision. Terms that can be derived mechanically and need no
judgment: the six owner-column spellings (P-14), `canceled`/`cancelled`, the 7 success and 6 failure words
(P-10), `registry_version` vs naming.md's `registry digest` (R-10), and the `.state`/`.session` file suffixes (F-7). Terms that need a
reviewer's judgment, because they may be genuinely different concepts: `panel` (F-1), `workspace` (F-2), `session` (F-8),
`draft` (F-9), `View` (F-15), `source` and `version` (P-13), `claim` (A-11) and `grant` (A-2). Different
concepts keep different names. Nothing is forced into a shared enum. External standard terms (OAuth `scope`,
MCP `tool`, AG-UI `RUN_ERROR`, SQLSTATE) are not renamed.

## 4. Confirmed defects and release blockers

| Key | Defect | Status | Blocks the release? |
|---|---|---|---|
| row 26 / `slice8:provider-error-logging` | Raw provider errors logged and persisted (§1) | **Fixed on the branch, not released** | **Yes**, until shipped and verified |
| R-1 | Desk document deletion and re-ingest leave `:Chunk`, `:Entity` and `MENTIONS` text from deleted content in Neo4j. Only the REST route deletes the graph side (`routes/api/retrieval/documents/[id]/+server.ts:50`; desk paths `ai/deskbot-retrieval.ts:79,97,105`, `jobs/desk-retrieval-sync.ts:31`) | Confirmed from code, **not fixed** (needs a domain change plus a Neo4j sweep, both outside this slice's authorization) | **Ruling needed.** Residual private text after the user removed it from AI context; account erasure is covered. Proposed: P1, fixed in W-R1 before the next release that touches retrieval |
| P-1 | Erasure reassigns `auth.grant.granted_by` and `blog.post.author_id` to another admin, so provenance becomes false | Confirmed from code, not fixed (schema) | No, pre-existing and not a credential or tenant boundary. Proposed P1 |
| P-2 | Desk detail tables carry no `UNIQUE(file_id)` | Confirmed from schema, not fixed (schema) | No. Proposed P1 with the Desk refactor (D-14) |
| A-1 | Approval requests are recognised by output shape | **Latent**: no tool returns third-party JSON today | No. Proposed P1, before any surface wires `toPeerToolSet` |

**The stale-state security classification was reviewed** (item 13). The register's pattern now also matches
`security state`. The one finding it had was a stale-while-revalidate cache (`stale-while-revalidate#0`), and that one
was misclassified, so it is corrected. Session revocation (a fail-open Redis read plus a 300 s cookie cache,
`auth/revocation.ts`) is a **documented, deliberate** stale-state security decision, not a defect. It stays
visible in the register as a decision.

## 5. Cross-layer correspondence matrix (key concepts)

Each row asks whether the same concept is named and held the same way at every layer. A dash means the concept does not exist at that layer. The arrow records where Stages 8B and 8C left each verdict ([stage-8c.md](./stage-8c.md) §2).

| Concept | Database | Server domain | AI / agent | Retrieval / Neo4j | Frontend | MCP / API | Verdict |
|---|---|---|---|---|---|---|---|
| Document / resource identity | `document.id`, `source_uri` | `retrieval` ids | citation `path` | `:Chunk.pgId`, SearchRecord `doc:en:…` | route path | resource URI | **Diverges** (R-5: four id schemes) → **8C: reconciled** — resource key, source location, document, chunk, citation target kept distinct (D-51, M8) |
| Owner | `user_id`, `owner_id`, `author_id`, `created_by`, `granted_by`, `admin_id` | `actor`, `userId` | `ownerId` checks ×2 (P-7) | `user_id` filter | `page.data.user` | token subject | **Diverges** (P-14, P-1: owner vs author vs actor fused) → **8B/8C: reconciled** — owner composites, actor attribution, typed `ActorRole` (D-41, D-49, A-9) |
| Proposal / approval | `ai.agent_proposal.status` | two state-machine owners (S-1) | sentinel by shape (A-1), expiry ×3 (A-7) | — | approval dialog | MCP elicitation, legacy shim (A-3) | **Diverges in authority** → **8C: one door** (`ai/proposals/lifecycle.ts`, DB clock, coherence CHECKs; D-55) |
| Consent scopes vs grant | `auth.grant` | `grant` | `grantedScopes` = client consent (A-2) | — | scope toggles | OAuth `scope` (external) | **Name collision** (A-2) → **8C: `consentScopes`** |
| Surface | — | profile `surface` | decided by message shape (A-8) | — | route | client kind | **Diverges** (A-8) → **8C: from the entry route** |
| Outcome / termination | 7 success and 6 failure words (P-10) | `ExternalOutcome`, `PeerCallReceipt.outcome` (A-3) | `aiKind` | document `status` | toast variants | `isError` (external) | **Fragmented** → **8B/8C: closed sets per process** (D-43); peer outcome is a settlement/report (A-3, A-11) |
| Registry digest | `mcp.call_log.registry_version` (R-10) | `registryDigest` | — | snapshot `registryVersion` undefined (R-10) | — | `registry digest` | **Retired term persists** → **8B: `registry_digest`** (R-10) |
| Session | `auth.session` | `Session` | — | — | `*.session.svelte.ts` stores (F-8) | MCP session | **Overloaded** (F-8) → Stage 8D |
| Workspace / panel | `desk.*` | `desk` | panel content (A-13) | — | `panel` ×3 meanings, `workspace` ×3 (F-1, F-2) | — | **Overloaded** (Desk, D-14) → Desk refactor |
| Source | `document.source` ×5 vocabularies (R-9) | `DocumentSource` | citation source | `source` filter (R-7 tier 3 ignores it) | — | — | **Duplicated vocabulary** → **8C: one source per vocabulary** (R-9); tier 3 scoped (R-7, 8A) |
| Version | `version` columns for different meanings (P-13) | revision | model version | `derivation_key` | — | protocol version (external) | **Overloaded** → **8B: recorded, not renamed** (D-43); derivation outcome apart from its key (8C, D-52) |
| Error kind | — | `ServerError.kind` ×13 vs bare `Error` ×20 (S-3) | `AI_ERROR_KINDS`, header broken (S-2) | `RetrievalError` | `#lib/errors/codes.ts` | REST codes free strings | **Split** → **8C: declared** — `AiErrorKind` + `AiRequestRefusal`, `classifyGraphError`; local bare errors accepted (S-3) |
| Request id | — | minted per domain (S-11) | `requestId` in the orchestrator | — | — | — | **No single owner** → **8C: one `requestId`** per request (S-11) |

## 6. Target ontology (proposed)

There is no universal graph database and no global ontology runtime. Each layer keeps its own authority. The rule is
one owner per concept, and every other layer derives from that owner.

| Concept | Owner (proposed) | Others derive by |
|---|---|---|
| Ownership vs authorship vs actor | Ownership: a reassignable `user_id` / `owner_id`. Authorship and actor: a nullable reference plus a snapshot, as `admin.audit_log` already does | Erasure reassigns ownership only (P-1) |
| Document identity | `document.id` + `source_uri`; every other id (`:Chunk.pgId`, SearchRecord, citation path) is a function of it | One `retireDocument` door that deletes PG and graph together (R-1) |
| Derivation identity | `derivation_key` on PG and on the graph mirror, with the graph status recorded separately | Integrity check: PG chunks against `:Chunk` per document (R-2) |
| Proposal lifecycle | One `approveProposal(id, actor)` domain door in `ai/proposals/` | Routes map refusals to HTTP (S-1); sentinels accepted only from gated tool identities (A-1) |
| Consent | `consentScopes` (renamed from `grantedScopes`); `grant` stays `auth.grant` | A-2 |
| Outcome vocabulary | One `Outcome` per domain family, stated in naming.md, with CHECK constraints on free-text status columns | P-10, P-11 |
| Error kinds | `ServerError` subclasses with closed kinds; the diagnostic contract of §1 | S-3, S-2 |
| Registry digest | `registry digest` (naming.md). The `registry_version` column is renamed when the schema is next changed with authorization | R-10 |
| Request id | Minted once in `hooks.server.ts` (`locals`) | S-11 |
| Desk focus and layout | `dock.focusedPanelId` (derived). The desk context and menus read it | F-4, F-5 (with D-14) |
| Pattern knowledge | The live registry tool. Generated pattern pages carry the registry digest into `document`, or leave the docs corpus | R-3 |

## 7. Reconciliation plan (proposed, prioritized)

Each finding's full current state, evidence and consequence is in its inventory file. This table adds the target, the
layers, the risk, the change, the order, the verification and what it means for a release. **No row is implemented.** A row that
changes a schema or touches Neo4j needs ApeDevil's explicit authorization for the live change.

| # | Finding | Target | Layers | Risk if left | Change | After | Verification | Release |
|---|---|---|---|---|---|---|---|---|
| 1 | row 26 | §1 contract | all server | credential in logs | **done on the branch** | — | §1 tests | ship, then verify one provider failure log line in Vercel reads `type=… status=…` |
| 2 | R-1 | `retireDocument` door + graph sweep | retrieval, desk, jobs, Neo4j | residual private text | domain door; a one-off read-only count, then an authorized sweep | — | pglite + a Neo4j fake: deleting a desk document leaves no `:Chunk` | needs Neo4j authorization |
| 3 | A-1 | sentinels by tool identity | AI | forged plan once third-party JSON flows | server-side `Set` of gated tool names | — | a test: a non-gated tool returning `requiresApproval` mints nothing | none |
| 4 | R-2, R-12 | derivation identity on the mirror | retrieval, Neo4j | silent tier-3 gaps | stamp key; graph status | 2 | integrity check | needs Neo4j authorization |
| 5 | P-1 | ownership separate from authorship | auth, blog, privacy | false provenance | schema: actor reference + snapshot | — | erasure pglite test | schema authorization |
| 6 | P-2, P-3 | detail tables 1:1, no duplicated state | desk | two content rows per file | `UNIQUE(file_id)`, composite FK, drop duplicated columns | D-14 | pglite constraint tests | schema authorization; with the Desk refactor |
| 7 | S-1, A-7 | one proposal door, one expiry | AI, routes | lifecycle drift | domain door | 3 | existing approval tests through the door | none |
| 8 | A-2, A-3, A-4 | consent naming; delete the MCP shim; symmetric peer authority | AI, mcp-client, a2a | misread privilege; weaker A2A | rename field (column with schema), delete shim (no compatibility kept) | 7 | MCP and A2A authorization tests | the column rename needs schema authorization |
| 9 | R-3 | one freshness for pattern text | retrieval, docs | stale pattern answers | digest in frontmatter → `document` | — | ingest test compares the digest | RAG re-ingest (release row 2) |
| 10 | S-2, S-3 | closed error kinds | server, routes | unmapped kinds | extend `ServerError`; header from the declared vocabulary | 1 | kind/status table test | none |
| 11 | F-4, F-5, F-6 | one focus and layout authority | Desk frontend | stale AI context chips | read the dock's derived value | D-14 | component test, then a browser check | coordinate with D-14 |
| 12 | P-10, P-11, P-12, P-14, P-26 | stated outcome and owner vocabularies | persistence | drift | naming.md rows first; CHECK constraints | 5 | naming gate rows | schema authorization |
| 13 | R-5, R-9, R-10 | one id function, one source vocabulary, `registry digest` | retrieval, mcp | broken joins | derive ids from `document`; rename column | 9 | round-trip test | schema authorization |
| 14 | S-4, S-5 | one constant-time compare, one credential detector | security | weaker variant reused | delete the weaker one | — | existing security tests | none |
| 15 | S-11 | one request id | hooks | uncorrelated logs | mint in the hook | 1 | hook test | none |
| 16 | F-1, F-2, F-8, F-9, F-15 | naming rows | frontend | misreading | naming.md rows, then renames | D-14 | naming gate | none |
| 17 | component-first, colors | §8 gates | frontend | unenforced rules | gates with ratchets | — | positive and negative controls | none |

The remaining findings (P-4…P-9, P-13, P-15…P-30, S-6…S-10, A-5, A-6, A-8…A-13, R-4, R-6…R-8, R-11, F-3, F-7,
F-10…F-16) carry their target, layers and severity in their inventory row. They are low or medium and depend
on rows 5, 6, 12 and 13 above. They are not reprioritized here.

## 8. Enforcement proposals (proposed, not built)

**Component-first.** A syntax-aware vitest gate (`svelte/compiler` `parse`, already a dependency) at
`src/lib/components/component-first.gate.test.ts` would check three things. First, it auto-allows primitive roots, hidden inputs and
headless-trigger spreads. Second, every other native control must match an exception entry with a **stated count and a
reason**, and a count can only go down (a ratchet). Third, positive and negative fixtures prove that it sees what it should. The
164 `debt` entries (65 reuse an existing component, 99 lack one) are the burn-down list. Ten missing components
explain the 99, and `IconButton` alone accounts for 46. Following the instruction, no wrapper was built to satisfy the gate, and
the 59 Desk-owned controls wait for D-14. The occurrence count (428) is not the violation count (164).

**Color tokens.** A `color-literal.gate.test.ts` would parse `<style>` and attribute values with the compiler and
scan only string literals in `.ts` files. It allows legitimate data by path, with reasons: the palette registry, 3D
materials, fixtures, email (through one `email-theme.ts`) and sample content. Positive controls include `#fff` in
`<style>`, `bg-black/50`, `fill: white` and `var(--x, green)`. Negative controls include issue numbers in comments,
`color-mix` on tokens and `currentColor`. Three tokens come first: `--color-scrim`, `--color-on-media` and `--color-thumb`. About 118
occurrences should become tokens. The rest are data. The perf ceilings are unaffected: the gates are tests and add no
client code.

## 9. Performance, validation and limits

**Performance (observed, production build of this tree).** All five ratchets are within their ceilings. No
ceiling was raised and no client dependency was added. The §1 correction is server-only.

| Ratchet | Value | Ceiling | Slack |
|---|---|---|---|
| `baseline_js_kb` | 97.6 | 98 | 0.4 |
| `route_js_kb` | 526.7 | 530 | 3.3 |
| `median_route_js_kb` | 242 | 245 | 3 |
| `total_client_js_kb` | 2568.3 | 2600 | 31.7 |
| `doc_html_kb` | 3.8 | 5 | 1.2 |

**Where the 97.6 KB baseline goes (observed, gzip; the ratchet counts JS plus the CSS of the same chunks):**

| Part | KB | What it is | Avoidable? |
|---|---|---|---|
| Root stylesheet `0.*.css` | 31.4 | UnoCSS utilities for the whole app (987 class rules), tokens, 32 `@font-face` | **Partly** (below) |
| ↳ of which icon CSS | 13.9 | 274 `i-lucide-*` mask rules: every icon used *anywhere* in the app ships on *every* page | **Yes**: the largest single avoidable item |
| Svelte runtime chunk | 23.9 | `svelte` internals | No |
| Generated `app.js` | 18.9 | the route dictionary and node map (7.7 KB of it is the dependency list for 530 node references); grows with every route | Only by fewer or merged routes |
| SvelteKit client router | 16.0 | `@sveltejs/kit` client | No |
| The rest | 7.4 | entry, root layout node, small shared chunks | No |

**Headroom options (inferred, not implemented, each needs a decision):**

1. **Per-route icon CSS** (about −10 to −13 KB on the baseline). Keep in the root sheet only the icons the
   shell, navigation and root layout use. Move the rest to the stylesheet of the route that uses them, either with
   UnoCSS per-module extraction for icons or with a build step that splits icon rules by the chunk that
   references the class. This changes the build, not the dependencies.
2. **Utility CSS per route** (UnoCSS `svelte-scoped`). This is a larger change. It moves route-only utilities out of the root
   sheet, but it changes how every component's classes are generated, so it needs its own slice.
3. **Route dictionary.** This is not worth pursuing. It is SvelteKit's own structure, and it scales with the route count, which the
   library deliberately grows.

`tools/list` stays within its budget (≈2,695 tokens). §9's validation lists the measured value.

**Validation (observed, this tree):**

| Check | Result |
|---|---|
| `bun run validate` (typecheck, biome, 431 files and 5,887 tests, test:mcp, evidence, remediation, bundles, registry, skills, excerpts, i18n, content, opacity) | **pass** |
| `bun run validate:build` (production build + perf ratchets) | **pass**, ceilings unchanged (table above) |
| `patterns:evidence` record | maturity **0 proven, 88 demonstrated, 82 implemented, 2 planned** (unchanged); own invariants **19 verified, 197 partial, 95 unverified, 0 failing** (Slice 7: 19 / 195 / 97). The +2 partial invariants are the §2 attributions |
| Browser lane (`playwright`, D-22) | Not re-run: the earlier `browser-interop-lab` observation is unbound because files it covers changed in this slice (the §1 conversions). It reads as not-run, never as passed |
| `mcp:conformance` against dev | **pass**: every revision matches its baseline |
| `mcp:bench` | pass; `tools/list` **2,653** ≈tokens ≤ 2,695 (gate) |
| `patterns:bench` | pass, design recall 100, 0 unnecessary and 0 missing steps |
| Claude Code compat kit `--call` | connected, 9 tools, one call each variant (a connectivity check, not a paid evaluation) |
| Remediation register | P0 1 · P1 6 · P2 58 · P3 33 · P4 153; the 251 findings and their classes unchanged; the P0 is now the row 26 defect with status "fixed on the branch, not released" |

**Not run, and why:**

- No database, Neo4j, provider key or deployment was reached. The persistence and retrieval findings come from
  schema and code, not from live data. The R-1 orphan count in production is unknown.
- Runtime behavior of F-4, F-5 and F-6 was not exercised in a browser.
- No MCP Apps host acceptance (release row 27).
- No RAG ingest (cloud) and no paid agent evaluation.
- The two scanners behind `controls.md` and `colors.md` are investigation prototypes kept in the review package,
  not in the repository.
