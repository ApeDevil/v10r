# Final cross-platform correspondence matrix (Stage 8E)

The Slice 0 [alignment matrix](./alignment-matrix.md) proposed one authority per concept; this is
what the release candidate actually holds. It introduces no new ontology authority: every row names
the existing authority, the existing gates or inventories that hold its projections to it, and
what Stage 8E ran. "Accepted difference" means two things that look alike on purpose stay apart;
"contradiction" means two surfaces disagree about one concept.

**Result: no genuine contradiction found.** Six accepted differences are listed with their reason.

| Area | Authority | Projections held to it | Verified in 8E | Accepted differences |
|---|---|---|---|---|
| Registry and typed relationships | `pattern-library/registry.json` (kinds, `builds_on`, `composes`, `specializes`, `references`) | pages, skills, stdio bundle, excerpts, explorer, MCP cards, Vely — all through `pattern-graph.ts` | `pattern-graph.gate.test.ts`, `patterns:validate`, `patterns:check`, `skills:check`, `mcp:bundle:check`, `mcp:excerpts:check`, `surface-consistency.gate.test.ts` (in `validate`) | — |
| Evidence and maturity | the registry's evidence declarations + the generated verification ledger | `verification-projection.json` (bound to the registry digest), pages, cards, explorer | `patterns:evidence --check` after recording; `release-candidate.sh`: projection digest = registry digest (`92539222b57eeedf` at the 8E pin) | the 251 remediation findings stay open (separate workstream); live-lane results are deployment results (D-18), never branch proof |
| Discovery and composition | `recommend_emulation_plan` over the shared query layer | hosted MCP, stdio, Vely's `search_pattern_library` | composition benchmark: dev + holdout 20/20, precision and recall 100; fresh set 92.3 / 54.5 (stored 61.5 / 36.4); `parity.test.ts` | historical bench files keep the digest they were measured on (D-16); they are records, not re-graded |
| Explorer and docs | the same projection | `/docs/pattern-library`, `/docs/pattern-library/explorer`, `/showcases/mcp`, workflow pages (declared references, D-25) | browser lane 21/21 (explorer 7); `links.gate.test.ts`, `docs-mapping.gate.test.ts` | a workflow page is not a record (D-25) |
| Skills and MCP | registry + `mcp/tools.ts` | skills, hosted endpoint, stdio bundle, MCP Apps views | `tools/list` 2,653 ≈tokens (limit 2,695, unchanged); conformance on both revisions matches the baselines; Python MCP interop 19/19; Claude Code compat kit, call mode, 10/10 cases on both transports | B1 `title` / `readOnlyHint` stay off until ApeDevil's local run, although the cloud kit passes them |
| Persistence | Drizzle schema + `supplements.sql`, changed only by the declared migrations | the production schema after the manifest | rehearsal from `origin/main`: variant A equal to the target; variant B differs exactly by the declared drift; negative fixtures stop where stated | variant B keeps three enum labels and one CHECK on purpose until M6 |
| Server lifecycle | domain doors (`ai/proposals/lifecycle.ts`, `jobs.job_claim`, `retireDocuments`) | routes, AI tools, jobs | `architecture.gate.test.ts`, lifecycle and job tests (in `validate`) | — |
| AI consent, approval, execution | D-56 distinct concepts; one audience rule (`audienceAdmits`) | MCP peers, A2A peers, Desk proposals | A2A interop 24/24 incl. budget, depth and operator authorization; `action-contract`, `authz-coverage`, `untrusted-content` gates | A-10: two replay mechanisms, layered on purpose; Desk scope sources wait for D-14 |
| Retrieval identities and citations | D-51 identity model; `retrieval-shared` | ingest, M8 backfill, citations, corpus map | M8 verify 0 on the rehearsal; retrieval tests (in `validate`) | `RetrievalCorpusId` vs `GroundingSourceId` are different concepts (R-9) |
| Neo4j provenance | `graph/schema.ts` (D-53), per-document contributions (D-36) | the graph, the reconciliation inventory | `test:neo4j` 21/21 on Neo4j 5.26 embedded; row 42 verdict checked on the same engine | the three Enterprise-only constraints stay unverified (Community engine) |
| Frontend | tokens in `app.css`, primitives in `#lib/components/`, nav in `#lib/nav/`, state kinds (D-67) | every route outside the Desk | component-first, colour-token, naming gates; `on-warning-contrast.test.ts`; browser lane; light and dark screenshots of the warning surfaces | the Desk keeps 56 controls and 4 colour literals (D-14), listed, not resolved |
| Naming and enforcement | `docs/naming.md` | code, schema, docs | `naming.gate.test.ts`, `privilege-fence.gate.test.ts`, `migrations-manifest.gate.test.ts` | — |

One defect the 8E checks found on a surface and fixed: the session showcase's filled warning
button rendered with the default variant's colours because a scoped Button rule outranked the
`bg-warning` utility (now set one step more specific). It was a showcase rendering defect, not a
second authority for the token.
