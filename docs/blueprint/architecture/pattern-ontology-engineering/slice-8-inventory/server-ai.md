# Slice 8 — server/domain + AI/agent ontology inventory

Read-only investigation of `/home/user/v10r` (working tree as found, 2026-11-30). Nothing in the repo was
edited. Citations are `path:line`. **Observed** = read in code. **Inferred** = my reading of the
consequence. Desk findings are tagged **[coordinate with Desk refactor, D-14]**.

Sources read: `docs/codebase-organization.md`, `docs/naming.md` (grep + targeted rows),
`docs/blueprint/ai/README.md`, `docs/blueprint/architecture/README.md`, `docs/system-abstraction.md`
(headings), and the code listed per finding.

---

## (A) Domain responsibility table

Barrel count = exported names in `index.ts` (approximate, `export *` counted once). "routes/jobs/ai" =
how many route files / job files / `server/ai` files import the domain path (adapter reach).

| Domain | Responsibility (one line) | Barrel | Adapters (routes · jobs · ai) | Naming vs naming.md |
|---|---|---|---|---|
| `a2a` | A2A agent (inbound deterministic architecture review) + outbound delegation client/adapter | 18 | 3 · 0 · 3 | consistent (`A2A peer`, `delegation directory`, `remote review claim`) |
| `abuse` | captcha (altcha), honeypot, IP bucket keys, per-email limiter, decision | 17 | 34 · 0 · 2 | ok |
| `admin` | announcements + admin user ops | 4 | 22 · 0 · 1 | `cache/admin/mutations.ts:1` imports `admin/announcements.ts` past the barrel |
| `ai` | providers/registry, orchestrator, profiles/capabilities, tools, proposals, trace, MCP client, AG-UI, gen-UI | 10 (118 files) | 30 · 2 · — | mostly consistent; see A-findings (`grantedScopes`, `claim`, `riskTier`) |
| `analytics` | journey/pageview collection, rollups, bot ranges | 2 | 12 · 2 · 0 | ok |
| `asset-production` | parametric model / 3D asset jobs | 28 | 1 · 0 · 0 | ok |
| `auth` | Better Auth wiring, grants, grant requests, step-up, revocation, resource access | 3 | 27 · 1 · 0 | `requestId` overloaded (grant-request row id) — documented |
| `blog` | posts, revisions, comments, assets | 4 | 36 · 1 · 0 | ok |
| `cache` | Redis client, tiered/SWR read-through, singleflight | 21 | 7 · 0 · 2 | `CacheTier` canonical; most caches bypass it (S-6) |
| `content` | file-as-source content | 14 | 1 · 0 · 0 | ok |
| `db` | schema, ids, per-domain queries/mutations (incl. `db/desk`, `db/ai`) | 3 (147 files) | 78 · 15 · 26 | business state machines live here (`db/ai/proposals.ts`) |
| `dbops` | Neon branch operations | 14 | 4 · 2 · 0 | `branch operation` ok |
| `desk` | **thin re-export of `db/desk/*` + file-tree** | 7 | 5 · 0 · 1 | routes import `db/desk` directly (S-9) **[D-14]** |
| `docs` | docs manifest/loader/markdown negotiation | no barrel | 10 · 0 · 0 | — |
| `errors` | `ServerError` base + safe diagnostics | 2 | 0 · 0 · 2 | see S-3 |
| `external-operations` | approval/disclosure/claim/receipt for actions leaving the deployment | 26 | 0 · 0 · 9 | consistent |
| `feedback` | feedback lifecycle, development records, release handoff | 10 | 5 · 0 · 0 | ok |
| `graph` | Neo4j HTTP query | 3 | 6 · 0 · 0 | `classifyError` (`graph/errors.ts:65`) unqualified vs `classify<Domain>Error` everywhere else |
| `http` | shared adapter toolkit (envelopes, limiter, guards, egress, deadline) | no barrel | 164 · 1 · 5 | ok |
| `imagemeta` | image metadata ingest/vision | 10 | 3 · 0 · 0 | ok |
| `jobs` | job registry, runner, scheduler | 3 | 6 · — · 0 | `run` = job execution ok |
| `legal` | legal pages | 2 | 2 · 0 · 0 | — |
| `mcp` | hosted MCP servers (public/private/admin/3d), tool server, telemetry | no barrel | 10 · 0 · 0 | ok |
| `monitoring` | provider dashboards (Upstash, R2) | 13 | 1 · 0 · 0 | — |
| `name-check` | name conflict search | 29 | 4 · 1 · 0 | ok |
| `neon` | Neon management API | 12 | 3 · 1 · 0 | — |
| `notifications` | send, outbox, channels, digest, SSE stream | 9 | 12 · 3 · 0 | `NotificationType` re-declared twice (S-8) |
| `pairing` | device pairing codes | 3 | 7 · 0 · 0 | — |
| `patterns` | pattern-library product surface | 38 | 8 · 0 · 2 | — |
| `perf` | perf observatory | 33 | 4 · 0 · 0 | — |
| `pim` | product data | 41 | 0 · 0 · 0 | no adapter in routes (showcase-only?) |
| `platform` | after-response deferral, platform flags | 3 | 3 · 3 · 2 | ok |
| `preferences` / `privacy` / `retention` | user prefs; GDPR erasure/export; retention rules | 1 / 2 / 7 | 1 / 7 / 3 · 8 jobs | ok |
| `resilience` | breaker, bulkhead, shedding, retry | 21 | 0 · 0 · 1 | AI `cooldown` = documented alias of breaker |
| `retrieval` / `retrieval-shared` | RAG ingest/retrieve; embed config | 4 / – | 9 · 0 · 7 | ok |
| `schemas` | shared server Valibot fragments | 4 | 3 · 0 · 0 | ok |
| `search` | site search/catalog | 6 | 7 · 0 · 6 | many ad-hoc local caches (S-6) |
| `security` | AES-GCM key ring, subkeys, tickets, CSRF | 18 | 6 · 1 · 4 | primitives bypassed in places (S-4) |
| `showcases` | demonstration backends | no barrel | 26 · 0 · 0 | — |
| `store` | S3/R2 storage | 11 | 10 · 1 · 0 | ok |
| `style` | palettes/typography | 9 | 6 · 0 · 0 | own LRU cache (S-6) |
| `workflows` | workflow tutorials | 16 | 4 · 0 · 0 | — |

---

## (B) Duplication findings (same decision, several modules)

| Decision | Where (observed) | Real duplication or legitimate difference? |
|---|---|---|
| **Proposal lifecycle state machine** (approve → claim → heal → execute) | desk plans: in the **route adapter** `src/routes/api/ai/proposals/[id]/approve/+server.ts:138-182` (heal, terminal answers, `approveProposal`, `markExecuting`); external ops: in the **domain** `external-operations/execution.ts:300-355` | Real: one lifecycle, two owners, two layers (S-1) |
| **Credential/secret detection** | `ai/capabilities/desk-awareness.ts:35`, `retrieval/index.ts:170`, `external-operations/content-screen.ts:55`, `mcp/telemetry/scrub.ts:20` — four divergent regex sets | Real (S-5) |
| **Constant-time secret compare** | `mcp/auth.ts:24` (digest first, no length branch — comment says the length branch "leaked"), `http/cron-guard.ts:17-22` and `routes/api/webhooks/telegram/+server.ts:20-24` (length branch kept), `mcp/telemetry/self-traffic.ts:37` | Real, with diverging security decision (S-4) |
| **Signed stateless token** | `security/ticket.ts` (`signTicket`/`verifyTicket`) vs `analytics/confirm-token.ts` (own HMAC format) | Partly legit (format predates?) — candidate to fold (S-4) |
| **Approval expiry** | proposal `DEFAULT_EXPIRY_MS` 15 min app-clock-minted, DB-clock-checked (`db/ai/proposals.ts:39,74,37`); MCP `PEER_APPROVAL_TTL_MS` 15 min (`mcp-client/config.ts:56`) checked on app clock in `call-approval.ts:173`; A2A `approvalTtlMs` (`a2a/external-adapter.ts:247-249`) checked app clock at `:256`; prepared binding `expiresAt` discarded and replaced by the proposal's (`db/ai/proposals.ts:91`) | Real: one expiry, three constants, two clocks (A-7) |
| **Leases / claims** | notifications outbox SKIP LOCKED + attempts fence (`notifications/outbox.ts:82-97,165-219`, DB clock); proposals `EXECUTION_LEASE_MS` heartbeat (`db/ai/proposals.ts:49,265`); external op `claim_token` + dispatch marker (`execution.ts`); dbops `leaseExpiresAt` on **app clock** (`dbops/operations.ts:56,139`); jobs: **no run claim** (`jobs/runner.ts:16-48`) | Mostly legitimate (different delivery semantics); dbops clock and jobs overlap are gaps (S-7) |
| **Retry / backoff jitter** | `resilience/retry.ts:18-21` mandates *full* jitter and argues "± a bit" spreads nothing; `notifications/backoff.ts:23-26` uses ±span jitter | Legit runtime difference (durable queue vs in-request), but the two policies contradict each other's stated rationale (S-7) |
| **Rate limiting** | one primitive `http/rate-limit.ts:71 createLimiter` used in ~100 sites; prefixes inconsistent (`rl:…`, `ratelimit:…`, bare `mcp-public`, `a2a-public`, `dbops-start`), window spelling `'1 m'` vs `'1m'` | Primitive is single (good); key namespace is ad hoc (low) |
| **AI quotas/budgets** | `ai/budget.ts` (daily tokens, check-then-charge), `ai/conversation-quota.ts`, `ai/quota.ts` (board), `PeerCallBudget`, `delegation budget`, `clientActionsSpent` | Legit distinct budgets, all named in naming.md |
| **Ownership check** | proposal routes re-check `getConversation(proposal.conversationId, user.id)` in each of 3 routes (`approve:114`, `revert:43`, `[id]:34`); external executor re-checks `row.userId !== actor.userId` (`execution.ts:305`); every desk mutation `userId`-scoped in `db/desk` | Defence in depth; the adapter triple is a copy (low) |
| **Actor role derivation** | `isAdmin(locals.user) ? 'admin' : locals.user ? 'user' : null` in `routes/api/ai/deskbot/+server.ts:75`, `chatbot/+server.ts:~87`, `approve/+server.ts:121`; re-normalized by `awarenessCeiling` (`chat-orchestrator.ts:95`), `roleOf` (`external-tools.ts:40`); `authCeiling?: string \| null` stringly typed (`chat-orchestrator.ts:155`) | Real small duplication of an authority derivation (A-9) |
| **Per-tool policy tables** | `TOOL_MANIFEST` (`types/ai-tools.ts:157`) + `TOOL_SCOPE` (`tools/desk-execute.ts:80-88`) + `TOOL_RECOVERY` (`:94-102`) + `DESK_EXECUTABLE_TOOLS` + `TARGET_TYPE` (`plan-validation.ts:25`) | Derived copies held by drift tests; second source of truth for scope (A-6) **[D-14]** |
| **Tool-result authenticity** | AG-UI tool result ticket (`ag-ui/tool-result-ticket.ts`, 7-day stateless) AND DB adoption of recorded results (`recorded-tool-results.ts:54`) on the same path | Layered; ticket is subordinate to DB adoption (low, A-10) |
| **MCP approval objects** | `PeerCallApproval`/`PeerCallReceipt`/`PeerCallReceiptStore` (`mcp-client/call-approval.ts`, `approved-execution.ts`) re-synthesized inside the external-operations adapter (`operation-adapter.ts:189-214`, `passThroughStore` `:61`); unwired `toPeerToolSet` (`peer-tool-set.ts:4-6`) | Compat layer (A-3) |
| **Local caches** | `admin/announcements.ts:61`, `style/palettes.ts:27`, `search/{query,page-context,catalog-map}.ts`, `docs/loader.ts`, `security/subkey.ts:55` vs canonical `cache/tiered.ts` + `readThrough` used by one product path (`name-check/sources/rdap.ts:133`) | Static-corpus memoization is legit; per-user mutable data in process memory is not (S-6) |
| **Id generation** | `db/id.ts createId` (prefixed 48-bit) vs inline `ann_${randomUUID…}` (`admin/announcements.ts:153`), bare UUIDs for messages/request ids/outbox (`chat-orchestrator.ts:431-432,506`, `notifications/outbox.ts:53`) | Mostly legit (UUID columns); `ann_` is a hand-rolled `createId` (low) |
| **Content sanitization for the model** | single `wrapUntrusted` (`ai/untrusted-content.ts:38`) — good; desk panels go through `<panel>` escaping, not the untrusted boundary (`desk-awareness.ts:48`) | Single primitive; panels are an exception (low) **[D-14]** |

---

## (C) AI concept map

| Concept | Canonical name | Defined in | Identity | Owner of decisions | Representations (transport/display/derived) |
|---|---|---|---|---|---|
| AI surface | `surface` / `AiSurface` `chatbot`·`deskbot` | `ai/profile/*`, routes `/api/ai/{chatbot,deskbot}` | literal | **orchestrator** `chat-orchestrator.ts:395-396` (route sets it, but message shape can override) | conversation.surface column, trace, profile manifest |
| Profile | `AssistantProfile`, `PROFILES` | `ai/profile/profile.ts`, `profile/{chatbot,deskbot}.ts` | surface | profile file | `AssistantProfileManifest` via `GET /api/ai/profiles/[surface]` (projection) |
| Identity | `AssistantIdentity` | `profile/*.ts` | per profile | profile | `<role>/<instructions>` prompt block |
| Capability | `AssistantCapability`, `CapabilityId` | `ai/capabilities/<id>.ts` | id | capability `activates()` | `Activation` in trace, `TOOL_MANIFEST.capability` |
| Agent action / tool | `ToolDescriptor` in `TOOL_MANIFEST` | `types/ai-tools.ts:114-388` | `name` | manifest (risk, executor, scope, origin, reach) | `chatbotToolMeta`/`deskbotToolMeta`, `TOOL_SCOPE`, i18n label, showcase topology |
| External MCP tool | `PeerToolDescriptor` (`mcp_<peer>_<tool>`) | `mcp-client/projection.ts:53-64` | `peerToolName(peerId, remoteName)` + `tool fingerprint` | operator (directory row: allow list, pins, audience, `toolRules`) — **not** in `TOOL_MANIFEST` | model-facing description, card, receipt |
| Tool risk | `ToolRisk` | `types/ai-tools.ts:59` | literal | manifest (desk), `peerToolRisk` (MCP, `projection.ts:96`) | `riskTier` `medium`·`high` on proposal (two derivations, A-5), card `risk` |
| Tool reach / result origin | `ToolReach`, `ToolResultOrigin` | `types/ai-tools.ts:80,88` | literal | manifest; MCP projection forces `external`/`user` | untrusted boundary (`untrusted-content.ts:33`) |
| Executor | `ToolExecutor` `server`·`client` | `types/ai-tools.ts:101` | literal | manifest; `client-actions.gate.test.ts` forbids client+write | client action contract |
| Consent scope | `DeskToolScope` | `types/ai-tools.ts:37-46` | literal | **client** (request body / AG-UI `forwardedProps.toolScopes`) — explicitly "consent, not privilege" (`deskbot/+server.ts:51-66`) | frozen as proposal `grantedScopes`; `<permissions>` awareness |
| Approval policy | `requiresApproval(risk)` | `ai/policy/governor.ts:19` | fn | policy module (desk); external tools gate unconditionally (`external-tools.ts:86-113`) | `shouldRequirePlan` guide (soft) |
| Approval request (sentinel) | `GatedToolSentinel`, `PlanSentinel` | `proposals/approval-boundary.ts:22-41` | **duck-typed**: any output with `requiresApproval === true` | the tool that returns it; recognised by shape (A-1) | `ApprovalRequest` = `ProposedToolCall` |
| Proposal | `agent_proposal` / `TurnProposal` (read side) | `db/schema/ai/proposal.ts`, `db/ai/proposals.ts` | `prp_…` | DB row (status, expiry on DB clock); approve route (desk) / external executor (external) | PlanCard (`ProposalCardStep`), `proposal run` (client), trace `proposal` group |
| Reviewed baseline | `ProposedTarget` | `tools/proposed-target.ts:17` | fileId+version | server read at proposal time | card target |
| Step receipt / recovery | `ProposalStepReceipt`, `StepRecoveryPoint` | `db/schema/ai/proposal.ts` | (proposal, step) PK | `executeProposal` | execution receipt message |
| External operation | `ExternalOperationRequest`/`Binding`, `ai.agent_external_operation` | `external-operations/contract.ts:90-115` | proposalId (1:1) | `external-operations/execution.ts` (claim, verify, dispatch, settle) | `ExternalOperationCard`, `ExternalOperationReceiptView`, receipt message |
| Disclosure / content screen | `ExternalDisclosure`, `screenExternalArguments` | `contract.ts:42-72`, `content-screen.ts` | per operation | domain (contentClass), adapter (fields, mutates) | card |
| Quoted-content authorization | `authorizeQuotedContent` | `execution.ts:315-317`, approve route `:42-45` | flag on approve body | user (approve request) | — |
| Execution claim / dispatch marker | `claimExternalOperation`, `markExternalDispatched` | `db/ai/external-operations.ts` | `claim_token` | DB | — |
| Peer call approval (legacy) | `PeerCallApproval`, `PeerCallReceipt` | `mcp-client/call-approval.ts`, `approved-execution.ts` | `id: 'proposed'`/`'external'` placeholders | **none in wired path** — rebuilt per call (A-3) | — |
| A2A delegation peer | `A2aDelegationPeer`, `delegation directory` | `a2a/delegation-peer.ts`, `delegation-directory.ts` (env `A2A_DELEGATION_PEERS`) | operator id | operator env | card digest (TOFU at proposal, A-4) |
| MCP peer | `McpPeer`/`DirectoryPeer`, `ai.mcp_peer` | `mcp-client/peer.ts`, `peer-directory.ts` | `[a-z][a-z0-9]*` id | operator DB row with role `audience` | — |
| Delegation budget | `createDelegationBudget` | `a2a/delegation-budget.ts` | per turn/conversation | server (count from DB, `agent-delegation.ts:24-34`) | refusal codes |
| Remote review claim | `RemoteFinding`, `verified:false` | `a2a/remote-findings.ts` | peer task id | peer (assertion only) | receipt text wrapped untrusted |
| Session / conversation | `ai.conversation` | `db/ai/queries.ts` | uuid | owner userId | client history (untrusted copy) |
| Turn | `ai.turn` (keyed by assistant message id) | `trace/recorder.ts` | assistantMsgId | orchestrator | `TurnTrace`, `InspectedTurn`, OTel spans (projection) |
| Attempt / model call / tool execution | `AttemptRecord`, `ModelCallRecord`, `ToolExecutionRecord` | `types/turn-trace.ts`, `trace/*` | `mcl_`/`tcl_` | recorder (one author) | gen-ai spans (`trace/gen-ai-spans.ts`) |
| Awareness | `TurnAwareness` | `profile/profile.ts` | per turn | profile `awareness()` from client-supplied `panelContext`/`deskLayout` | `<desk-context>`, `<current-page>` |
| Grounding / retrieval | `GroundingSource`, `GroundingItem`, `TurnItemState` | `retrieval/`, capabilities | per item | capabilities/lanes | inspector |
| Client action | `ClientActionContract`/`Result` | `#lib/client-actions/`, `ai/client-action-results.ts` | toolCallId | **browser** (claim only; "never an input to an authorization decision", `client-action-results.ts:17-20`) | `continuation`, `clientActionsSpent` |
| Tool result ticket | `issueToolResultTicket` | `ag-ui/tool-result-ticket.ts` | signed facts | server | AG-UI `messageId` |
| AG-UI run | `AgUiRun` | `ag-ui/run-input.ts`, `serve-run.ts` | run id | mapped onto deskbot request | AG-UI events (projection) |
| Generative surface | A2UI `generative surface`, `render_surface` | `ai/generative-ui/*` | surface version | server compile + policy; button press admitted by `surface-action-door.ts` ("never an approval") | `LazyGenerativeSurface` |
| Provider / connection | `provider connection`, `ProviderEntry` | `ai/connections.ts`, `providers.ts` | provider id | admin | `PublicProviderConnection`, quota board (derived, `ai/quota.ts`) |

---

## (D) Authority-transition traces (intent → policy → approval → execution)

### (i) Chatbot tools
1. Intent: model calls `search_catalog`/`search_project_docs`/`search_pattern_library`/`render_surface` (`types/ai-tools.ts:159-195`; all `read`/`view`, `system`, `internal`).
2. Policy: profile mounts them (`profile/chatbot.ts`); no scope, no approval. `withUntrustedBoundary` wraps only `user`-origin results (`untrusted-content.ts:46-50`).
3. Approval: none (nothing mutates).
4. Execution: in loop. History tool results from the client are replaced with recorded copies or marked `unrecorded` and wrapped (`recorded-tool-results.ts:54-85`, `chat-orchestrator.ts:348-358`).
5. Generative-UI button press: admitted against persisted conversation, enters prompt as untrusted user input, never an approval (`routes/api/ai/chatbot/+server.ts:~55-69`).
- Gap: the `chatbot` route can be executed under the **deskbot** profile when the last message is not a fresh user turn (`chat-orchestrator.ts:395-396`) — A-8.

### (ii) Desk tools **[coordinate with Desk refactor]**
1. Scope (consent) from client body / AG-UI `forwardedProps.toolScopes` (`deskbot/+server.ts:67`, `ag-ui/run-input.ts:59`, validated only against the enum `validation.ts:131`).
2. Mount: capability per scope; `desk:read` = "any scope granted" (`capabilities/desk-scope.ts:11`).
3. Policy: `requiresApproval(risk)` = write|destructive (`policy/governor.ts:19`). `create` runs in loop immediately.
4. Intent → proposal: gated tool returns `GatedToolSentinel` (server-composed `action`, server-read `target`, e.g. `tools/desk-write.ts:46-47`), or `desk_propose_plan` returns `PlanSentinel` after `validateProposedPlan` (`plan-validation.ts:31-73`; checks tool, args, owned target; **not** granted scope). Orchestrator detects by shape (`approval-boundary.ts:35-77`), persists `agent_proposal` with frozen `grantedScopes`, `riskTierOf` from manifest (`chat-orchestrator.ts:912-939`).
5. Approval: `POST /api/ai/proposals/[id]/approve` — ownership via conversation, heal, `approveProposal` (DB-clock expiry), `markExecuting` — **in the route** (`approve/+server.ts:101-182`).
6. Execution: `executeProposal` replays payload through `executeDeskToolCall` under the frozen scopes (`execute-proposal.ts:81-99`; `desk-execute.ts:184-195` scope + baseline check; userId-scoped mutation).
- Authority inputs from outside: scope list (client) → frozen as `grantedScopes` → checked at replay. The model's `args` are the operation; the model's `action`/`rationale` text (plan path) is shown on the card. Risk/recovery come from server tables.

### (iii) External MCP tools
1. Operator: `ai.mcp_peer` row (audience, activated tools, pins, rules). Projection forces `executor:server`, `resultOrigin:user`, `reach:external`; risk from operator lists, `destructiveHint` may only raise (`projection.ts:96-103`). `readOnlyTools` is always `[]` in the directory (`peer-directory.ts:63`).
2. Mount: `external-tools` capability on any deskbot tool turn with a role (`external-tools.ts:125-137`) — no desk scope required beyond "some scope".
3. Intent: model calls `mcp_<peer>_<tool>`; `execute` never contacts the peer: `prepareExternalOperation` (adapter `prepare` re-lists + re-projects + `createPeerCallApproval` + content screen), stash by `toolCallId`, return sentinel (`external-tools.ts:86-113`).
4. Proposal: `externalProposalOf` requires the external call to be alone (`external-proposal.ts:148-163`); `riskTier = disclosure.mutates ? 'high' : 'medium'` (`chat-orchestrator.ts:931`); card steps via `toCardSteps` whose `riskOf` falls back to `'write'` for any non-manifest name (`approval-boundary.ts:79`).
5. Approval: approve route → `approveExternalProposal` with actor role from current session (`approve/+server.ts:118-123`) → executor: owner, heal, quoted-content flag, approve, atomic claim, digest re-check, `adapter.verify` (authority: user match, peer live, audience admits role NOW, pin, policy digest, live fingerprint) (`operation-adapter.ts:84-91,161-179`), dispatch marker, `execute` once, settle (`execution.ts:262-355`).
6. Result: peer text bounded + wrapped untrusted, receipt message persisted as assistant row.

### (iv) A2A delegation
1. Operator: env `A2A_DELEGATION_PEERS` (no audience, no DB pins). Capability active on signed-in deskbot tool turn with a persisted conversation (`chat-orchestrator.ts:467-470`, `agent-delegation.ts:47-51`).
2. Intent: `delegate_architecture_review` — budget (`delegate-review.ts:111-114`, conversation count from DB), `prepareExternalOperation` (adapter reads peer card live, `contractDigest = peerCardDigest(card)` at proposal time, `external-adapter.ts:243`), sentinel.
3. Approval: same executor; A2A adapter built **without an actor** (`external-approval.ts:195-204`); `verify` = expiry (app clock), peer listed, policy digest, skill allowed, card digest unchanged (`external-adapter.ts:254-267`); `execute` checks `request.userId !== binding.userId` — both from the same row (`execution.ts:290-297` → `external-adapter.ts:275`), so it is a tautology.
4. Result: `remote review claim`, `verified:false`, wrapped untrusted; remote task ids shape-filtered (`execution.ts:191-193`).

### Can external/untrusted data become an authorization input?

| Input | Crosses into | Verdict (observed / inferred) |
|---|---|---|
| Client `toolScopes` / AG-UI `forwardedProps.toolScopes` | `grantedScopes` frozen on proposal → replay gate | **Yes, by design** (consent, not privilege; `deskbot/+server.ts:51-66`). Comment in `desk-execute.ts:107` says the opposite ("server-derived, never client-supplied") — A-2 |
| Client history tool results | prompt | Neutralized: recorded copy adopted or wrapped (`recorded-tool-results.ts`); AG-UI also needs a ticket. Not an authz input |
| Client action results | prompt + `clientActionsSpent` budget | Budget counted from what the client reports (`client-action-results.ts:112-121`) — client can under-report (view-only actions; low) |
| Client `panelContext` | prompt + content screen input (`external-tools.ts:54`) | Not authz; it can only *widen* the screen. Panels escaped as `<panel>`, not the untrusted boundary |
| Client `messages` shape | **surface dispatch** (`chat-orchestrator.ts:395-396`) | Yes, a client decides which profile runs on the chatbot route — A-8 |
| Client `continuation.messageId` | stream `start` id (`chat-orchestrator.ts:851`) | Display-level only (row keeps server id) |
| Model output (tool `input`, plan `steps`, `action`/`rationale`) | proposal payload + card text | Model authors the *operation* (expected); risk/recovery/scope come from server tables. Approval *requests* are recognised by output **shape** — any tool whose output top-level is `{requiresApproval:true, steps:[…]}` mints a plan (A-1, latent) |
| MCP peer annotations (`readOnlyHint`, `destructiveHint`) | risk | Only raise; recorded not obeyed (`projection.ts:9-14`). Raised risk is then lost on the card/riskTier (A-5) |
| MCP peer description / results | model prompt | Wrapped untrusted (`projection.ts:123-128`) |
| A2A agent card | `contractDigest` pinned at proposal time | TOFU — peer-controlled contract becomes the approved contract (A-4) |
| A2A task/context ids | receipt text outside the wrapper | Shape-filtered (`execution.ts:191-193`) |
| Remote result text | receipt message → next-turn history | Wrapped; it is an `assistant` row, so `recorded-tool-results` does not see it — relies on the wrapper only |

---

## (E) Findings

Severity: H = authority/semantic break likely to cause wrong decisions; M = two owners for one decision or misleading contract; L = hygiene.

### Server / domain

**S-1 (M) — One proposal lifecycle, two state-machine owners in two layers.**
Observed: desk-plan transitions (heal stale, terminal answers, `pending→approved`, `approved→executing`, expiry explanation) are coded in the route `src/routes/api/ai/proposals/[id]/approve/+server.ts:85-182`; the external branch delegates the same lifecycle to the domain executor `src/lib/server/external-operations/execution.ts:300-355`. The GET route has a third healing sequence (`[id]/+server.ts:39-51`).
Inferred: lifecycle rules (expiry, heal order) can drift between the two kinds; the route violates "business logic lives in domains".
Target: one `approveProposal(proposalId, actor)` domain door in `ai/proposals/` that dispatches desk vs external; routes only map refusals to HTTP.

**S-2 (M) — AI error-kind vocabulary claim broken at the header.**
Observed: `src/lib/types/ai-error.ts:1-6` declares `AI_ERROR_KINDS` "one vocabulary for … the `X-AI-Error-Kind` header"; `src/lib/server/ai/chat-orchestrator.ts:423` writes `X-AI-Error-Kind: err.code` with `not_found` / `limit_exceeded` (`:201-205`), and `:373-376` answers `ai_unavailable` without the header. The orchestrator (a `server/` module) builds `Response.json` itself instead of `apiError`.
Target: map pre-stream refusals to a declared kind (or a second, declared refusal vocabulary); return values to the route adapter.

**S-3 (L) — Error class vocabulary split.**
Observed: 13 `ServerError` subclasses with `kind` (`AiError`, `DbError`, `CacheError`, `StoreError`, `Neo4jError`, …) coexist with ~20 classes extending bare `Error` (`blog/comments/mutations.ts:15-43`, `db/shared/folder-tree.ts:19-50`, `dbops/types.ts:41-55`, `privacy/mutations.ts:70`, `auth/grant-requests.ts:26`, `mcp-client/peer-tools.ts:83`, `endpoint-guard.ts:54`, `http/pinned-fetch.ts:27`); `#lib/errors/codes.ts` is a third (client-only) code set; REST codes are free strings in `apiError` (`http/response.ts:25`). `graph/errors.ts:65 classifyError` breaks the `classify<Domain>Error` pattern.
Inferred: no single answer to "what kinds of failure does a domain have"; `toStatus()` mapping only exists for half.
Target: domain errors extend `ServerError` with a closed `kind`; rename `classifyError` → `classifyGraphError`.

**S-4 (M) — Secret comparison / token primitives re-implemented with a weaker variant.**
Observed: `src/lib/server/mcp/auth.ts:19-29` hashes both sides to avoid the length branch it calls a leak; `src/lib/server/http/cron-guard.ts:17-22` and `src/routes/api/webhooks/telegram/+server.ts:20-24` keep `if (bufA.length !== bufB.length) return false`. `analytics/confirm-token.ts` has its own HMAC token format beside `security/ticket.ts`.
Target: one `constantTimeEqual` in `security/`; cron/telegram use it.

**S-5 (M) — "What is a credential" decided four times.**
Observed: `ai/capabilities/desk-awareness.ts:35` (`sk-|ghp_|AKIA|Bearer`), `retrieval/index.ts:170` (+`gho_|glpat-`), `external-operations/content-screen.ts:55` (anchored AKIA etc.), `mcp/telemetry/scrub.ts:20` (largest set).
Inferred: a token redacted from telemetry can still reach a prompt or leave in an external call; the content screen (which refuses calls carrying secrets) is not the strictest set.
Target: one `security/credential-patterns.ts` consumed by all four.

**S-6 (M) — Cache authority: canonical tiered cache is mostly bypassed.**
Observed: `cache/tiered.ts:1-28` owns key identity (per-user vs shared) and freshness; `readThrough` has one product consumer (`name-check/sources/rdap.ts:133`). Per-user mutable data sits in process memory: `admin/announcements.ts:61` (`Map<userId,…>`, invalidated only on the writing instance `:63,168,175`), `style/palettes.ts:27` (own LRU+TTL). Static-corpus memos (`search/*`, `docs/loader.ts`) are legitimate.
Inferred: on multi-instance Vercel an announcement edit is stale per instance up to its TTL; key-identity rules are not enforced there.
Target: per-user/mutable caches go through `cacheKey`/`readThrough` (or document them as local-tier-only with a stated staleness).

**S-7 (L) — Durable-execution primitives differ in clock and overlap guarantees.**
Observed: outbox/proposals/external ops use the DB clock (`notifications/outbox.ts:201`, `db/ai/proposals.ts:37`); dbops lease uses `Date.now()` (`dbops/operations.ts:56,139`); jobs have no run claim — scheduler, `/api/cron/[job]` and manual can overlap (`jobs/runner.ts:16-48`). Jitter policies contradict (`resilience/retry.ts:18-21` vs `notifications/backoff.ts:23-26`).
Target: dbops on DB clock; a job-run claim (or documented per-job idempotency); one jitter rationale.

**S-8 (L) — `NotificationType` declared three times.**
Observed: `types/db-enums.ts:99-100`, local copies `notifications/router.ts:6`, `notifications/send.ts:24`.
Target: import the enum type. (Naming gate misses module-private duplicates.)

**S-9 (M) — Desk domain is a re-export; routes and AI tools bypass it. [coordinate with Desk refactor]**
Observed: `src/lib/server/desk/index.ts:1-7` re-exports `db/desk/*`; 7 route files import `#lib/server/db/desk` directly (e.g. `routes/api/desk/folders/[id]/+server.ts`); AI tools read `db/desk/queries.ts` (`ai/tools/proposed-target.ts:9-14`); desk authorization (scopes, baselines, recovery) lives in `ai/tools/desk-execute.ts`, not the desk domain.
Target (for D-14): desk domain owns mutations, version/baseline, recovery points; AI calls the desk barrel.

**S-10 (L) — Cross-domain import past a barrel.** `cache/admin/mutations.ts:1` → `#lib/server/admin/announcements.ts`.

**S-11 (L) — Request id minted per domain.** Observed: no platform request id in `hooks.server.ts`; orchestrator mints `requestId` (`chat-orchestrator.ts:432`), external-service client its own, error report `errorId` (`http/error-report.ts:27`). naming.md treats `request id` as the one cross-process correlation value. Target: mint once in the hook (`locals`), pass down.

### AI / agent

**A-1 (M, latent H) — Approval requests are recognised by output shape, not by tool identity.**
Observed: `isApprovalSentinel` = any output with `requiresApproval === true` (`ai/proposals/approval-boundary.ts:35-41`); a `steps` array on it becomes the proposal payload verbatim (`:63-66`), and `externalProposalOf` uses the same test (`external-proposal.ts:152`). `stoppedAtApproval` too (`:123-126`).
Inferred: today every tool output is server-composed, so no forge path is wired. But the unwired `toPeerToolSet` read path (`mcp-client/peer-tool-set.ts:62-66`) and any future tool returning structured third-party JSON would let external data mint a desk plan the user is asked to approve (`execute` would still check scope/target at replay). Authority should not be derivable from a data shape.
Target: accept a `PlanSentinel` only from `desk_propose_plan`, a `GatedToolSentinel` only from tools the manifest/projection marks gated (e.g. a server-side `Set` of gated tool names, or a non-serializable brand).

**A-2 (M) — `grantedScopes`: name and comments say "granted/server-derived"; the value is client consent.**
Observed: route documents scopes as client-declared consent (`routes/api/ai/deskbot/+server.ts:51-66`; AG-UI `forwardedProps.toolScopes`, `ag-ui/run-input.ts:59`); orchestrator stores them as `grantedScopes` (`chat-orchestrator.ts:380,930`); `DeskExecContext.scopes` is commented "server-derived, never client-supplied" (`ai/tools/desk-execute.ts:107`). naming.md reserves `grant` for `auth.grant` (and `ExternalDisclosure.grant: 'once'`, `external-operations/contract.ts:61`, reuses it again).
Inferred: a reader concludes scopes are a privilege boundary; the frozen value is only "what the client asked for at proposal time".
Target: rename to `consentScopes` (column, field), fix the comment, rename `disclosure.grant` (e.g. `approvalSpan: 'once'`).

**A-3 (M) — Legacy MCP approval layer kept as a compat shim inside the adapter.**
Observed: `PeerCallApproval`/`verifyApprovedPeerCall`/`executeApprovedPeerCall`/`PeerCallReceiptStore` predate external-operations; the adapter re-synthesizes an approval with placeholder `id: 'external'`, hard-coded `risk: 'write'`, `approvedAt: now` (`mcp-client/operation-adapter.ts:189-214`) and a no-op store (`:61`). `toPeerToolSet` is barrel-exported but "not wired into any surface yet" (`peer-tool-set.ts:4-6`, `mcp-client/index.ts:92`) and encodes a different policy (read tools run unattended, `:62-66`). `PeerCallReceipt.outcome/delivery` duplicates `ExternalOutcome/ExternalDelivery` (`contract.ts:122-123`).
Inferred: two approval ontologies for one call; the dormant one disagrees with the wired policy ("no peer tool runs unattended", `external-tools.ts:15-16`). Violates "no compat layers".
Target: fold call-approval checks into the adapter's `prepare/verify/execute`; delete `toPeerToolSet`, `PeerCallReceiptStore`, `PeerCallApproval` as a persisted shape; one outcome/delivery type.

**A-4 (M) — A2A and MCP peers carry asymmetric authority.**
Observed: MCP adapter revalidates actor + role audience + operator pin at verify/execute (`operation-adapter.ts:84-91`); A2A adapter is constructed without an actor (`proposals/external-approval.ts:195-204`), peers have no audience (any signed-in user), and the contract digest is the card the peer served at proposal time (`a2a/external-adapter.ts:243`) — not an operator-reviewed pin. The A2A `execute` identity check compares two fields read from the same row (`execution.ts:290-297` → `external-adapter.ts:275`). The execution doc promises "the permission revalidation at execution time" for every protocol (`execution.ts:21-23`).
Target: the executor (not adapters) revalidates actor vs row user and current role; A2A peers get an `audience` and an operator-pinned card digest like MCP pins.

**A-5 (M) — "Risk" of an external operation has three owners and the strongest one is dropped.**
Observed: projection risk can be `destructive` from `destructiveHint` (`projection.ts:101`); proposal `riskTier` uses operator `disclosure.mutates` (`chat-orchestrator.ts:931`); card step `risk` uses `riskOf(toolName)`, which falls back to `'write'` for every `mcp_*` name (`approval-boundary.ts:79,94-101`); the adapter's internal approval hard-codes `'write'` (`operation-adapter.ts:210`). `riskTier: 'high'` means "destructive" for desk (`approval-boundary.ts:119-120`) and "mutates" for external.
Inferred: a peer-flagged destructive tool shows as `write`/`medium`; one name (`riskTier`) carries two meanings.
Target: carry `PeerToolDescriptor.risk` into the prepared operation; derive card risk and `riskTier` from one function over (manifest | projection).

**A-6 (L) — Second source of truth for scope/recovery per desk tool. [coordinate with Desk refactor]**
Observed: `TOOL_SCOPE`, `TOOL_RECOVERY`, `DESK_EXECUTABLE_TOOLS` (`ai/tools/desk-execute.ts:63-102`) restate what `TOOL_MANIFEST.scope` already states (`types/ai-tools.ts:262-331`); a drift test holds them together. `desk:read` in the manifest really means "any scope" (`capabilities/desk-scope.ts:11`), which is how `delegate_architecture_review` (`scope: 'desk:read'`, `types/ai-tools.ts:206`) mounts on a turn granting only `desk:arrange`.
Target: derive `TOOL_SCOPE` from the manifest; add `recovery` to the manifest entry; give "base grant" its own literal instead of overloading `desk:read`.

**A-7 (L) — Approval expiry: three constants, two clocks.**
Observed: proposal expiry 15 min minted on the app clock and checked on the DB clock (`db/ai/proposals.ts:39,74`, `:37`); external row copies the proposal expiry (`:91`), discarding the adapter's binding `expiresAt` (MCP `PEER_APPROVAL_TTL_MS` `mcp-client/config.ts:56`; A2A `approvalTtlMs` `a2a/external-adapter.ts:247-249`), which is then re-checked on the app clock (`external-adapter.ts:256`, `call-approval.ts:173`).
Target: the proposal owns expiry (DB clock); adapters stop minting their own.

**A-8 (M) — Surface identity is decided by message shape, not by the route.**
Observed: `surface = isFreshUserTurn && input.surface === 'chatbot' ? 'chatbot' : 'deskbot'` (`ai/chat-orchestrator.ts:395-396`). A `POST /api/ai/chatbot` whose last message is not a user text runs the **deskbot** profile (with no scopes → no tools, but deskbot identity/prompt) and stamps `deskbot` on a new conversation (`:418`).
Inferred: one route, two surfaces; the conversation's `surface` can disagree with the door that created it.
Target: the route's surface is authoritative; a non-fresh chatbot turn is refused or handled inside the chatbot profile.

**A-9 (L) — Actor role derived ad hoc and stringly typed.**
Observed: `isAdmin(...) ? 'admin' : locals.user ? 'user' : null` in three routes (`deskbot/+server.ts:75`, `chatbot/+server.ts`, `approve/+server.ts:121`); `authCeiling?: string | null` (`chat-orchestrator.ts:155`) re-narrowed by `awarenessCeiling` (`:95`) and `roleOf` (`external-tools.ts:40`); the same value is called `authCeiling`, `role`, `audience` check.
Target: one `actorRole(locals): 'admin' | 'user' | null` in `http/guards.ts`, one typed name.

**A-10 (L) — Two authenticity mechanisms for replayed server tool results.**
Observed: AG-UI tickets (`ag-ui/tool-result-ticket.ts`, 7-day TTL) admit a result, then `adoptRecordedToolResults` replaces it with the DB copy anyway (`chat-orchestrator.ts:348-349`). Legitimate as defence in depth; the ticket's authority is subordinate and should say so.

**A-11 (L) — "claim" names two opposite concepts.**
Observed: `execution claim`/`claimExternalOperation`/`claimDeliveries`/`claimRefresh` (take ownership of work) vs `remote review claim`/"`succeeded` … a claim" (an unverified assertion) (`naming.md:284,300`; `external-operations/contract.ts:121`).
Target: keep `claim` for one; call the other `assertion` (or `reported outcome`).

**A-12 (L) — External tool description and request identity inconsistencies.**
Observed: `peerToolDescription` tells the model "Runs without approval." for `risk==='read'` (`projection.ts:123-124`) while the wired capability gates every call (`external-tools.ts:86-113`); dormant because `readOnlyTools: []` (`peer-directory.ts:63`). MCP requests carry `conversationId: null` (`external-tools.ts:98`) while A2A carries the real id (`delegate-review.ts:121`); the executor nulls it for both (`execution.ts:296`).
Target: description from the gate actually applied; one request identity.

**A-13 (L) — Desk panel content is user content outside the untrusted boundary. [coordinate with Desk refactor]**
Observed: panels are rendered as escaped `<panel>` blocks (`capabilities/desk-awareness.ts:35-48`), relying on a shared rule (`profile/shared-rules.ts:12`) rather than `wrapUntrusted`, while user-origin tool results get `<untrusted-content>` (`untrusted-content.ts:38-50`).
Target: one boundary for user-authored text, whatever channel brings it.

---

### What is sound (so it is not re-litigated)
- `TOOL_MANIFEST` as the single agent-action contract, with derived meta maps and gates.
- External operations: atomic DB claim, dispatch marker, never retry after possible send, heal to `unknown`, receipts that do not overclaim (`execution.ts:1-35`).
- Untrusted-content boundary: one wrapper, fail-closed `resultOriginOf` (`untrusted-content.ts:33-35`), recorded-result adoption.
- Client actions: cannot carry write risk; results never an authz input.
- AG-UI run input refuses `state`, `resume`, `context` and unknown `forwardedProps` keys (`ag-ui/run-input.ts:1-34`).
- Rate limiting: one primitive.
