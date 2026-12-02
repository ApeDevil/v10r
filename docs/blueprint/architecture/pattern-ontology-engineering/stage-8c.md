# Stage 8C — Identity, lifecycle and authority reconciliation

Stage 8C, authorized 2026-11-30 ("POE — Stage 8B Approval and Stage 8C Authorization"), on top of
the accepted Stage 8B (`2a95429`). **Governing objective:** identity stays coherent across
representations; historical facts are not fabricated; one authoritative domain owns each lifecycle
decision; derived knowledge declares its source, applicability and freshness; external data never
establishes its own authority. Direct corrections, no compatibility layers.

**What this stage did not do.** Nothing touched a live database, Neo4j, a deployment, production
logs or secrets, or `main`. Migrations M8 and M9 are written and rehearsed, not applied. M6 is still
not run. No unwired external surface was activated. No paid evaluation ran. Stage 8D has not started.

## 1. Outcome

| Requirement | Result | Where |
|---|---|---|
| Attribution integrity | `known → erased` only, and only when the reference is cleared; `erased` terminal; `system` ≠ `unknown`; actors never reassigned (re-granting inserts a new row). Positive and negative DB tests | `ab8c935`, D-49 |
| Append-only boundary | Ordinary UPDATEs refused by trigger; explicitly **not** immutability against the database owner | `supplements.sql`, D-50 |
| Production preflight | Separate, read-only, schema-aware (M1–M9 markers; pre-M1 graph state reported unknown); aggregates and identifiers-free counts only; runs only on approval | `production-preflight.sh`, `schema-version.preflight.sql`, `neo4j-reconcile.ts` |
| M6 | Not run. Production now needs four conditions: zero rows, storage headroom, reviewed rewrite and lock implications, a verified recovery strategy | release checklist row 36 |
| Maintenance window | Release candidate first; preflight, migrations, promotion, reconciliation and closure separate; draining, old instances and URLs, failed and partially validated migrations, failed promotion, restore point plus previous deployment (never a Vercel rollback alone) | release checklist, procedure; D-60 |
| R-5 identities | Resource key, source location, locale, source revision, indexed document, derivation, chunk, graph and citation target vs supporting fragment kept distinct; `resource_key` and `locale` stored for the docs corpus; one key function and one docs-route rule for manifests, quick search, ingest, citations | `3e7b17a`, M8, D-51 |
| R-3 | Pattern pages stay out of the docs corpus in both representations (generated section excluded at ingest, refused at read); the release ingest **retires** the embedded pages; final verification added | `3e7b17a`, rows 2, 3, 13–15, 24, 30, step 8 |
| Derivation (R-2, R-8, R-12, P-22) | Key = intended inputs only; outcome `complete`/`degraded`/unknown recorded apart; a failed graph is `failed`, never `written`, and retries from stored chunks without embedding; the corpus map is keyed by its contributing documents; no duplicate embedding | `3e7b17a`, `000c82b`, D-52 |
| 8A graph guarantees | Allow-lists, provenance, fencing, generation-aware cleanup, fail-closed inventory and categories kept. **Lease expiry is not proof:** a 5-minute settle margin past the lease on every "no writer left" decision; read exclusion immediate, verified deletion waits; erasure refuses while an object stored after its sweep remains (targeted concurrency tests) | `dd12638`, D-57 |
| Neo4j vocabulary (R-4, R-6, R-9) | One schema authority with a gate; catalog projection (write-only) retired; `HAS_CHILD`, `NEXT_CHUNK`, `PART_OF` and unused indexes removed from code; remnants only by authorized operation. No live graph change | `3e7b17a`, D-53, row 41 |
| Citations (R-11) | Cited resource (`resourceKey`), supporting fragment (`itemId`), path; prefetched passages that entered the prompt carry their page; `unsurfaced` + `known` for a recalled path; `CitationMatch` is `path` · `unsurfaced` only | `3e7b17a`, D-54 |
| Proposal lifecycle (S-1, A-7, P-17) | One door (`ai/proposals/lifecycle.ts`), database clock for expiry and every transition, outcomes apart from states, seven coherence CHECKs, adapters translate (`http/proposal-answer.ts`); negative and concurrent tests | `55aacd8`, `66407d8`, `ce8f369`, D-55 |
| Consent and authority (A-2–A-12) | `consentScopes`; typed `ActorRole`; MCP approval layer removed; executor names the actor, adapters hold none; one audience rule both protocols (A2A default `admin`); one risk vocabulary, never lowered by a peer; surface from the entry point; peer answers are reports | `55aacd8`, `66407d8`, `fd84841`, `159796f`, `490f192`, D-56 |
| Server foundations | Errors (S-2, S-3), cache authority (S-6), job claim, DB-clock leases, jitter rationale (S-7), `NotificationType` (S-8), barrel imports (S-10), one request id (S-11); logging gate untouched | `34f8572`, D-58 |
| Persistence | M8 and M9 after M7, rehearsed with M1–M7 from `origin/main`; migrated equals target; negative rehearsals stop | [migration-manifest.md](./migration-manifest.md) |

## 2. Every finding's disposition

8C closes what Stage 8A and 8B scheduled for it. Findings closed in 8A or 8B keep their earlier
disposition ([stage-8a.md](./stage-8a.md) §12, [stage-8b.md](./stage-8b.md)).

### Persistence

| ID | Disposition in 8C |
|---|---|
| P-17 | **Fixed** for proposals and external operations (seven CHECKs, M9). `notifications.is_read`/`read_at`: recorded, not changed — one writer sets both, and a CHECK buys no refusal a user could cause. `user.banned`/`banned_at`: vendor table (Better Auth), left as is |
| P-22 | **Fixed** with R-2, R-8, R-12 (derivation outcome, corpus map key) |
| other P-* | As in Stage 8B (P-15 rehearsed, not authorized; P-27 deferred, D-46) |

### Server and AI

| ID | Disposition |
|---|---|
| S-1 | **Fixed.** One lifecycle door; routes translate answers |
| S-2 | **Fixed.** `AiRequestRefusal` beside `AiErrorKind`, both declared; the header carries one or the other |
| S-3 | **Partly fixed, rest accepted.** `classifyGraphError` follows the domain pattern. The ~20 bare-`Error` classes are local refusals caught inside their own domain; converting them adds no behaviour. Rule kept: an error that crosses a domain boundary extends `ServerError` |
| S-4, S-5 | Fixed (8A) |
| S-6 | **Fixed by declaration.** The local cache tier's staleness is stated where the announcement and palette caches read it; the cache authority stays the tiered cache |
| S-7 | **Fixed.** `jobs.job_claim` (at most one run), leases and expiry on `now()`; jitter rationale reconciled |
| S-8 | **Fixed.** `NotificationType` from the database enum mirror |
| S-9 | Coordinated with the Desk refactor (D-14); unchanged |
| S-10 | **Fixed.** The remaining deep imports go through barrels; one stale allowance removed; `retrieval-shared` gained a barrel |
| S-11 | **Fixed.** One `requestId` minted in the pipeline, carried by error reports and AI turns |
| A-1 | Fixed (8A) |
| A-2 | **Fixed.** `consentScopes` / `consent_scopes`; disclosure `approvalSpan` |
| A-3 | **Fixed.** `call-approval.ts`, `approved-execution.ts`, `peer-tool-set.ts` removed; `approved-call.ts` keeps only call terms and settlement |
| A-4 | **Fixed.** One audience rule for MCP and A2A; A2A peers default to `admin` (row 43) |
| A-5 | **Fixed.** One risk per step (`stepRisk`), never lowered |
| A-6 | Coordinated with the Desk refactor (D-14) |
| A-7 | **Fixed.** The approval window is minted by the database |
| A-8 | **Fixed.** The surface comes from the route that received the request |
| A-9 | **Fixed.** `ActorRole`, derived once by `actorRole(locals)` |
| A-10 | **Accepted, documented.** The ticket admits; the recorded result decides (`tool-result-ticket.ts`) |
| A-11 | **Fixed.** `claim` = taking work; a peer's word is a `report` (`RemoteReviewReport`) |
| A-12 | **Fixed.** Every peer tool description says every call waits for approval; the request names the actor, not a conversation |
| A-13 | Coordinated with the Desk refactor (D-14) |
| A2A card pin | **Deferred**, unwired: no operator review surface exists for A2A cards, and activating one only to demonstrate it is out of scope |

### Retrieval

| ID | Disposition |
|---|---|
| R-1 | Fixed on the branch (8A, hardened in 8C by the settle margin); release blocker until the authorized inventory and sweep |
| R-2, R-8, R-12 | **Fixed** (§1 Derivation) |
| R-3 | Fixed on the branch; release blocker until the ingest retires the embedded pages and step 8 verifies |
| R-4, R-6 | **Fixed in code** (D-53); production remnants: row 41 |
| R-5 | **Fixed** (D-51, M8) |
| R-7 | Fixed (8A) |
| R-9 | **Fixed:** corpus identity in `retrieval-shared`, one docs-route rule, graph labels from the schema authority, one locale-prefix rule (`stripLocalePrefix`), `CHUNK_LEVELS` mirrored and drift-tested, embedding width held by a test. **Kept distinct on purpose:** `RetrievalCorpusId` (the stores a showcase describes) and `GroundingSourceId` (what an assistant turn grounds on) are different concepts (`docs/naming.md`) |
| R-10 | Fixed (8B) |
| R-11 | **Fixed** (D-54) |

### Frontend

F-1, F-2, F-4, F-5: coordinated with the Desk refactor. F-3, F-6, F-7, F-8: Stage 8D, not started.

## 3. Migrations

| # | What | Old application on it |
|---|---|---|
| M8 | `document_derivation_outcome`; `resource_key`, `locale`, `derivation_outcome`; `corpus_map.derivation_key`; deterministic docs backfill; two CHECKs | Old docs ingest refused |
| M9 | Seven coherence CHECKs; `granted_scopes` → `consent_scopes`; `jobs.job_claim` | Proposal creation refused |

Neither writes a fact the past did not record. Details, locks, recovery and the rehearsal record:
[migration-manifest.md](./migration-manifest.md).

## 4. Validation

Run in the cloud session on the final tree unless marked otherwise. **Executed** means run here;
**inherited** means an earlier run on unchanged inputs; **unavailable** means the environment
cannot run it; **not run** means deliberately not run.

| Check | Status | Result |
|---|---|---|
| `bun run validate` | Executed | Typecheck, Biome, 6,110 of 6,110 tests, MCP tests, evidence ledger and projection, registry, skills, bundles, excerpts, i18n, content, quality checks |
| `bun run validate:build` | Executed | Production build; perf ratchets within all five ceilings |
| Constraint tests (PGlite) | Executed (in validate) | Persistence constraints incl. P-17 rows, lifecycle concurrency, job claim, erasure fence, retirement margin |
| Populated-PG rehearsal | Executed | M1–M9 from `origin/main`: migrated equals target; two 8C negative rehearsals stop at M8 and M9 |
| Real Neo4j | Executed (local Neo4j, Community) | `test:neo4j` 21/21; every schema statement applied twice (idempotent), no retired name created. The three property-existence constraints need Enterprise (Aura) and could not run locally — **unavailable** here |
| Retrieval lifecycle, proposal, authorization tests | Executed (in validate) | — |
| MCP conformance | Executed | Both revisions match their baseline |
| MCP retrieval bench | Executed | `tools/list` 2,653 tokens (ceiling 2,695) |
| Composition bench | Executed | All scenarios ok |
| MCP client interop (Python SDK peer) | Executed | 19/19 |
| A2A interop (Python SDK peer) | Executed | 24/24 |
| Browser lane | Executed | 15/15 |
| Claude Code compatibility | Not run | No 8C change touches the hosted MCP tool surface it reads; conformance and parity cover the protocol |
| Paid agent evaluation | Not run | Not authorized |
| Production preflight, ingest, sweep | Not run | Separately authorized operations |

## 5. Limits

- Production row counts, anomalies, the Neo4j transaction timeout (row 42) and whether production
  lists A2A peers (row 43) are **unknown** until the read-only preflight runs.
- The settle margin is a bound, not a proof: it holds only while the server's transaction timeout
  is at or below it.
- A historical proposal that violates a coherence CHECK leaves it NOT VALID until ApeDevil decides.
- Desk-coordinated findings (S-9, A-6, A-13, F-1, F-2, F-4, F-5) wait for the Desk refactor.
