---
title: "Architecture Engineering"
description: "A deterministic decision discipline for where code runs, how parts talk, where data lives and how it ships. Versioned decision records (problem, alternatives…"
category: "Architecture & Request Pipeline"
---

# Architecture Engineering

> Generated from `pattern-library/registry.json` — do not edit by hand; change the registry and run `bun run patterns:build`.

**Kind:** pattern — build it in the target project

**Category:** Architecture & Request Pipeline · **Tier:** deep · **Maturity (derived):** demonstrated (health: 4 unverified-showcase) · 0/9 invariants verified, 9 partial · **Risk:** low — read-only reasoning over a reviewed rule table; the main risk is a recommendation read as authoritative, mitigated by showing the rule, the alternatives, the unknowns and the evidence kind on every outcome

A deterministic decision discipline for where code runs, how parts talk, where data lives and how it ships. Versioned decision records (problem, alternatives, ordered rules, evidence with its kind, migrations) drive an engine that answers a workload profile with the chosen approach, the rule that chose it, why each alternative lost and which unknown factor could change it; no scoring formula and no LLM. A separate architecture model (components, zones, connections; layout stored apart) is parsed fail-closed, edited through pure operations, statically checked (security findings kept apart, fixed severity per code) and compared qualitatively. The Studio at /studio/architecture and the explore_architecture/check_architecture MCP tools run the same engine.

**When to use:** Use when architecture choices (browser vs server compute, JS vs Rust/Wasm, monolith vs service, SQL vs application processing) need to be explained, reviewable and reproducible rather than asserted, and when a team or an agent should get the same answer from the same inputs.

**Capabilities:** architecture decision records · architecture recommendation · architecture model · architecture static checks · architecture comparison · architecture evolution · workload profile

[Explore its composition, dependencies, evidence and adoption plan](/ontology/architecture-engineering)

## Avoid when

- The decision has one obvious answer in this codebase — a record and a rule add ceremony without information
- You need performance numbers — the engine and the comparison are qualitative; measure in a lab and cite it as evidence instead
- Decisions must be learned from data or tuned per tenant — this pattern is a fixed, reviewed rule table by design

## Alternatives

- **Plain Markdown ADRs (MADR / Nygard) without an engine** — prefer when decisions are few, made once, and nobody needs to re-evaluate them against changing inputs
- **A weighted scoring matrix** — prefer when stakeholders explicitly want a ranked trade-off and accept that the weights are opinion, stated as such
- **Diagram-only tools (C4 / Structurizr DSL)** — prefer when the need is communicating an architecture, not checking it or deriving it from a workload

## Docs

- [docs/blueprint/architecture-engineering/how-it-works.md](/docs/blueprint/architecture-engineering/how-it-works) — The discipline: domains, decision records and rule evaluation, the architecture model, checks, comparison, evidence ([GitHub](https://github.com/ApeDevil/v10r/blob/main/docs/blueprint/architecture-engineering/how-it-works.md) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/docs/blueprint/architecture-engineering/how-it-works.md))
- [docs/blueprint/architecture-engineering/plan.md](/docs/blueprint/architecture-engineering/plan) — Contracts, invariants, phases and progress record ([GitHub](https://github.com/ApeDevil/v10r/blob/main/docs/blueprint/architecture-engineering/plan.md) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/docs/blueprint/architecture-engineering/plan.md))
- [docs/blueprint/architecture-engineering/research.md](/docs/blueprint/architecture-engineering/research) — Internal inventory, names already spoken for, external research with sources ([GitHub](https://github.com/ApeDevil/v10r/blob/main/docs/blueprint/architecture-engineering/research.md) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/docs/blueprint/architecture-engineering/research.md))

## Code

- `pattern-library/architecture-engineering/decisions.json` — The decision catalogue: seven records across five domains ([GitHub](https://github.com/ApeDevil/v10r/blob/main/pattern-library/architecture-engineering/decisions.json) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/pattern-library/architecture-engineering/decisions.json))
- `pattern-library/architecture-engineering/decision-record.ts` — Decision record contract and its fail-closed parser; reference checks against the registry ([GitHub](https://github.com/ApeDevil/v10r/blob/main/pattern-library/architecture-engineering/decision-record.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/pattern-library/architecture-engineering/decision-record.ts))
- `pattern-library/architecture-engineering/explore.ts` — The engine: ordered rules, unknown-aware matching, contradictions, fallback to the simplest alternative ([GitHub](https://github.com/ApeDevil/v10r/blob/main/pattern-library/architecture-engineering/explore.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/pattern-library/architecture-engineering/explore.ts))
- `pattern-library/architecture-engineering/architecture-model.ts` — Architecture model and layout, strict bounded parser, canonical stringify ([GitHub](https://github.com/ApeDevil/v10r/blob/main/pattern-library/architecture-engineering/architecture-model.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/pattern-library/architecture-engineering/architecture-model.ts))
- `pattern-library/architecture-engineering/model-operations.ts` — Pure model operations returning a new model or a named refusal ([GitHub](https://github.com/ApeDevil/v10r/blob/main/pattern-library/architecture-engineering/model-operations.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/pattern-library/architecture-engineering/model-operations.ts))
- `pattern-library/architecture-engineering/checks.ts` — Static checks: security apart from runtime, communication, data and structure ([GitHub](https://github.com/ApeDevil/v10r/blob/main/pattern-library/architecture-engineering/checks.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/pattern-library/architecture-engineering/checks.ts))
- `pattern-library/architecture-engineering/compare.ts` — Baseline vs variant: structural diffs and qualitative assessment ([GitHub](https://github.com/ApeDevil/v10r/blob/main/pattern-library/architecture-engineering/compare.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/pattern-library/architecture-engineering/compare.ts))
- `pattern-library/architecture-queries.ts` — explore_architecture and check_architecture for both MCP transports ([GitHub](https://github.com/ApeDevil/v10r/blob/main/pattern-library/architecture-queries.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/pattern-library/architecture-queries.ts))
- `src/routes/[[locale=locale]]/(public)/studio/architecture/_state/architecture-studio.state.svelte.ts` — Studio state: undo/redo with coalescing, working copy, drafts, variants ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/routes/[[locale=locale]]/(public)/studio/architecture/_state/architecture-studio.state.svelte.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/routes/[[locale=locale]]/(public)/studio/architecture/_state/architecture-studio.state.svelte.ts))
- `src/routes/[[locale=locale]]/(public)/studio/architecture/_state/architecture-drafts.ts` — Local-first drafts; every read goes through the parser ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/routes/[[locale=locale]]/(public)/studio/architecture/_state/architecture-drafts.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/routes/[[locale=locale]]/(public)/studio/architecture/_state/architecture-drafts.ts))
- `pattern-library/architecture-engineering/dependency-analysis/pass-through-modules.ts` — Which re-export-only modules earn their place, and a removal that keeps every binding ([GitHub](https://github.com/ApeDevil/v10r/blob/main/pattern-library/architecture-engineering/dependency-analysis/pass-through-modules.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/pattern-library/architecture-engineering/dependency-analysis/pass-through-modules.ts))

## Evidence

_What each check covers and its current result (generated ledger; proven = every declared invariant is verified by applicable, current evidence; not mathematical proof and not a claim of universal correctness)._

- unit-test `pattern-library/architecture-engineering/explore.test.ts` (1 selected test group) — partially verifies (passed, current) · covers references-resolve (partly), evidence-kind-conditions (partly) · claims: decisions.json parses without errors and covers every engineering domain. The catalogue parser refuses a rule naming an unknown alternative, factor or value, and a rule that matches on 'unknown'. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/pattern-library/architecture-engineering/explore.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/pattern-library/architecture-engineering/explore.test.ts))
- unit-test `pattern-library/architecture-engineering/explore.test.ts` (3 selected test groups) — partially verifies (passed, current) · covers recommendation-names-rule (partly), unknowns-never-guessed (partly), deterministic-ordered-rules (partly) · claims: A secret sensitivity keeps compute on the server even with device data and heavy compute, and Rust/Wasm is chosen only for heavy device-side media work. Each of the ten workload examples yields its expected alternative for the listed decisions, and the realtime example reports websocket and sse as what missing infrastructure would choose. parseWorkloadProfile fills absent factors with unknown and refuses unknown keys and values. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/pattern-library/architecture-engineering/explore.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/pattern-library/architecture-engineering/explore.test.ts))
- unit-test `pattern-library/architecture-engineering/architecture-model.test.ts` (3 selected test groups) — partially verifies (passed, current) · covers models-untrusted-fail-closed (partly), layout-apart-from-model (partly) · claims: Model operations generate stable kind-based ids, put nodes in their kind's zone, choose a target-accepted protocol, cascade connection removal and refuse self/duplicate/unknown connections, disallowed placements and in-use zones without changing the model. A variant keeps node ids and records derived_from and its change reason. export -> import -> export is byte-equal and independent of node order. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/pattern-library/architecture-engineering/architecture-model.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/pattern-library/architecture-engineering/architecture-model.test.ts))
- unit-test `pattern-library/architecture-engineering/architecture-model.test.ts` (2 selected test groups) — partially verifies (passed, current) · covers evidence-kind-conditions (partly) · claims: Every evolution stage is a valid model derived from the previous one with a reason, and comparing stages reports added nodes, deployment units, infrastructure needs and introduced findings. Models built from different workload recommendations differ in component kinds. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/pattern-library/architecture-engineering/architecture-model.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/pattern-library/architecture-engineering/architecture-model.test.ts))
- unit-test `pattern-library/architecture-engineering/checks.test.ts` — partially verifies (passed, current) · covers security-findings-separate (partly), evidence-kind-conditions (partly) · claims: A clean three-tier model has no findings, and each finding code (secret on browser, unauthenticated boundary, unknown auth as unknown, direct browser-to-database, main-thread CPU warning, long-running request, incompatible protocol, unsupported runtime, unknown or absent failure handling, unjustified service, shared database, isolated node) is detected. Finding order is stable across runs, and every finding links only to registry patterns, with one model reaching every finding code. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/pattern-library/architecture-engineering/checks.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/pattern-library/architecture-engineering/checks.test.ts))
- unit-test `pattern-library/architecture-queries.test.ts` — partially verifies (passed, current) · covers recommendation-names-rule (partly), deterministic-ordered-rules (partly), models-untrusted-fail-closed (partly), security-findings-separate (partly) · claims: explore_architecture and check_architecture are in QUERY_TOOLS with a REGISTRY_QUERIES handler and only name/description/inputSchema keys, serving both MCP transports. An invalid profile is refused as invalid_args with a recovery, without echoing 'IGNORE' or '<script>' from the caller. include_model returns a model that check_architecture accepts, and an exported file and a bare model check to the same text. include_cost matches the decisions to the Cost-Efficient Design comparisons as the Studio does, prices them with the shared engine at the dated list, lists every amplification example with the contract that holds it or none, and keeps estimates, prices, declared limits and external caps apart. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/pattern-library/architecture-queries.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/pattern-library/architecture-queries.test.ts))
- unit-test `src/routes/[[locale=locale]]/(public)/studio/architecture/_state/architecture-studio.state.svelte.test.ts` — partially verifies (passed, current) · covers layout-apart-from-model (partly), models-untrusted-fail-closed (partly) · claims: Explore -> Design builds a model from the recommendation as one undoable step, editing a factor clears the example, and reset returns every factor to unknown. The studio adds and connects nodes, refuses a self-connection, undoes/redoes removals, coalesces rapid label typing into one undo step, and restores accepted changes after a reload through the working copy. A variant records its baseline and change reason and saves both drafts; the evolution example loads as four drafts. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/routes/[[locale=locale]]/(public)/studio/architecture/_state/architecture-studio.state.svelte.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/routes/[[locale=locale]]/(public)/studio/architecture/_state/architecture-studio.state.svelte.test.ts))
- unit-test `pattern-library/architecture-engineering/explore.test.ts` (2 selected test groups) — partially verifies (passed, current) · covers decisions-agree-on-constraints (partly), unknowns-never-guessed (partly) · claims: Over every complete profile, no decision puts secret or background work on the device, satisfiable offline work stays on it, long work sits in a request only when conflicting requirements force it (offline plus a secret or business rules), and only redis-cache, graph-db and distributed-services have no rule. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/pattern-library/architecture-engineering/explore.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/pattern-library/architecture-engineering/explore.test.ts))

## Proof

- [`/studio/architecture`](/studio/architecture) (app route, no showcase)
- [`/studio/architecture/explore`](/studio/architecture/explore) (app route, no showcase)
- [`/studio/architecture/design`](/studio/architecture/design) (app route, no showcase)
- [`/studio/architecture/engineer`](/studio/architecture/engineer) (app route, no showcase)

## Invariants

- `recommendation-names-rule` [partially verified] Every recommendation names the rule that chose it and the inputs it used; with no matching rule the simplest alternative is chosen and labelled a default
- `unknowns-never-guessed` [partially verified] An unknown factor is never guessed: a rule blocked only by unknowns is reported as missing information, a rule contradicted by a known value names the contradiction
- `deterministic-ordered-rules` [partially verified] Rules are ordered and deterministic — no weights, no scores, no LLM; the same profile and engine revision always give the same result
- `evidence-kind-conditions` [partially verified] Evidence carries its kind (measured, live measurement, reference implementation, documented reasoning, external study, estimate); a measured claim states its conditions, and no comparison reports a number it did not measure
- `references-resolve` [partially verified] Every pattern id and evidence reference in a decision resolves — patterns:validate fails otherwise
- `layout-apart-from-model` [partially verified] The model is independent of its presentation: positions live in a separate layout, and a move never changes the model
- `models-untrusted-fail-closed` [partially verified] Imported and stored models are untrusted: strict keys, bounded sizes, integrity checks, fail-closed; nothing in a model is executed or rendered as HTML
- `security-findings-separate` [partially verified] Security findings are a separate category with fixed severities, never merged into cosmetic diagram checks
- `decisions-agree-on-constraints` [partially verified] The decisions of one answer agree on the hard constraints: no decision puts secret work, or work that must outlive the browser, on the device, and two requirements that cannot both hold are answered with the reason to split the work

## Emulation notes

- Keep the engine and the catalogue framework-free and dependency-free so a CLI, an MCP server and the UI share one implementation
- Start with a handful of decisions that your team actually revisits; add a rule only with the reason it encodes
- Label evidence honestly: link to the lab that measured it, and mark a gap as an estimate until someone measures it
- Persist drafts locally first; the file format is the contract, so a server store can be added later without changing the model
- Test the rule tables together, not one by one: enumerate the complete profiles and assert that no decision contradicts another on a hard constraint. Here each table was right alone and together they placed secret work on the server and its Wasm module in the browser

## Relationships

**References (context only, never a step)**

- [Pattern MCP](/docs/pattern-library/pattern-mcp) — Its engine is served to agents as the explore_architecture and check_architecture tools of the pattern MCP server.

**Referenced by**

- [Scale-Appropriate Architecture](/docs/pattern-library/scale-appropriate-architecture)
- [Agent to agent](/docs/pattern-library/agent-to-agent)


---

_Machine-readable record: `architecture-engineering` in `pattern-library/registry.json`._
