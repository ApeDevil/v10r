# Naming

One name, one concept. One concept, one name.

CLAUDE.md makes naming load-bearing — the codebase is meant to explain the system by
itself, which only works if a term means the same thing everywhere it appears. This file is
the authority for that vocabulary. `src/lib/naming.gate.test.ts` enforces the terms listed under
[Retired terms the gate enforces](#retired-terms-the-gate-enforces), read from this file; the
"Retired" column of the tables is the decision record (it names words that are retired *for a
concept* and may stay in use for others, so it is not matched). Everything else here is a
decision record you read before inventing a name.

For *translation* vocabulary (en/de/ru term lock, voice per locale) see
[`content/glossary.md`](../content/glossary.md) — a different file for a different job.

---

## Canonical terms

| Concept | Canonical name | Retired |
|---|---|---|
| The three-tier retrieval pipeline | `retrieval` | `rag`, `nRAG`, `rag-shared` |
| A user's authenticated login | `Session` | — |
| A browser signed in by a code it shows, approved on a signed-in device | **device sign-in** (`auth/device-sign-in.ts`); not *pairing* (`server/pairing/`) | — |
| An anonymous analytics visit | `analytics.sessions` row | analytics-local `Session` type |
| An AI model vendor | `provider` | — |
| An external notification transport | `channel` | `NotificationProvider`, `notifications/providers/` |
| An infrastructure service we depend on | `dependency` | monitoring `ProviderStatus` / `ProviderResult` |
| A capability a pattern needs the target project to run (relational database, key-value store, …) | **infrastructure need** (`InfrastructureNeed`, `INFRASTRUCTURE_NEEDS` in `pattern-library/schema.ts`; a record's `needs`) — named for the capability, never the product; v10r's product is the need's **binding** | `requires` / `PATTERN_REQUIREMENTS`, `requirement` (that word is retired for workload profiles too), product words as needs (`postgres`, `redis`, `cron`, `ai-provider`, `third-party-api`) |
| How strictly a pattern needs one | **need level**: `required`, `conditional` (with `when`), `optional` (with `why`), `implementation` (v10r's reference uses it, the pattern does not; with `why`) | `soft`/`hard` requirement, "nice to have" |
| A need that only one technology satisfies | a **pin** (`pinned`, with `why`) | `locked`, `hard dependency` |
| A technology a target names instead of a capability (`postgres`, `redis`) | **technology** (`TECHNOLOGY_NEED`); `target_infra` accepts need ids and technologies | `vendor`, `provider` (that is an AI model vendor) |
| What a registry record is, and what adopting it means | **entity kind** (`kind`, `ENTITY_KINDS`, `ADOPTION_SEMANTICS` in `pattern-library/schema.ts`): `pattern` (build it), `principle` (apply it), `workflow` (perform it) | `type`, `category` (that is navigation), "pattern" for a record that is a principle or workflow; implementation inventories, documentation views and showcases are not kinds — they are refs and evidence of a pattern |
| The compact name a deep record's adoption-DAG node prints (`/showcases/mcp`) | a **short title** (`short_title` on the record in `pattern-library/registry.json`; required on deep records, absent on light ones) | `short label`, `DAG_SHORT_LABELS` (the retired side map), `alias` |
| How one registry record relates to another | a **relationship**, one of four types (`RELATIONSHIP_TYPES`, `RELATIONSHIP_SEMANTICS` in `pattern-library/pattern-graph.ts`), each `{id, why}`: **builds on** (`builds_on`: a foundation that must be available; the target's own equivalent satisfies it), **composes** (`composes`: a **constituent** of the solution), **specializes** (`specializes`: a narrower realization that inherits its **generalization**'s invariants and applicable knowledge, never a second step), **references** (`references`: planning-neutral context). Builds on, composes and specializes are the **adoption relationships** (`ADOPTION_RELATIONSHIPS`); their inverses — built on by, part of, specialized by, referenced by — are derived, never authored | `depends_on`, `dependency` for a pattern edge (that is an infrastructure service), `requires`, `related`, `uses` |
| How necessary a constituent is | **constituent level**: `required` (always part of it), `conditional` (must be adopted when its `when` holds), `optional` (an enhancement that may be omitted even when its `when` holds); a condition's state is `satisfied`, `unsatisfied` or `unknown` and only the caller settles it | `soft`, `recommended`, `nice to have`; treating optional as conditional |
| Which decision a condition is | a **condition id**, named for the declaration that states it: `<whole>/composes/<part>` (`compositionCondition`) or `<declarer>/needs/<need>` (`needCondition`) in `pattern-library/pattern-graph.ts`; decisions are keyed by it (`ConditionDecisions`). A condition's **state** (`satisfied`/`unsatisfied`/open) is apart from **selection** (`select`: the caller adopts an optional part) | keying a decision by the constituent id; `enabled`, `on`, `toggle`; treating "satisfied" as "selected" |
| The three stages that turn a request into a plan | the **planner** (`pattern-library/planner.ts`): **discovery** (`discover`: candidates with **evidence** `name`/`capability`/`overlap`/`keyword`/`text`/`semantic`, ranked by `rankCandidates`), **selection** (`select`: `selected`, `ambiguous`, `insufficient` — candidates but no ownership evidence — or `unmatched`), **assembly** (`assemble`: the plan from the shared graph) | `matcher`, `resolver`, `ranker` for the whole; "retrieval" (that is the RAG pipeline) |
| Phrases that name the same engineering concept, used to widen discovery | a **technical synonym** (a stand-in label of one Domain Lexicon entry, applied by `lexicalExpansion` in `pattern-library/search.ts`) — discovery evidence, never ownership; a merely related term is a **keyword** (contextual term), not a synonym | `alias` (ids are never aliased), `thesaurus`, `synonyms.json` (replaced by `lexicon.json`, LE-1) |
| The one authored vocabulary of which words point at which canonical concept | the **Domain Lexicon** (`pattern-library/lexicon.json`, typed in `lexicon.ts`: `Lexicon`, a **lexicon entry** per target, each **label** with a **label kind** — `identifier`, `preferred`, `equivalent`, `hidden`, `broader`, `narrower`, `related`, `technology` — a language, a provenance and a status) — never a fact, an ownership or a permission | `glossary` (that is the translation term lock, `content/glossary.md`), `dictionary` (versioned attributes), `vocabulary file`, `synonym table` |
| What a lexicon entry points at | its **target** (`LexiconTarget`): a record id, a declared capability phrase, an infrastructure need or a technology, checked by the **canonical-reference adapter** (`resolveTarget`) | `concept id`, `lexicon id` (no shadow ids) |
| Finding which canonical concepts a request's words point at, as evidence | the **lexical resolver** (`resolveTerms` over a compiled **lexicon index**, `compileLexicon`, in `pattern-library/lexicon-resolver.ts`): per matched **span** a **span outcome** (`exact`, `resolved`, `ambiguous`, `contextual`), per request a **resolution status** (`resolved`, `ambiguous`, `insufficient`, `unmatched`, `refused`) — discovery evidence, never identity or permission | `lexical search`, `term lookup`, `matcher` |
| A label computed from its authority, never authored | a **derived label** (`derivedLabels`: record ids and titles, capability phrases, need titles, technologies) | `copied label` |
| One stand-in form that points at several targets on purpose | a declared **lexicon ambiguity** (`Lexicon.ambiguities`); undeclared, the same form on two targets fails the gate | `collision`, `homonym` as a name |
| The words that point at one record, as a reader sees them | the record's **lexicon projection** (`recordLexicon` in `pattern-library/lexicon-projection.ts`: a `ConceptLexicon` for the record and each capability it declares — preferred labels, **expressions**, **translations**, context terms, declared ambiguities; compact forms only counted), drawn as Anatomy's **Lexicon** section (`anatomyLexicon`, a list of **lexicon shelves**); the Atlas finder's **lexical note** (`finderLexicalNote`) says how the search read the request — lexical evidence, never a relationship | `synonyms panel`, `aliases`, `reading` (that is an Explorer perspective's) |
| Pattern discovery by meaning (embedding similarity) | the **semantic lane** (`pattern-library/semantic-index.ts`: a regenerable **semantic index** bound to a registry digest and a model) — evidence for candidates, never a second registry | `vector registry`, `semantic registry` |
| What could show a registry record works, and what it covers (POE Slice 5) | **pattern evidence** (authored `evidence[]` per record as `RegEvidence`; `PatternEvidence` once its record is attached; `PATTERN_EVIDENCE_KINDS` in `pattern-library/evidence/evidence-model.ts`) with its **scope** (`covers`: invariant keys, fully or `partial`, and `claims`); the **invariant key** (`<record>#<key>`) is an invariant's stable id; a reviewed **combined** group (`invariants[].combined`) is the only way several checks together verify one invariant; a check's runner is its **lane** (`vitest`, `bun` for a unit test with `runner: "bun"`, `playwright`, `live`, `review`); a lane's **run report** (`RunReport`, `running` then `finished`, one run id) is what `patterns:evidence` records, bound to the **execution snapshot** taken before the run | `test reference` for the whole; `EvidenceKind`/`EVIDENCE_KINDS` (Architecture Engineering's, a different vocabulary) |
| One investigation surface over one record, for humans and agents (POE Slice 6) | the **Pattern Explorer** (`pattern-library/pattern-explorer.ts` `explorePatterns`, the `explore_patterns` tool, its MCP App View, its human page inside Anatomy at `/ontology/<id>`; `/docs/pattern-library/explorer` is a permanent redirect kept for existing external links); its five **perspectives** (`EXPLORER_PERSPECTIVES` in `explorer-vocabulary.ts`: taxonomy, composition, dependencies, evidence, adoption); a page's **patterns shown here** (`patternsShownAt`, derived from showcase evidence) | `dependency explorer`, `ontology browser`, `view` for a perspective in prose (the tool argument is `view`) |
| The whole ontology drawn for people (`/ontology`) | the **Ontology Atlas** (the **Atlas**). Its semantic value is the **Atlas projection** (`AtlasProjection`, `atlasOf` in `pattern-library/atlas-projection.ts`: every record and relationship once, over `PatternGraph`). An **Atlas perspective** (`AtlasPerspective`, URL `perspective=`) is one way of drawing it: **Strata**, **Wheel**, **Plate**, **Constellation** (the four **stage perspectives**, one SVG **stage**) and **Anatomy** (one record opened). An **Atlas layout** (`AtlasLayout`) is one stage perspective's geometry and holds no meaning. A record in no relationship is **free-standing**; the layers of records beneath one are its **foundation depth** (`PatternGraph.foundationDepth`). The addresses are spelled in one place (`atlasHref`, `anatomyHref`). A first look starts at the **Atlas landmarks** (`atlasLandmarks`); the **Atlas pace** (`AtlasPace`: landmarks, neighbourhood, everything) is how far the reader has gone; each record's **focus tier** (`FocusTier`: sharp, previewed; else faint) is its degree of interest by distance from the focus | `view`, `mode`, `projection` or `layout` for an Atlas perspective; a bare `perspective` where the Explorer's five could be meant (say **Atlas perspective** or **Explorer perspective**; they never share a URL parameter: `perspective=` and `view=`); `isolated`, `orphan` or `unconnected` for free-standing in Atlas code; `graph view`, `ontology browser` |
| The generated record of what a check run actually reported | the **verification ledger** (`VerificationLedger`, `pattern-library/evidence/verification-ledger.json`, written by `bun run patterns:evidence` from the validate run's report and by `bun run patterns:live`); each **observation** (`LedgerObservation`, one per evidence and lane) carries a **content identity** (hash of the bounded file set and package versions it ran against), the covered invariants' text digests and the **observed** environment; what every reader sees is the **verification projection** (`VerificationProjection`, `verification-projection.json`, attached as `Registry.verification`) | `attestation`, `verifiedSha`, `verification.json` |
| A record's maturity computed from applicable evidence | **derived maturity** (`deriveMaturity`, `DERIVED_MATURITIES`: `planned`/`implemented`/`demonstrated`/`proven`); verification **health** (`HEALTH_STATES`: failed, incomplete, expected-failure, skipped, stale, not-run, unavailable, missing-file, invalid-observation, unverified-showcase, unscoped) is reported beside it, never folded in; an invariant's **status** is verified, partial, unverified or failing; what the derivation decided about one evidence is its **evidence decision** (`EvidenceDecision`, `EVIDENCE_DECISIONS`: `verifies`, `partially-verifies`, `supports-claims`, `demonstrates`, `unscoped`, or the health state that kept it from counting; worded by `EVIDENCE_DECISION_TEXT`), serialized by the projection, never reconstructed by a reader | `status`, `score`, a hand-set `maturity`; `applicable` as a reader's own reconstruction; a check "verified" (a check verifies, an invariant is verified) |
| How a historical telemetry subject relates to today's registry | its **lineage** (`historicalLineage`, `attributeUsage` in `pattern-library/reconciliation/lineage.ts`): `current`, `renamed`, `merged`, `split` (ambiguous), `retired`, `not-a-pattern`, `unknown` — analytics only | `alias`, `redirect`, `compat map` (no tool resolves an id through it) |
| A convention or principle that applies to records by scope instead of by edge | an **assumption** (`assumptions[]` on the registry root: `{id, applies_to: {ids?, categories?, code_under?}, why}`; `Assumes` for a platform convention, `Applies` for a principle) — never unconditional (D-05), never a step | `baseline`, a `depends_on` edge to the platform core, "always required" |
| The graph view every reader asks | the **pattern graph** (`patternGraph`, `graphOf` in `pattern-library/pattern-graph.ts`); what adopting records takes is an **adoption** (`adopt()`: steps, reasons, open constituents, generalizations, assumptions, needs) | `walker`, `topoSort` per reader, `adoptionNeeds` |
| A registry record's identifier | the concept's name in kebab-case — never the taxonomy location (no category prefix) or a product name; renamed without aliases, every change in `pattern-library/reconciliation/manifest.json` | `architecture-…`, `ui-…`, `databases-…` prefixes, old ids kept as redirects |
| The registry's content identity | **registry digest** (`registryDigest`, `pattern-library/registry-digest.ts`); the schema shape is the registry **format** (`REGISTRY_FORMAT`) | registry `version` (a hand-bumped string that never moved with the content) |
| One interactive experience offered through several exposures without restating it | a **portable experience**: its **experience contract** (`ExperienceContract` in `#lib/experiences/experience-contract.ts`: state, **actions**, **snapshot**, description); each way it is offered is an **exposure** (the website, WebMCP **site tools**, the experiences MCP and its MCP App, the picture and state links); a state travels as its **address** (the website URL, `experience-address.ts`) — a **handoff** is giving someone the address | `widget`, `embed` for the contract; `session`, `token` for a handed-over state; `release handoff` is Gate 2's term, not this |
| An experience whose whole state is a few named fields, its contract derived from them | a **parameter experience** (`parameterExperience()` in `#lib/experiences/parameter-experience.ts`); its fields are **parameters**; the six cases E1–E6 are the **reference experiences** (`reference-experiences.ts`) | `widget`, `tool form` |
| Which exposures the experience pages offer during a test | an **experimental round** (`R0`–`R5`, `experiment-rounds.ts`), **pinned** per browser session, or for one request by address (`?round=`, `ROUND_PARAM`; `pinnedBy: 'address' \| 'session'`); the operator's off switch is the **experiences surface** (`EXPERIENCES_SURFACE`) | `mode`, `phase` (Phase I/II name the project's stages, not a round) |
| The product browser's files for readers that do not run it, served next to each page | the **static publication** (`product-browser-publication.ts`): per state a **stage picture** (`<page>.png`), a **glyph picture** (`<page>.glyph.png`) and a **markdown page** (`<page>.md`), plus the **publication index** (`classes.md`); generated by `experiences:publication:build`, never by hand | `export`, `snapshot` (the contract's term), `og image`, `thumbnail` |
| The whole product browser in a few static files, for a reader that should not fetch a page per class | the **experience package** (`product-browser-package.ts`, format `v10r.experience-package/1`): the **package description** (`experience.json`), the **package document** (`experience.html`), the **glyph plate** (`glyph-plate.png`/`.svg`, every class's glyph on one picture, its cells the **plate regions**) and the **glyph models** (`glyphs.glb`, glTF 2.0, `glyph-models.ts`) | `atlas` (the Ontology Atlas), `manifest`, `bundle`, `sprite sheet` |
| One glyph alone as its original 3D geometry, in every form a host might use | the **glyph model files** (`glyph-model-files.ts`, C3D-01): `<page>.glyph.glb`, `.glyph.gltf` (buffer as data URI), `.glyph.mesh.json` (format `v10r.glyph-mesh/1`, plain numbers), the **glyph model viewer** document (`.glyph.html`, `glyph-model-viewer.ts`: WebGL turn and zoom, one report line per delivery stage) and its guide (`.glyph.md`); every form has the same **geometry digest** (`geometryDigest`, FNV-1a 32 over the primitives) | `reference glyph` ("reference" names the reference experiences), `fingerprint`, `export`, `asset bundle` |
| The whole product browser as one interactive 3D view built from the experience package alone | the **package browser** (`package-browser.ts`, runtime `package-browser-runtime.ts`, C3D-02): the **package browser document** (`package-browser.html`) and its guide (`package-browser.md`); each state's **layout** in `experience.json` (`stageLayouts`: the website's stage boxes per width) | `viewer` (the glyph model viewer shows one glyph), `app`, `embed`, `player` |
| The person who runs a deployment: Impressum provider, GDPR controller, DSA contact point | `siteOperator` (`#lib/server/legal`) | hard-coded identities on each legal page |
| The placeholder controller the privacy showcase renders instead of a real identity | `templateController` (`#lib/showcases/privacy`) | — |
| A job execution | `run` (owned by `jobs/`) | — |
| A Neon branch maintenance action | `branch operation` | `dbops` `Run*` |
| Which retriever produced a result | `RetrieverId` (field `retriever`) | `RetrieverLane` (field `lane`) |
| Which corpus a chunk came from | `RetrievalCorpus` | `RetrievalLayer` |
| Which build emitted a telemetry sample | `TelemetryOrigin` | `TelemetryLane` |
| Anonymous vs authenticated analytics | `lane` | — |
| A step-by-step pattern for real work, published as a tutorial at `/workflows/<slug>` | a **workflow page** (`WorkflowCard`, `#lib/workflows/catalog.ts`; tutorial bodies at `content/workflows/<category>/<slug>/<locale>.md`; i18n prefix `workflow_`), its downloadable example job folder `starter folder` (`buildStarterFolder`, `<slug>/starter/<locale>/`) and its hub section `workflow category` (`WorkflowCategoryId`: `office`, …). Not a registry record: a **workflow record** is a registry record of `kind: workflow` (a reusable procedure, e.g. `pim-sheet-transform`); bare `workflow` is fine where only one can be meant | a `showcase` (that is a live feature demo), `recipe` (that is the PIM transform recipe), calling a page a record or a record a page |
| Which registry records a workflow page applies (POE Slice 7) | its **pattern references** (`WORKFLOW_PATTERNS` in `#lib/server/workflows/pattern-references.ts`), in the registry's relationship meanings (`builds_on` foundation, `composes` part of the procedure at a level, `references` context); the derived reverse is **applied by** (`workflowsApplying`, the explorer's `dependencies.appliedBy`, a pattern page's "Applied by workflows") | `uses`, `related patterns`, a hand-kept reverse map |
| The brand-name pre-screen | `name check` (`server/name-check/`, `/showcases/name-check`, `/api/name-check`, `showcase_name_check_*`) | `clearance`, `brand search`, `viability` |
| One upstream the name check asks | `NameSource` (`name-check/sources/*.ts`) | `adapter` (that is `*.adapter.ts`), bare `source` |
| What a live name source's search reads that can change its answer — the result cache's key | `searchInputs` on `LiveNameSource` | `cacheIdentity` (`identity` is the assistant's), `fingerprint`, `derivation key` (that one is stored beside a derived output) |
| What a name source found | `NameMatch`, discriminated on `kind` (`trademark` · `company` · `domain` · `web`) | `sourceType`, `hit`, `result` |
| How far each name source got | `NameCheckCoverage` (`NameCoverageStatus`) | `availability`, `health` |
| The evidence summary of a name check | `NameConflictSignal` (`level` + `reasons`) | `risk score`, `verdict`, `safety` |
| A record's origin vs the user's scope | `jurisdiction` (on `NameMatch`) vs `territory` (on the query) | `region`, `market` |
| A sanitized client-facing projection | `Public<Concept>` | `<Concept>DTO` |
| The member area | `account` | `app`, `me` |
| What a visitor or user sends from `/feedback`, and its lifecycle | `feedback` (`#lib/server/feedback/`, `feedback.feedback`; the brief's "request" is not a code name — it already means an HTTP request, a `request id`, a `grant request`) | `request`, `ticket`, `issue` |
| What a piece of feedback is about | `category` (`FEEDBACK_CATEGORIES`: `feature` · `bug` · `improvement` · `general`) | `type`, `kind` (the shape is the same) |
| Where a piece of feedback stands | `status` (`FEEDBACK_STATUSES`, 8 states; `closed` carries a `close reason`: `rejected` · `duplicate` · `archived`); what the submitter sees is the coarse `submitter status` | `state` as a prop, `stage` |
| An admin's decision on untriaged feedback | `triage action` (`applyTriageAction`, `TRIAGE_TRANSITIONS`) | `transition` alone as a type name, `workflow` (that is `/workflows`) |
| The one development state at a time | `development slot` (`ACTIVE_DEVELOPMENT_STATUSES`, index `feedback_one_active_development_idx`) | `lock`, `lease` |
| What account erasure keeps of feedback that held engineering state | `engineering shell` (`ENGINEERING_STATUSES`, `erased_at`) | `tombstone` (that is retrieval's soft-delete), `anonymized` |
| An item's engineering record from Gate 1 on (branch, scope, report, release) | `development record` (`feedback.development`, `approveDevelopment`; Gate 1 is `development approval`, Gate 2 is `release approval`) | `ticket`, `job` (that is `#lib/server/jobs/`), `task` |
| What Gate 1 hands the maintainer to paste into a coding session | `development brief` (`renderDevelopmentBrief`) | `prompt` (that is the AI chat's), `instructions` |
| The agent's pasted account of its work | `implementation report` (`v10r-implementation-report/1`, `parseImplementationReport`); its claims are reported evidence, not verification | `result`, `attestation` |
| What Gate 2 hands the maintainer as the ship instruction | `release handoff` (`renderReleaseHandoff`) | `release brief`, `deploy order` |
| The ship script's pasted record of a ship | `shipping receipt` (`v10r-shipping-receipt/1`, `parseShippingReceipt`); not an authenticated attestation | `ship report` (that is the ship skill's prose), `proof` |
| How a release was confirmed | `release verification` (`live_version` · `maintainer`) | `verified` alone |
| One Gate 1 approval of an item, with its own branch | `development attempt` (`attempt`, `development_attempts`; branch suffix `-a<attempt>` from the second) | `run`, `try`, `iteration` |
| Which recorded report Gate 2 approves | `report revision` (`report_revision`, bumped per report) | `version` (that is the app version) |
| A report claim that rules a normal release out | `release blocker` (`releaseBlockers`, refusal `not_releasable`) | `gate failure` (the gate is the ship's) |
| The submitter's opt-in diagnostics | `technical context` (`FeedbackTechnicalContext`, `includeContext`) | `metadata`, `telemetry`, `diagnostics` |
| Which retriever produced a retrieval step's results | `RetrieverId` (`tier-1` · `tier-2` · `tier-3`, `types/retrieval-trace.ts`) | `engine`, `RetrievalEngine` (named here, never built; R-10), the step's `path` field |
| The panel workspace | `desk` → `dock` → `workspace` → `panel` | `workbench` |
| How the Desk's code and data reach the browser, unit by unit, and the record of it (AFS, #361) | **supply unit** (`SupplyUnitRef`: shell, catalog, panel, tool, code, data); the **supply log** (`SupplyLog`, `#lib/desk/supply-log.ts`) of **supply events** (`SupplyEvent`), written by the **supply producer** (`createSupplyProducer`) and read by the **supply inspector**; the playground's two **supply variants** (`SupplyVariant`: `eager`, `adaptive`) at `/showcases/supply/desk/{eager,adaptive}`; a panel's edits belong to its **document key**, not its instance id (`docs/afs/architecture.md`); a page's live log plus the logs of its earlier loads in the tab is a **supply recording** (`SupplyRecording`), kept across reloads by the **supply log history** (`createSupplyLogHistory`) and cut into steps by `recordedSteps` (`docs/afs/scenarios.md`); the pattern is **adaptive feature supply** (`adaptive-feature-supply`), its decisions discovery, supply, initialization, suspension and retention, and its findings page is `/showcases/supply` | `capability` (assistant capability), `activation` (AI rule), `trace` (AI turn), `inspector` alone (turn inspector), `lazy panel` |
| Per-user personalization storage | pgSchema `personalization` | pgSchema `app` |
| A Neon branch-operation row | `dbops.operation` | `dbops.run` |
| An overlay component | `Dialog` | `*Modal.svelte` |
| Sending a notification | `sendNotification` | `NotificationService.send` |
| Serving a public page as a file the build wrote | `static delivery` (`DYNAMIC_PUBLIC_ROUTES`, `staticDelivery` in layout data, `static-delivery-routes.ts`) | `SSG`, `static export` |
| What a request carries that the file of a page cannot answer | `request state` (`REQUEST_STATE`, `requestQuery`) | `reader state` (that is what a crawler may not walk) |
| Holding a link's data back from speculation because a function would answer it | `preload policy` (`governPreloads`, `dataPreloadIsFile`, `RENDERED_ADDRESSES`, `#lib/nav/preload-policy.ts`); its intent levels stay `PreloadIntent` in `preload.ts` | `prefetch guard`, `speculation rules` (that is the browser API) |
| How many request-state renders one instance does per window | `render budget` (`RENDER_BUDGET`, `admitRender`, `http/render-budget.ts`) | `admission control`, `render limit`; `budgets.json` (metrics), `QueryBudget` (round trips) |
| How many anonymous renders one instance does of one page declared dynamic, per window | `dynamic render budget` (`DYNAMIC_RENDER_BUDGET`, `admitDynamicRender`, hook `dynamicRenderBudget` in `http/render-budget.hook.ts`) | `admission control`, `page rate limit` (a `rate limit` counts a caller, this counts a page) |
| Who may spend which scarce resource, and how much: operation × caller class → open, bounded or refused | **resource entitlement** (`#lib/server/entitlement/`); the table is `RESOURCE_ALLOWANCES`, one cell an **allowance** (`Allowance`, its bounds `AllowanceBound`); who is asking is the **caller class** (`CallerClass`: crawler · public · registered · entitled · suspended, from `resolveCaller`); the one door is `admitOperation` (an `Admission`, charged to `budgetIdFor`) | `quota`, `tier` or `plan` (they imply a price), `access` alone (`resource access` is the MCP token check), `consent` (that is GDPR's), `grant` (that is `auth.grant`) |
| A failure that can repeat on every request, logged once per channel per interval | `repeated failure` (`logRepeatedFailure`, `errors/index.ts`) | `throttled log`, `log sampling` (sampling drops at random; this counts what it held back) |
| One project's resource units for one billing day, read from saved FOCUS charges with their coverage, billed and credit-covered cost kept apart | `billing units` (`unitDay`, `readChargeExport`, `unitTable`, `scripts/cost/billing-units.ts`) | `bill` (it is not an invoice), `usage report`, `cost dashboard` (read once, offline) |
| A synthetic day of v10r's traffic routed through the build and priced with its storage and builds against the daily targets | `daily cost model` (`checkDailyCost`, `modelDay`, `scripts/cost/daily-cost.ts`, `bun run cost:daily`); one synthetic day is a `modeled day` (`ModeledDay`, `MODELED_DAYS`), its traffic is counted per `request class` (`RequestClass`, `REQUEST_CLASSES`, `daily-workload.ts`); rates in `daily-rates.json`; its two targets are the **acceptance** target (T) and the **ambition** (C, one cent), judged apart; the per-run cost read from a settled day is the **settled factor**; how often releases land is a **release cadence** (`RELEASE_CADENCES`), averaged over seven days (`rollingAverages`); the most a lever may reach for a target is its **lever limit** (`LeverLimit`, `sensitivity`) | `forecast`, `bill` (it reads no billing record), `scenario` (that is the delivery scenario), `goal` (a Goal Driver issue), `stretch` (a pipe run in a glyph) |
| What an anonymous visitor may make the build do: every published address a file or a declared dynamic route inside its declared service work, and each bounded exception inside its ceilings | `access cost check` (`checkAccess`, `scripts/cost/access-cost.ts`, `bun run cost:access`); a route's allowed calls are its `anonymous service work` (`ANONYMOUS_SERVICE_WORK`); the sign-in, consent, discovery, security, rejection and keep-alive requests are `access cases` (`ACCESS_CASES`); the hosted surface's rows are `access and cost expectations` (`access-cost-expectations.test.ts`) | `anonymous probe` (the one-off #329 script), `entitlement test` (entitlement is the policy, this measures cost) |
| A billing day (08:00 → 08:00 UTC) as read, judged fit to measure one deployed revision | `settled window` (`classifyWindow`, `compareRevisions`, `scripts/cost/settled-window.ts`): `settled`, `partial` (read too early, fractional invocations or no storage line), `mixed` (more than one revision live) | `complete` (a billing unit's coverage), `final` |
| A measured walk's resources priced at a dated list and scaled by demand | `workload cost` (`workloadCost`, `resourcesOfWalk`, the engine `#lib/ced/workload-cost.ts`, its command line `scripts/cost/workload-cost.ts`; prices in `src/lib/ced/prices.json`) | `bill`, `forecast`, `invoice` (it applies no allowance or credit) |
| An illustrative month of page views turned into a walk for one way of delivering the page (file, cached render, render per view), priced by the same engine | `delivery scenario` (`DeliveryScenario`, `walkOfScenario`, `#lib/ced/delivery-scenario.ts`); shown in the `Cost Engineering Lab` on `/ced` | `simulation`, `calculator`, `cost estimate` (it is illustrative, not measured) |
| The page and menu entry that gather the engineering disciplines | **Foundation** (route `/foundation`, `DISCIPLINE_HREFS` in `#lib/nav/disciplines.ts`). `docs/foundation/` is its long form: the goals, principles and doctrines behind the same disciplines, reached from the page's Documentation button. One member is an **engineering discipline** | `Method` for the menu entry, a second foundation page |
| The Self-Expressive Project seen over time: its public page and the doctrine's garden sections | `Code Garden` (route `/code-garden`, i18n area `garden_*`, `GARDEN_PERSPECTIVES`; the doctrine read by `selfExpressiveDoctrine` from `docs/foundation/self-expressive-project.md`) | a second doctrine page, `code health score` (health is read from gates and review questions, not a score) |
| The portable discipline of source without comments by default, with essential exceptions and evidence-led pruning; in this repository its rule is the facet "Comment-free by default" | **Comment-Free Codebase** (record `comment-free-codebase`; rule in `docs/foundation/self-expressive-project.md` § Comment discipline, transfer in `comment-free-codebase-adoption.md`); the act on an existing codebase is **pruning** (Cultivation stage Prune) | `comments` (spoken for: the blog comments record), `self-documenting code` as the name, `comment cleanup` or `zero comments` (no count is a target) |
| The performed sequence that turns an existing codebase into a self-expressive one in bounded, behaviour-preserving increments (Discover, Name, Express, Encode, Prune, Verify, Cultivate), ending in Cultivation | **Self-Expressive Refactoring** (record `self-expressive-refactoring`, a workflow; procedure in `docs/foundation/self-expressive-refactoring.md`); one change in it is an **increment**; its stages Discover, Prune and Verify are the Cultivation stages of the same name applied to an area | `Codebase Evolution Efficiency` as a framework (#80 rejected a second taxonomy beside Cultivation), `legacy migration`, `rewrite` |
| The discipline of knowing, with stated confidence, that software was built right and is the right software: its public page and its canonical doctrine | **Software Assurance** (record `software-assurance`, `docs/foundation/software-assurance.md`; route `/assurance`, i18n area `assurance_*`, `ASSURANCE_PERSPECTIVES`; the doctrine read by `assuranceDoctrine`) | `QA` or `quality assurance` for the discipline (QA is a role and a process), `testing` for the whole of it |
| Did we build it right (conformance to a specification) and did we build the right thing (fitness for its use) | **verification** and **validation**, never one for the other; **testing** is a method that serves both; **evidence** is a result with its scope, provenance, freshness and limits | `V&V` in a name, `tested` for verified, `proven` for proved (registry `proven` is derived maturity, not proof) |
| Choosing the least costly evidence sufficient for a change's risk | **Risk-Proportionate Assurance** (record `risk-proportionate-assurance`; sections Risk factors, Evidence ladder, Decision guide of the canonical page) | `risk score`, `assurance level` as a number (nothing is scored), `risk-based testing` alone |
| Proving a specified property of a model with a machine-checked proof | **formal verification** (record `formal-verification`, a workflow; `docs/blueprint/testing/formal-verification.md`); a proof covers its **model**, and the code only through a stated **implementation linkage** | `proof` for a passing test, `verified` for a model-only proof |
| Where a piece of knowledge belongs by its responsibility: intention, declaration, implementation, evidence | `knowledge kind` (`KnowledgeKind`) | `layer` (spoken for: the seven-layer hierarchy) |
| A design that lets one ask grow beside one that bounds it, each turned into work per ask and priced by the same engine | `amplification example` (`AMPLIFICATION_EXAMPLES`, `AmplificationExample`, `#lib/ced/amplification.ts`; work per ask `AskWork`); shown on `/ced` beside the declared limits | `scenario` (that is `perf/scenarios.ts`; a delivery scenario is the lab's), `simulation`, `case` |
| An architecture decision's alternatives matched to the delivery and amplification examples that stand for them, priced by the same engine | `decision cost` (`decisionCosts`, `deliveryOf`, `examplesOf`, `#lib/ced/decision-cost.ts`); shown as `Cost at scale` on `/studio/architecture` and by `explore_architecture` with `include_cost` | `cost model` (that is the formula on the canonical page), `estimate`, `forecast` |
| The two Cost-Efficient Design lenses on resources per unit: the bytes that cross a boundary, and the work done on data | `data movement efficiency` and `data computation efficiency` (records `data-movement-efficiency`, `data-computation-efficiency`; section "Data movement and data computation" of the canonical page) | `DME`/`DCE` in a name (acronyms are words; the abbreviations stay in prose), `bandwidth optimization`, `performance` alone |
| The Cost-Efficient Design reading of what a kept datum is for: a count kept as an aggregate, every measure declared, unknown never zero | `data meaning efficiency` (record `data-meaning-efficiency`; section "Resource entitlement and data meaning" of the canonical page, beside `resource-entitlement`) | `metrics hygiene`, `data minimization` alone (that is GDPR's Art. 5 duty, one of its reasons), `reconciliation` (spoken for) |
| What one useful operation moved, by class of bytes, read against the ceilings | `movement census` (`readCensus`, `Transfer`, `ByteClass`, `CEILING_CLASSES`, `#lib/ced/movement-census.ts`) | `network log`, `waterfall` (the measurement it reads), `payload report` |
| Every operation of the repository with its trigger, resources, limits and verdict | the `cost exposure inventory` (`docs/foundation/cost-exposure-inventory.md`) | `cost audit` for the document (the audit is the work that produced it) |
| What an Anatomy address says about how one reader looks at the record: the open reading, the stage to go back to, the narrowing carried along | `anatomyReaderState` (`#lib/ontology/anatomy-reader-state.ts`; read in the browser for a file, on the server for a render) | `view state`, `page state` |
| What the browser applies to a file's shell from its own cookies | `device shell` (`deviceShell`) | `client theme` |
| The pageview a file-served page sends | `landing ping` (`initLandingPing`, `/api/analytics/journey/landing`) | `confirm ping` (that confirms a rendered page) |
| The part of a public page's address a non-interactive client may ask for | `crawlable address` (`CRAWLABLE_QUERY`, `crawlableAddress`, hook `crawlableAddressOnly`) | `canonical URL` (that is the `<link rel="canonical">` tag only) |
| Every analytics count in one UTC window with its unit, population, coverage and freshness, beside the Vercel cross-check | `measure comparison` (`compareMeasures`, `MeasureComparison`, `measureWindow`, `#lib/server/analytics/measure-comparison.ts`; doc `docs/blueprint/analytics/measure-comparison.md`); a session whose page ran our script is **script-confirmed** in copy (`human_confirmed_at` in the schema) | `reconciliation` (spoken for: registry lineage and the retrieval graph), `report`, `confirmed human`, `consent rate` (it is consent **coverage**) |
| Crawler hits not yet in Postgres | `bot-hit buffer` (`bufferBotHit` / `flushBotHits`, Redis list) | per-hit `recordBotHit` |
| The shared write-and-drain lifecycle of the buffered analytics counts (bot hits, rendered page requests): fold per instance, one RPUSH per interval, atomic take, return on a failed store, counted drops | `list buffer` (`createListBuffer`, `ListBuffer`, `ListBufferCoverage`, `#lib/server/analytics/list-buffer.ts`) | `queue` (the notification outbox is one), `outbox`, `telemetry lane` |
| Answered MCP keep-alive pings held in the instance and written as one counted `mcp.call_log` row with the instance's next row | `ping fold` (`createPingFold`, `PingFold`, `PING_FOLD_BOUNDS`, `isFoldablePing`, `#lib/server/mcp/telemetry/ping-fold.ts`) | `list buffer` (that one buffers in Redis on a timer), `sampling` (a folded row is exact, not sampled), `batch` |
| The version of a file a plan step was proposed against | `reviewed baseline` (`ProposedTarget`, field `target`) | a live read inside the replay |
| The durable per-step outcome of an approved plan | `step receipt` (`agent_proposal_step`, `ProposalStepReceipt`) | `executionResult` jsonb |
| The client-side lifecycle of one proposal | `proposal run` (`ProposalRun`, `ProposalRunPhase`) | `proposalBusy` |
| The deterministic assistant message an approval leaves in the thread | `execution receipt message` | the `[resumeFromProposalId:…]` resume turn |
| Anything the model may ask the application to do | `agent action` — a `TOOL_MANIFEST` entry; in code it stays a `tool` (`ToolDescriptor`) | `command`, `intent`, `operation` as a type name, a second `ActionRegistry` |
| Where an agent action runs | `executor` (`ToolExecutor`: `server` · `client`) | `surface` (that is which product part a tool belongs to), `side`, `target`, `runtime` |
| An agent action the user's browser executes and answers for | `client action` (`#lib/client-actions/`: `ClientActionContract`, `ClientActionResult`, `ClientActionRunner`, `ClientActionHandler`; `readClientActionResults` on the server) | `frontend tool`, `UI action`, `browser command`, `desk effect` (that is a server tool's consequence, with no result) |
| The risk of changing what is shown without changing stored data | `view` (`ToolRisk`) | `ui`, `navigate`, `ephemeral`, `safe` |
| The Desk's client actions, their scope and their capability | `arrange` (`desk:arrange`, `desk-arrange`, `DESK_ARRANGE_ACTIONS`, `mountArrangeHandlers`) | `layout` (the persisted tree owns it), `navigate`, `control`, `desk:view` |
| The three facts about a client action that are never merged | `requested` → `executed` → `confirmed`; only the status `completed` means all three | `dispatched`, `sent`, `done`, `success` as a status |
| The request that carries client action results back into the same turn | `continuation` (`ClientActionReading.continuation`) | `resume` (the retired proposal resume turn), `follow-up`, `round trip` as a name |
| A typed, declarative description of a solid — parameters, operations, outputs — that an assistant writes instead of code | `parametric model` (`ParametricModel`, `#lib/schemas/parametric-model.ts`; generator id `parametric-model`) | `scene`, `script`, `design`, `CAD model` |
| The ordered operations of a parametric model, each referencing only earlier ids | `feature graph` (`operations`; one `operation`, discriminated on `op`) | `node graph`, `steps`, `commands` |
| A shareable URL whose fragment carries a whole parametric model (`m1.` + base64url deflate) | `model link` (`encodeModelLink`, `decodeModelLink`, `/3d/view#…`) | `share id`, `permalink`, `model id` (nothing is stored to refer to) |
| The stateless parametric modeling MCP service at `/api/mcp/3d` | `MCP 3D` (identity `v10r-mcp-3d`; registry `modelingRegistry`) | `3D MCP`, `CAD MCP`, a Pattern MCP tool |
| The opt-in Pattern MCP for a signed-in account through an application it authorized (`/api/mcp/patterns`, scope `mcp:patterns:read`) | `authorized Pattern MCP` (`PATTERN_READ_SERVICE`, identity `v10r-mcp-patterns`, `createPatternReadEndpoint`); its bounds are an **allowance ledger** (`AllowanceLedger`, charged by `CHARGE_ALLOWANCE_SCRIPT`) | `private` (that is the bearer surface), `premium`, `trusted` (that is the `entitled` class) |
| The opt-in site-wide bounds on new OAuth client registrations and new application authorizations: a per-address attempt throttle, a concurrency bound and a daily count only successes draw from | `OAuth issuance controls` (`OAUTH_ISSUANCE_CONTROLS`, `MEASURED_OAUTH_ISSUANCE_LIMITS`, `createOAuthIssuanceControls`, `oauthIssuanceOf`, `TAKE_ISSUANCE_SCRIPT`; each admission holds a **lease**; `auth/oauth-issuance-controls.ts`) | `quota` (that is the per-account allowance), `DCR limit` (that is the per-IP plugin limit), `cap` alone |
| The compact quantized mesh an MCP App draws when it cannot run the kernel | `preview mesh` (`encodePreviewMesh`, format `v10r-preview-mesh@1`) | `thumbnail`, `lod`, `proxy mesh` |
| The signed record that lets the AG-UI endpoint admit its own server tool result when a client replays it | `tool result ticket` (`issueToolResultTicket` / `checkToolResultTicket`, `ai/ag-ui/tool-result-ticket.ts`; carried as the `TOOL_CALL_RESULT` `messageId`; a `security/ticket.ts` ticket) | `seal` (that is encryption), `receipt` (that is a proposal step's outcome), `signature` as the name |
| One AG-UI request and its event stream | `AG-UI run` — always qualified, the protocol's word (`AgUiRun`, `readAgUiRunInput`, `serveAgUiRun`, inside `ai/ag-ui/`); a bare `run` stays the job execution | `turn` for the AG-UI side (the turn is the orchestrator's, which the run carries) |
| The step after which a deskbot turn stops for a decision | `approval boundary` (`stoppedAtApproval`) | — |
| How an approved step is undone | `recovery` (`ProposalStepRecovery`: `revision`/`soft_delete`/`rename_back`/`created`/`none` — the same kinds a `StepRecoveryPoint` carries) | model-authored `rollback` text |
| What undoing one executed step needs, captured when it ran | `recovery point` (`StepRecoveryPoint`, column `agent_proposal_step.recovery`) | `rollback data`, `snapshot` (that is a `revision`) |
| Undoing a plan that ran, and its per-step evidence | `revert` (`revertProposal`, `revert_status`, `POST …/revert`) and `revert receipt` (`agent_proposal_revert_step`) | `rollback` (there is none — compensation is not atomic), `undo` as a type or route name (it is the button's word) |
| The database or transaction a domain mutation runs on | `handle` (`DbHandle`) | — |
| What the daily cron sweep runs | `jobsDueOn` (`/api/cron/due`) | one `vercel.json` entry per job |
| The MCP demo-state domain module | `src/lib/server/mcp/demo/state.ts` | `mcp/demo/service.ts` |
| The registry of pattern MCP *tools* | `src/lib/server/mcp/patterns/tools.ts` | `mcp/patterns/registry.ts` |
| The one bridge from a tool registry to the official MCP SDK server, shared by stdio and HTTP | `tool server` (`mcp/tool-server.ts`, `createToolServer`; a surface's self-description is `McpServerIdentity`) | `transport` (the SDK owns the transports), `protocol layer`, `mcp/protocol*.ts` (the retired hand-written modules) |
| The stdio server with the SDK inlined, the file the container runs | `stdio bundle` (`mcp/server.bundle.js`, built from `mcp/stdio-server.ts`, started by the registered entry `mcp/server.ts`; `mcp:bundle:build` / `mcp:bundle:check`) | `dist/`, `build` |
| The showcase Redis key namespace | `SHOWCASE_CACHE_PREFIX` / `assertShowcaseCacheKey` | cache-local `SHOWCASE_PREFIX` |
| The design system's icon size scale | `iconSize` (`styles/tokens.ts`) | sidebar-local `iconSize` |
| The sidebar's computed icon width | `sidebarIconSize` | `iconSize` |
| Formatting a date for a reader | `formatDate(date, locale)` from `#lib/i18n` | five page-local `formatDate`s |
| The Cloudflare account id | env `R2_ACCOUNT_ID` | `CLOUDFLARE_ACCOUNT_ID` |
| An AI-domain error | `AiError` / `AiErrorKind` / `classifyAiError` / `safeAiMessage` | `AIError`, `classifyAIError`, `safeAIMessage` |
| Retrieval's admin overview | `RetrievalOverviewStats` / `RETRIEVAL_PAGE_SIZE` | `RAGOverviewStats`, `RAG_PAGE_SIZE` |
| Reading a CSS custom property at runtime | `getCssVar` | `getCSSVar` |
| The tabbed chart/data/code demo wrapper | `VizDemoCard` | mcp-local `DemoCard` |
| A measured segment of one request | `span` (`RequestTiming`, `http/request-timing.ts`) | — |
| A level in the cache hierarchy | `CacheTier` (`local` / `shared` / `origin`) | `CacheLayer`, `CacheStore` |
| Work that runs after the response | `deferAfterResponse` (`platform/after-response.ts`) | a bare `waitUntil` at each call site |
| Work streamed inside a response body | `safeDeferPromise` (`http/defer.ts`) | — |
| A dependency we have stopped calling | `breaker` (`resilience/breaker.ts`); it is **open** when calls are refused | `cooldown` outside the AI domain, `fuse`, `tripwire` |
| A cap on concurrent calls to one dependency | `bulkhead` (`resilience/bulkhead.ts`) | `pool`, `semaphore`, `throttle` |
| Refusing optional work under pressure | `shed` (`resilience/shedding.ts`, `admit()` returns a reason) | `drop`, `reject`, `throttle` |
| The remaining latency budget of a request | `Deadline` (`http/deadline.ts`); slices come from `child()` | `timeout`, `budget` on its own |
| The client having stopped listening to a response | `cancellation` (`startCancellation` in `http/cancellation.ts`: the body's `cancel()` joined with `request.signal`; `TurnHooks.signal`, `onCancellation`) | `abort` (the SDK's word for any fired signal, the timeout included), `disconnect`, `stop` on the server |
| Counting one request's database round trips | `QueryCensus` (`db/query-census.ts`) | `QueryLog`, `QueryTracker`, `QueryCounter` |
| The normalized form of a statement | `shape` (`queryShape`) | `fingerprint`, `signature`, `template` |
| Round trips one operation may make | `QueryBudget` (`db/query-budget.ts`) | `QueryLimit`, `QueryQuota` |
| One adverse condition, measured | `scenario` (`perf/scenarios.ts`) | `benchmark`, `case`, `situation` |
| Where each system runs | `LocalityRow` (`perf/locality.ts`) | `RegionMap`, `DeploymentMap` |
| A separately deployed process the app calls over HTTP | `external service` — first-party or a vendor's; the reference is `services/runtime-lab`, shown at `/showcases/external-service`, recorded as `external-service-runtime` | `sidecar` (the JSONB i18n column), `microservice`, `upstream` as a type, `dependency` (infrastructure we run on) |
| The deployed reference external service | `runtime lab` (`services/runtime-lab`, binary and compose service `runtime-lab`, Render `v10r-runtime-lab`) — named for its role, a second runtime v10r runs and measures; the domain it evaluates is order-lifecycle rules (`order.rs`). The *External Service Lab* is the showcase page that calls it | `order-rules` (that names the domain it evaluates, not the deployable), `sidecar` |
| One named, server-configured place an external service is reached | `service target` (`ServiceTargetId` = `local` · `remote`; `ResolvedServiceTarget` with `setup` = `configured` · `unconfigured` · `misconfigured`) | `environment` (`$app/env`, GitHub environments), `endpoint`, `host` |
| How one external-service call ended | `ServiceCallOutcome` = `ok` · a `ServiceFailureKind` · `unconfigured` · `misconfigured` (nothing sent) | `status` (that is the service's `/v1/status`), `health`, `error` |
| The correlation value one call carries across processes | `request id` (`x-request-id` header, `requestId` field; the same concept as `ai.turn.request_id`) — not `auth/grant-requests.ts`'s `requestId`, which is a grant-request row id | `correlationId`, `traceId` (OpenTelemetry's word) |
| The app-side code that calls one external service | `service client` (`callService` in `client.ts`; its overhead is `clientMs`) | `adapter` (that is `*.adapter.ts`, the env reader beside it), `gateway`, `proxy` |
| A named, server-owned request body the lab can send | `preset` (`EvaluationPresetId`, `EVALUATION_PRESETS`) | `scenario` (that is `perf/scenarios.ts`, one adverse condition) |
| A service build's semantic version | `release` (`StatusResponse.release`, Cargo's version = the spec's `info.version`; `CONTRACT_RELEASE` is the one this app was built against) — names the contract too: releases sharing major.minor share one contract | `version` (the optimistic-concurrency counter) |
| Release → contract digest, append-only | **contract release record** (`services/runtime-lab/contract-releases.json`, `releaseRecordProblems`) | `changelog`, `version history`, `lockfile` |
| How a running service's contract relates to the app's | **contract skew** (`ContractSkew` = `none` · `service_ahead` · `service_behind` · `breaking` · `unknown`; `contractSkew()`) — a diagnosis, never a gate | `compatibility check`, `version mismatch`, `drift` (that is the build-time mirror check, `contractDrift()`) |
| The service credential being rotated out, still accepted | `SERVICE_TOKEN_PREVIOUS` — the key ring's `_PREVIOUS` convention | `SERVICE_TOKEN_NEXT`, `OLD_TOKEN` |
| The top-level area for engineering a system before building it | **Studio** (`/studio`, `#lib/studio/catalog.ts`); its sections are **Studio areas** (`StudioArea`), each with **modes** (`StudioMode`) | `tools`, `lab` (that is a measured experiment), `workbench` |
| The first Studio area: the decision discipline for where work runs, how parts talk, where data lives and how it ships | **Architecture Engineering** (`pattern-library/architecture-engineering/`, `/studio/architecture`, registry `architecture-engineering`) | `architecture advisor`, `architecture AI` |
| One versioned architectural decision with its alternatives, ordered rules and evidence | **decision record** (`ArchitectureDecision`, catalogue `decisions.json`, `DECISION_CATALOG`) — after ADR/MADR | `ADR` in code, `policy`, `strategy` |
| The facts a recommendation is computed from | **workload profile** (`WorkloadProfile`, factors `WORKLOAD_FACTORS`, value `unknown` = not known); a named one is a **workload example** (`WORKLOAD_EXAMPLES`) | `scenario` (that is `perf/scenarios.ts`), `preset` (the runtime lab's request bodies), `requirements` |
| What Explore returns for one decision | `DecisionOutcome` (`basis` = `rule` · `fallback`), all of them an `ArchitectureRecommendation` | `evaluation` (the runtime lab's word), `score`, `verdict` |
| The editable description of a system's components, zones and connections | **architecture model** (`ArchitectureModel`; positions live apart in `ArchitectureLayout`; on disk an `ArchitectureFile`) — always qualified, because a bare `model` is an AI model | `diagram` (that is the projection), `graph`, `topology` |
| A deployable or managed part in an architecture model | **component** in copy, `ArchitectureNode` (kind `NodeKind`) in code — `node` is xyflow's word for its rendering | `service` (that is one kind of component), `box` |
| A static check result on an architecture model | `ArchitectureFinding` (code, fixed `FindingSeverity`, `FindingCategory` with `security` apart) | `CompositionDiagnostic` (that is the 3D product-composition word), `lint`, `issue` (that is a parser `ModelIssue`) |
| One of six comparable architecture profiles (minimal static … distributed multi-region), each an architecture model plus its session work, standing capacity, allowances, cost units, failures and assumptions; alternatives, never ranks | **reference architecture** (`ReferenceArchitecture`, `referenceArchitectures()`, ids `REFERENCE_ARCHITECTURE_IDS`, `pattern-library/architecture-engineering/reference-architectures.ts`); whether v10r runs a component today is its **component realization** (`deployed` · `hypothetical`); the work one reading session puts on it is its **session work** (`SessionWork`), what runs with no visitor its **standing capacity** (`StandingCapacity`) | `stage`, `tier`, `level`, `maturity` (they rank; and `stage` is spoken for by the glyph unfold and the Atlas), `blueprint` (the docs directory) |
| An established way to add useful capacity, with triggers, costs, risks, counterexamples, alternatives and its reverse | **scaling strategy** (`ScalingStrategy`, `SCALING_STRATEGIES`, `scaling-strategies.ts`); the constraint it answers is a **capacity constraint** (`CapacityConstraint`: performance · safety · economic · capability) | `pattern` (a registry record says how; a strategy says when), `tactic` |
| A justified move between two reference architectures, with observable criteria and a way back | **capacity transition** (`CapacityTransition`, `capacityTransitions()`, `capacity-transitions.ts`; each **transition criterion** `TransitionCriterion` with an optional `CapacityRange`) | `upgrade`, `migration` (a migration is the data step), `threshold` alone (a range is where a cost step begins, not a target) |
| Where a capacity number came from | **capacity evidence kind** (`CapacityEvidenceKind`: observed · measured · documented · modelled · theoretical · unknown, `capacity-evidence.ts`); a dated provider quota is a **provider allowance** (`PROVIDER_ALLOWANCES`) | `EvidenceKind` (that classifies support for a decision), `limit` alone (an app limit is a budget) |
| The discipline of choosing, simplifying and evolving an architecture by its demand, constraints and evidence | **Scale-Appropriate Architecture** (record `scale-appropriate-architecture`, `docs/foundation/scale-appropriate-architecture.md`; the abbreviation SAA stays in prose) | `scalability` for the discipline (it is the page's name), `SAA` in a code name, `maturity model` |
| What one unit of demand is: a reading session, a write action, an agent tool call, a crawler fetch | **workload class** (`WorkloadClass`, `WORKLOAD_CLASSES`, `#lib/scalability/demand-mix.ts`); its work on a reference architecture is its **class work** (`ClassWork`, `ClassWorkEntry`); units a month per class plus the peak-to-average ratio is a **demand mix** (`DemandMix`, examples `DEMAND_MIX_EXAMPLES`) | `scenario` (that is `perf/scenarios.ts`), `workload profile` (that is the recommendation's facts), `traffic` alone |
| The levers a scaling strategy pulls on a reference architecture without changing its topology | **architecture variant** (`ArchitectureVariant`, lever `VariantLever`, `VARIANT_LEVER_STRATEGIES`) | `variant` alone where Studio's model variants could be meant, `config` |
| One reference architecture under one demand mix, read in six perspectives (Demand, Flow, Capacity, Economics, Resilience, Evolution) | **scale evaluation** (`evaluateScale`, `ScaleEvaluation`, `#lib/scalability/scale-evaluation.ts`); how far the mix may grow before a resource binds is its **headroom factor**; the least of them the **bottleneck** (`Bottleneck`, with `candidates`); offered demand ends **served**, **refused**, **degraded** or **unsupported**; what a spent allowance does is its **allowance consequence** (`AllowanceConsequence`) | `simulation` (it computes, it does not simulate events), `max users`, `capacity` alone for the headroom factor |
| Two reference architectures at the same demand mix, and the multiple of it where they cost the same at the reader's hourly prices | **scale comparison** (`evaluateAcrossArchitectures`, `compareVariants`, `breakEven`, `StandingHourPrices`, `#lib/scalability/scale-comparison.ts`) | `forecast`, `estimate`, `ROI` |
| Every reference architecture under one demand mix, read down to what a choice between them needs: classes served, share of demand served, bottleneck and headroom factor, list-price month, standing parts, transition criteria in both directions, limits nobody states | **architecture fit** (`architectureFits`, `ArchitectureFit`, `#lib/scalability/architecture-fit.ts`); shown as `Fit at scale` on `/studio/architecture` and by `explore_architecture` with `demand` | `ranking`, `score`, `recommendation` (that is the decision engine's answer), `capacity plan` |
| What a reader sets in the bottleneck laboratory on /scalability: a reference architecture, an illustrative demand mix grown by a factor, and the levers of an architecture variant; and the try of each scaling strategy on it | **laboratory setting** (`LaboratorySetting`, `readSetting`, `#lib/scalability/bottleneck-laboratory.ts`) read into a **laboratory reading** (`LaboratoryReading`); each strategy tried on it is a **mitigation** (`MITIGATIONS`, `mitigationVariant`) | `config`, `scenario`, `simulation` |
| The six reference architectures at equal reading sessions, priced by the one CED engine, with what it cannot price counted | `reference architecture cost` (`architecturesAtScale`, `walkOfSessions`, `countedLines`, `degradationOrder`, `#lib/ced/reference-architecture-cost.ts`); a total is `complete` or `partial` (`coverage`) | `TCO`, `bill`, `forecast` |
| A model derived from another, with the reason recorded | **variant** (`deriveVariant`, `derived_from`, `change_reason`); the original is its **baseline** | `fork`, `branch` (that is a Neon branch), `version` |
| A v10r experiment that measures an architectural trade-off, or the stated gap where none exists | **evidence lab** (`EVIDENCE_LABS`) | `benchmark` (one lab is not a benchmark suite), `scenario` |
| A deliberate, labelled failure demonstration | `drill` (`ServiceDrillId`) — changes only what the caller sends | `fault injection`, `chaos`, `simulation` |
| A rule's "no" to a valid request | `refusal` (`RuleRefusal`, `outcome: "refused"`) — an answer, not an error; a submission the lab turns away before calling anything is a `rejection` (`LabRejection`) | `error` for either |
| An administrator's saved credentials + model for one AI vendor | `provider connection` (`ai.provider_connection`, `ProviderEntry` once loaded, `PublicProviderConnection` on the wire) | `AiSettings`, `ProviderConfig`, `ProviderCredentials` |
| An administrator's saved credentials for one external name-check vendor | `source connection` (`name_check.source_connection`, `NameSourceConnection` once opened, `PublicNameSourceConnection` on the wire) | `provider connection` (that is the AI one), `NameCheckSettings`, `SourceCredentials` |
| One external company behind a name source | `vendor` (`NameSourceVendor` = `euipo` · `tavily` · `brave`; `webSearchVendor` picks one) | `provider` (an AI model vendor, exactly one thing) |
| The admin's probe of one saved or draft connection | `connection test` (`ai/connection-test.ts` for a provider/model, `name-check/connection-test.ts` for a vendor) | `health check`, `ping`, `verifyConnection` (that one is the showcases' backend probe) |
| An optimistic-concurrency counter on a row | `version` (`mcp.demo_state.version`, `ai.provider_connection.version`, `name_check.source_connection.version`) | `revision` — which is a *stored snapshot row* (`blog.revision`, `desk` `fileRevision`), never a counter |
| AES-256-GCM over a caller-supplied key | `encryptAesGcm` / `decryptAesGcm` (`security/aes-gcm.ts`) | `notifications/crypto.ts` `encrypt`/`decrypt` |
| A sealed secret's state under the deployment's key ring | `KeyStatus` `none` · `ready` · `undecryptable` (`openSecret` in `security/aes-gcm.ts`; one declaration for every table that holds an envelope) | `SecretStatus`, `keyState` |
| What a person typed into a form, kept in the browser until they submit | **form draft**: `createFormDraftStore` (`state/form-draft.ts`), `createFormDraftRecovery` (`state/form-draft-recovery.ts`), `createFormDraft` (`state/form-draft.svelte.ts`); a stored draft that differs is an **offer** (`DraftRecoveryNotice`), a drafted field with a newer value on the form is **contested** | `autosave` (that is the desk's server save queue), `form snapshot` (SvelteKit's `snapshot` is history-scoped) |
| Asking before a navigation that would lose work | **leave guard**: `guardUnsavedChanges`, `leaveDecision` (`state/leave-guard.svelte.ts`) | `unsaved-changes prompt`, `beforeunload handler` |
| Where the content of a tool's result comes from | **result origin**: `ToolResultOrigin` `system` · `user` (`TOOL_MANIFEST.resultOrigin`, `resultOriginOf`) | `trust level`, `taint` |
| Whether a tool can move data out of the deployment | **reach**: `ToolReach` `internal` · `external` | `egress`, `network access` |
| A user-origin tool result as the model reads it | **untrusted-content boundary**: `<untrusted-content source="…">`, `wrapUntrusted`, `withUntrustedBoundary`, `boundHistoryToolResults` (`ai/untrusted-content.ts`) | `sanitizer` (that is `utils/markdown.ts`), `quarantine` |
| A question with the facts its recorded turn must show | **eval case** (`EvalCase`, `ai/eval/eval-case.ts`); the committed set is the **golden set** (`golden-cases.json`) | `test prompt`, `benchmark` (that is `pattern-library/bench/`, retrieval accuracy) |
| One deterministic check of a recorded turn | **grader** (`grade`, `ai/eval/graders.ts`) over a `GradedTurn` | `judge` (a model grading a model, which v10r does not do) |
| The pass rate an eval run must hold | **floor** (`baseline.json`, `checkFloor`) — a ratchet like the perf ceilings | `threshold`, `target` |
| Search params read and written through one typed spec | **URL state**: `UrlParam`, `urlParam.*` codecs, `readUrlState` / `writeUrlState` / `urlStateHref` (`state/url-state.ts`); `createUrlState` with write mode `navigate` · `shallow` (`state/url-state.svelte.ts`); a route's spec is `<page>ListParams` in `list-params.ts` | `query state`, `search state`, `syncUrl`, `buildUrl` |
| The keys a deployment opens envelopes with — `ENCRYPTION_KEY` seals, `ENCRYPTION_KEY_PREVIOUS` only opens | **key ring**: `EncryptionKeyRing` (`security/aes-gcm.ts`), read once by `getEncryptionKeyRing()` | `keychain`, `keyset`, `key store` |
| The 8-hex fingerprint an envelope names its key by | **key id** (`kid`, `keyIdOf`) | `key version`, `key name` |
| Moving envelopes onto the current key | **re-seal**: `resealEnvelope`, `resealEnvelopes`, job `encryption-reseal` | `re-encrypt`, `rotate` (rotation is the operator's ring change; the job only re-seals) |
| Catalog rows put in the prompt before generation for a "where is…" question | `navigation grounding` (`wantsNavigation`, `<catalog-results>`, the `navigation` capability) | `nav search`, `pre-search`, `catalog prefetch` |
| What the assembly hands the tools so they do not redo its work | `seed` (`docsSeed`, `catalogSeed` on `RetrievalToolOptions`) | `cache`, `prefetch`, `warm` |
| The rule that a tool-mounted turn's last allowed step answers | `answerOnLastStep` (`ai/policy/step-budget.ts`) | `finalStepNoTools`, `forceAnswer` |
| A turn's failure as the client receives it | `error frame` before any content (`aiErrorFrameText`, text `[kind] message`); `turnError` metadata after content (`TurnError` in `#lib/types/ai-error.ts`) | `streamError`, `partialError`, an `error` frame after text |
| What the status row says the live turn is doing | `turn progress` (`turnProgress` → `retrieving` · `catalog` · `generating`, `awaitingAnswer`; `composites/chatbot/turn-progress.ts`) | `typing indicator`, `loading label`, `phase` (taken by the panel's `open`/`minimized`) |
| One user message and the assistant message it produced | `turn` (`ai.turn`, keyed by the assistant `message_id`) | `exchange`, `round`, `request` (an HTTP request, or a provider request) |
| The recorded account of a turn — live-partial, persisted, or a recorded demo | `turn trace` (`TurnTrace`, `TurnTraceSnapshot`, `#lib/types/turn-trace.ts`; `createTurnRecorder` in `ai/trace/recorder.ts` is its one author) | `pipeline events`, `telemetry` (the usage columns alone), `probe` (a second run) |
| One provider request of a turn (attempt × step) | `model call` (`ai.model_call`, `ModelCallRecord`, `callStart`/`callEnd`) | `conversation_step`, `conversationStep`, bare `step` |
| One tool `execute` of a turn | `tool execution` (`ToolExecutionRecord`; the row stays `ai.tool_call`) | `tool run`, `invocation` |
| One provider of the turn's rotation, tried in order | `attempt` (`AttemptRecord`, `attemptStart`/`attemptEnd`; `streaming-turn.ts` `TurnAttempt`) | `retry`, `fallback` on its own |
| What the assistant is told about the user's situation (page, desk panels, layout, workspace, granted scopes, locale, visibility ceiling) | `awareness` (`TurnAwareness`; site-awareness and desk-awareness are its two surface profiles) | `environment` (collides with `$app/env` and the runtime environment), `context` on its own |
| Retrieved or indexed material a turn draws on | `grounding` (`GroundingSource` per corpus/index, `GroundingItem` per candidate, `GroundingSourceId`) | `knowledge`, `evidence`, `lane` per corpus |
| Where an item stands relative to the answer | `TurnItemState`: `available` → `considered` → `included` → `executed` → `cited` — inclusion never claims influence | `used`, `relevant`, `chosen` |
| The showcase section that opens one recorded turn | `turn inspector` (`/showcases/ai/{chatbot,deskbot}#orchestration`, `TurnInspector.svelte`, `TurnTree`/`TurnItemDetail`/`TurnSourcePicker`, the pure projection `#lib/showcases/ai/inspector.ts`) | `probe`, `x-ray`, `galaxy`, `context orchestration` (the old second-run section), `replay`/`TracePlayer` (the retired frame scrubber) |
| The proposal a deskbot turn stopped on, as its owner reads it back | `turn proposal` (`TurnProposal` on the trace's read side, resolved by `proposalId` through `resolveTurnProposal`; the inspector's `proposal` group) | `plan` on its own (the model's `desk_propose_plan` input), `approval` (the door, not the record) |
| One turn as the inspector reads it — the trace plus the question, the answer and the profile | `InspectedTurn` | `TurnFixture`, `ReplayTurn` |
| What the supply inspector draws from a supply log (AFS, #361) | the **supply inspector** (`/showcases/supply/inspector`, `SupplyInspector.svelte`) draws the **supply picture**: one `SupplyFrame` per step (`pictureFrames` in `#lib/showcases/supply/supply-picture.ts`), one `SupplyCard` per copy or unit in one of five **places** (`SUPPLY_PLACES`: desk, server, network, storage, runtime); how a file arrived is its **delivery** (`classifyDelivery`: transfer, reuse, revalidation, failed, unknown), derived by the inspector from the browser's sizes, never taken from the producer's claim; how sure a card is, is its **supply evidence** (`SupplyEvidence`: observed · inferred · unknown · simulated), not pattern evidence nor a capacity evidence kind | `trace` (that is `TurnTrace`), `inspector` alone (the turn inspector), `cache hit` (a reuse whose store is unknown is not a hit) |
| When feature supply is worth changing (AFS, #361) | the **supply adoption rules** (`supply-adoption-rules.json`, evaluated by `adviseAdoption` in `#lib/showcases/supply/supply-adoption.ts`): per **supply group** (`SupplyGroup`, tools alike in size and use) one **adoption advice** (`AdoptionAdvice`) for each **adoption decision** (`ADOPTION_DECISIONS`: discovery, code, data, initialization, suspension, memory, storage), with an **adoption outcome** (`leave-unchanged`, `adopt`, `measure-first`; `partial-adoption` for several groups); the **wait ratio** is startup wait saved over first-use wait added (`docs/afs/adoption.md`); the form over them on `/showcases/supply` is the **loading strategy calculator** (`LoadingStrategyCalculator.svelte`), its typed text a **draft** (`GroupDraft`, `ConditionsDraft`) | `verdict` (a measured comparison), `recommendation` (an architecture decision's), `break-even size` (there is no universal one) |
| Where a shown turn came from | `provenance` (`TurnProvenance.kind`: `authored` · `recorded` · `live`; rendered by `ProvenanceBadge` — one chip and, where the reader is owed it, one sentence of gloss (`showcase_ai_prov_*`); never inferred) | `source` on its own (the spine's old `recorded`/`live` flag), `demo`, a `mode chip` for a turn |
| Where any value came from — entity, producing activity, agent | `provenance` (the general concept; `TurnProvenance` and `fieldProvenance` are instances, see `docs/blueprint/integrity/derivation.md#provenance-record`) | `lineage` (spoken for — rejected for chunk ancestry), `origin` as a type name |
| The freshness key of a derived output | `derivation key` (`derivationKey(transform, inputs)` in `db/content-hash.ts`; column `derivation_key`) | `cache key` (that is `cacheKey` in `server/cache/`), `fingerprint` on its own, a `--force` flag |
| Renaming every id of a recorded turn to a `demo_` id before it becomes a fixture | `scrubTurn` (`#lib/showcases/ai/inspector.ts`; the recording script and the fixture test share it) | `anonymize`, `sanitize`, `redact` (the retention pass that empties bodies) |
| The upper description of one surface's assistant: identity + capabilities | `profile` (`AssistantProfile`, `ai/profile/<surface>.ts`, `PROFILES` by surface); its client-safe projection is the `profile manifest` (`AssistantProfileManifest`, `GET /api/ai/profiles/[surface]`) | `persona`, `agent config`, `system prompt` for the whole |
| Who an assistant is and the rules it always follows — the `<role>` + `<instructions>` block | `identity` (`AssistantIdentity`, `identityBlock()`; the shared tail is `shared-rules.ts`) | `SYSTEM_PROMPT`, `DESK_SYSTEM_PROMPT`, `persona` |
| One thing an assistant can do — tools, when-to-use guidance, activation rule, grounding lane, guide, verifier | `capability` (`AssistantCapability`, `ai/capabilities/<id>.ts`, `CapabilityId`; `TOOL_MANIFEST` names each tool's) | `skill`, `plugin`, `feature`, `tool group` |
| A capability's cache-stable when-to-use text vs. its on-demand detail | `guidance` (the `<id>-guidance` block, present whenever the capability is active) vs. `guide` (injected when its rule fires: `planning`, `page-abstention`, `tool-degrade`) | `instructions` for either (that is the identity's tag), `hint`, `tail` |
| Composing one turn from a profile: activations → grounding lanes → prompt in cache order → tools → step budget | `composeTurn` (`ai/profile/profile.ts`; `TurnInput` in, `TurnComposition` out, `TurnState` shared by the capabilities) | `assembleChatbotContext`, `buildSystemPrompt`, `buildSystemPromptBlocks`, `createDeskTools`, `buildRetrievalTools`, `stepsForScopes` |
| A per-turn rule that decided what the turn could do | `activation` (`Activation` with `id: CapabilityId` — a capability's `activates(turn)` verdict; a lane may revise it) | `ActivationId`, `gate` (the approval gate keeps that word), `flag` |
| One block of the assembled system prompt, with its text | `PromptBlock` (`id` from the one `PromptBlockId` union, `capability` = its owner, `section`: identity · guidance · grounding · awareness · guide, `stable`) | `AssembledBlock`, `SystemPromptBlock`, `PromptOutline` (viewer-only, retiring with the spine viewer) |
| A deterministic fact tying the answer to a grounding item | `citation` (`CitationRecord`, `match`: path · quote · provider_source · unsurfaced) | `verdict` (kept inside `verifyCatalogCitations`), `reference`, `paraphrase` (the hash-verified match of the retired wiki verifier) |
| The three-column picture of one turn — sources, context and model calls, tools — drawn from recorded relations only | `turn graph` (`TurnGraph`, `turnGraph()`, `#lib/showcases/ai/turn-graph.ts` — the projection; `turn-graph-layout.ts` — its geometry; `TurnGraphCanvas` / `TurnGraphList` / `TurnGraphCard` / `TurnGraphGroupNode` under the AI showcase's `_components/turn-graph/`) | `map`, `galaxy`, `x-ray`, `flow` on its own |
| One of the turn graph's three fixed columns | `column` (`TurnGraphColumn`: `sources` · `context` · `tools`) | `layer`, `lane`, `swimlane` |
| What an edge of the turn graph stands for | `TurnGraphEdgeKind`: `containment` (where a record sits) vs. the data-flow kinds `inclusion` · `request` · `execution` · `result` · `citation` | `link`, `relation` on its own, `invocation` |
| A turn-graph node drawn with its visible members inside it | `group` (`TurnGraphLayout.groups`, `TurnGraphGroupNode`; a card's `variant`: `card` · `header` · `row`) | `frame` (a stream frame), `container`, `cluster` |
| Where a turn-graph edge travels so it crosses no card | `gutter` (the space between two columns), `track` (one vertical run in a gutter), `rail` (a column's shared line for its own edges), `detour` (the run beneath the columns) — `routeEdges`, `EdgeRoute` | `lane` (retrieval and analytics own it), `channel`, `bus` in code |
| A page that shows the Vely thread in place of the dock | `embedded host` (`chatbotConversation.embedded`, `attachEmbeddedHost()`; the chatbot showcase's `ChatbotExample`) | `inline chat`, `panel mode`, a fourth `ChatPhase` |
| The conversation projection the dock and the embedded host share | `ChatThread` (`composites/chatbot/ChatThread.svelte`) — the dock around it stays `Chatbot` | `ChatView`, `MessageList` |
| The inspector tracking the thread's newest turn | `follow` (`TurnInspectorState.follow`, `followLatest()`, `observeThread()`) | `auto-select`, `live mode`, `sync` |
| Where the live turn stands on the inspector | `InspectorStatus`: `recorded` · `idle` · `streaming` · `loading` · `ready` · `error` | `state` (the rune), `phase` (the panel's) |
| The tool calls whose results a provider request carried | `toolResultIds` (`ModelCallRequest`) — absent means not recorded, empty means none | `historyCount` as a proxy, `toolResults` |
| A chunk's place in its document, as a turn records it | `chunkPlace()` (`ai/capabilities/chunk-place.ts`): `parentId` · `level` (`ChunkLevel`) · `position` · `contentHash` · `path`; `retriever` (`RetrieverId`) per item, `retrievers` per source | `ancestry`, `depth` (a number), `tiers` on the source, `lineage` |
| The deterministic, ingest-built map of one collection's corpus — what it covers, without loading it | `corpus map` (`retrieval.corpus_map`, `getCorpusMap` / `countCorpusMaps` in `db/retrieval/queries.ts`; the chatbot's is the `project-map` capability, injected as `<project-overview>`) | `llmwiki` (the LLM-compiled pointer layer, retired 2026-09-12 — it had no writer and every fresh user's wiki was empty), `llmwiki_page`, `overview page`, `LlmwikiPage`, `loadOverview`, `get_llmwiki_pages`, `get_source_chunks` |
| Taking a retrieval document out of retrieval: tombstone, chunks deleted, graph cleanup owed — one door for every caller; terminal (a retired document never becomes live and its id is never reused) | `retire` (`retireDocuments`, `retireDocumentAsAdmin` in `retrieval/retirement.ts`; the row step is `retireDocumentRows`); for a whole account the `withdrawal fence` (`withdrawOwnerDocuments`, account erasure's first stage) | `deleteDocument` (it left the graph behind), `remove from index` as a function name |
| What a retrieval document's Neo4j mirror is known to be | `graph mirror` (`retrieval.document.graph_mirror`: `skipped` · `writing` · `written` · `failed` · `pending_removal` · `removed`; null = legacy, recorded before the column: unknown, treated as possibly mirrored) | `graph status`, `sync state`, `outbox` (there is none: the obligation is this column) |
| The right to write one document's graph for one write phase, held for a bounded time | `write lease` (`graph_write_lease_until`, taken by `claimGraphWrite`, only on a live document in `writing`) | `lock` (nothing is locked), `reservation` |
| The counter that makes a cleanup observation stale once a write is claimed or recorded | `graph generation` (`graph_generation`; `closeGraphCleanup(id, generation)` closes only at the observed one) | `version` (the document's content revision is something else), `epoch` |
| The documents whose graph facts a reader may see: live, published, of a graph corpus, each with its owner | `live graph documents` (`liveGraphDocuments` in `retrieval/graph-views.ts`, `LiveGraphDocuments`, the `$live` parameter of every graph read) | `retired` list (`listGraphRetiredDocumentIds`, retired in the Stage 8A corrections: a deny-list let facts without provenance, and writes landing after cleanup, through) |
| Account erasure that stopped before the account row was deleted | `ErasureIncompleteError` (`privacy/mutations.ts`, `stage`: graph_unreachable · graph_unconfigured · write_in_flight · objects; 503) | `GraphErasureUnavailableError` (it claimed nothing was deleted, which a stop after the fence cannot promise) |
| A gated tool's request for a human decision, made by server code | `approval request`, issued with `issueApprovalRequest` and read by `approvalRequestOf` (`ai/proposals/approval-issue.ts`, `approval-boundary.ts`) | recognising it by its `requiresApproval` shape (`isApprovalSentinel`, retired in Stage 8A) |
| What a credential looks like, for redaction and refusal | `credential shapes` (`#lib/security/credential-shapes.ts`: `CREDENTIAL_SHAPES`, `OPAQUE_SECRET_RUN`, `containsCredential`, `redactCredentials`) | private per-module lists (`CREDENTIAL_RE`, `CREDENTIAL_PATTERNS`, `SECRET_PATTERNS`) |
| Comparing a presented secret with a configured one | `secretsEqual` (`security/secret-compare.ts`) | `safeEqual`, `constantTimeEqual` (length-branching copies) |
| What a user reference on a row means (Stage 8B persistence roles) | `owner` (`user_id`: whose row it is; cascades with the account) · `author` (`author_id`, `uploader_id`: who wrote or supplied it) · `acting principal` (`actor_id`: who performed a recorded act) · `grantor` (`granted_by`) · `administrator` (`revoked_by`, `resolved_by`, `approved_by`, `hidden_by`, `updated_by`, `reviewed_by`: who decided) · `authorization subject` (`auth.grant.user_id`: whom a grant is about). The map: `pattern-ontology-engineering/stage-8b.md` §2 | `user` for all six, `owner` for an author |
| Who is answerable for a historical act when the reference may be gone | `actor attribution` (`auth.actor_attribution`: `known` · `system` · `erased` · `unknown`; a `<role>_attribution` column beside each nullable RESTRICT actor reference, tied to it by a CHECK; `actor-attribution.ts`) | `deleted user`, `ghost user`, a tombstone or synthetic principal, reassignment to an admin |
| What Drizzle cannot declare but every database gets (triggers) | `schema supplements` (`src/lib/server/db/supplements.sql`, applied by `db:supplements`, the PGlite setup and migration M7) | `extra migrations`, `post-push SQL` |
| A table whose rows are never rewritten once written | `append-only` (`admin.enforce_append_only()` trigger; per-table exemptions: a column that may change, or `col:erase`, which may only become NULL) | `immutable` as a column or table name, `audit` for non-audit tables |
| A `*_id` column deliberately without a foreign key | `soft reference` (`softReferences` in `db/soft-references.ts`: `soft` · `discriminated` · `catalog` · `external` · `minted`; gated) | `loose FK`, `weak reference` |
| How a table's rows end when they are not scheduled for retention | `table ending` (`tableEndings` in `retention/coverage.ts`: cascade-bound, kept by design, or owner-deleted; gated with the retention schedule) | `retention exception` |
| The digest of the authored registry a snapshot or a call was served from | `registry digest` (`mcp.call_log.registry_digest`, `registryDigest` on the excerpt snapshot, `SNAPSHOT_MATCHES_REGISTRY`) | `registry_version`, `registryVersion` (renamed in Stage 8B, R-10; Desk's unrelated `registryVersion` counters keep their name) |
| Capability nested by meaning and revealed as intent becomes specific — on one page, and across a user's journey — plus the structure it recommends and the method that reviews for it | `Explosive Discovery` (the principle: `docs/foundation/explosive-discovery.md`; the review method: `docs/blueprint/design/explosive-discovery.md`, registry `explosive-discovery`); `Nested Depth` (the structure: directions that narrow intent, detail on entry) | `Progressive Revelation`, `ProgRev`, `progressive-revelation` (the planned journey-stage feature — absorbed 2026-09-20 as the journey axis of Explosive Discovery; the blueprint with its unbuilt schema was deleted). `progressive disclosure` is not retired: it stays the design *intent*, principle 3 in `design/README.md` |
| A card whose actions rest neutral and take their colour when the user engages it (hover, focus, touch tap), with depth opened only on purpose | `Latent Cards` (the pattern: `docs/blueprint/design/latent-cards.md`, registry `latent-cards`); `LatentCard` (`composites/latent-card/`); the card is `engaged`, its actions `latent` at rest; a touch tap `pins` it (`data-pinned`, `nextPinned`); on touch the card nearest the screen's center is `centered` (`data-centered`, `pickCenteredCard`, `trackCenterEngagement`); levels: card · latent actions · `depth` | `hover card` (a preview popover, another component), `reveal`, `awake`, `active` (the selected-item word), `disabled` for a resting action |
| Work kept only on this device that a sign-out would erase (today: undelivered spreadsheet and record drafts) | `unsaved work` (`UnsavedWork`, `#lib/state/unsaved-work.ts`; drained → confirmed → discarded) | — |
| A record whose labelled, typed facts its user defines at runtime, the definitions stored beside the values | `self-describing record` (`AttributeRecord`, `#lib/dynamic-attributes/`); the pattern is **Dynamic Attributes**; on the desk the file type `record` (`desk.record`, Drizzle `deskRecord`, ids `rcd_`) | `custom fields`, `properties`, `metadata`, `entity`, `record` for the Drizzle export (collides with TS `Record` and Valibot `v.record`) |
| One labelled, typed value of a self-describing record | `attribute` (`Attribute`: `id` `att_…`, `label`, `kind`, `value`, `config`, `previous`); identity is the id, the label is display text | `field` (forms' and Drizzle's word), `property`, `key` |
| The registered type of an attribute: its config, accepted values, text form and conversion | `attribute kind` (`AttributeKind`, field `kind`; `createAttributeKindRegistry`, `CORE_ATTRIBUTE_KINDS`); an application's own kinds take a prefix (`app.rating`) | `type` (TypeScript's), `field type`, `widget` (that is the control, `AttributeControl`) |
| The shared, revisioned set of attribute definitions many records bind to | `attribute dictionary` (`AttributeDictionary`, `#lib/dynamic-attributes/dictionary.ts`); one entry is an `attribute definition` (`AttributeDefinition`, ids `def_…`, `labels` per locale, `status` active · deprecated · retired); one step of its history a `dictionary revision` (`DictionaryRevision`, `reviseDictionary`) | `schema` (Valibot's and the database's), `template` (retired), `catalog` (the navigation catalog's), `glossary`, `version` (the record's concurrency counter) |
| An attribute's link to its definition | `binding` (`AttributeBinding`: `definition`, `revision`); a bound attribute vs a `local` one; `bindAttribute`, `unbindAttribute`, `syncRecordToDictionary`, `promoteAttribute` | `link`, `reference` (a future kind), `inherit` |
| How one consumer reads records: which definitions, under which names and paths, with which typed steps and render hints, pinned to a dictionary revision | `attribute projection` (`AttributeProjection`, `projectRecord` → `Projection`; one step a `ProjectionStep`; the `pin` is `dictionaryRevision`; `checkProjectionImpact` → `ProjectionImpact`); its reader is a `consumer` | `channel` (a notification transport), `mapping` (too vague), `view`, `transform recipe` (the PIM's sheet-to-sheet ops) |
| What one attribute held across a record's stored versions | `value history` (`valueHistory`, `StoredRecordVersion`, `ValueHistoryEntry`) | `audit log`, `revisions` on their own |
| The client save queue of a versioned document: debounce, serialized saves, conflict state, rebase | `document autosave` (`createDocumentAutosave`, `#lib/state/document-autosave.ts`), its device copies `document drafts` (`document-drafts.ts`) and its per-tab registry `document sessions` (`document-sessions.ts`) | `spreadsheet autosave` (retired 2026-11-05 when the queue became generic over content) |
| Where an agent runs — the Podman container vs Claude Code on the web | `local session` / `cloud session` (Claude Code's own terms; detected by `CLAUDE_CODE_REMOTE`) | `execution profile` (`profile` is spoken for), `environment` (collides with `$app/env` and GitHub environments) |
| Moving an approved feature branch into production: squash into GitHub `main`, GitLab sync, Vercel deployment — only on ApeDevil's explicit instruction in the conversation | `ship` / `shipping mode` (`docs/stack/ops/shipping.md`, skill `ship`, step `scripts/ship/squash-into-main.sh`); the default state is `development mode`. GitLab's copy of `main` is kept by the `GitLab sync` (`gitlab-sync.yml`) | `promote` / `promotion` / `candidate` for this flow (the retired Pattern Incubator's two-stage acceptance, never merged); `release`, `deploy` (Vercel's step, not Claude's). `PROMOTION` survives only as the `.vrrc` key that selects how `main` moves |
| The persisted shape number of a document or file | `format` (`COMPOSITION_FORMAT`, `#lib/schemas/product-composition.ts`; `ATTRIBUTE_RECORD_FORMAT`, `#lib/dynamic-attributes/record.ts`) | `version` (the optimistic-concurrency counter), `revision` (a stored snapshot row), `schemaVersion` |
| The editable document of products and how they connect | `product composition` (`ProductComposition`, `#lib/product-composition/`) | `assembly` (the AI turn's word), `scene` (the renderer's), `layout` |
| A reusable product a composition places | `ProductDefinition` — its `body` is its own geometry and ports, or an arrangement of other products (a subassembly is a definition, not a second type) | `component` (Svelte's), `part` (the part explorer's mesh group), `template` |
| One placed use of a definition | `ProductOccurrence` (field `placement`) | `instance`, `node`, `item` |
| The occurrences, couplings and conduits of one level | `Arrangement` | `scene`, `graph` |
| A typed attachment point on a product | `ProductPort` (field `ports`; `PortRef` = occurrence + port) | bare `Port` (the hexagonal-architecture sense), `connector`, `socket`, `handle` (xyflow's) |
| The interface kind a port speaks, and its coupling rules | `PortStandard` (`PortStandardRegistry`, supplied by the caller — domain content never enters the core) | `PortType` (`type` is a closed classification), `profile`, `connectionType` |
| A logical edge between two ports | `Coupling` (`mode`: `mated` · `conduit`) | `connection` (provider/source connections own it), `link`, `edge`, `mate` as a type |
| The physical pipe or cable path that realises a coupling | `Conduit` (`waypoints`; ends derived from the live ports) | `route` (SvelteKit's and the turn graph's), `path`, `run`, `track`, `pipe`/`cable` (domain words) |
| A primitive's surface role, resolved to a material by the renderer | `finish` (beside `tone`, the colour role) | `material` (the customizer's material options own it), `texture` |
| The architecture a composition is shown in — scenery, never part of the document | `RoomLayout` (`RoomBackdrop` draws it) | `scene`, `stage`, `environment` (the image-based light) |
| Ports joined through a product's body | `passages` (on a geometry body) | `bridge`, `internalLink`, `throughPort` |
| The ports a composed product offers to the outside | `exposedPorts` (each `from` an inner occurrence's port; it speaks that port's standard) | `externalPorts`, `boundary`, `pins` |
| A connected set of ports, derived from couplings and passages | `PortNetwork` (derived, never stored) | `system`, `circuit` (IFC's explicitly assigned groups — and heating words), `net`, `graph` |
| Making a 3D asset programmatically from a structured request | `asset production` (`#lib/asset-production/`, `#lib/server/asset-production/`; i18n prefix `showcase_3d_produce_`) — always qualified | bare `production` (the deployed environment, and `NODE_ENV`), `fabrication` (physical manufacturing), `render` (drawing a frame) |
| A small 3D picture that says what a product class is | a **glyph** (`GlyphDefinition`, `#lib/glyphs/`; plain data, never an asset file). Its named part is a **feature** (`GlyphFeature`, id stable down a lineage), its primitive a **solid** (`GlyphSolid`: box, cylinder, **prism**: a convex outline, its `profile`, pushed along an axis; `chamfered(...)` is a prism), another glyph placed inside it a **member** (`GlyphMember`); a glyph that refines another **specialises** it (`from`, `without`; its ancestors are its **lineage**); its detail budget is its **level** (`G1`/`G2`/`G3` for navigation, `G4` for **workings**: a glyph of what is inside a housing, shown only in a technology explainer); a colour role is a **tone** (`GlyphTone`, token `--glyph-<tone>`) | `icon` (that is `i-lucide-*`), `model`/`asset` (a GLB), `part` (the model viewer's), `primitive` (asset production's and the component layer's), `component`, `variant` or `extends` for specialisation, `material`/`finish` for a tone |
| How much a glyph feature matters in its glyph, and how that is drawn | its **relevance** (`GlyphRelevance`: `function`, `subject`, `support`, `context`; stated per feature, never derived from a tone), drawn through a **look** (`GlyphLook`, `GLYPH_LOOK`, `UNIFORM_LOOK`: per relevance an `opacity`, a **wash** towards the surface behind, token `--glyph-wash`, and a shading `contrast`); a refinement a small drawing leaves out is **detail** (`detail: true`); a glyph is drawn **full** or **compact** (`GlyphDetail`, by `detailAt` from its drawn size, `atDetail(pose, detail)`); a solid stated to lie within a feature it crosses or enters is **inside** it (`inside: '<feature id>'`); a solid fading in or out mid-transition has a **presence**; a fixed background a glyph is shown on is a **surface** (`GlyphSurface`), with **day** and **night** values of the context tones; the laboratory's reviewable sets of look numbers are **look settings** (`LookSettings`, four **variants** `a` to `d`) | `role` (a feature's `role` is its spoken description), `importance`, `priority`, `emphasis` for relevance; `theme`, `style`, `material`, `skin` for a look; `tint`, `fade` for wash; `LOD`, `level of detail` for detail (a glyph's **level** is G1 to G4, how much it says); `through`, `penetrates`, `clip` for inside; `alpha` in a name |
| A glyph's solids, resolved and placed | a **pose** (`GlyphPose` of `PoseSolid`s, `poseOf`), each solid under its **key** (`<member>/<feature>/<solid>`) | `mesh`, `scene`, `instance`, `occurrence` (product composition's) |
| What draws a pose | a **render backend** (`GlyphRenderBackend`: `svg`, `webgl`; `svg-backend.ts`, `GlyphSvg`, `GlyphCanvas`) | `rasteriser` (the Phase 0 word: an SVG backend rasterises nothing), `renderer` (three's object), `engine` |
| The parts of a vertex array a GPU buffer still lacks, against a mirror of what it holds | **upload ranges** (`addUploadRanges`, `UploadTarget`, `UPLOAD_RANGE_GAP`, `#lib/glyphs/upload-ranges.ts`); three's own word is update range (`addUpdateRange`) | `dirty rect`, `patch`, `delta` |
| The display pattern where one canonical spatial model and state are drawn by derived render backends, SVG first and WebGL where a probe allows, with shared transitions and an SVG fallback | **adaptive spatial rendering** (record `adaptive-spatial-rendering`, `docs/blueprint/3d/adaptive-spatial-rendering.md`); the product browser is its first **exhibit**, the **parcel route** (`PARCEL_ROUTE_GLYPHS`, a **process step** `ParcelStep` as the state) its second | `dual renderer`, `hybrid 3D`, `progressive 3D`, `scene renderer`, `engine` |
| The interaction pattern in which scroll progress continuously and reversibly drives the transformation, assembly, disassembly and look of a spatial composition | **scroll-driven spatial transformation** (record `scroll-driven-spatial-transformation`, `docs/blueprint/3d/scroll-driven-spatial-transformation.md`), a specialization of adaptive spatial rendering; a page built with it is a spatial narrative (next row), its reference exhibit *From Intention to Architecture* (the exhibit keeps its title; the pattern is what it demonstrates) | `scrollytelling`, `scroll animation`, `parallax`, `scroll-linked narrative` for the pattern; `spatial narrative` for the pattern (that is one built with it) |
| A spatial picture that follows the reader through a text, one pose per chapter | a **spatial narrative** (`GlyphNarrative`, `#lib/glyphs/glyph-narrative.ts`; the exhibit *From Intention to Architecture*, `INTENTION_TO_ARCHITECTURE_GLYPHS`); the state is its **narrative progress** (0 to the last **chapter**, `narrativeProgress`, `narrativePose`); its ordered poses are **narrative stations** (`NarrativeStation`), each a chapter or an **interlude** (`interlude: true`), a pose the picture moves through and never rests at | `passage` (a geometry body's port link), `waypoint` (a conduit's), `scene`, `slide`, `step` (a process step is `ParcelStep`), `scrollytelling` in a name |
| A class unfolding into its child classes' glyphs | an **unfold** (backwards a **collapse**), played between two **layouts** (`GlyphLayout` of `LayoutItem`s in `StageSlot`s; `layoutFrame`, `layoutPose`), in three **stages** (`UNFOLD_STAGES`: branch, distribute, specialise); an item that unfolds out of another **emerges** from it; the unfolded class stepping back into the trail **recedes**; which solid continues which is a **correspondence** (`SolidCorrespondence`); a feature that marks a function instead of a thing is an **indicator** (`indicator(...)`) | `animation`, `tween`, `morph` (solids of different shapes never morph), `expand`, `plan` (the Phase 1 `UnfoldPlan` is gone), `overlay`/`annotation` for an indicator |
| What a glyph does while it is on show, apart from an unfold | **motion** (`glyph-motion.ts`): **functional** motion is what a feature does at work, stated on it (`FeatureMotion`: `rotate`, `flow`, `pulse`); **ambient** motion is a glyph turning a little about its vertical axis (`oscillate`, a `LayoutItem`'s **yaw**). A motion is a function of a **phase** (cycles; every whole phase is the rest pose). When it is shown is a **motion policy** (`MotionPolicy`, `MOTION_POLICY`, a **timing**: `continuous`, `intermittent`, `attention`); a glyph moving at a moment is a **beat** (`MotionBeat`, `beatsAt`), the glyphs that move one after another a **round**, the standstill between rounds a **lull**; what owns the timer is the **motion clock** (`MotionClock`); a flat arrow head that states a direction in the still picture is a **direction mark**; the laboratory's reviewable sets are **motion settings** (`MotionSettings`, five **motion variants** `a` to `e`) | `animation`, `tween` (an unfold's retired words stay retired), `spin`, `wobble`, `idle animation`; `scheduler`, `ticker`, `loop` for the clock; `burst` for a beat; `particle` for a flow's solids; `arrow` alone for a direction mark (an airflow arrow is an indicator) |
| An explanation of how a product class works, opened from its glyph | a **technology explainer** (`TechnologyExplainer`, `#lib/explainers/`; plain data about a glyph) of a **subject** (the class id), with a **picture** (`ExplainerPicture`: a glyph and its **enclosure**, the feature that hides the rest when closed), **elements** (`ExplainerElement`: named things in the picture, each naming glyph features), an **operating sequence** of **operating steps** (`OperatingStep`), sections each resting on a **basis** (`ExplanationBasis`: `principle`, `simplification`, `common`, `varies`, `unresolved`), and a **qualification**. It is shown in an **explainer mode** (`assembled`, `revealed`, `sectioned`, `exploded`); an element shown cut through has an authored **section** (a feature `<id>-section`, inside the element; the picture names such elements in its `cut`); a step's **medium condition** (`MediumCondition`: pressure, temperature, phase) is what the working fluid is like; a stated drawing rule beside the picture is a **convention** (`ExplainerConvention`), drawn with a **tint** (`GlyphTint`, an existing tone mixed in); an element found under a press is **picked** (`featureAt`); an explainer's words in another language come from a **catalog** (`ExplainerCatalog`, keyed by the English text); solids a view is not about are **held back**, solids taken apart are **moved apart** (`glyph-emphasis.ts`); where a sequence is in time is its **playback** (`Playback`, on the `PlaybackClock`); the control that opens it is the **explain control**; an explainer on show to a reader is an **explanation** (`Explanation.svelte`); one laid out for review is an **explainer specimen**; a run of pipe in a workings glyph is a **stretch** | `part`, `component` (the model viewer's and the component layer's) for an element; `stage`, `phase` for an operating step (an unfold has stages, a motion a phase); `view mode`, `cutaway`, `x-ray` for a mode; `clip`, `slice` for a section; `colour`, `shade` for a tint; `hit test`, `raycast` for picking; `translation file`, `locale bundle` for a catalog; `tooltip`, `popover`, `help`, `panel` for an explainer or an explanation (`panel` is the Desk's); `dim`, `fade`, `highlight` for held back; `animation`, `timeline`, `player` for playback; `confidence` for a basis |
| A node of the product hierarchy the browser navigates | a **product class** (`ProductClass`, id = its path), with a **depiction status** (`DepictionStatus`: `settled`, `provisional`, `unresolved`) for how sure its glyph is | `category` (registry navigation), `product` (a composition definition), `node`, `taxon`; `confidence`, `maturity` (the registry's) |
| One glyph laid out for review with its metrics | a **specimen** (`GlyphSpecimen`, the **specimen sheet** at `/showcases/3d/product-browser/glyphs`; i18n prefix `showcase_3d_product_browser_`) | `preview`, `gallery`, `storybook` |
| What one product browser address shows, and where | a **class view** (`ClassView`, `classView`: `trail`, `shown`, `unfolded`) placed as a **class stage** (`ClassStage`, `classStage`, `StageBox` for an HTML control); the ancestors on top are the **trail**; the page listing specimens is the **glyph laboratory** | `breadcrumb` (the page header's), `path`/`route` for a view, `grid`/`cell` for the stage, `scene` |
| The one validated description of an object to produce | `AssetRequest` (`assetRequestSchema`, discriminated by `generator`) | `job` (that is the run's record), `spec`, `order`, `prompt` |
| Code that turns bounded parameters into a mesh | `AssetGenerator` (`ASSET_GENERATORS`, `structuralRingGenerator`) | `builder` (`MeshBuilder` accumulates one primitive), `template`, `recipe` (the PIM transform recipe) |
| What runs the stages of one request | `AssetProductionEngine` (`proceduralEngine`, id `procedural-ts`); its result is an `EngineRun` | bare `engine`, `pipeline` on its own, `exporter` |
| Where an engine run executes | `AssetExecutionEnvironment` (`in-process`, `isolated-process`) — always qualified | bare `environment` (the image-based light of a scene; `.env`), `runner` (the job runner), `sandbox` |
| One run of one request, with its status machine | `AssetJob` (`queued` → `running` → terminal; `moveAssetJob`) | `task`, `run` alone (a job execution in `jobs/`) |
| What a job hands back and keeps beside its GLB | `AssetReport` (output, derivation, inspection, diagnostics, measurements, provenance) | `manifest` (the wasm build manifest), `result`, `metadata` alone |
| One closed surface inside a mesh primitive | `shell` (`MeshShell`) | `part` (the part explorer's mesh group), `body`, `solid` (implies a booleaned union) |
| One finding of composition validation | `CompositionDiagnostic` (`code` · `severity` · `subject`; plausibility only, never a safety verdict) | `error`, `violation`, `issue` (`CompositionIssue` is a parse failure) |
| A supplier's or ERP's tabular product export, held as text with source line numbers | `product sheet` (`ProductSheet`, `ProductRow.line`; `#lib/server/pim/`) | `catalog` (the navigation catalog's), `spreadsheet` (the desk file type), `feed` |
| What the destination accepts: attributes, kinds and rules, plus the key column | `target schema` (`TargetSchema`, `checkSheet` → `SheetCheck` of `SheetIssue`s) | `channel` (a notification transport), `template` (a retired product-composition word), `mapping` |
| The bounded summary of a product sheet an AI agent reads instead of its rows | `sheet profile` (`SheetProfile`, `profileSheet`) | `sample`, `preview`, `stats` |
| The reviewable, replayable list of typed ops that turns one product sheet into the target's | `transform recipe` (`TransformRecipe`, one op a `RecipeOp`; run → `RecipeRun`) | `plan` (the deskbot's `desk_propose_plan`), `step` (a persisted plan step), `pipeline`, `script` |
| A value an op could not read and left unchanged | `unresolved` (`OpReport.unresolved`) | `error`, `skipped`, `invalid` |
| A folder of instructions a coding agent loads on demand (agentskills.io), generated from the pattern registry | `agent skill` (`skills/<name>/SKILL.md`, `renderAgentSkills`, `skills:build` / `skills:check`) | `skill` alone where an A2A skill or a Claude Code development skill (`.claude/skills/`) could be meant |
| A capability an A2A agent advertises on its card | `A2A skill` (`REVIEW_SKILL_IDS`, `ReviewSkillId`) | `agent skill` (that is the folder above), `capability` (that is the AI capability) |
| A UI the model describes as data and the renderer builds from catalogue components | `generative surface` (`#lib/generative-ui/`, `LazyGenerativeSurface`, `GenerativeSurfaceAction`, `GenerativeSurfaceRefusal`); its closed component set is the `generative UI catalog` (`GENERATIVE_UI_CATALOG_ID`) | `widget`, `dynamic UI`, `A2UI surface` as a type name (A2UI is the wire protocol) |
| The two halves of that one catalog: what any derived app needs, and what only this product needs | `general section` / `domain section` (`GENERATIVE_UI_GENERAL_COMPONENTS`, `GENERATIVE_UI_DOMAIN_COMPONENTS`; one catalog id) | `basic catalog` (that is A2UI's own Lit catalog), `custom catalog`, `extension catalog` (implies a second id) |
| One Button press as the client sends it and the user row persists it | `surface action record` (`SurfaceActionRecord {action, renderId, eventId}`, `SurfaceActionRecordSchema`); on the message it is the `data-surface-action` part (`SURFACE_ACTION_PART`) | `surface event` (the event is the Button's declared `action.event`), `click`, `interaction` |
| The identity of one press, minted by the client | `event id` (`eventId`, a UUID; refusal `duplicate_event`) | `request id`, `idempotency key` (that is the submission key's job), `nonce` |
| What a press says — render, surface, source, event name, resolved context — as canonical JSON | `submission key` (`surfaceActionKey`; refusal `duplicate_submission`; the admitted row id `surfaceActionMessageId` is its hash) | `dedup key`, `action hash`, `fingerprint` |
| A committed surface that shows one job a catalog component exists for | `catalog example` (`GENERATIVE_SURFACE_CATALOG_EXAMPLES`, `fixtures/catalog-examples.ts`) | `scenario` (that is the bench's four-way comparison fixture, `GENERATIVE_SURFACE_SCENARIOS`), `demo`, `sample` |
| A scripted later turn of a golden eval case: a typed question or a press built from the persisted thread | `follow-up` (`FollowUpSchema`, `EvalCase.followUps`, `scriptedSurfacePress`) | `step` (spoken for), `turn` alone (a follow-up *produces* a turn) |
| The HTML UI an MCP Apps host renders for one tool's results (SEP-1865), served as a `ui://` resource | `View` (`AppView`, `ToolRegistry.views`; `#lib/server/mcp/apps/`, built by `mcp:apps:build`); the tool it renders is an `App` tool only in the SDK's API names | `widget`, `generative surface` (that is the A2UI catalog UI), `component`, `panel` |
| The ZIP OpenAI's plugin directory takes for one MCP server (manifest, MCP config, onboarding skill, icons) | the **ChatGPT plugin package** (`mcp/chatgpt-plugin/<distribution>/`, generated from `plugin-packages.ts`; OpenAI's own word is plugin, kept for this artifact only); a tool's per-tool auth declaration is its **security scheme** (`SecurityScheme`, `ToolRegistry.securitySchemes`, on the wire `_meta.securitySchemes`) | `plugin` for an assistant capability (that is `capability`), `listing`, `connector` for the package |
| One endpoint that serves a selection of the experience tools under its own access policy | an **MCP distribution** (`McpDistribution`, `DISTRIBUTIONS` in `mcp/experiences/distributions.ts`): **v10r Lab** (`v10r-lab`, owner only, OAuth `mcp:lab:use`), **Velociraptor** (`velociraptor`, anonymous) and the legacy **experiences MCP** (`experiences`); the owner's approval that puts a tool on Velociraptor is a **promotion** (`Promotion`, `VELOCIRAPTOR_PROMOTIONS`; prepared ones are `PROMOTION_CANDIDATES`) | `channel` (a notification transport), `capability` (an assistant capability), `release` (a service build's version), `lab` alone (an evidence lab or the runtime lab), `feature flag` |
| Another party's MCP server v10r calls as a client | `MCP peer` (`McpPeer`, `#lib/server/ai/mcp-client/`; projected tool names `mcp_<peer>_<tool>`) | `server`, `connector`, `integration` |
| Another party's A2A agent v10r delegates to | `A2A peer` (`A2aPeer` in `peer-policy.ts`: origin plus `PrivateDestination`s; `createA2aPeerFetch`) | `remote agent` as a type name |
| The SHA-256 of an MCP tool's name, description, schemas and annotations, pinned at approval | `tool fingerprint` (`toolFingerprint`); a changed fingerprint is `tool drift` (`detectToolDrift`) | `hash`, `version` — and not a query `shape` (that is a parameter-free SQL form, not a hash) |
| The per-turn cap on external MCP calls | `PeerCallBudget` (`createPeerCallBudget`) | `QueryBudget` (operations), `budgets.json` (metrics) |
| The model-facing identity of a peer tool, unique across all peers and the manifest | `peer tool name` (`peerToolName`, a pure function of peer id + remote name; `projectPeerCatalogue` withholds collisions as `name_collision` / `name_reserved`) | `alias`, `qualified name`, `toolId` |
| What one external call sends out, and the check before it is sent | `disclosure` (`PeerCallDisclosure`, `preparePeerArguments`, `PeerDisclosurePolicy`; `sends: 'tool_arguments_only'`) | `egress` on its own (the address policy's word), `payload`, `context` |
| The terms one approved external call must still meet at execution (peer, endpoint, tool, fingerprint, permission digest, arguments hash) | `peer call terms` (`PeerCallTerms`, drafted by `draftPeerCall`; re-checked by `callApprovedPeerTool`, its refusal a `PeerCallRefusal` with a `PeerCallReason`). Who approves and until when is the proposal's | `PeerCallApproval` (retired: approval is the proposal's, not the peer module's), `grant` (that is `auth.grant`), `consent` |
| How one approved external call ended | `peer call settlement` (`PeerCallSettlement`: `outcome` `succeeded` · `failed` · `unknown` · `refused`, `delivery` `sent` · `not_sent` · `possibly_sent`); the durable record is the `agent_external_operation` row | `PeerCallReceipt`, `executeApprovedPeerCall` (retired with the in-memory receipt store), `step receipt` (the desk proposal's) |
| Whether a peer tool's effect can be taken back, as the operator states it | `reversibility` (`PeerToolReversibility`: `reversible` · `compensatable` · `irreversible` · `unknown`, default `unknown`) | `recovery` (`ProposalStepRecovery` is the desk's undo mechanism), `undoable` |
| An assistant action that leaves the deployment (an MCP peer tool call or an A2A delegation), approved once and executed at most once | `external operation` (`#lib/server/external-operations/`, `ExternalOperationRequest`, `ExternalOperationAdapter`, table `ai.agent_external_operation`); the per-protocol plug-in is its `adapter`, registered in `ExternalOperationAdapters` | `external call` as a type name, `remote action`, `integration` |
| Taking an approved external operation for execution, and the mark written just before it may leave | `execution claim` (`claimExternalOperation`, `claim_token`) and `dispatch marker` (`markExternalDispatched`, status `dispatched`); a stale claim settled after the lease is `healed` (`healInterruptedExternalOperation`) | `lock`, `lease` as the row's name (the lease is the time bound), `retry` (there is none) |
| The check of what an external operation's arguments carry before it is proposed | `content screen` (`screenExternalArguments`); its verdict is an `ExternalContentClass` (`arguments_only` · `quotes_read_content`) with `quotedFrom` | `DLP`, `filter`, `sanitizer` |
| The user's separate yes to sending text the turn read | `quoted-content authorization` (`authorizeQuotedContent` on the approve body and `ProposalDecision`) | `consent` (that is GDPR's), `grant` (that is `auth.grant`) |
| A user's permission for one external application (an OAuth client, e.g. an MCP host) to call a protected service on their behalf | `application authorization` (`application-authorizations.ts`: `checkApplicationAuthorization`, `listApplicationAuthorizations`, `revokeApplicationAuthorization`); stored as Better Auth's `auth.oauth_consent` row, whose name the framework owns | `consent` in our own code (that is GDPR's), `grant` (that is `auth.grant`), `connection` outside the `/account/connections` page title |
| An MCP endpoint that requires an OAuth access token for its own audience and scope | `protected MCP service` (`ProtectedMcpService`, `PROTECTED_MCP_SERVICES`, `MCP_3D_SERVICE`; `auth/protected-mcp-services.ts`) | `private MCP` (that is the bearer surface `/api/mcp/private`), `authenticated MCP` |
| The check in front of a protected MCP service: challenge, token, audience, scope, liveness | `resource access` (`verifyResourceAccess`, `ResourceAccess`, `ResourceCaller`; `auth/resource-access.ts`) | `guard` (the session guards keep it), `gate` (the approval gate keeps it), `middleware` |
| How far an OAuth client's identity is established | `application identity` (`ApplicationIdentity`: `verified-domain` · `self-declared`; `describeApplicationIdentity`) | `trusted client` (Better Auth's `trustedClients` is a different, first-party notion), `verified app` |
| A bound on simultaneous work in one server instance, overall and per key | `in-flight limit` (`createInFlightLimit`; `http/in-flight-limit.ts`) | `concurrency limiter`, `semaphore`, `rate limit` (that counts a window) |
| The same bound held for every instance at once: weighted leases in Redis, refused when Redis cannot be read | `shared in-flight limit` (`createSharedInFlightLimit`; `http/shared-in-flight-limit.ts`); each admitted operation holds a **lease** | `semaphore`, `pool` (`bulkhead` is per dependency, in process), `reservation` (that is a token budget's) |
| How near the site is to a hard cap, and what that may change | `resource pressure` (`normal` · `constrained` · `critical` · `unknown`; `entitlement/resource-pressure.ts`); an operation's **criticality** (`essential` · `required` · `optional`); optional work is served `live` or `prepared` (`ServiceMode`) | `health` (a dependency's liveness), `load` (shedding's), `degraded mode` |
| How much of a metered allowance is left until its reset | `reserve level` (`ReserveLevel`, `#lib/server/reserve/`) | `pressure`, `quota`, `tier` |
| The cross-cutting reading of how service changes as resources run short: criticality, budgets in layers, pressure, optional work prepared | `resource-adaptive architecture` (record `resource-adaptive-architecture`; section "Resource-adaptive operation" of the canonical CED page); one bound of it is a **budget layer** (`BudgetLayer`, counted `per instance` · `shared` · `at the provider`) | `graceful degradation` alone (one of its effects), `load shedding` (that refuses by load, this prepares by spend), `adaptive capacity` |
| Work that waits for the reader's sign that it is needed and ends by itself | `intent-driven execution` (record `intent-driven-execution`, a specialization of `data-computation-efficiency`) | `lazy loading` alone (one technique of it), `on-demand compute`, `prefetch policy` (the `preload policy` is one application) |
| The OAuth authorization request carried across sign-in as `returnTo` | `authorization resume path` (`authorizationResumePath`, `isAuthorizationResumePath`, `AUTHORIZATION_ENDPOINT_PATH`) | `oauth redirect`, `callback` (the provider callback keeps it) |
| Where the authorization page may send the browser after Allow/Deny: the signed, registered client callback | `callback destination` (`classifyCallbackDestination`, `CallbackDestination`; `auth/callback-destination.ts`) | `redirect target`, `return URL` (`returnTo` is the sign-in resume) |
| The app-owned form of SvelteKit's refusal of cross-site form POSTs | `cross-site form check` (`crossSiteFormCheck`, `isCrossSiteDraftSubmissionEvents`, `OAUTH_SERVER_TO_SERVER_PATHS`; `security/csrf.ts`) | `csrfProtection` (the `/api/*` X-Requested-With check), `checkOrigin` (removed in SvelteKit 3) |
| The operator's list of MCP peers and their reviewed tools | `peer directory` (`peer-directory.ts`, tables `ai.mcp_peer` / `ai.mcp_peer_tool`, `/admin/ai/peers`); one entry is a `DirectoryPeer`; a tool's reviewed fingerprint is its `activation` (`activatePeerTool`) | `registry` (that is the pattern registry), `connector`, `marketplace` |
| The operator's list of A2A peers the assistant may delegate to | `delegation directory` (`a2a/delegation-directory.ts`, env `A2A_DELEGATION_PEERS`); one entry is an `A2aDelegationPeer` | `peer directory` (that is the MCP one, in the database), `agent registry` |
| The capability that mounts activated peer tools on a deskbot turn | `external-tools` (`externalTools`; one mounted tool is a `MountedPeerTool`) | `mcp-tools`, `peer-tools` (that is the MCP client module) |
| An operator's exception for one private address + port | `private destination` (`PrivateDestination`, `isAllowedPrivateDestination`) | `trustedNetwork` (retired: a blanket bypass), `allowlist` alone |
| Connecting to the address the egress check validated, keeping the name for TLS and `Host` | `pinned fetch` (`fetchPinned`, `resolvePinnedAddress`, `EgressRequestError.requestSent`) | `dispatcher`, `pinned agent` |
| What a remote A2A agent's report is to v10r | `remote review report` (`RemoteReviewReport`: `reported` · `declined` · `refused`, always `verified: false`) with `RemoteFinding`s | `result`, `verdict`, `finding` alone (that is a local check's) |
| Refusing server-side requests to non-public addresses | `egress address policy` (`server/http/egress-address.ts`: `isNonPublicAddress`, `resolvePinnedAddress`) | per-domain `isBlockedAddress` copies |
| The one secured outbound fetch to an operator-configured peer, shared by the MCP and A2A clients (admission by the protocol, header hygiene, pinned connect, no redirects, byte cap, abort) | `peer egress` (`server/http/peer-egress.ts`: `createPeerEgressFetch`, `PeerEgressProblem`; each protocol's wrapper keeps its name: `createMcpPeerFetch`, `createA2aPeerFetch`) | `secured transport` as a type name, `egress` alone (the address policy's word), `transport` (the SDKs own those) |
| An operator-listed A2A peer the assistant may delegate to (id, label, origin, allowed A2A skills, credential by `A2A_PEER_SECRET_*`, private destinations, reversibility) | `A2A delegation peer` (`A2aDelegationPeer`, `delegationPeerProblems`, `delegationPeerPolicy`) | `remote agent`, `endpoint`, `integration` |
| The bound on how many delegations a turn and a conversation may propose, and how deep | `delegation budget` (`createDelegationBudget`; refusals `turn_budget` · `conversation_budget` · `depth`; limits `A2A_DELEGATION_LIMITS`) | `PeerCallBudget` (that is MCP's per-turn call cap), `quota` |
| What became of a remote A2A task after a timeout or abort | `cancellation` on a refused delegation (`DelegationCancellation`: `confirmed` · `not_confirmed` · `no_task`) | `aborted` (that is the refusal code), `revoked` |
| The ids a peer gave the remote work, kept beside the turn | `remote task` (`ExternalRemoteTask` on an external execution result; `RemoteTaskRecord` on `ToolExecutionRecord.remoteTask`) | `correlation id` as a type name, `trace id` (that is OTel's) |
| The A2A external-operations adapter and the tool that proposes through it | `A2A delegation adapter` (`createA2aDelegationAdapter`), tool `delegate_architecture_review`, capability `agent-delegation`, its turn input `DelegationTurnContext` | `delegate tool`, `a2a tool` |
| The page that shows every interop adapter with its evidence | `Agentic Interoperability Lab` (`/showcases/interop`, i18n `showcase_interop_*`); each section is `live` · `recorded` · `authored` | `playground`, `demo`, `sandbox` |
| The locale-bare identity of a public thing (`doc:/docs/…`, `page:/workflows/…`, `pattern:<id>`) | `resource key` (`resourceKey`, `#lib/search/resource-key.ts`; column `retrieval.document.resource_key`). One locale's indexed copy is a `search record id`; where the source is read from is `source_uri` | `source_uri` as an identity, `doc id` for the key |
| How a document's derivation actually went, apart from the inputs its key names | `derivation outcome` (`document_derivation_outcome`: `complete` · `degraded`; null = unknown) | `status` (that is the document lifecycle), `derived` for a degraded or failed run |
| The scopes a user consented to when a plan was shown, frozen with the proposal | `consent scopes` (`consentScopes`, column `consent_scopes`) | `grantedScopes` (retired: a grant is `auth.grant`) |
| How long one approval admits an external call | `approval span` (`approvalSpan: 'once'` on the disclosure) | `grant` (retired on the disclosure; stored disclosures keep the key they were shown under) |
| Who a signed-in request acts as, for authority decisions | `actor role` (`ActorRole`: `admin` · `user`, `#lib/types/actor-role.ts`; derived once by `actorRole(locals)`) | `authCeiling` as a string, `audience` for the caller's role (that is the peer's admission rule) |
| Why an AI request was refused before a model ran | `AI request refusal` (`AiRequestRefusal`) | `AiErrorKind` (that is how a turn that ran failed) |
| The lifecycle door's answer to one proposal request, and why one was refused | `proposal answer` (`ProposalAnswer`), `proposal refusal` (`ProposalRefusal`), both in `#lib/types/ai-proposal.ts`; decided in `ai/proposals/lifecycle.ts` | `outcome` for a refusal (an outcome is what a run did) |
| At most one run of a job at a time | `job claim` (`jobs.job_claim`, `claimJob`, `JOB_CLAIM_LEASE_MS`) | `lock`, `mutex` |
| How long after its lease a Neo4j write may still land | `settle margin` (`GRAPH_WRITE_SETTLE_MS`, `retrieval-shared/graph-write-config.ts`; `graphWriteMayLand`) | `grace period`, treating an expired lease as proof no write remains |
| A service that takes a one-time payment on its own hosted page (`stripe-sandbox`) | **payment provider** (`PaymentProvider`, `PaymentProviderId` in `#lib/server/payments/`), always qualified: a bare `provider` is an AI model vendor | `gateway`, `processor`, `PaymentAdapter` for the port (an `*.adapter.ts` file implements it) |
| One try to pay one amount for one purpose, bound to that amount from creation | **payment attempt** (`PaymentAttempt`, statuses `open` · `processing` · `paid` · `failed` · `expired`, `ATTEMPT_TRANSITIONS`); a visitor's retry is a new attempt; the provider's hosted page is its **checkout** (`CheckoutStart`, `bindCheckout`) | `order`, `charge`, `payment intent` (Stripe's own object), `transaction` |
| A provider's notification about a checkout, in provider-neutral form | **provider event** (`ProviderEvent`, `recordProviderEvent`; the core's ruling on it is an **event decision**, `decideProviderEvent`) | `webhook` for the event (that is the route), `notification` (a user-facing channel message) |
| How many payment attempts one owner may start in a window, counted in the store under a per-owner lock | **attempt limit** (`AttemptLimit`, `STRIPE_SANDBOX_ATTEMPT_LIMIT`; refused as `attempt_limit_reached`); the signed-in admin who started an attempt is its **owner** (`ownerId`, `readOwnedAttempt`) | `allowance` (that is resource entitlement's), `quota` |
| What a paid contribution attempt writes, once | **contribution credit** (`ContributionCredit`, one per attempt) | `ledger` (the verification ledger), `settlement` (peer call settlement), `receipt` |
| Where payment attempts, provider events and credits persist | **payment store** (`PaymentStore`, `createSqlPaymentStore`): PGlite in tests, the isolated sandbox Postgres (`PAYMENTS_SANDBOX_DATABASE_URL`, `openStripeSandboxStore`) on a sandbox deployment, never the production database | `payment repository`, `ledger` |
| The one deployment and the one database the Stripe Sandbox surface accepts | **approved deployment** (the Vercel custom environment named by `PAYMENTS_SANDBOX_DEPLOYMENT`, served at `PAYMENTS_SANDBOX_ORIGIN`; anything else is a **sandbox absence**, `StripeSandboxAbsence`, answered 404) and **sandbox database** (`SandboxDatabase`, identified by its `NeonDatabaseIdentity`: endpoint, database, role; checked live by `verifySandboxDatabase`) | `staging`, `test environment`, `allowed host` |
| The public teaching page that steps a fictional €10 contribution through visitor, browser, server, hosted checkout and database in the browser | **payment walkthrough** (`/showcases/payment-walkthrough`, `paymentWalkthrough`, i18n `showcase_payment_*`); one path through it is a **scenario** (`success` · `decline` · `cancel` · `retry` · `duplicate`), its state is **simulated** (`SimulatedPaymentState`), never a payment store | `payment demo`, `payment simulator` (the retired PAY-03 surface), `sandbox` (Stripe's isolated test account) |

Two of these deserve their reasoning spelled out, because the losing name looked fine:

- **`channel`, not `provider`, for notification transports.** The database already says so:
  `notification_channel` is a persisted enum, and `notifications/router.ts` routes to
  channels. The code was the only place still calling them providers. `provider` now means
  exactly one thing — an AI model vendor.
- **`RetrievalCorpus`, not `RetrievalLayer` or `RetrievalStore`.** The module's own header
  calls these "the four corpora"; `RetrievalStore` was rejected because the type already has
  a `store` field naming the physical table each corpus lives in.
- **`CacheTier`, not `CacheLayer` or `CacheStore`.** `layer` is spoken for three times over
  (the seven-layer hierarchy, the component layer order, the z-order stack) and `store/` is
  R2 object storage. `tier` is already the pattern registry's word for a rung in a graded
  scale, which is exactly what this is; the two never meet.
- **`deferAfterResponse` beside `safeDeferPromise`.** Two lifetimes, two names.
  `safeDeferPromise` keeps a promise alive *inside* a streaming response body;
  `deferAfterResponse` runs work *after* the response is finished. Both were "deferral" and
  one file holding both is how a bucket starts.
- **`cooldown` stays inside the AI domain.** `ai/providers.ts` keeps `markCooldown` /
  `isCooledDown` because that is the word its surfaces already say — the admin models board,
  the desk provider list, the chat fallback log. The general mechanism is a `breaker`. One
  concept, two registers: the domain owns the vocabulary, `resilience/` owns the mechanism.
- **`Deadline`, not `timeout` or `budget`.** A `timeout` is a duration chosen for one call; a
  `Deadline` is a point in time the whole request shares, and the difference is the entire
  pattern. `budget` alone was rejected because `budgets.json` already owns it for performance
  targets — hence `budgetMs` as a field on a `Deadline`, never a type of its own.
- **`census`, not `log` or `tracker`.** A census counts a population once and reports totals;
  it does not retain what it counted. That is exactly the contract — `QueryCensus` keeps shapes
  and counts, never statements or parameters, so it can sit on every request without becoming
  a place personal data accumulates. `QueryLog` would promise a record that does not exist.
- **`shape`, not `fingerprint` or `signature`.** Both rejected names imply an identifier
  derived by hashing, and would make the collapse of parameter lists look like a collision
  rather than the deliberate rule it is. A shape is what is left when the values are removed.
- **`QueryBudget` alongside `budgets.json`.** Same word, same concept, different subject:
  `budgets.json` budgets *metrics*, `query-budget.ts` budgets *operations*. Keyed by a function
  name and meaningless without it, which is why it is a separate declaration rather than
  another section of the same JSON.
- **`Explosive Discovery`, beside `progressive disclosure` — and `Progressive Revelation`
  retired.** Two names, two jobs. *Progressive disclosure* is the intent (show what is needed
  now, principle 3). *Explosive Discovery* is the principle that says how — capability nested
  by meaning, directions, context promotion, an expert path, one hierarchy per device — and
  the review method that checks for it. *Progressive Revelation* used to sit beside them as a
  third concept: content revealed by journey stage. It was the same idea stretched along time,
  held under a second name for a feature nobody built. One concept, one name: it is now the
  journey axis of `foundation/explosive-discovery.md`, and the gate catches the old word.

## Frontend vocabulary

Stage 8D (F-7, F-8, F-9, F-15, F-16). The frontend says what it is through these words; the
state conventions behind them are in `docs/blueprint/state.md` ("State conventions").

| Concept | Canonical name | Retired / not this |
|---|---|---|
| The frame every page renders inside: sidebar, navigation, user menu, global banners | **application shell** (`components/shell/`, `AppShell`) | `layout` (that is a SvelteKit `+layout` or `components/layout/`), `chrome`, `frame` |
| One route's content | **page** (`+page.svelte`) | `view`, `screen` |
| A titled part of a page, reachable by an anchor | **section** (`_sections/`, `NavSection`) | `block`, `panel` |
| The HTML an MCP Apps host renders for a tool's results | **View** (`AppView`) — the only `view` | a page, a perspective, a Desk panel |
| A Desk dock leaf | **panel** (`components/desk/panels/`) | any non-Desk component named `*Panel` in new code (name it for what it shows: `PartDetails`, `CustomizerControls`) |
| One styled control or atom; the only layer that renders a native control | **primitive** (`components/primitives/`) | `atom`, `ui` |
| Primitives composed into a reusable interaction with no feature knowledge | **composite** (`components/composites/`) | `molecule`, `widget` |
| A component that knows one feature's data and rules | **feature component** (`3d/`, `viz/`, `style/`, route `_components/`) | `smart component`, `container` |
| A user's authenticated login | `Session` — the only `session` in client code | a feature's live state |
| The live Vely conversation (thread, phase, embedded host) | **chatbot conversation** (`chatbotConversation`, `state/chatbot-conversation.svelte.ts`). The pattern record keeps its id `chatbot-session` (registry ids cannot move) | `chatbotSession`, `chatbot-session.svelte.ts` |
| The record an attribute editor has open, with its draft values | **open record** (`createOpenRecord`, `OpenRecord`, `composites/attributes/open-record.state.svelte.ts`) | `createRecordSession`, `RecordSession` (the Desk's own `record-session` file waits for D-14) |
| One generative surface being rendered: its parsed tree, budget and actions | **rendered surface** (`createRenderedSurface`, `RenderedSurface`, `generative-surface/rendered-surface.state.svelte.ts`) | `createGenerativeSurfaceSession`, `GenerativeSurfaceSession` |
| What a person typed into a form, kept in the browser until they submit | **form draft** (`createFormDraft`) | `unsaved work` |
| Work kept only on this device that a sign-out would erase | **unsaved work** (`UnsavedWork`) | `draft` |
| A device copy of a versioned document waiting to be saved | **document draft** (`document-drafts.ts`) | `unsaved work` (that is the sign-out view of it) |
| The Studio model being edited, autosaved in this browser | **working copy** (`ArchitectureStudio`) | `draft` |
| A named Studio model saved in this browser | **architecture draft** (`ArchitectureDraftEntry`, `architecture-drafts.ts`); exported to disk it is an `ArchitectureFile` | `saved model`, `project`, `workspace` |
| The records an action applies to | **selection** (`createSelection`, `KeySelection`, `state/selection.svelte.ts`) — feature-owned, keys only | a global selection store |
| The one record whose details are shown | **active item** (a single key the feature owns: `StudioSelection`, `activeIndex`) | `selected` for a single detail target |
| Where the keyboard is | **focus** — the DOM owns it | `active` |
| A section-level tab set that navigates | **section tabs** (`SectionTab`, `sectionTabActive`, `adminSectionTabs`, `accountSections` in `#lib/nav/`) | page-local tab arrays |
| Offering Read aloud on rendered content automatically, by policy, where narration fits | **Adaptive Content Narration** (record `read-aloud`, `docs/blueprint/design/read-aloud.md`); a section's **narration decision** (`narrationDecision`, `#lib/read-aloud/eligibility.ts`) under the author's **narration override** (`auto`, `always`, `never`); the text it reads is a **reading target** (an element id, or a heading standing for its section); its two **reading modes** (`ReadingMode`) are a **section** reading and a **whole reading** (`WholeReading`, "Listen to document" for a document); the server side is the **narration** (`#lib/server/narration/`, `narrateTree`, `narrateHtml` for markup drawn in the build) | `TTS`, `voice-over`, `audio mode`, `auto-read` (nothing is read by itself: only the control is automatic) |
| A neural voice the reader's browser downloads from its public source only after the reader agreed, verifies against a pinned SHA-256, keeps in site storage and runs on the device | a **provisioned voice** (`ProvisionedVoice`, `#lib/showcases/read-aloud/voice-manifest.ts`, `docs/blueprint/design/read-aloud-provisioned-voice.md`); getting it is **provisioning** (`provisionVoice`); what the page offers before it is the **offer**; who may download it in a build is the **provisioning stage** (`ProvisioningStage`: `tester`, `public`) | `cloud voice`, `AI voice`, `TTS download`, `remote voice` (nothing runs remotely; a network voice is the browser's own, which Read aloud refuses) |
| A generic container word | — | `workspace` outside the Desk (`desk` → `dock` → `workspace` → `panel`) |

## Words that carry a metaphor

`lane`, `layer`, `surface`, `step`, `run` and `path` are cheap to reach for and expensive to
share. Each is spoken for:

- **`lane`** — the two documented two-lane product models (analytics: anonymous vs
  authenticated; search: static vs server) and nothing else. Retrieval uses `RetrieverId`,
  telemetry uses `TelemetryOrigin`, the trace uses `GroundingSourceId`.
- **`layer`** — the seven-layer abstraction hierarchy, the component layer order, and the UI
  z-order stack (`state/layer-stack.svelte.ts`). Not a retrieval or AI-pipeline term.
- **`surface`** — which part of the product something belongs to. `ai_surface`,
  `mcp_surface`, `user_surface` and `SearchSurface` are one concept applied to four
  subsystems, which is why they share the word: a search hit's surface (`page`, `showcase`,
  `doc`, `blog`) names the same kind of thing an `ai_surface` does.
  `layout/Surface.svelte` is the unrelated design-system sense (an elevated plane) and is
  safe because it never meets the other four.
- **`step`** — always qualified by its pipeline: `RetrievalStepId`, `IngestStepId`,
  `ProposedToolCall` (a persisted plan step), `ProposalCardStep` (as the card shows it),
  `ProposalStepReceipt` (as it ran). A bare `Step` is never right.
- **`path`** — a file path, a URL path, or a graph path. Not an axis: the retrieval step's
  engine is `engine`, and the retriever that produced a result is `retriever`.
- **`run`** — a job execution. A Neon branch action is a *branch operation*.
- **`path`, continued** — "critical path" stays PROSE. In code the three work classes are
  `criticalWork` / `deferredWork` / `backgroundWork`, because `path` already means a file,
  URL or graph path. The **critical rendering path** is the browser's term for the resources
  that must arrive before first paint — a separate concept with its own pattern record
  (`critical-rendering-path`), always written in full so it never reads as the server work
  class.
- **`tier`** — a rung in a graded scale: a pattern record's depth (`deep`/`light`) and a
  cache level (`local`/`shared`/`origin`). Not a synonym for layer, lane or surface.
- **`capability`** — a shared word, one concept, four subjects, always qualified:
  `ModelCapabilities` (what a **model** can do), the product capabilities under
  `docs/stack/capabilities/`, `AssistantCapability` (what an **assistant** can do — the
  unit a profile is composed from, `ai/capabilities/`), and a pattern record's `capabilities`
  (what a **pattern** enables — free discovery vocabulary, D-07). An **infrastructure need**
  names a capability the *target* must run; it is the need, not a `capability` field. A bare
  `Capability` is never right.
- **`profile`** — the per-surface variant of a shared thing: an *assistant* profile
  (`AssistantProfile`, the top), the *retrieval* profile (which corpus and tiers a surface
  asks the shared kernel for) and the *location-awareness* profile (site- vs desk-awareness)
  are the same word because each is one surface's reading of one mechanism; the last two are
  now capabilities inside the first.
- **`depth`** — in code, an elevation rung (`useSurface().depth`, `elevationAttr(depth + 1)`).
  A chunk's place is its `level` (`ChunkLevel`); a pattern record's is its `tier`. "Nested
  Depth" is prose — the name of the shape a menu hierarchy takes — and never a field.
- **`path`, once more** — "discovery path" and "expert path" are PROSE, like "critical path".
  Code names the mechanism: a `shortcut` on a menu item, a palette item, a `recent` entry.
- **`budget`, once more** — "choice budget" is prose for a review trigger (~5±2 simultaneous
  choices). There is no `choiceBudget` constant, by design: the number is a reason to look,
  never a limit to enforce.

## Discriminator columns

Three words, three jobs. The schema already follows this in most tables; new tables must.

| Column | Means | Examples |
|---|---|---|
| `kind` | This row is a fundamentally different *shape* of thing | `auth.grant.kind`, `dbops.operation.kind` (not `ai.agent_proposal_step.kind`, which stores an outcome: ok · failed · conflict; a stored name that stays, P-9) |
| `type` | A closed classification of an otherwise uniform row | `notifications.type`, `desk.file.type` |
| `category` | Taxonomy or grouping, often user-visible | `analytics.bot_hits.category`, pattern-registry `category` |

Existing columns that disagree are left alone deliberately — renaming a live column is churn
against stored data for no reader benefit. The rule binds new work.

## Suffix conventions

- **`<x>Schema`** is a Drizzle `pgSchema()` namespace. A Valibot schema that would collide
  with one takes a qualifier: `feedbackFormSchema`, not `feedbackSchema`.
- **`Public<Concept>`** is a sanitized projection crossing to a client. There is no `DTO`
  suffix in this repo.
- **`<Concept>Result`** is the outcome of one operation; qualify it by domain
  (`IngestResult`, `DeliveryResult`) rather than leaving a bare `Result`.

## Acronyms are words

Inside a mixed-case name an acronym is spelled as a word: `AiError`, `McpCallLog`,
`RetrieverId`, `getCssVar`. The repo was already almost unanimous — the give-away was
`AIError` sitting one import away from `SimulateAiError`, which teaches a reader that both
spellings exist and lets them guess wrong. SCREAMING_SNAKE constants are a different casing
system and keep the acronym intact: `AI_PAGE_SIZE`, `MCP_ADMIN_TOKEN`, `R2_ACCOUNT_ID`.

The gate reads declared names, splits them into segments and refuses a shouted acronym.

## i18n keys are namespaced

The Paraglide key space is flat and global, so an unprefixed key squats on a common English
word for the whole app. `greeting`, `sample_text`, `items_count`, `current_language` and the
`section_*` / `formatted_*` families belonged to `/showcases/i18n` alone and would have
silently answered for any later page reaching for the same word. They are now
`showcase_i18n_*`, like the other 1,246 showcase keys.

Every key's first segment names its area, and the gate holds that list. Singular and plural
are one area, not two: `error_5xx_feedback_text` joined the `errors_*` family it belonged to.

## Files are named for what they own

A filename is a name. `service.ts`, `helpers.ts`, `utils.ts`, `constants.ts`, `shared.ts`,
`core.ts`, `handler.ts`, `manager.ts`, `data.ts`, `common.ts` and `misc.ts` name a bucket
instead of a responsibility, and the bucket is what lets unrelated things accumulate:
`admin/helpers.ts` held an audit-context builder *and* an analytics range parser, and
`notifications/service.ts` was a single-method object around what is now `sendNotification`.
The gate refuses those names outright.

Two consequences worth stating:

- **A one-method "service" object is a function.** `NotificationService.send(input)` became
  `sendNotification(input)`. The domain layer is plain functions everywhere else.
- **Constants go in `config.ts` when they are policy** (`src/lib/server/mcp/demo/config.ts`), and in a file
  named for what they are when they are not — `db/analytics/sentinels.ts` holds the
  `UNKNOWN_COUNTRY` / `UNKNOWN_CLIENT` sentinels, which are vocabulary, not policy.

`#lib/utils/` survives as a *directory*: every leaf inside it is sharply named (`cn.ts`,
`safe-path.ts`, `xml.ts`), so the meaning lives where a reader looks for it.

## Singular and plural

For cookies the repo distinguishes them, and the distinction is worth keeping: a **singular**
`cookie.ts` owns one named cookie's contract (`pairing/cookie.ts`, `styles/random/cookie.ts`),
a **plural** `cookies.ts` is a cookie *utility* module (`#lib/utils/cookies.ts`).
`analytics/cookies.ts` held only the consent cookie and is now `analytics/consent-cookie.ts`.

## Names that stay overloaded on purpose

Flagged by audit, examined, kept:

- `AiLayer` / `AiLane` in `showcases/ai/topology.ts` — diagram vocabulary (bands stacked,
  lanes side by side), self-documenting and scoped to one module.
- `'blog-author'` and `'tool-result'` kebab-case enum values among otherwise snake_case
  ones. The first mirrors a URL path segment, the second mirrors the Vercel AI SDK's own
  wire literal `part.type`.
- `Database` declared in both `db/types.ts` and `db/index.ts` — the re-derivation is
  commented, and exists so CLI consumers avoid pulling `$app/env/private`.
- Per-domain `config.ts` files repeating `RATE_LIMIT_WINDOW`, `MAX_UPLOAD_SIZE` and friends.
  Same name, independent values, by design — policy belongs to its domain.
- `#lib/actions/` (Svelte `use:` directives) beside SvelteKit's form `actions`. Both are
  established framework terms; neither is ours to rename.
- The AI tool `search_pattern_library` beside the MCP tool `search_patterns`. Same registry,
  but two tools on two surfaces with separate telemetry — one name would make an admin
  dashboard unable to say which one ran. The rationale is in the tool's own header.
- `?q=` in GET search URLs (`/api/search`, `/admin/users`, `/admin/content/posts`, …) beside
  `query` in JSON bodies and tool arguments (`/api/retrieval/search`, `search_catalog`).
  Each is uniform within its context, and `q` is the web's convention for a GET search param.
- `PanelEmptyState` beside `composites/empty-state/EmptyState`. Not a duplicate: a dock leaf
  needs a compact state, the page-level one has a 18.75rem floor. Same prop names, on purpose.
- `providerMessageId` on `DeliveryResult`. That id belongs to the external service, not to our
  `DeliveryChannel` abstraction, and it is stored as `provider_message_id`.
- `lane` inside the wasm and workers showcases (benchmark bars) and the search two-lane model.
  Route-local visual metaphors and a documented product model, not a general axis word.
- `verifyConnection` in three sibling showcase domains (`graph`, `store`, `cache`). One
  operation against three backends; the shared verb is what lets a reader move between
  `/showcases/db/{graph,storage,cache}/connection` without relearning. The relational page's
  local `measureConnection` was renamed *to* `verifyConnection` for the same reason.
- `markFailed` in `notifications/outbox.ts` and `db/ai/proposals.ts`. Each marks its own
  entity terminal; they never meet in one module.
- `registry` as a filename in seven places. It means the same thing every time — a catalogue
  keyed by id. The one real collision was `mcp/patterns/registry.ts`, which was a registry of
  *tools*, not of patterns, and is now `tools.ts` beside its sibling `src/lib/server/mcp/demo/tools.ts`.
- `assertShowcaseKey` / `SHOWCASE_PREFIX` in `server/store/`. The canonical pair keeps the
  plain name: it is security-critical (SEC-N01) and pinned by a regex in
  `security/authz-coverage.gate.test.ts`. The Redis copy took the qualifier instead.

## Names we cannot move

- **MCP tool names** (`search_patterns`, `get_pattern`, `get_file_excerpt`,
  `trace_capability`, `recommend_emulation_plan`, `validate_snippet`) — external clients
  call them; both transports serve them from `pattern-library/query.ts`, and
  `src/lib/server/mcp/patterns/parity.test.ts` proves stdio↔HTTP agreement by running both.
- **Pattern-registry `id`s** — the MCP surface, the generated docs pages and external
  agents all address patterns by id.
- **Better Auth's tables** — vendor-owned.
- **Stored enum values and column names** — renaming needs hand-written `ALTER … RENAME`
  DDL run before `db:push` (push sees a rename as DROP + CREATE); see
  [blueprint/data/drizzle-workflow.md](./blueprint/data/drizzle-workflow.md).
- **The `notif_*` i18n key names.** They look like an abbreviation to tidy, but
  `notifications.message_key` *stores* them and `renderNotification` resolves the stored
  value against the Paraglide registry at send time. Renaming the keys would blank every
  notification already in the table. An i18n key is only free to move when nothing persists
  it — check before assuming.

## Names the framework owns

- **Never name a Svelte prop `state`.** It collides with the `$state` rune and fails at
  compile time with `store_invalid_shape`. Use the thing's own name (`status`, `phase`,
  `layout`) — the collision is the only reason this generic word is off-limits.

## Retired terms the gate enforces

The one list `src/lib/naming.gate.test.ts` reads (Slice 7: it used to keep its own copy). Each
term is matched case-sensitively on word boundaries in `src/`, `scripts/`, `mcp/`,
`pattern-library/` and `docs/` (generated trees excepted); a match fails and prints the
replacement. Add a row when a rename retires an identifier everywhere; a word retired only for one
concept stays in its table's "Retired" column instead.

This file names every term by definition, so it is the one standing exemption. Any other file
that may keep a term is listed with its reason, and must still contain the term: an exemption for a
file that no longer needs it fails as stale. The count below is checked too, so an exemption is
never added in passing.

Exemptions outside this file: **4**.

| Retired term | Use instead | May also appear in | Why |
|---|---|---|---|
| `CLOUDFLARE_ACCOUNT_ID` | R2_ACCOUNT_ID | — | — |
| `rag-shared` | retrieval-shared | — | — |
| `nRAG` | retrieval | `docs/blueprint/ai/knowledge-base.md` | knowledge-base.md is the retirement record |
| `RetrieverLane` | RetrieverId | — | — |
| `TelemetryLane` | TelemetryOrigin | — | — |
| `ProbeLane` | ProbeCorpus | — | — |
| `RetrievalLayer` | RetrievalCorpus | — | — |
| `PIPELINE_REGISTRY` | RetrievalStepId | — | — |
| `NotificationProvider` | DeliveryChannel | — | — |
| `Progressive Revelation` | Explosive Discovery (docs/foundation/explosive-discovery.md, journey axis) | — | — |
| `ProgRev` | Explosive Discovery (docs/foundation/explosive-discovery.md, journey axis) | — | — |
| `progressive-revelation` | explosive-discovery (the foundation doc and its slug) | — | — |
| `NotificationService` | sendNotification | — | — |
| `workbench` | dock | — | — |
| `conversation_step` | model_call | `docs/blueprint/ai/turn-trace.md` | the trace doc records the rename |
| `conversationStep` | modelCall | — | — |
| `assembleChatbotContext` | composeTurn | — | — |
| `buildSystemPrompt` | composeTurn | — | — |
| `createDeskTools` | the deskbot capabilities' tools() | — | — |
| `buildRetrievalTools` | the chatbot capabilities' tools() | — | — |
| `stepsForScopes` | profile.stepBudget | — | — |
| `DESK_SYSTEM_PROMPT` | DESKBOT_PROFILE.identity | — | — |
| `ContextProbeRequestSchema` | the turn inspector over GET /api/ai/conversations/[id]/turns/[messageId] | — | — |
| `ProbeReport` | InspectedTurn | — | — |
| `PROMPT_BLOCKS` | a turn's recorded blocks (TurnTrace.blocks) | `docs/blueprint/ai/turn-trace.md` | the design record says what replaced the mirror |
| `liveTurnTrace` | TurnInspectorState.inspect | — | — |
| `llmwiki` | corpus map (retrieval.corpus_map, the project-map capability) | `docs/blueprint/ai/knowledge-base.md` | knowledge-base.md is the retirement record |
| `chatbotSession` | chatbotConversation | — | — |
| `createGenerativeSurfaceSession` | createRenderedSurface | — | — |


## Before you add a name

1. Search for the concept first. If it exists under another name, use that one.
2. Search for the *name* you want. If it exists for another concept, pick a different word.
3. If the name needs a qualifier to be unambiguous, add one qualifier — not three.
4. Local variables are exempt. This file is about exported and architectural names.
