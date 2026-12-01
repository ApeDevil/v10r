# Final disposition register (Stage 8E)

Every finding and decision of Pattern Ontology Engineering, Slices 0–8 and Stages 8A–8E, with
**exactly one** disposition. It consolidates, and does not replace, the records it cites:
[findings.md](./findings.md) (F01–F30), the Slice 8 inventories (P, R, A, S, F-),
[release-checklist.md](./release-checklist.md) (rows), [decision-register.md](./decision-register.md)
(D-), and the stage reports. Evidence grades are not changed here.

| Code | Disposition | Meaning |
|---|---|---|
| **RV** | resolved and verified | the change is in the candidate tree and a gate, test or rehearsal in that tree verifies it |
| **RP** | resolved, verification pending production | the change is in the tree; it takes effect, or is only observable, after a migration, the deploy or a production step of the [runbook](./release-runbook.md) |
| **AD** | accepted distinction | deliberately not changed, with the reason recorded (history kept, two concepts kept apart, a vendor shape) |
| **DF** | deferred to a named initiative | owned by the named initiative; not claimed resolved |
| **UB** | unresolved release blocker | blocks release **closure** (phase 10), not the deploy of its own fix |

Implementation completion is not release completion: every RP and UB below closes only on the
production evidence named in the runbook.

## Summary

Counted from the tables below.

| Group | RV | RP | AD | DF | UB | Total |
|---|---|---|---|---|---|---|
| Slice 0 findings (F01–F30) | 26 | 1 | 3 | 0 | 0 | 30 |
| Slice 8 persistence (P-1–P-30) | 5 | 12 | 8 | 5 | 0 | 30 |
| Slice 8 retrieval (R-1–R-12) | 3 | 7 | 0 | 0 | 2 | 12 |
| Slice 8 server (S-1–S-11) | 8 | 1 | 1 | 1 | 0 | 11 |
| Slice 8 AI (A-1–A-13, card pin) | 7 | 3 | 1 | 3 | 0 | 14 |
| Slice 8 frontend (F-1–F-16, controls, colours) | 14 | 0 | 0 | 4 | 0 | 18 |
| Release checklist rows 1–48 | 5 | 25 | 10 | 3 | 5 | 48 |
| Decisions D-01–D-79 | 70 | 4 | 2 | 2 | 1 | 79 |
| Stage 8E findings (E-1–E-6) | 4 | 2 | 0 | 0 | 0 | 6 |
| **All** | **142** | **55** | **25** | **18** | **8** | **248** |

## Slice 0 findings ([findings.md](./findings.md))

| ID | Finding | Disposition | Where |
|---|---|---|---|
| F01 | `depends_on` conflates five relationships | RV | Slice 3 typed relationships; `pattern-graph.gate.test.ts` |
| F02 | Light records carry no infrastructure needs | RV | Slice 1 needs on every record; import-scan gate |
| F03 | Tier decides plan eligibility | RV | Slice 4; benchmark |
| F04 | Plans over-adopt | RV | Slice 4 optional constituents; composition benchmark |
| F05 | Two infrastructure truths (registry vs AE node kinds) | RV | Slice 1 node-kind gate |
| F06 | `requires` mixes technologies and capabilities | RV | Slice 1 `needs` + bindings (D-06) |
| F07 | "proven" does not mean what it says | RV | Slice 5 derived maturity; 0 hand-set |
| F08 | Records that are not patterns | RV | Slice 2 kinds and retirements; preservation gate |
| F09 | Duplicated and overlapping records | RV | Slice 2 merges; Slice 7 advisory overlap report (D-27) |
| F10 | Capabilities are free text | AD | D-07: kept free text after the Slice 4 benchmark |
| F11 | Platform baseline implicit | RV | Slice 3 scoped assumptions (D-05) |
| F12 | Inverses missing; stdio has no graph tool | RV | Slices 4 and 6; parity test |
| F13 | Two dependency graphs | RV | Slice 6 one projection; `surface-consistency.gate.test.ts` |
| F14 | Explorer excludes the unconnected | RV | Slice 6 explorer |
| F15 | Three dependency walkers | RV | Slice 3 `pattern-graph.ts`; architecture test |
| F16 | Vely reinterprets the model | RV | Slice 4 shared query layer |
| F17 | Volatile facts in titles | RV | Slice 1 title gate (D-09) |
| F18 | Version not bound to content | RV | Slice 1 registry digest |
| F19 | Ids encode the category | RV | Slice 2 identifier review (D-10); manifest of 144 entries |
| F20 | Taxonomy mixes two axes | AD | D-11: category is navigation, never semantic type |
| F21 | AE duplicates fitness and evidence vocabulary | RV | Slices 4–6 one evidence-kind vocabulary, `PatternRef` |
| F22 | No back-links | RV | Slice 6 showcase back-links; Slice 7 workflow page references (D-24, D-25) |
| F23 | Three spellings of a pattern reference in persisted data | AD | Row 1: persisted rows keep what they recorded |
| F24 | Naming integrity | RV | Slice 7 naming gate, retired-term table (D-28) |
| F25 | Gates enforce less than documented | RV | Slice 7 (D-12); claims bound to gates |
| F26 | Tool counts drift | RV | Slice 7 prose counts bound or removed |
| F27 | Benchmark does not measure composition | RV | Slice 1 composition benchmark |
| F28 | Persistence vocabularies | RV | Slice 8 / Stage 8B (D-43) |
| F29 | Neo4j identities; RELATED_TO collapses types | RP | 8C D-53 in code; production remnants are row 41 |
| F30 | Desk-specific edges in AI patterns | RV | Slice 1 (D-14 edge dropped) |

## Slice 8 persistence (P)

| ID | Disposition | Where |
|---|---|---|
| P-1 erasure rewrites provenance | RP | 8B §3, M2 |
| P-2 desk detail 1:1 by convention | DF | Desk refactor (D-14) |
| P-3 desk details duplicate registry fields | DF | Desk refactor (D-14) |
| P-4 cross-owner references | RP | M3/M4 composite FKs (row 34) |
| P-5 child rows vs parent's parent | RP | M4 |
| P-6 denormalized owner columns | RP | M4 |
| P-7 proposal ownership implicit | RP | M4 (`agent_proposal.user_id`) |
| P-8 file comment contradicts its constraint | RV | 8B §5.2 |
| P-9 `kind` stores an outcome | RV | 8B §5.2 (naming.md example corrected) |
| P-10 outcome vocabulary fragmented | AD | D-43: no universal outcome enum |
| P-11 status as free text | RP | M5 CHECKs on closed sets; other columns no CHECK by D-43 |
| P-12 enumerations duplicated as free text | AD | D-43 |
| P-13 same word, different concepts | AD | D-43 / D-34 |
| P-14 owner column spelled six ways | AD | 8B §2: no column renamed for uniformity (D-43) |
| P-15 inert enum members | DF | M6, its own authorization (row 36) |
| P-16 documented members that do not exist | RV | 8B §5.2 |
| P-17 state coherence in app code | RP | 8C M9 CHECKs |
| P-18 `grant_request` conflations | RP | M2 |
| P-19 untyped references | RP | M4; unconstrained ids registered and gated |
| P-20 retention coverage not asserted | RV | `retention/coverage.gate.test.ts` |
| P-21 dead lifecycle column | RP | M5 drops it |
| P-22 derived projections without source or freshness | RP | 8C M8, derivation outcome and corpus map key |
| P-23 audit immutability by convention | RP | M7 triggers (D-44, D-50) |
| P-24 two `audit_log` tables | AD | showcase table registered as a type specimen |
| P-25 timezone inconsistency | AD | vendor table (Better Auth) |
| P-26 `revoked` timestamp, off-switch vocabulary | AD | D-43 |
| P-27 notification settings as columns | DF | D-46: a future notification-settings change, unscheduled |
| P-28 docs name a missing table | RV | 8B §5.2 |
| P-29 free-text closed sets | DF | the locale part is enforced transitively (M4); preferences deferred, low, to a future persistence change |
| P-30 explicit identity vs ownership | AD | the model to keep |

## Slice 8 retrieval (R)

| ID | Disposition | Where |
|---|---|---|
| R-1 Neo4j orphans (P0) | UB | fixed in code (8A, 8C settle margin, 8D M10); closes on the swept production graph (row 28) |
| R-2 graph derivation identity | RP | 8C derivation outcome (M8) |
| R-3 two pattern freshnesses | UB | fixed in code; closes when the ingest retires embedded pages and phase 9 verifies (row 30) |
| R-4 write-only graph vocabulary | RP | D-53 in code; production remnants row 41 |
| R-5 "same document" identity | RP | D-51, M8 |
| R-6 `NEXT_CHUNK` mis-ordered | RP | D-53 in code; production remnants row 41 |
| R-7 corpus scope in tier 3 | RV | 8A |
| R-8 corpus map identity | RP | 8C, M8 |
| R-9 independent vocabularies | RV | 8C; `RetrievalCorpusId` vs `GroundingSourceId` kept apart on purpose |
| R-10 naming / registry identity | RP | M5 `registry_digest` |
| R-11 citation model partly dead | RV | D-54 |
| R-12 derivation key under-declares | RP | 8C, M8 |

## Slice 8 server (S) and AI (A)

| ID | Disposition | Where |
|---|---|---|
| S-1 proposal lifecycle, two owners | RV | D-55 one door |
| S-2 AI error-kind vocabulary | RV | 8C |
| S-3 error class vocabulary split | AD | 8C: boundary errors extend `ServerError`; local refusals stay local |
| S-4 secret compare variants | RV | D-40 |
| S-5 credential detectors | RV | D-40 |
| S-6 cache authority bypassed | RV | 8C by declaration |
| S-7 durable-execution clocks | RP | D-58, `jobs.job_claim` (M9); row 44 |
| S-8 `NotificationType` ×3 | RV | 8C |
| S-9 desk domain re-export | DF | Desk refactor (D-14) |
| S-10 import past a barrel | RV | architecture gate |
| S-11 request id per domain | RV | 8C (row 45) |
| A-1 approvals by shape | RP | D-39; row 32 after the deploy |
| A-2 `grantedScopes` naming | RP | M9 rename |
| A-3 legacy MCP approval shim | RV | 8C removed |
| A-4 A2A vs MCP authority | RP | 8C one audience rule; production peer review (row 43) |
| A-5 external risk owners | RV | 8C `stepRisk` |
| A-6 second scope/recovery source | DF | Desk refactor (D-14) |
| A-7 approval expiry constants | RV | 8C |
| A-8 surface identity by message shape | RV | 8C |
| A-9 actor role ad hoc | RV | 8C `actorRole` |
| A-10 two replay mechanisms | AD | layered; documented |
| A-11 "claim" for two concepts | RV | 8C naming |
| A-12 external description and identity | RV | 8C |
| A-13 desk panels outside the untrusted boundary | DF | Desk refactor (D-14) |
| A2A card pin | DF | an A2A operator review surface (none exists; not enabled to test, per standing rule) |

## Slice 8 frontend (F-), controls, colours

| ID | Disposition | Where |
|---|---|---|
| F-1 `panel` outside the Desk | RV | 8D, gate |
| F-2 `workspace` names three things | RV | 8D outside the Desk; the Desk term stays (D-14) |
| F-3 nav registry vs local lists | RV | D-66 |
| F-4 three `focusedPanelId` authorities | DF | Desk refactor (D-14) |
| F-5 Desk layout persisted three times | DF | Desk refactor (D-14) |
| F-6 sidebar width persisted twice | RV | 8D |
| F-7 state-file conventions | RV | naming gate |
| F-8 "session" overloaded | RV | 8D outside the Desk |
| F-9 three drafts | RV | naming.md |
| F-10 two validation approaches | RV | D-69 |
| F-11 overlay models | RV | D-70, browser-verified |
| F-12 hand-rolled selection | RV | 8D outside the Desk |
| F-13 `VizDemoCard` duplicate | RV | 8D |
| F-14 logic in `components/desk/` | DF | Desk refactor (D-14) |
| F-15 `View` | RV | gate |
| F-16 page/section/component hierarchy | RV | gate |
| Native controls outside the Desk (164 → 0) | RV | `component-first.gate.test.ts` |
| Desk: 56 controls, 4 colour literals | DF | Desk refactor (D-14); identities and counts kept in the gates' exception lists, not resolved |

## Release checklist rows ([release-checklist.md](./release-checklist.md))

| Row | Subject | Disposition |
|---|---|---|
| 1 | `mcp.call_log.subject` history | AD |
| 2 | docs corpus pattern pages | RP (with row 30) |
| 3 | corpus map | RP |
| 4 | retrieval doc ids in stored answers | AD |
| 5 | Neo4j catalog projection | DF (row 41's own authorization) |
| 6 | GraphRAG entities, tier 3 | AD (not applicable until docs extraction exists) |
| 7 | generated surfaces | RV |
| 8 | hosted MCP clients holding ids | AD (D-10, no aliases) |
| 9 | MCP App explorer state | AD |
| 10 | CDN cache of old pattern URLs | RP |
| 11 | Redis / KV caches | AD (none holds tool answers) |
| 12 | dev evidence and infrastructure configuration | RV |
| 13 | identity `asset-production-engine` | RP |
| 14 | split `passkeys` / `step-up-verification` | RP |
| 15 | derived maturity | RP |
| 16 | projection freshness | RV (validated on the pinned tree) |
| 17 | live-lane results | AD |
| 18 | browser and workflow lanes | AD |
| 19 | projection binding | RV |
| 20 | untrusted-content backstop (P0) | UB (closes when on `main`) |
| 21 | Pattern Explorer and new pages | RP |
| 22 | critical security defects | RV (none confirmed: 0 in the remediation register's confirmed class) |
| 23 | projection format 3 | RP |
| 24 | showcase demonstrations | RP |
| 25 | workflow page references | RP |
| 26 | provider-error logging (P0) | UB |
| 27 | MCP Apps host acceptance | RP |
| 28 | retrieval graph orphans (P0) | UB |
| 29 | Slice 8 inventory | AD |
| 30 | pattern pages in the docs corpus | UB |
| 31 | `graph_mirror` (M1) | RP |
| 32 | approval requests by issue | RP |
| 33 | actor attribution (M2) | RP |
| 34 | composite ownership (M3, M4) | RP (UB if the preflight reports an owner anomaly) |
| 35 | vocabulary and identity (M5) | RP |
| 36 | enum member removal (M6) | DF (its own authorization; variant B keeps the declared drift) |
| 37 | append-only provenance (M7) | RP |
| 38 | retrieval identity (M8) | RP |
| 39 | lifecycle coherence (M9) | RP |
| 40 | stored disclosures | AD |
| 41 | retired Neo4j names | DF (read-only count, then its own authorization) |
| 42 | Neo4j transaction timeout | UB (unknown; Neo4j's own default `0s` fails) |
| 43 | A2A delegation audience | RP |
| 44 | job claim | RP |
| 45 | one request id | RP |
| 46 | write-fence prerequisites (8E) | RP |
| 47 | previous deployment login retired at promotion (8E) | RP |
| 48 | variant B schema drift (8E) | RP |

Row 45 is RP, not RV: the id is minted in the tree, but only a production error report shows it carried.

## Decisions ([decision-register.md](./decision-register.md))

Applied decisions are RV when the tree carries them and a gate or test holds them. The exceptions:

| ID | Disposition | Why |
|---|---|---|
| D-07 | AD | capabilities stay free text by decision |
| D-11 | AD | taxonomy stays navigation by decision |
| D-14 | DF | Desk refactor |
| D-46 | DF | P-27 deferred |
| D-36 | RP | legacy graph facts: purge or rebuild only on production decision |
| D-57 | RP | the settle margin bounds late writes only with row 42 holding |
| D-60 | RP | recovery strategy exercised only in a real release |
| D-71 | RP | the fence as corrected in 8E (D-74); rehearsed, not run |
| D-63 | UB | row 42 itself |

Every other decision, D-01 to D-79, is **RV**.

## Stage 8E findings

| ID | Finding | Disposition | Where |
|---|---|---|---|
| E-1 | The documented rehearsal glob `0*.sql` excluded M10 | RV | `migrations.manifest`, `sequence.sh`, manifest gate |
| E-2 | An owner without `pg_read_all_stats` sees other roles' sessions without type or start time: the fence open counted nothing and passed | RV | `write-fence.open.sql` refuses; rehearsal check 0 |
| E-3 | `pg_terminate_backend` of a superuser session by a non-superuser raises an error, and `count()` of the old query counted attempts | RV | open refuses up front; counts `FILTER (WHERE terminated)` |
| E-4 | The fence does not stop the previous deployment after it closes | RP | previous-login retirement (D-75), rehearsed |
| E-5 | The write probe failed by privilege for a role without CREATE on `public` and printed nothing | RV | `write-fence.verify.sql` reads a privilege refusal as `write_refused = false` |
| E-6 | Neo4j 5's default transaction timeout is `0s` (none) | RP | row 42 check fails it; production value unknown |

## Non-blocking workstreams (kept separate)

- **Evidence remediation: 251 findings** ([remediation-register.md](./remediation-register.md),
  generated). By class: 0 confirmed implementation defect, 16 vacuous or ineffective test, 8
  contradictory invariant, 19 incorrect evidence attribution, 70 partial verification, 125 missing
  verification, 13 unavailable execution environment. **None is resolved by Stage 8E**; their
  history and classification stay as generated. "Missing verification is not a defect." Owner:
  the evidence remediation workstream, prioritized by consequence (D-29).
- **B1 tool `title` / `readOnlyHint`**: off until ApeDevil's local Claude Code run (MCP evolution).
- **Slice 4.1 semantic discovery lane**: proposed for production, not wired; the Slice 4.1
  evaluation and the historical benches are preserved as recorded.
- **Graph rebuild tool**: not built; the first production inventory's `rebuildCandidates` decides.
- **Desk refactor (D-14)**: every Desk item above.
