# Enforcement inventory — the project's architectural claims (POE Slice 7, D-12)

Every claim the repository makes about its own architecture (CLAUDE.md, AGENTS.md, the
self-expressive principle, the pattern library, the POE rulings), classified by what actually holds
it. Measured on the branch on 2026-11-30; "Slice 7" marks enforcement added or corrected in this slice.

| Class | Meaning |
|---|---|
| 1 automated gate | a check in `bun run validate` / `validate:build` fails when the claim breaks |
| 2 executable test | a test pins the behaviour, but not the claim in general |
| 3 partial evidence | part of the claim is checked; the rest is not |
| 4 advisory | reported for review, never a failure |
| 5 judgment | a documented practice a reviewer applies; no machine can decide it |
| 6 unenforced or contradicted | nothing checks it, or the tree contradicts it today |

## Repository rules (CLAUDE.md, AGENTS.md)

| Claim | Class | Held by | Notes |
|---|---|---|---|
| Domains are framework-free | 1 | `src/lib/architecture.gate.test.ts` (invariant 1, ratchet both ways) | — |
| Dates serialized in adapters | 1 | architecture gate (invariant 2) | — |
| `redirect`/`error`/`fail` only in adapters | 1 | architecture gate (invariant 4) | — |
| Domains call down, not across; barrels only | 1 | architecture gate (invariant 3, `KNOWN_DEEP_CROSS_DOMAIN_IMPORTS` ratchet) | — |
| Never import `#lib/server/` from a `.svelte` or universal `+page.ts` | 1 | SvelteKit's server-only module check at build time (path-based, `validate:build`) | not re-tested here |
| Generated surfaces are never hand-edited | 1 | drift checks: `patterns:check`, `skills:check`, `mcp:bundle:check`, `mcp:apps:check`, `mcp:excerpts:check`, `patterns:remediation --check`, `patterns:evidence --check` | detects an edit, does not prevent one |
| Naming: retired terms, shouted acronyms, i18n namespaces, one declaration per name, no bucket file names | 1 | `src/lib/naming.gate.test.ts`; retired terms now READ from `docs/naming.md` (Slice 7) | the doc used to claim the gate enforced its column while the gate kept its own list (contradicted, corrected) |
| One name, one concept (in general) | 5 | `docs/naming.md` before inventing a name | Slice 7 found and split one collision: "workflow" for both a page and a record kind |
| Component-first: no raw `<button>`, `<input>`, `<select>`, `<textarea>` | 6 | nothing | 178 raw `<button>` occurrences in `.svelte` files; some are the documented exceptions, none is audited per instance |
| Never hardcode a color | 3 | `theme-bridge.gate.test.ts` (viz layer only), `quality:opacity` (token opacity) | 19 hex literals in `.svelte` outside `app.css` (3D scene colors, sample-image data in a gallery demo) |
| Never name a prop `state` | 6 | nothing | holds today (no violation found by search) |
| Every docs directory has a README hub | 6 | nothing | holds today (every `docs/` directory has one) |
| No backward compatibility, no shims | 5 | review | — |
| Branch names `<agent>/<env>/<feature>` | 6 | nothing | holds for this branch |
| A new i18n key needs a dev-server restart | 5 | operational note | — |
| Instruction files route to paths that exist, carry no hidden characters | 1 | `src/lib/agent-instructions.gate.test.ts` | covers the new `pattern-authoring` skill |
| CSRF transport for mutating `/api/` calls | 1 | `api.gate.test.ts` | — |
| Every server entry point declares its protection | 1 | `authz-coverage.gate.test.ts` | — |
| Untrusted content is wrapped; external tools are approval-gated | 1 | `untrusted-content.gate.test.ts` (egress backstop fixed in Slice 6, P0 until on `main`) | — |
| Perf ceilings | 1 | `snapshot.gate.test.ts` (`validate:build`) | not raised in Slice 7 |

## The five self-expressive facets

The facet-to-gate map lives in [self-expressive-project.md § Five facets](../../../foundation/self-expressive-project.md#five-facets); classified here:

| Facet | Class | Why |
|---|---|---|
| Self-expressive code | 3 | the naming gate holds retired terms, acronyms, namespaces, duplicate declarations and bucket names; whether a new name is good stays judgment |
| System-reflective architecture | 1 | the architecture gate's four invariants, as a ratchet |
| Self-expressive data model | 3 | schema-filter and enum-drift gates; whether a rule that could be a `CHECK` is one is judgment (Slice 8 inventories persistence vocabularies) |
| Comment-free by default | 5 | held by review against the doctrine's Comment discipline; no gate can tell an indispensable comment from narration (assessment in the doctrine) |
| One source of truth | 3 | gated where a gate exists (doc filter, docs sections, retention schedule, the pattern registry and its projections); elsewhere a practice |

## Pattern library and POE rulings

| Claim | Class | Held by |
|---|---|---|
| One canonical registry, one shape | 1 | `schema.ts` `parseRegistry` (structural, referential, graph), `patterns:validate` |
| One typed relationship model; meanings in one place | 1 | `RELATIONSHIP_SEMANTICS`; schema graph checks (targets, kinds, one relationship per pair, acyclic adoption, override conflicts) |
| One graph walker | 1 | `pattern-graph.gate.test.ts`; Slice 7 adds a non-empty scan sentinel and fails a listed file that no longer reads relationships (it caught `attach.ts` and the overlap report walking `specializes` themselves) |
| Authored, inherited and effective relationships are told apart | 1 | `explorer-perspectives.test.ts` fixtures (inherited foundations and constituents, overrides, shared nested parts) and the consistency gate's "every effective edge appears in a perspective" (Slice 7) |
| One evidence derivation; readers never reconstruct it | 1 | Slice 7: `deriveMaturity` returns the evidence decisions, the projection serializes them (format 3), every surface reads them; the consistency gate checks the wording of every decision |
| A showcase demonstrates, never verifies | 1 | derivation fixtures; consistency gate (no showcase `verifies` anything); Slice 7 closes a hole: a showcase no longer counts through a check that itself counts for nothing (8 did) |
| The projection belongs to this registry | 1 | `attach.ts`: digest, records, maturity, and (Slice 7) per-record correspondence of invariant ids incl. inherited, evidence ids and kinds, recognized states, summary counts; 7 negative fixtures |
| Maturity is derived, never authored | 1 | the schema refuses `verification` in `registry.json`; `patterns:evidence --check` |
| Shared projections for humans and agents | 1 | `surface-consistency.gate.test.ts` (registry, catalog, explorer, pages, skills, `get_pattern`, Vely, showcase links; Slice 7: workflow associations and evidence decisions) |
| No independently maintained relationship map | 1 | workflow page references are declared once (`pattern-references.ts`) and derived both ways; `workflowReferenceProblems` and its negative controls (Slice 7) |
| Exemption lists do not grow silently | 1 | naming gate (stale exemptions fail, the count is stated in the authority); graph gate (listed readers must still read); architecture ratchets (both ways) |
| `tools/list` ≤ 2,695 ≈tokens | 1 | Slice 7: `tools-list-budget.gate.test.ts` (it was a number in each slice report, never a check) |
| Bench results are fresh | 3 | results carry the registry digest; nothing fails on a stale one |
| Overlap and near-duplicates | 4 | `bun run patterns:overlap` (Slice 7), never a gate |
| Edge type, kind, merge and split choices | 5 | review checkpoint; the authoring section names the decision per operation |
| MCP Apps View renders in real hosts | 6 | unverified beyond the MCP Inspector; procedure in [mcp-apps-host-acceptance.md](./mcp-apps-host-acceptance.md) |
| Explorer route on production | 6 | not deployed; release checklist row 21 |

## Gates mapped to the invariants they verify

A gate reaches a record's maturity only where the record declares it as evidence covering an
invariant. Measured from the registry (Slice 7); "—" means the gate is declared as evidence but
covers no invariant (claims only, or unscoped), or is not declared at all.

| Gate | Declared on | Invariants it covers |
|---|---|---|
| `untrusted-content.gate.test.ts` | `untrusted-content-boundary` (4 checks) | `origin-reach-declared`, `user-results-escaped`, `egress-needs-approval`, `no-image-unlisted-link` |
| `surface-consistency.gate.test.ts` | `pattern-index` | `surfaces-agree` |
| `agent-instructions.gate.test.ts` | `agent-experience`; `resource-anchor-integrity` | `instruction-files-clean`; — |
| `handle-chain.gate.test.ts` | `multi-client-core`, `middleware-hook-chain`, `latency-tracing` | — (claims) |
| `api.gate.test.ts` | `multi-client-core`, `rest-api-conventions` | — (claims) |
| `naming.gate.test.ts`, `architecture.gate.test.ts` | `testing-infrastructure` | — (claims) |
| `pattern-graph.gate.test.ts`, `authz-coverage.gate.test.ts`, `tools-list-budget.gate.test.ts` | not declared | — |

So the architecture gate, which enforces `multi-client-core#domains-framework-free` in fact, verifies
no invariant in the projection: the record cites it as a claim, not as coverage. Declaring that
coverage is an authoring decision for the record's owner (the Authoring section's "Change
evidence" row), deliberately not made here, because coverage added to restore a grade is the
inflation Slice 5 ruled out.
