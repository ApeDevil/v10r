# v10r Pattern MCP

A read-only MCP (Model Context Protocol) server that exposes v10r's pattern library to coding agents. It is what makes "emulate, don't clone" (see the root [README](../../../README.md#what-v10r-is)) executable rather than aspirational: an agent building a new project queries curated pattern cards — docs, code, tests, showcase proof, invariants — instead of grepping this repo and guessing which hits are load-bearing.

This doc explains *why* it's shaped the way it is. For running it, testing it, or adding a pattern, see [mcp/README.md](../../../mcp/README.md) — that's the operational reference. The code lives in [mcp/](../../../mcp/).

**See it live:** [/showcases/mcp](/showcases/mcp) — registry stats, the pattern dependency graph, the container architecture, and the JSON-RPC handshake, all computed from the real registry.

---

## Why this exists

Grep finds code. It doesn't find the tests that pin a pattern's behavior, the invariants that must survive being ported to a new project, or proof that the pattern actually works end to end. An agent pointed at a raw repo has to reconstruct all of that by reading broadly and inferring — slow, and easy to get wrong in ways that only surface later (a copied auth guard missing the invariant that made it safe, a copied job missing the retry semantics that made it correct).

The Pattern MCP closes that gap. Each entry in [`pattern-library/registry.json`](../../../pattern-library/registry.json) is a curated card: what the pattern is, when to reach for it, which docs to read, which files to model code on, which tests mirror its behavior, which showcase route proves it live, and — the part grep can never give you — the invariants that must hold when you emulate it. The server is a thin, deterministic query layer over that registry; the registry is the actual product.

## Design

### Registry-as-product

The server is intentionally boring: JSON-RPC plumbing and nine tools over three JSON files (the pattern registry, the snippet rules and the architecture decision catalogue). The tool contract (`pattern-library/query-contract.ts`) and the five registry tools — `explore_patterns` among them since Slice 4 — are written once, in `pattern-library/query.ts` (plan selection in `planner.ts`); the two Architecture Engineering tools live beside it in `pattern-library/architecture-queries.ts` under the same contract (see below) (ranking in `search.ts`, excerpt rendering in `excerpt.ts`), and both transports — stdio `mcp/tools.ts` and hosted `src/lib/server/mcp/patterns/tools.ts` — are thin readers over it that add only what genuinely differs: how a file is read, the snippet engine, and the hosted telemetry `diag`. All the curation work — deciding what counts as a pattern, which invariants matter, which files are the canonical entry point — lives in the registry data, not in code. Adding a pattern means adding a record, not writing a handler.

A drift guard (`pattern-library/validate.ts`, wired into `bun run validate` as `patterns:validate`) keeps the registry honest: every `docs`/`code`/`tests` path must exist on disk, `showcases` refs of `kind: "route"` must be members of `src/lib/showcases/catalog/registry.ts` (not merely directories on disk), the typed relationships (`builds_on`, `composes`, `specializes`, `references`) must resolve to existing records of a kind they may target, and the adoption relationships must form a DAG (references may cycle; checked structurally in `schema.ts`), IDs must be unique kebab-case, and each tier's contract holds (deep records must carry invariants/emulation notes; light records must not). A registry that references a moved or deleted file fails the gate — unlike a stale doc, it can't silently rot.

The registry is also self-referential: it catalogs v10r's own documentation conventions as patterns (`docs-nav-hubs`, `pattern-index`) alongside code patterns (`multi-client-core`, `layered-rag`, `job-scheduling`, …). The root README's Pattern Index is not a twin that could drift — it is **generated from this registry** (see "Derived surfaces" below).

### Two tiers, one record set

Since v2.0.0 the registry is the complete record of the pattern library, not a curated subset: **deep** records are full emulation cards (invariants and emulation notes required — the contract `patterns:validate` enforces), while **light** records are index rows carrying pointers to docs, code, and proof. Search covers both tiers (deep wins exact score ties); `recommend_emulation_plan` plans from either tier: a light record is a step marked "light record", so nothing is unreachable merely because it is thin. Promoting a pattern means filling in its depth fields and flipping `tier` — a reviewable edit, not a new file.

### Derived surfaces

Every human- and agent-facing form of the pattern library is generated from this one file (regenerate with `bun run patterns:build`, gate-checked by `patterns:check`; `vr ref` runs the whole refresh chain):

- the root **README Pattern Index** — the marker-delimited region is rendered from the registry's `groups`/`categories` blocks and rows; never hand-edit it
- **`docs/pattern-library/<id>.md`** — one pointer page per record in the library's own top-level docs section, served at `/docs/pattern-library/<id>`, ingested into the RAG corpus, and listed first in `/llms.txt`
- **`/docs/pattern-library`** — the section's catalog index (every pattern + purpose, grouped by category), a live route over the same registry import (`#lib/server/patterns/catalog.ts`), so it is current without a build step
- **`skills/`** — the registry as installable [Agent Skills](https://agentskills.io/specification) (`npx skills add ApeDevil/v10r --skill <name>`): one agent skill per registry group (`v10r-<group>`, an index of every pattern with maturity, use and avoid lines) plus `v10r-architecture-selection`, and each deep record as `references/<id>.md`, rendered by the same body renderer as its docs page with portable links. Built by `bun run skills:build`, gate-checked by `skills:check` (staleness, orphans, and the spec's frontmatter and size rules, mirrored in `src/lib/server/patterns/agent-skill-spec.ts`). Outside `docs/`, so the docs manifest and the RAG ingest never see it — the same knowledge is already ingested once, as these pages
- both **MCP runtimes** (stdio + hosted) and the **`/showcases/mcp`** visualization
- Vely's **`search_pattern_library`** chatbot tool — the same static registry import the hosted MCP uses

### Curated cards over raw grep

Each card bundles five things a grep hit never gives you together: **docs** (what to read first), **code** (where the canonical implementation lives), **evidence** (each check — test, browser spec, showcase, live check — with the invariants it covers and its current result from the generated ledger), and **invariants** (what must hold true after emulation, not just after copying, each marked verified, partially verified or not verified). The maturity in the header is derived from that evidence, never hand-set ([slice-5.md](./pattern-ontology-engineering/slice-5.md)). `get_pattern` returns the whole card; `trace_capability` walks concept → docs → code → tests → proof for a free-text query; `search_patterns` ranks cards lexically — no embeddings, no network call, because the container has neither.

### Ranking

Each query term scores the weight of the **best field** it appears in (title, keywords and capabilities above summary and `when_to_use`, invariants last), times its **IDF** over the registry; the sum is scaled by **coverage**, the IDF-weighted share of the query that matched. Three consequences, each measured on the blind holdout set in `pattern-library/bench/` (Acc@1 52% → 76%, Recall@3 44% → 88% against the previous per-field sum):

- a term repeated across fields is one match, not three, so a record that answers the whole question outranks one that answers one word loudly;
- a word in sixty records ("data") weighs little and a word in two ("stampede") decides;
- coverage grades every hit `strong | partial | weak`. When the best hit is weak the registry almost certainly has no pattern for the request, so the tools answer with the hosted `empty` no-match (the capability-gap signal) and list the closest overlaps labelled as such — rather than a confident ranking of incidental word matches, which is what every uncovered query used to get.

An exact id or title is a lookup and ranks first. The id is otherwise not indexed: its `<category>-` prefix is a namespace that let every light `architecture-*` row outrank the deep card for "architecture". Plurals and `-ing`/`-ed` forms are folded crudely on both sides; a query term of four or more letters also matches as a prefix at half weight. Embeddings, BM25F field-weight tuning and rank fusion were considered and rejected for this corpus: a few hundred curated records with authored keywords leave little for them to find, and they would add a model to the stdio container and the Vercel cold start.

Because the match is purely lexical, **a keyword that does not survive tokenization is not weak — it is absent**, and it reads on the card as if the term were covered. The tokenizer lowercases, splits on non-alphanumerics and drops single characters and stopwords; a `+` joining two alphanumerics (`n+1`, `cmd+k`) is kept as part of the term, because splitting it produced two characters that the length filter then discarded. `search.test.ts` asserts no registry keyword tokenizes to nothing. There is one tokenizer, so a fix cannot land in one runtime only; `parity.test.ts` runs every benchmark query, every card, every plan and every allowlisted excerpt through both transports and compares the bytes an agent would see.

### Architecture Engineering tools

`explore_architecture` and `check_architecture` expose the Studio's engine ([architecture-engineering/README.md](../architecture-engineering/README.md)) to agents. They are listed in `QUERY_TOOLS` and `REGISTRY_QUERIES`, so both transports serve them with no per-transport code and `parity.test.ts` compares their bytes like every other tool.

- `explore_architecture` takes a workload profile (closed factor vocabulary; an omitted factor is `unknown`, never guessed) and/or one of the ten example workloads, and returns, per decision record, the chosen approach, the rule that chose it (or that it is the default), why each alternative lost, the missing information that could change it, the evidence kind and the patterns. `include_model` adds a starting architecture model. `include_cost` adds the economic side of the same decisions, read from the Cost-Efficient Design engine exactly as the Studio's "Cost at scale" reads it (`src/lib/ced/decision-cost.ts`): per decision, which alternatives stand for a delivery or an amplification example, the alternatives that would grow less with demand and what ruled them out, the deliveries priced at three demand levels and every amplification example with the declared contract that holds it (or none). It closes by naming what kind of fact each figure is (illustrative estimate, dated provider price, declared resource limit, external contractual cap) and computes nothing of its own. `demand` (units a month per workload class, `reading`, `write`, `agent_call`, `crawler_fetch`, and `peak` = busiest hour ÷ average, over one of the three illustrative mixes or zero) adds the architecture fit of the six reference architectures from the Scale-Appropriate Architecture model (`src/lib/scalability/architecture-fit.ts`), exactly as the Studio's "Fit at scale" reads it: per profile the classes it cannot serve, the share of demand served, what binds first with its headroom band and evidence kind, the month at list price (a floor where standing hours are counted, not priced), standing parts, the transition criteria the mix is below, within or above in both directions, and the limits no source states. It closes with the model's limits. An out-of-range or unknown field is refused by its wire name; caller text is never echoed. The fit costs 17–43 ms of local CPU a call (measured 2026-12-11), bounded by the model's fixed work, and only when `demand` is given. The schema's words came out of the other architecture descriptions, so `tools/list` stays within its budget.
- `check_architecture` takes a model (or an exported `{ model, layout }` file), parses it with the Studio's fail-closed parser and returns the static findings, security apart from design.

Both are deterministic and qualitative: nothing is executed or measured. A refusal names the factor literals it expected, or lists at most ten bounded model issues with an unknown key reported at its parent, so caller text is not reflected back at length.

### Progressive disclosure: discover broadly, narrow, retrieve minimally

Every tool answers at the smallest grain that settles the agent's next decision, and expands only on request. All of it is optional parameters with the old behaviour as the default.

| Need | Call | Instead of |
|---|---|---|
| What exists | `search_patterns {query:"*"}` → the category map with counts; add `category` / `tier` / `maturity` to list a facet | guessing queries |
| Is it relevant, does it fit | `search_patterns … detail:"compact"` → per row: tier, maturity, infrastructure `needs` by level, `depends on`, the headline `avoid when` | a full card per candidate |
| Just the ids | `detail:"ids"` | — |
| Several cards, or part of one | `get_pattern {ids:[…], sections:[…]}` (≤ 5 cards; `overview`, `fitness`, `docs`, `code`, `tests`, `showcases`, `invariants`, `emulation_notes`) | one call per card |
| One function or one doc section | `get_file_excerpt {path, section}` — a markdown heading or a code declaration; the `#fragment` paths cards print resolve the same way | paging 100 lines blind |

Two rules keep selective disclosure honest. A partial card always keeps its header — tier, maturity, risk, `depends on`, `needs` — and closes with a line naming every withheld section and its size, calling withheld invariants out as MUST-hold; it never reads as "this pattern has no invariants". And a windowed excerpt that stops before EOF ends with the sections below it, so the next call can be targeted. `excerpt.test.ts` checks that every `#fragment` a card cites resolves to a heading.

The trade is measured, not assumed (`bun run mcp:bench`, scripted workflows, ≈tokens including a per-call overhead): checking fit 3 calls ≈2.3k → 2 calls ≈0.65k; reading three patterns' invariants 3 calls ≈2.9k → 1 call ≈0.9k; reading the doc section a card cites 2 calls ≈2.6k → 1 call ≈0.6k. The cost is a longer tool list (≈1.0k → ≈1.4k tokens; Claude Code's tool search loads schemas on demand) and ≈60 more tokens per default search row, which now carries the rule-out facts. (The list is ≈2.4k tokens since the two Architecture Engineering tools joined.) The same harness prices the alternatives — Code Mode, client-side tool discovery and a hybrid rule, on the real catalogue and on synthetic ones up to 512 tools (`scripts/mcp/interface-strategies.ts`, `strategies` and `catalogueScale` in `results.json`); the findings and what they decided are in [mcp-evolution/decision-record.md](./mcp-evolution/decision-record.md) D4–D5.

### Deterministic plan assembly, not inference

`recommend_emulation_plan` takes desired capabilities, canonical `ids`, or both, and returns a build plan, foundations and constituents first — but it does no reasoning of its own. It runs in three stages (`pattern-library/planner.ts`): **discovery** finds candidates per capability with an evidence class (name, declared capability, structured overlap, keyword, description text, and semantic similarity when an optional semantic lane runs), widened by the Domain Lexicon's resolver (`pattern-library/lexicon.json`; stand-in labels widen as the concept, related and technology labels only as context, see `docs/blueprint/architecture/domain-lexicon/discovery.md`); **selection** picks one record per capability only on ownership evidence — a name, a declared capability, a strong structured overlap or a dominant keyword — and otherwise reports it ambiguous or `insufficient` with ranked candidates and a recovery call; description and semantic evidence never adopt, and a runner-up is never adopted. For natural-language requests the reliable path is agent-assisted: the client searches, reads fitness and plans by `ids` (measured in `docs/blueprint/architecture/pattern-ontology-engineering/slice-4-1.md`); **assembly** expands the roots through the graph module (`pattern-library/pattern-graph.ts`): foundations and required constituents become steps, conditional and optional constituents stay open decisions, specializations inherit their generalization's knowledge without a second step, and platform assumptions are named without becoming steps; the result is ordered by a Kahn sort over the adoption relationships. The assembly is 100% deterministic and inspectable; the agent supplies the judgment about *how* to adapt each step to the target project. Keeping the assembler dumb is deliberate — it's a query over curated facts, not a second opinion.

Each step also carries the pattern's **fitness block** — its infrastructure `needs` by level (what the target must run: required, conditional with its condition, optional, or merely used by v10r's implementation), `avoid_when` (contraindications) and `alternatives` (the smaller option and when it wins) — and the plan ends with its infrastructure by level: required, conditional (each condition to settle), optional, and what v10r's implementation also uses. The tool never drops a step on its own; it puts the reasons *not* to adopt a pattern in front of the agent before the how, because a catalog that only says "use me" over-recommends (LLMs measurably over-suggest patterns). The same headline contraindication is printed in the generated README index, since an index the agent always reads beats a tool it rarely calls. Whether these fields change agent choices is **unmeasured** — they are author judgement, kept honest by the rule that every entry is grounded in the pattern's own docs.

Three refinements, each measured on the dev plans in `pattern-library/bench/` (now a precision test in `search.test.ts`: every plan contains exactly its required patterns):

- **Admission (Slice 4).** One record per capability, or an explicit ambiguity; weak overlaps never become steps. The rules, the condition ids (`<whole>/composes/<part>`, `<declarer>/needs/<need>`), `select`/`exclude`, `target_has`/`target_lacks` and the measured limits — natural-language selection does not yet generalize to paraphrase; exact `ids` do — are in [pattern-ontology-engineering/slice-4.md](./pattern-ontology-engineering/slice-4.md).
- **Inherited needs.** A pattern's needs are shown with the required and conditional needs of what it depends on folded in and attributed — the MCP App provider declares nothing itself, but adopting it takes `key-value-store (via hosted-mcp)`. Optional and implementation-level needs are never inherited: v10r keeping the hosted MCP's telemetry in Postgres does not make Postgres a need of anything built on it. When a need arrives at several levels the strictest wins. Cards, compact search rows, plan steps, docs pages and Agent Skills print the same line (`pattern-library/infrastructure-needs.ts`), so fit is decidable without opening the dependency's card.
- **A declared target.** `target_infra` takes need ids or the technologies that provide them (`["postgres", "redis"]`; a technology implies its need, a pinned need accepts only its technology) and turns each step into a verdict: "Fits the target.", "Target lacks vector-search, llm-provider — drop or replace this step, and the steps that build on it.", or, for a conditional need, "Check against the target: graph-db (when …)". Absent, nothing is asserted: *unknown* stays distinct from *missing*; a lacking required need blocks the step and names what stands on it. `detail` is `compact` by default (docs, code, tests and invariants withheld, counted) or `full`; past the budget a plan renders compact with a note, never cut mid-step.

### Ephemeral read-only container

MCP clients spawn the server as a throwaway container, not a long-lived process on the host:

```bash
podman run -i --rm --network=none -v <repo>:/v10r:ro docker.io/oven/bun:1.4.5 bun /v10r/mcp/server.ts
```

`--rm` means no state survives between sessions, `--network=none` means no exfiltration path exists even if something in the tool chain were compromised, and `:ro` means the mount can't be written to no matter what the server code does. This is kernel-enforced isolation, not a promise the application layer has to keep. `security.ts` adds a second, application-level layer on top — realpath-based path containment (rejects `..` traversal and symlink escapes) and a secret-filename denylist (`.env`, `*.pem`, `*.key`, `.git/`, `node_modules/`, …) for `get_file_excerpt` — because client-supplied paths are advisory in MCP; the server is the trust boundary, not the client.

### The official SDK, bundled

The protocol is the official MCP TypeScript SDK v2's (`@modelcontextprotocol/server`): `serveStdio` owns newline-delimited JSON-RPC framing, the 2025-11-25 handshake and the 2026-07-28 era. v10r follows *official implementations by default* ([decision D10](./mcp-evolution/decision-record.md)) and keeps only what is its own: `mcp/tool-server.ts` turns a tool registry into an SDK `McpServer` — the registry stays the argument validator, a throwing tool answers a generic error instead of its exception text, telemetry `diag` is stripped — and both the stdio and the hosted transport build their servers with it.

The container is still a bare `oven/bun` image with no `node_modules`, so the registered entry `mcp/server.ts` imports nothing that needs installing and starts `mcp/server.bundle.js`: the server source (`stdio-server.ts`) with the SDK inlined by `bun run mcp:bundle:build` (one minified file, ~0.55 MB). The bundle is committed; its first line records a digest of every input and package version, and `bun run mcp:bundle:check` in `validate` fails when a source or SDK change was not rebuilt. The price is measured: ~80 ms to the `initialize` answer instead of ~30 ms, ~10 MB more RSS — module initialisation, paid once per spawned session (D10).

The `initialize` response also carries a hand-written `instructions` string (in `stdio-server.ts`) that tells the calling agent *when* to reach for this server versus plain `Read`/`Grep` — the same "emulate, don't clone" framing this doc opens with, but delivered as part of the protocol handshake instead of a doc the agent might not have read. A 2026-07-28 client gets the same string from `server/discover`.

### Protocol eras

Both transports serve two MCP generations from one registration; the SDK decides the era:

| | Legacy (2025-11-25, -06-18, -03-26, 2024-11-05, -10-07) | Modern (2026-07-28) |
|---|---|---|
| How the era is chosen | stdio: the connection's opening message (`initialize`, or no modern claim); HTTP: `isLegacyRequest` per POST | stdio: an opening request with the modern `_meta` claim pins the connection; HTTP: the claim in the body plus `MCP-Protocol-Version` |
| Handshake | `initialize` → `protocolVersion` (unknown → `2025-11-25`), then requests | none; `server/discover` describes the server, every request carries its revision and `clientCapabilities` |
| Methods | `initialize`, `ping`, `tools/list`, `tools/call` | `server/discover`, `tools/list`, `tools/call`; anything else → -32601 (HTTP 404) |
| Results | plain | `resultType: "complete"`; `ttlMs` (1 h) + `cacheScope` on discover and `tools/list` |
| Errors | -32602 for an unknown tool | -32602 bad envelope or unknown tool · -32022 unsupported revision · -32020 header/body disagreement (HTTP) |

Over stdio the era is per connection: a client that wants the other era opens a new one, which is what every SDK client does. The tools, their order and their bytes are the same in both eras — `mcp/server.test.ts`, `mcp/smoke.ts` and the parity test pin it. Regression authority is the official conformance suite (`bun run mcp:conformance`, both revisions, against a running server) and the SDK v1/v2 clients in `sdk-interop.test.ts`; the why is in [mcp-evolution/decision-record.md](./mcp-evolution/decision-record.md) D1 and D10.

### Client design constraints (the gotchas)

A handful of the server's behaviors exist only because live E2E testing against Claude Code surfaced non-obvious client bugs and limits. They're encoded as constraints, not comments, and regression-guarded by `smoke.ts` (a spawned-subprocess test, not a mock) where possible:

| Constraint | Why |
|---|---|
| Tool defs carry only `name`/`description`/`inputSchema` — never `outputSchema`, `title`, or `annotations` | A live Claude Code bug silently drops a server's *entire* tool list if any one tool definition carries these fields. |
| Tool results are plain text/markdown — `structuredContent` is never returned | E2E dogfooding showed that when a result has `structuredContent`, Claude Code shows the model *only* that payload and hides the text body — `get_file_excerpt` came through as bare metadata with no code. |
| stdout carries protocol frames only; all logging goes to stderr | Any stray `console.log` corrupts the NDJSON stream the client is parsing. |
| The process exits on stdin EOF or SIGTERM/SIGINT | Claude Code has a known issue leaving spawned child processes orphaned otherwise — the server terminates itself rather than trusting the client to clean up. |
| Every response stays well under Claude Code's 10k-token warning threshold | Built in by construction: bounded excerpts (`get_file_excerpt` caps at 250 lines and 36 KB), at most 50 search rows and 5 cards per call, no unbounded list dumps. |

These aren't arbitrary style choices — each one maps to a specific failure mode observed by spawning the real server against a real client. Treat them as invariants of the MCP transport layer itself, the same way a pattern card's `invariants` field pins behavior for the patterns it describes.

### Considered and not adopted (2026-10)

Each was weighed against this workload — a few hundred static records, sub-millisecond queries, one dominant client — and the measurements in `pattern-library/bench/`:

| Option | Decision | Why |
|---|---|---|
| `structuredContent` / `outputSchema` | Not adopted | Claude Code forwards only the structured payload on success when both are present (documented; maintainer-confirmed, 2026), so the markdown body — next actions included — would vanish. |
| Tool `annotations` (`readOnlyHint`) | Deferred | Recommended by the spec, but this repo recorded a live Claude Code bug that dropped the server's whole tool list over them. Re-adding needs an interop test against a real client, which the automated gate cannot run — the isolated kit is [mcp-evolution/claude-code-compat.md](./mcp-evolution/claude-code-compat.md), run locally. |
| MCP 2026-07-28 (stateless, `server/discover`, `ttlMs`) | **Adopted 2026-11-21**, dual-era | Served beside the 2025-11-25 handshake on both transports — by the official SDK since D10 — over the same registries; see §Protocol eras and [mcp-evolution/](./mcp-evolution/README.md). |
| Resources / prompts | Not adopted | Every retrieval need above is met by parameters on the existing tools; another surface would add discovery cost without new information. |
| Embeddings, hybrid search, rank fusion | Not adopted | IDF + best-field + coverage took the blind holdout from 52% to 76% Acc@1 with no model; embeddings would add a model to the stdio container and the Vercel cold start for a curated corpus with authored keywords. |
| Response memoization / HTTP caching | Not adopted | Queries run in well under a millisecond over a cached per-registry index; POST JSON-RPC is not HTTP-cacheable anyway. |

## Registry record shape

The registry root carries `format` (the schema format a reader must understand), the scoped platform `assumptions[]` (`{ id, applies_to: { ids?, categories?, code_under? }, why }`, never unconditional) and no version string: its content identity is the computed registry digest (`registry-digest.ts`). Each record in `registry.json` has `id`, `tier` (`deep | light`), `title`, `category` (an id from the root `categories[]` block, which — with `groups[]` — also drives the generated index's sections and order), `summary`, `when_to_use`, the fitness block — `avoid_when[]` (contraindications; entry 0 is the index headline), `alternatives[]` (`{ approach, prefer_when }`), `needs[]` (infrastructure needs from the closed `INFRASTRUCTURE_NEEDS` vocabulary in `schema.ts`, each a bare need id = required, or `{ need, level, when?, why?, pinned? }`; levels `required | conditional | optional | implementation`; every adapter a record's code imports must be declared — `infrastructure-evidence.ts`, checked by `patterns:validate`) — `capabilities[]`, `keywords[]`, the typed relationships — `builds_on[]` and `references[]` (`{ id, why }`), `composes[]` (`{ id, level, when?, why }`, level `required | conditional | optional`) and `specializes` (`{ id, why } | null`), semantics in `docs/blueprint/architecture/pattern-ontology-engineering/target-ontology.md` — and four reference lists — `docs[]`, `code[]`, `tests[]`, `showcases[]` (each a `{ path, note?, kind? }` ref, `kind` one of `file | dir | route | approute | anchor`; `route` = a showcase-registry href, `approute` = a live app route with no showcase) — plus `invariants[]`, `emulation_notes[]`, `risk`, and the evidence grade: `maturity` (`planned | implemented | proven`) with `verifiedAt` (YYYY-MM-DD) and `verifiedSha` attestations. Deep records must have non-empty `avoid_when`/`invariants`/`emulation_notes`/`capabilities`/`keywords`/`docs`; light records must keep the two depth fields empty. The maturity contract is structural: `proven` requires at least one `tests`/`showcases` ref plus `verifiedAt`, `planned` forbids proof refs, and the attestation fields are only legal on `proven` — so the grade cannot drift from the refs that justify it. See the file itself for current entries; this doc won't re-derive what the schema already states plainly.

## Hosted trust surfaces

Everything above describes the local stdio server a client spawns as an ephemeral container. The same pattern registry is now *also* served read-only over HTTP, at `POST /api/mcp/public` — no auth, same nine tools, no mutation path to dispatch.

A second, unrelated surface, the private admin MCP at `POST /api/mcp/admin`, lives behind a bearer token and exposes a narrow set of demo-state tools over a small persistent domain — it shares only the transport plumbing with the public endpoint, not the registry or the trust level.

Full detail — trust-surface boundaries, auth, rate limits, the persistent demo state, the protected `/admin/mcp` page, env vars, and deployment caveats — lives in [hosted-mcp.md](./hosted-mcp.md).

## Offline package

`mcp/local/` turns the hosted public registry into a standalone stdio package for people who want the
tools without a clone, a container or a request per call (#334 evaluated it, #351 built it). It is
the hosted code, not a third reader: `server-entry.ts` serves `publicPatternRegistry` through the
shared `tool-server.ts`, and `bun run mcp:local:build` bundles it for Node with everything inlined: the
SDK, the registry, the excerpt snapshot and the verification projection. The one build-time change is
`src/app.css`, which `snippet/rules.ts` reads through Vite's `import.meta.glob`: the build inlines it.
`server.mjs` is about 8 MB, 89% data; the `.tgz` is about 2.3 MB.

What a release is: `server.mjs`, `launcher.mjs` (Node built-ins only), `package.json` (`private`, no
dependencies), the user guide `README.md`, and `integrity.json` with the size and SHA-256 of each and
the registry snapshot digest. The SHA-256 of `integrity.json` is the **trusted integrity digest**.
`mcp/local/release.json` records it in the repository with the input digest and Bun version, so the
commit that records a release is its trust anchor until releases are signed. The package's
dependencies stay out of the web app and the main lockfile: it has none, and the build uses the
SDK version the app already pins.

- **Reproducible:** `bun run mcp:local:check` builds twice and archives twice (sorted entries, zero
  mtimes and owners, `gzip -n`) and fails on any byte difference; with unchanged inputs and the same
  Bun it also reproduces the recorded digest. `bun run mcp:local:build --record` records a new release.
- **Parity:** `src/lib/server/mcp/patterns/local-package.test.ts` (in `validate`) builds the package,
  starts `server.mjs` under `unshare -rn` (no network namespace, where the kernel allows it) and
  `node --permission` (it may read only itself), and requires byte-identical answers to the hosted
  registry for valid calls, a refusal for every invalid one, the same nine tool definitions, and
  `-32602` for tools the public surface does not have.
- **Tamper and rollback:** `launcher.mjs install <dir> --expect <digest>` refuses anything but the
  published manifest and its exact files, and keeps the three newest releases in a store. Each start
  verifies again; a release that no longer verifies is refused and the newest earlier one that does is
  served. `rollback` and `status` are explicit. `mcp/local/launcher.test.ts` (in `test:mcp`) pins it.

Not carried over: the `explore_patterns` MCP App view, `subscriptions/listen`, hosted telemetry and
rate limits (nothing to protect). Unsupported hosts: anything that only connects to remote servers,
ChatGPT on the web among them.

Decisions before anything is published (none taken):

- **Identity:** the name `v10r-patterns-local`, kept `private` so nothing reaches npm by accident.
  Where it is downloaded from is open: GitHub release assets need a Git tag, which this repository does
  not use; a separate distribution repository or npm avoids that.
- **Signing (proposed):** an SSH signature over `integrity.json` (`ssh-keygen -Y sign -n
  v10r-patterns-local`), with the owner's public key in the repository as an `allowed_signers` file.
  It needs no CI, no tag and no new tool (OpenSSH verifies it offline), and `install` can check it
  before the digest. npm provenance and GitHub artifact attestations would need a release workflow on
  GitHub Actions, which this repository does not run.

## Where to go next

- **See it live:** [/showcases/mcp](/showcases/mcp) — interactive dependency graph, architecture diagram, and protocol walkthrough
- **Run it, test it, register it, add a pattern:** [mcp/README.md](../../../mcp/README.md)
- **Read the code:** [mcp/](../../../mcp/) — `server.ts` (entry/lifecycle), `tool-server.ts` (the SDK bridge both transports share), `server.bundle.js` (generated container entry), `security.ts` (containment), `tools.ts` (the stdio adapter over the shared query layer), `snippet.ts` (validate_snippet engine); and [pattern-library/](../../../pattern-library/) — `schema.ts` (types/validation/toposort), `search.ts` (ranking), `query.ts` (tool contract + registry tools), `excerpt.ts` (excerpt rendering)
- **The pattern this MCP itself follows:** [multi-client-core.md](./multi-client-core.md) — the registry's domain-shaped data plus a thin adapter is the same shape as every other pattern in this repo
