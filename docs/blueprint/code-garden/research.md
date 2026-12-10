# Code Garden: Codebase Evolution Efficiency, research report

Status: **research checkpoint for goal #80, report only.** Nothing here changes product code,
adds a gate or opens a goal. The doctrine stays in
[self-expressive-project.md](../../foundation/self-expressive-project.md); this report is
evidence for what, if anything, should be added to it later.

The question: which of eight proposed techniques make this repository cheaper to understand,
change and verify, for people and for agents, and which add cost without enough benefit?

## 1. Baseline, environment and method

| Item | Value |
|---|---|
| Baseline | `main` at `253e2b15` (2026-12-10) |
| History | 769 commits on `main`, 2025-12-22 to 2026-12-10, almost all squashes of one goal each. 39 commits touch more than 100 files (migrations, formatting, bulk moves) and are excluded from history metrics |
| Size | 3,134 tracked `.ts`/`.svelte`/`.js` files under `src`, `mcp`, `pattern-library`, `scripts`; about 370,000 lines in `src` |
| Machine | cloud container, 4 vCPU, no database, no secrets |
| Tools used | TypeScript 6.0.3 compiler API and language service, Svelte 5.57.2, Knip 6.3.1, fast-check 3.23.2 (already installed, but only as a dependency of `effect`), ripgrep, git |
| Not available, not installed | ast-grep, Difftastic, jscpd, SCIP indexers, Stryker. The goal forbids new tooling, so each of these is discussed from its documentation |

Every experiment ran in a scratch folder or in a detached git worktree of the baseline. All
mutations were reverted, and no product file on any branch was changed. The scripts and their
raw output are in the project files under `code-garden-80/`.

**What these measurements are.** No agent trials were run. A fair agent comparison needs
repeated runs with independent contexts, and that means paid model calls, which this goal does
not authorize. The context experiments are deterministic proxies: they measure which files a
retrieval strategy would hand to a reader, and how many bytes that is. They do not measure what
a model does with those bytes. Section 10 sets out the smallest agent trial that would answer
that.

## 2. What already exists

| Mechanism | What it holds | Where |
|---|---|---|
| Architecture gate | four server invariants and the component layer order, over a regex import scanner | `src/lib/architecture.gate.test.ts` |
| Naming gate | retired terms, shouted acronyms, i18n namespaces, duplicate declarations, file names that name a bucket | `src/lib/naming.gate.test.ts` |
| Drift and ownership gates | schema filter, enum mirror, retention schedule, CED exposure contracts | see the Health table in the doctrine |
| Knip | unused files and dependencies; exports and types are off by default because they are noisy | `knip.config.ts`, `bun run knip`, not part of `validate` |
| Agent navigation | `CLAUDE.md` routing table, docs hubs, `docs/naming.md`, then grep, glob and read | `CLAUDE.md`, `docs/README.md` |

Two facts frame the agent-facing candidates:

- Anthropic's guidance for Claude Code is just-in-time retrieval. Agents keep "lightweight
  identifiers (file paths, stored queries, web links, etc.)" and use "primitives like glob and
  grep" to load files when needed. It accepts that "runtime exploration is slower than
  retrieving pre-computed data", and it names stale indexes as a reason not to rely on them
  ([Effective context engineering for AI agents](https://www.anthropic.com/engineering/effective-context-engineering-for-ai-agents)).
- Claude Code can navigate by definitions and references through language-server plugins, but
  "in cloud sessions, Claude Code doesn't start plugin language servers", and the TypeScript
  plugin does not cover `.svelte` files
  ([Code intelligence](https://code.claude.com/docs/en/plugins/code-intelligence)). In this
  project, features are built in cloud sessions. In practice, the agents building them have
  grep and no compiler navigation.

## 3. Verdicts at a glance

| # | Technique | Verdict | Strongest evidence |
|---|---|---|---|
| 1 | Semantic code navigation | **Adapt**: on-demand compiler queries, no index | The regex import graph matches the compiler's within scope. Compiler references cut a common-word lookup from 126 files to 7 |
| 2 | Code context efficiency | **Adapt**: hubs first, then references, then slices | Over 9 lookups, slices of the true files are 8 % of the bytes a word grep returns. For distinctive names the gain is only 1.3× |
| 3 | Change locality engineering | **Adapt**: bind or derive 2 hand-kept mirrors | 13 of 23 registry commits since November also edited a hand-kept label map. One registration list is bound to nav, one is not |
| 4 | Evolutionary hotspots | **Adapt**: as a review lens, never as a score | Two files stand out on every axis: `src/hooks.server.ts` and `ai/chat-orchestrator.ts` |
| 5 | Consolidation and pruning | **Adapt**: triage lists, no deletion. Do not consolidate the clones found | 16 real unused-export candidates out of 801 reported. The largest clones are deliberate |
| 6 | Property-based verification | **Adopt narrowly**: 2 or 3 pure domain functions | Found one real gap in about 1 s: hex-form IPv4-mapped addresses share one bucket |
| 7 | Selective mutation testing | **Adopt as a one-off audit of gate matchers**, not as a gate | 5 of 6 gate matcher mutants survived. 2 non-equivalent survivors in `ip-bucket` |
| 8 | Structural refactoring and change analysis | **Adapt**: compiler rename plus a text-residue sweep | A compiler rename misses 22 of 36 occurrences of `CRAWLABLE_QUERY` (docs, CED contract data, page copy) |

## 4. Candidate 1: Semantic code navigation

**Rationale.** LocAgent (ACL 2025, peer reviewed) parses repositories into a graph of files,
classes and functions with import, call and inheritance edges, lets an agent search it, and
reports up to 92.7 % file-level localization on its Python benchmarks
([ACL Anthology](https://aclanthology.org/2025.acl-long.426)). These are the authors' own
comparisons, and nothing in them is TypeScript- or Svelte-specific.

**Experiment E1a: is the existing regex graph good enough?** I built the import graph with the
TypeScript parser and module resolver, using `<script>` blocks for `.svelte` files
(`graph.ts`, about 4 s), and compared it with the architecture gate's `IMPORT_RE`.

| Measure | Result |
|---|---|
| Import edges (compiler / regex) | 13,101 / 13,162 |
| Distinct file-and-specifier pairs only the regex sees | 45 (2 inside the gate's scope, `src/lib/server` excluding tests) |
| Pairs only the compiler sees | 16 (0 inside the gate's scope) |
| Internal specifiers the compiler cannot resolve | 331 of 10,341. 311 are SvelteKit `./$types` (generated), the rest are `?raw`, CSS or WASM |

The 2 extra in-scope regex edges are text that looks like an import inside a string literal
(`schema/showcase/temporal-record.ts`, `http/static-delivery.ts`). Neither resolves to a domain,
so neither changes a verdict. **For import edges, the regex scanner is accurate enough. A
compiler graph would not change any gate outcome today.**

**Experiment E1b: references.** For 9 exported symbols, I compared language-service
`findReferences` (`.ts` only, about 5 s to warm up, then 100 to 550 ms per query) with
`rg -lw <name>`.

| Symbol | True files | Word-grep files | Word-grep extras |
|---|---|---|---|
| `retentionCutoff` | 10 | 11 | 1 (page copy quoting the call) |
| `retentionSchedule` | 7 | 8 | 1 |
| `CRAWLABLE_QUERY` | 5 | 10 | 5 (CED contract data, page copy, comments) |
| `DAG_SHORT_LABELS` | 2 | 2 | 0 |
| `DYNAMIC_PUBLIC_ROUTES` | 3 | 7 | 4 |
| `checkHoneypot` | 6 | 6 | 0 |
| `normalizeIpKey` | 20 | 23 | 3 (comments explaining why it is *not* used) |
| `allowed` | 7 | 126 | 119 |
| `denied` | 7 | 29 | 22 |

Grep never missed a true reference. For distinctive names, its extras are mostly not noise:
they are the places where a person explains the symbol, or where data names it as a string.
For common words it is overwhelmed. A second, import-aware grep found 1 of the 7 files for
`allowed`, because consumers reach it through a barrel. Following a barrel takes a hop that
text search cannot make.

**Cost and risk.** On demand, a compiler query costs about 5 s of start-up and no stored state.
A standing index (SCIP, a graph database, a vector index) would add a build step, staleness,
`.svelte` blind spots and a second description of the code, and the goal rules out hosted or
hand-maintained copies.

**Recommendation: adapt.** Keep the regex gate. Offer compiler queries on demand, as a small
read-only script an agent runs when a name is ambiguous or reached through a barrel (follow-up
F7). Do not build a persistent index.

## 5. Candidate 2: Code context efficiency

**Rationale.** CodeNib (arXiv 2607.25431, preprint) serves lexical, dense and structural views
of one commit, and reports 50 to 87 % fewer tokens than grep and read on 200 SWE-bench Verified
tasks ([arXiv](https://arxiv.org/abs/2607.25431)). "How Should Agents See Code?" (arXiv
2611.07286, preprint, one model in a Claude Code harness) finds repository maps help some tasks
and not others: fault-localization recall@10 rose from 0.717 to between 0.757 and 0.829 with 25
to 39 % fewer tokens, while SWE-bench Pro moved from 49.0 % to between 44.3 and 50.6 %. The
authors call the benefit "task-dependent rather than universal"
([arXiv](https://arxiv.org/abs/2611.07286)). Both are Python- or C-heavy, self-reported and not
peer reviewed.

**Experiment E2 (deterministic proxy, same 9 lookups).** Bytes a reader would load under three
strategies:

| Strategy | All 9 | 7 distinctive names | 2 common words |
|---|---|---|---|
| Every file a word grep returns | 1,818 KB | 307 KB | 1,511 KB |
| Every true file, whole | 322 KB | 236 KB | 85 KB |
| ±15 lines around each true reference | 144 KB | 116 KB | 28 KB |

Bytes are not tokens and not answer quality. As a rough guide, divide by 4 for tokens. The
first row is an upper bound: a careful agent refines its search rather than reading 126 files.

**What it shows.** Reading slices instead of whole files halves the context for distinctive
names. Precise references matter most when a name is a common word. The hubs already act as
progressive disclosure: `CLAUDE.md` (14 KB) points to one owner document, which points to a
domain. One cost stands out: `docs/naming.md` is 123 KB, about 30,000 tokens, if an agent reads
it whole before inventing a name, as the routing table suggests.

**Recommendation: adapt.** Write down an order of retrieval (hub, then owner, then references,
then slices) as guidance in `CLAUDE.md`. Look at whether `naming.md` can be read by section
(follow-up F8). Claim no model-level improvement until the trial in section 10 is run.

## 6. Candidate 3: Change locality engineering

**Rationale.** Parnas (1972) argues for dividing modules by the design decisions likely to
change, so that each change stays inside one module.

**Experiment E3 (history, 730 non-bulk commits).**

| Areas touched per commit | Commits |
|---|---|
| 1 | 272 (37 %) |
| 2–3 | 186 |
| 4–9 | 178 |
| 10 or more | 86 (12 %) |

523 commits touch no server domain at all, and only 25 touch 5 or more. A typical goal touches
a route, a component, `messages/` and `docs/`. That is a feature cutting across layers, which is
legitimate, not scatter.

The real scatter is in two hand-kept mirrors:

- **DAG short labels.** `DAG_SHORT_LABELS` in `src/lib/showcases/mcp/registry-viz.ts` holds 74
  hand-written labels keyed by pattern id. Since November, 13 of 23 commits that changed
  `pattern-library/registry.json` also had to edit it. Its test enforces completeness, so
  nothing drifts, but the label lives apart from the record it labels.
- **Section lists.** Adding a top-level section touches `nav.ts`, `catalog-map.ts` and
  `llms-txt.ts` (`ce1facd1`, `667d6251`). `catalog-map.ts` reads `navItems`, and its test
  requires a purpose for every nav entry: that copy is bound. The section list in `llms-txt.ts`
  is a separate literal with no binding. It lists `/blog`, `/ced`, `/code-garden` and
  `/showcases`, but not `/ontology`, `/studio`, `/workflows` or `/docs`. That may be deliberate,
  and nothing records whether it is.

**Recommendation: adapt.** Do not restructure modules. Hold the short label on the registry
record (F4), and either bind the `llms.txt` section list to nav or record why it differs (F5).
Both remove a second owner of a fact, which the doctrine already forbids.

## 7. Candidate 4: Evolutionary hotspot analysis

**Rationale.** Nagappan and Ball (ICSE 2005) found that churn relative to size predicted defect
density in Windows Server 2003 (R² 0.811), where absolute churn did not (R² 0.052). That is one
system of 45 million lines over one release interval
([paper](https://www.st.cs.uni-saarland.de/edu/recommendation-systems/papers/ICSE05Churn.pdf)).
Squash history weakens the signal here: one commit is one goal, so commit counts measure how
many goals touched a file, not how much the file was edited.

**Experiment E4.** Over non-bulk commits, excluding generated files (`src/lib/paraglide/`,
`docs/pattern-library/`, MCP excerpts and bundle, `static/`) and tests:

| File | Goals | Last 3 months | "fix" in subject | Lines | Fan-in |
|---|---|---|---|---|---|
| `src/hooks.server.ts` | 43 | 6 | 12 | 881 | entry |
| `src/lib/server/ai/chat-orchestrator.ts` | 35 | 2 | 8 | 1,181 | 4 |
| `src/lib/nav/nav.ts` | 26 | 9 | 0 | 124 | 1 |
| `src/lib/components/shell/AppShell.svelte` | 24 | 1 | 1 | 271 | 2 |
| `src/lib/components/composites/index.ts` | 22 | 1 | 0 | 49 | 234 |
| `src/lib/showcases/mcp/registry-viz.ts` | 15 | 15 | 0 | 155 | 2 |

The top 5 % of files hold 26 % of all file changes, and 855 of 1,527 source files with history
were changed by exactly one goal. The shell components were hot earlier and have cooled.
`registry-viz.ts` is the hot file of recent months, which is candidate 3's label map seen from
another side.

**Co-change between domains.** 25 domain pairs changed together in 5 or more goals. 17 have a
static import edge. Of the other 8, `ai|rawrag` names a domain that no longer exists, and the
rest (`db|graph`, `ai|auth`, `db|security`, …) are features that touch both a schema and a
consumer. These are not hidden couplings. `db|jobs` changed together with confidence 0.95: jobs
and the tables they sweep evolve together, as they should.

**Limits.** "fix" in a subject is a weak stand-in for defects. `hooks.server.ts` is the request
pipeline, so it is also the file every cross-cutting feature has to touch. A high count is a
reason to look at a file, not proof that anything is wrong with it.

**Recommendation: adapt, as a lens.** Run the analysis on demand before a structural goal, with
these exclusions. Never turn it into a score or a ratchet. Its one actionable result is a
reviewed look at the two pipeline files (F9).

## 8. Candidate 5: Semantic consolidation and pruning

**Experiment E5a: Knip.** The default run takes 9 s. It reports 19 unused files, 1 pair of
unused dev dependencies and 4 unlisted dependencies (`zod`, `rxjs` and two virtual
`embed-*` modules). Of the 19 files, at least 6 are manual diagnostics documented in `docs/`
(`scripts/perf/readiness-probe.ts`, `crawl-cost.ts`, `scripts/db/neo4j-reconcile.ts`, …). The
config's own comment says such scripts belong in `entry`, so the list has drifted from that
rule. Two are generated static JavaScript. With `--include exports,types,duplicates` it reports
801 unused exports: 764 are framework entry exports (`load`, `actions`, `default`, `GET`) and 21
are generated WASM bindings. **16 remain to check by hand**, for example
`patternResourceKey` (no other mention anywhere) and `PATTERN_BY_ID`.

**Experiment E5b: clone detection.** A token-window detector (100 tokens, identifiers and
literals normalized, over 1,883 non-test TypeScript files, under 1 s) found 62 file pairs.

| Pair | Verdict on reading it |
|---|---|
| `api/blog/asset-folders/+server.ts` and `post-folders/+server.ts` (53 lines each) | Same adapter with a different noun. A shared factory would save about 40 lines and hide which domain function each route calls. Leave it |
| `schema/blog/asset-folder.ts`, `post-folder.ts`, `desk/folder.ts` | Deliberately separate. Their comments say why: a foreign key that only allows the right kind of folder. Do not merge |
| `api/blog/posts/[id]/{domain,tags,revisions}` | Thin adapters of the same shape. Leave them |

The detector works, but every large clone it found is either a legitimate separate meaning or
an adapter whose repetition is the readable form. Without reading each pair, consolidation would
have done harm.

**Recommendation: adapt.** Use Knip as a triage list: list the documented diagnostics as
entries, check the 16 exports, and then consider the 9 s default run as a gate (F6). Clone
detection stays a one-off review tool. jscpd adds nothing a short script cannot do, so there is
no dependency to add.

## 9. Candidates 6 and 7: Property-based and selective mutation testing

**E6, properties.** A temporary suite (`properties.test.ts`, 1 s) using fast-check with fixed
seed 80 and 2,000 runs per property, against two pure, safety-relevant functions:

| Property | Result |
|---|---|
| Every spelling of one IPv6 address (padded, compressed, upper case, zone id, brackets) gets the same key from `normalizeIpKey` | holds |
| Same /64 gives the same key; a different /64 gives a different key | holds |
| An IPv4-mapped address keys as the IPv4 address, in dotted **and hex** form | **fails**: `::ffff:102:304` keys as `0:0:0:0::/64` |
| The key is idempotent | holds |
| The attribute codec never throws on arbitrary JSON or strings, and every refusal names a problem | holds |
| Accepted records round-trip to identical canonical text | holds (314 of 2,000 generated records were accepted; the generator is weak) |

The failure is a real gap. Every client that arrives in hex mapped form shares one bucket, and
one client gets two buckets depending on spelling. The comment on `normalizeIpKey` promises to
fold the IPv4-mapped form. How much it matters depends on whether any proxy in front of v10r
ever emits hex form, which this report did not check. The example tests did not cover it.

**E7, mutation testing.** Seventeen mutants were chosen by hand and applied one at a time, each
judged by its own test file. The whole run took 46 s.

| Target | Killed by example tests | Survived |
|---|---|---|
| `abuse/ip-bucket.ts` (11 mutants) | 5 | 6 |
| Naming gate matchers (4) | 1 | 3: forget `service.ts`, compare whole paths, forget `MCP` |
| Architecture gate scanner (2) | 0 | 2: ignore `import()`, ignore re-exports |

Of the six `ip-bucket` survivors, the property suite killed one (the length of a `::` zero run,
a /64 bug for addresses like `1::2:3:4:5:6:7`). Dropping lower-casing and dropping the zone
strip are **not** equivalent: `::FFFF:1.2.3.4` and `::ffff:1.2.3.4%eth0` stop folding to
IPv4, and no test notices. The other three change behaviour only for malformed input.
Conversely, the property suite killed only one of eleven, where the examples killed five, so
each finds what the other misses.

The gate result matters more. A gate run against a clean tree passes whether its matcher works
or not. Only the retired-term matcher has a planted-violation test ("the matcher catches a
planted term"). The architecture gate says that dynamic imports count, because a cycle through
`import()` is still a cycle, yet removing them breaks nothing that is tested.

**Rationale and cost.** Google surfaces mutants only on changed, covered lines in code review,
at most one per line, with more than a hundred suppression rules. Those rules cut unproductive
mutants from 85 % to 11 %, and the authors warn that the results may be "a function of the
style and features of our codebase" (Petrović et al., IEEE TSE 2021,
[PDF](https://homes.cs.washington.edu/~rjust/publ/practical_mutation_testing_tse_2021.pdf)). At
about 2.5 s per mutant per test file, a handful of hand-chosen mutants is cheap. A repository-wide
run is not, and nothing in this evidence asks for one.

**Recommendations.** Property testing: **adopt narrowly** for normalizers, codecs and keys.
fast-check would need to become an explicit dev dependency, which is a separate approval (F3).
Mutation testing: **adopt as a one-off audit** of gate matchers, followed by planted-violation
fixtures (F1). Not a per-commit gate, and no score target.

## 10. Candidate 8: Structural refactoring and semantic change analysis

**Experiment E8.** Three renames compared in memory (`rename.ts`), and one applied in the
worktree (`apply-rename.ts`, renaming `normalizeIpKey` to a placeholder).

| Symbol | Compiler rename edits (files) | Word occurrences in all text (files) |
|---|---|---|
| `normalizeIpKey` | 60 (20) | 68 (24) |
| `denied` | 20 (7) | 131 (48), including 7 files under protected paths |
| `CRAWLABLE_QUERY` | 13 (5) | 36 (19) |

- The language service's default rename keeps every importer's old name through an alias
  (`normalizeIpKey as newName`). It changed 3 files and left 17 files on the old word, which is
  two names for one concept. Only with `providePrefixAndSuffixTextForRename: false` does the name
  propagate.
- After the applied rename, the touched test suites passed (355 of 356). The one failure,
  `stripLocalePrefix` staying in step with the Paraglide locale list, fails because Paraglide is
  not compiled in a bare worktree. Biome passed. Five comments and one test title still named
  the old symbol, and `mcp:excerpts:check` failed until the snapshot was rebuilt.
- A text rename of `denied` would have edited 48 files, among them `mcp/security.ts` and files
  under `src/lib/server/auth/` and `src/lib/server/db/`.
- For `CRAWLABLE_QUERY`, the compiler cannot see 22 of 36 occurrences: the CED contract strings
  in `src/lib/ced/exposure.ts`, the doc table those strings are tested against, and page copy.
  A compiler-only rename would keep those consistent with each other and stale against the
  code, and no gate would fail.

ast-grep and Difftastic were not available, and installing them is out of scope. From their
documentation, ast-grep adds structural search and rewrite by pattern. That is useful for
codemods. For a rename it adds less than the compiler, which already resolves bindings.
Difftastic shows syntactic diffs. That lowers the cost of reviewing reformatted code, but it
tells you nothing about behaviour. Neither was measured here.

**Recommendation: adapt.** For a rename: compiler rename without aliasing, then a word sweep of
whatever is left (comments, docs, string data), then the gate chain. Add one check that names
used as strings in CED contract data resolve to an exported symbol (F2). Syntax alone never
establishes that a change preserves behaviour. Only the tests and gates do.

**Smallest useful agent trial, deferred.** Twelve localization and impact tasks taken from
these experiments. Two arms: the current tools, and the current tools plus the compiler query
script. Three runs each with independent contexts, on one model. Measure correct files, tokens
and time. It needs an approved budget, and the question it answers (does the extra tool help
here?) is narrower than anything the papers claim.

## 11. One discipline, or eight techniques?

They are not a new discipline. Every candidate that survived fits a stage or a health signal
the Code Garden already names:

| Code Garden stage or signal | Techniques that serve it |
|---|---|
| Discover | 1 (references on demand), 2 (retrieval order), 4 (hotspots as a reading list) |
| Extend | 3 (one owner per fact, so a change lands in one place) |
| Consolidate, Prune | 5 (triage lists; equivalence is read, never assumed) |
| Verify | 6, 7 (properties for pure domain logic, mutants to test the gates themselves), 8 (rename discipline) |
| Health: duplication, invariant coverage | 3, 5, 7 |

"Codebase Evolution Efficiency" is a useful name for the question this report asks. As a
framework it would be a second taxonomy beside the Cultivation table, which the doctrine warns
against. Its relationship to the neighbouring work:

- **CED and #74** (data movement and data computation efficiency) is about what the running
  system costs.
- **BDE #65** is about what a build and the gates cost.
- **This report** is about what a change costs a reader and a verifier.
- **The Ontology** holds the meaning of the registry. F4 moves one fact into it.

None of the evidence calls for a new public pattern, page or permanent analysis tool.

## 12. Ranked shortlist

Ranked by strength of evidence first, then by benefit for the cost.

1. **Planted-violation fixtures for gate matchers** (F1). Five gate checks can be broken today
   without a failing test. Cost: a few small fixtures.
2. **`normalizeIpKey` spelling gaps** (F2a): hex-mapped, upper-case mapped and zone-on-mapped
   forms. Two of these are untested and one is mis-keyed. Cost: one function and its tests.
3. **Bind CED contract names to the code** (F2b). Today a rename leaves them silently stale.
4. **One owner for DAG short labels** (F4). This friction recurs in most registry goals.
5. **Bind the `llms.txt` section list to nav, or write down why it differs** (F5).
6. **Knip triage, then possibly a gate** (F6).
7. **Two or three property suites, with fast-check as an explicit dev dependency** (F3).
8. **Compiler query script and retrieval order** (F7, F8), measured by the deferred trial.
9. **Review of the two pipeline hotspots** (F9).

## 13. Rejected and deferred

| Idea | Decision | Why |
|---|---|---|
| Hosted or persistent code index (SCIP, graph database, vector index) | Rejected | It goes stale, cannot see `.svelte` files and duplicates the code. On-demand compiler queries answered every question here in about 5 s |
| Replacing the gate's regex scanner with the compiler | Rejected | No difference in gate outcome on the baseline |
| Consolidating the detected clones | Rejected | Each was a deliberate separate meaning or a readable adapter |
| Repository-wide mutation score, or a mutation gate | Rejected | Cost, equivalent mutants, and no target the evidence supports |
| Hotspot score or churn ratchet | Rejected | Squash history and feature growth make it unreliable as a number |
| ast-grep, Difftastic, jscpd | Deferred | Not installed. Only ast-grep has a plausible use (codemods), and no codemod is pending |
| A Codebase Evolution Efficiency pattern or page | Rejected for now | It would be a second taxonomy beside Cultivation |
| Agent trial | Deferred | Needs an approved budget (section 10) |

## 14. Proposed follow-up goals (not opened)

| Id | Goal | Benefit / cost | Acceptance | Constraints, dependencies |
|---|---|---|---|---|
| F1 | Planted-violation fixtures for the naming and architecture gate matchers | Gates that test themselves / small | Each of the 5 surviving gate mutants in `code-garden-80/mutate.ts` is killed | Tests only. `src/lib/*.gate.test.ts` is not a protected path |
| F2a | Fold hex-form and upper-case or zoned IPv4-mapped addresses in `normalizeIpKey` | Closes a rate-limit keying gap / small | The 3 cases from E6 and E7 are example tests, and the properties hold | Abuse domain. First check which proxies can deliver these forms |
| F2b | Check that CED contract strings name exported symbols | A rename can no longer leave them stale / small | Renaming `CRAWLABLE_QUERY` in code alone fails a test | Touches `src/lib/ced/` only |
| F3 | fast-check as an explicit dev dependency, with suites for the codec and IP keys | Generated cases for pure logic / one dependency, about 1 s of tests | Seeded and reproducible, and part of `bun run test` | Needs approval of the dependency |
| F4 | Short label held on the registry record; `DAG_SHORT_LABELS` removed | One owner / registry schema change | Adding a deep pattern edits only `registry.json` | Pattern-authoring rules. Check the Ontology impact |
| F5 | Bind or explain the `llms.txt` section list | One owner / small | A test fails when a public nav section is missing without a recorded reason | Decide first whether `/ontology`, `/studio` and `/workflows` belong in it |
| F6 | Knip: entries for documented diagnostics, triage of the 16 exports, then consider the default run in `validate` | Pruning by evidence / 9 s per run | Knip default run is clean, every removal is justified in its commit | No deletion on similarity or "unused" alone |
| F7 | Read-only compiler query script: references, rename preview, barrel-aware | Precise lookups in cloud sessions / small script | Matches the reference counts in section 4 | No index, no dependency |
| F8 | Retrieval order in `CLAUDE.md`, and sectioned reading of `naming.md` | Less context per task / docs only | `naming.md` is reachable by section with no loss of content | `CLAUDE.md` is protected and needs authorization |
| F9 | Locality review of `src/hooks.server.ts` and `ai/chat-orchestrator.ts` | Lower change cost in the two hottest files / review first | A written finding: split, or keep with reasons | No refactoring without its own goal |

## 15. Reproducing

From the repository root, after `bun install`, with the scripts from `code-garden-80/` copied to
a scratch folder (they take the repository path as an argument, or use `/home/user/v10r`):

```bash
git log --format='@%h %ad' --date=short --numstat origin/main > numstat.txt
git log --format='%h %s' origin/main > subjects.txt
bun graph.ts <repo>          # E1a, writes graph.json (about 4 s)
bun cmp.ts                   # E1a, regex vs compiler edges
bun refs.ts                  # E1b and E2, references vs grep (about 7 s)
bun history.ts               # E3 and E4, locality, hotspots, co-change
bun clones.ts 100            # E5b
bunx knip --reporter compact [--include exports,types,duplicates]   # E5a
bun rename.ts                # E8, in memory
# E6 and E7 need a detached worktree with node_modules linked:
git worktree add --detach <wt> 253e2b15 && ln -s "$PWD/node_modules" <wt>/node_modules
cp properties.test.ts <wt>/src/lib/__exp80/ && (cd <wt> && bunx vitest run src/lib/__exp80)
bun mutate.ts                # E7 (about 46 s). Each mutant is reverted after its run
```

The worktree, the property suite and every mutant were removed after the run.

## Sources

- Chen et al., *LocAgent: Graph-Guided LLM Agents for Code Localization*, ACL 2025: <https://aclanthology.org/2025.acl-long.426>
- Yu et al., *CodeNib: A Multi-View Data System for Serving Repository Context to Coding Agents*, arXiv 2607.25431 (preprint): <https://arxiv.org/abs/2607.25431>
- Sepidband et al., *How Should Agents See Code?*, arXiv 2611.07286 (preprint): <https://arxiv.org/abs/2611.07286>
- Parnas, *On the Criteria To Be Used in Decomposing Systems into Modules*, CACM 15(12), 1972
- Nagappan and Ball, *Use of Relative Code Churn Measures to Predict System Defect Density*, ICSE 2005: <https://www.st.cs.uni-saarland.de/edu/recommendation-systems/papers/ICSE05Churn.pdf>
- Petrović, Ivanković, Fraser and Just, *Practical Mutation Testing at Scale: A view from Google*, IEEE TSE 2021: <https://research.google/pubs/practical-mutation-testing-at-scale-a-view-from-google/>
- Anthropic, *Effective context engineering for AI agents*: <https://www.anthropic.com/engineering/effective-context-engineering-for-ai-agents>
- Claude Code, *Code intelligence*: <https://code.claude.com/docs/en/plugins/code-intelligence>
- SCIP: <https://github.com/sourcegraph/scip> · TypeScript compiler API: <https://github.com/microsoft/TypeScript/wiki/Using-the-Compiler-API> · ast-grep: <https://ast-grep.github.io/> · Difftastic: <https://difftastic.wilfred.me.uk/> · Knip: <https://knip.dev/> · jscpd: <https://jscpd.dev/> · fast-check: <https://fast-check.dev/>
