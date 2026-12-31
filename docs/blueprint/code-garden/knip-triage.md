# Knip triage

Follow-up F6 of the Code Garden research ([research.md](./research.md), E5a): what Knip reports
on this repository, which reports are real, and what was corrected in `knip.config.ts` so the
default run shows real findings instead of known false ones. Measured on main at `6ffff80`
(2026-12-11), cloud container, Knip 6.3.1.

Knip stays a triage tool. It is not part of `bun run validate`, and this note proposes no new
gate. Nothing was deleted: every finding that looks like dead code is listed below as a pruning
candidate for its own goal.

## How to reproduce

```bash
bunx knip --reporter compact                                     # default run, about 10 s
bunx knip --reporter compact --include exports,types,duplicates  # deep audit, about 11 s
```

## Default run

| | Before | After |
|---|---|---|
| Unused files | 21 | 2 |
| Unused devDependencies | 2 (one line) | 0 |
| Unlisted dependencies | 4 files (`zod` ×2, `rxjs`, `embed-base64` + `embed-text`) | 5 files (`zod` ×2, `rxjs`, `playwright` ×2) |
| Exit code | 1 | 1 |

The run still fails, on purpose: the findings left are real (see "Open findings").

### Unused files: classified

Each file below is reached from outside the module graph Knip sees: by a person running it, by a
shell script, by a spawned process, or by an HTML page. None is named by a `package.json` script,
which Knip would have counted as an entry. Each is now listed one by one in `entry`.

| File | Reached by | Evidence |
|---|---|---|
| `scripts/asset-production/modeling-bench.ts` | manual benchmark | `docs/blueprint/3d/parametric-modeling.md`; evidence path in `pattern-library/registry.json` |
| `scripts/asset-production/modeling-tokens.ts` | manual measurement | `docs/blueprint/3d/parametric-modeling.md`; registry evidence |
| `scripts/asset-production/worker.ts` | spawned as a child process | default command in `src/lib/server/asset-production/isolated-process.ts`; `docs/blueprint/3d/asset-production.md` |
| `scripts/cost/billing-units.ts` | manual measurement | issue #208 report; `billing-units.test.ts` |
| `scripts/cost/bundle-duplicates/split-layout.config.ts` | manual measurement | `scripts/cost/bundle-duplicates/README.md` |
| `scripts/cost/dependency-footprint/{census,compare-object-store,record-client-modules}.ts` | manual measurement | `scripts/cost/dependency-footprint/README.md` |
| `scripts/cost/workload-cost.ts` | manual measurement | `docs/foundation/cost-efficient-design.md`; listed as a tool on `/ced` |
| `scripts/db/changes/poe-stage-8/a2a-audience.preflight.ts` | shell script | `scripts/db/changes/poe-stage-8/production-preflight.sh` |
| `scripts/db/neo4j-reconcile.ts` | manual operator run, shell script | `docs/blueprint/architecture/pattern-ontology-engineering/neo4j-reconciliation.md`; `production-preflight.sh` |
| `scripts/db/neo4j-release-check.ts` | shell scripts | `production-preflight.sh`, `scripts/db/operator/final-verification.sh`; release checklist row 42 |
| `scripts/db/operator/neon-fence-rehearsal.ts` | shell script | `final-verification.sh`; release checklist row 47 |
| `scripts/frontend/control-inventory.ts` | manual inventory | `stage-8d-inventory/README.md`; `src/lib/native-controls.ts` |
| `scripts/local-world/{loopback-only,service-bridge}.ts`, `scripts/local-world/overlay/` | spawned processes; files laid over a copy of the site | `scripts/local-world/README.md`, `start.ts`, `source-copy.ts` |
| `scripts/mcp/claude-code-compat/annotated-server.ts` | shell script | `scripts/mcp/claude-code-compat/check.sh`; `mcp-evolution/claude-code-compat.md` |
| `scripts/patterns/agent-eval.ts` | manual evaluation | `pattern-ontology-engineering/slice-4-1.md`; `pattern-library/bench/README.md` |
| `scripts/architecture/layer-map.ts` | manual analysis | `pattern-library/architecture-engineering/dependency-analysis/README.md` |
| `scripts/patterns/composition-replay.ts` | manual replay | `pattern-library/README.md`; `HISTORY` in `pattern-graph.gate.test.ts` |
| `scripts/perf/browser-compute.ts` | manual probe | `scripts/perf/README.md` |
| `scripts/perf/crawl-cost.ts` | manual probe | `docs/stack/ops/cost-safety.md`; `docs/foundation/cost-efficient-design.md` |
| `scripts/perf/external-comparison/run.ts` | manual benchmark | `scripts/perf/external-comparison/README.md` |
| `scripts/perf/glyph-upload-probe.ts` | manual probe | `scripts/perf/README.md`; `docs/blueprint/3d/product-browser.md` |
| `scripts/perf/minimum-page-probe.ts`, `scripts/perf/minimum-page/toast-{island.ts,page.js}` | manual probe | `scripts/perf/README.md` |
| `scripts/perf/readiness-probe.ts` | release procedure | `docs/stack/ops/production-acceptance.md` |
| `scripts/perf/spatial-render-probe.ts` | manual probe | `scripts/perf/README.md` |
| `scripts/workspace/folder-access/{probe.ts,page.js}` | manual probe | `scripts/workspace/folder-access/README.md` |
| `scripts/workspace/scenario/{probe,loading}.ts` | manual probe | `scripts/workspace/scenario/README.md` |
| `static/showcases/3d/product-browser/experience.js` | `<script>` in `experience.html` | generated by `experiences:publication:build`; asserted in `product-browser-package.test.ts` |
| `static/showcases/3d/product-browser/package-browser.js` | embedded into the MCP App View | generated by `experiences:publication:build`; `embed-text:` import in `src/lib/server/mcp/apps/view/product-browser.ts` |
| `src/lib/components/tribe/tribe-entry.fixture.ts` | imported by address inside a browser spec | `tests/browser/tribe.spec.ts` |
| `tests/browser/mcp-apps-host/host.ts` | `bun build` inside browser specs | `portable-experiences.spec.ts`, `reference-experiences.spec.ts`; `tests/browser/mcp-apps-host/README.md` |

Adding these as entries also cleared two false unused exports: `INVENTORY_STATEMENTS` and
`LEGACY_PURGE_STATEMENTS` in `src/lib/server/retrieval/graph-reconciliation.ts` are used by
`scripts/db/neo4j-reconcile.ts`.

### Dependencies: classified

| Report | Verdict | Change |
|---|---|---|
| `@inlang/plugin-message-format`, `@inlang/plugin-m-function-matcher` unused | false: loaded by path from `project.inlang/settings.json` `modules` | `ignoreDependencies` |
| `embed-text`, `embed-base64` unlisted | false: virtual modules of the View build plugin (`scripts/mcp/build-app-views.ts`, typed in `embedded-files.d.ts`) | `ignoreDependencies` |
| `zod` unlisted (`generative-ui.gate.test.ts`, `approval-boundary.test.ts`) | real: test-only import resolved through `@a2ui/web_core` and `@ag-ui/*` | none, open |
| `rxjs` unlisted (`ag-ui/deskbot/server.test.ts`) | real: resolved through `@ag-ui/client` | none, open |
| `playwright` unlisted (`browser-compute.ts`, `spatial-render-probe.ts`) | real: newly visible now that the probes are entries; `package.json` lists `@playwright/test`, which brings `playwright` | none, open |

## Deep run (`--include exports,types,duplicates`)

| Finding | Count (symbols) | Verdict |
|---|---|---|
| Framework entry exports (`load`, `actions`, `default`, `GET`, `handle`, …) | 760 | framework: SvelteKit reads them by convention |
| WASM bindings (`src/lib/wasm/kernel/*.d.ts`) | 21 | generated |
| `mcp/server.bundle.js` | 3 | generated entry bundle |
| Other unused exports | 16 | checked by hand, below |
| Unused exported types | 69 in 58 files | below |
| Duplicate exports | 0 | — |

Research E5a counted 801 unused exports; the same run now counts 800 (802 before the entry
correction). `PATTERN_BY_ID`, named in E5a, is no longer reported: the `/assurance` page (#127) now
imports it.

### The 16 unused exports

Searched across source, Svelte templates, tests, scripts and docs (generated docs and registry
history excluded).

| Export | Verdict | Evidence |
|---|---|---|
| `RELATIONSHIP_SEMANTICS` (`pattern-library/pattern-graph.ts`) | intentional | the documented single home of relationship meaning (`docs/naming.md`, `pattern-library/README.md`, `slice-3.md`); keep |
| `VIRTUALIZE_ABOVE` (`primitives/virtual-list`) | intentional public API | re-exported by `primitives/index.ts`; the threshold cited in `docs/blueprint/velocity/interaction.md`; keep |
| `resolvePublicAddresses` (`server/http/egress-address.ts`) | retired 2026-12-23 | both clients pin the validated address (`resolvePinnedAddress`), so the unpinned variant had no caller |
| `serializeAttributeProjection` (`dynamic-attributes`) | barrel API, no consumer | re-exported by `dynamic-attributes/index.ts` only |
| `GENERATIVE_SURFACE_ACTION_RISK` (`generative-ui`) | barrel API, no consumer | re-exported by `generative-ui/index.ts` only |
| `transformPoint` (`product-composition/frame.ts`) | barrel API, no consumer | re-exported by `product-composition/index.ts` only |
| `RENDER_SURFACE_TOOL_DESCRIPTOR` (`server/ai/generative-ui`) | barrel API, no consumer | re-exported by its `index.ts` only |
| `AGENT_SKILLS_DISCOVERY_PATH` (`server/patterns`) | barrel API, no consumer | re-exported by `server/patterns/index.ts`; the routes and the interop showcase spell the path literally |
| `explorerHref` (`src/lib/docs/repository-links.ts`) | likely dead | the other `explorerHref` hits are unrelated object properties built from `anatomyHref` |
| `patternResourceKey` (`src/lib/search/resource-key.ts`) | likely dead | no other mention |
| `CAPACITY_EVIDENCE_LABELS` (`architecture-engineering/capacity-evidence.ts`) | likely dead | no other mention |
| `addZone`, `updateZone` (`architecture-engineering/model-operations.ts`) | likely dead | no other mention, including tests |
| `scalingStrategy` (`architecture-engineering/scaling-strategies.ts`) | likely dead | callers use `SCALING_STRATEGIES` |
| `FLOW_TIER_UNITS` (`scalability/scale-evaluation.ts`) | likely dead | no other mention |
| `protectedResourceMetadataUrl` (`server/auth/protected-mcp-services.ts`) | likely dead; protected path | under `src/lib/server/auth/`: removing it needs a pull request with the `authorized` label |

### Unused exported types

| Group | Symbols | Verdict |
|---|---|---|
| CVA `*Variants` types (`button.ts`, `badge.ts`, `tag.ts`, …) | 14 in 13 files | the false-positive class the config already names; component prop typing |
| `contract.generated.ts` (`paths`, `webhooks`, `$defs`) | 3 | generated by `external-service:contract` |
| Component and viz prop/data types (`CommandPaletteItem`, `SankeyData`, `ErdTable`, …) | about 30 | public type surface of `#lib/components`; consumers infer them through props |
| Domain and route-local types (`GraphLabelName`, `CostAtScale`, `PolicyFacts`, …) | about 22 | mostly an exported name for a type used only in its file; not dead code, only an over-wide `export` |

No type is dead code in the sense of unreachable behaviour. Narrowing these `export`s would only
shrink the public surface, so they are not proposed as pruning.

## Open findings

Knip still reports these on the default run. They are real and were left in view on purpose.

| Finding | Why it stays | Follow-up |
|---|---|---|
| `scripts/frontend/color-inventory.ts` unused | a manual tool for writing the colour-token gate's lists, but documented only in its own header; no doc, gate or script names it | document it beside the colour gate, then list it as an entry; or delete it |
| `src/lib/components/desk/panels/record/index.ts` unused | real orphan barrel: the desk showcase imports `RecordPanel.svelte` by path | delete the barrel, or import through it (desk refactor pending) |
| `zod`, `rxjs`, `playwright` unlisted | imported directly but installed only as transitive dependencies | list them as devDependencies (a dependency change, outside F6) |

## Pruning candidates

Each is one small, reviewable goal; none is in F6's scope.

1. **Dead exports, non-protected:** `explorerHref`, `patternResourceKey`, `CAPACITY_EVIDENCE_LABELS`,
   `addZone`, `updateZone`, `scalingStrategy`, `FLOW_TIER_UNITS`. Remove after a last grep.
2. **Barrel API with no consumer:** `serializeAttributeProjection`,
   `GENERATIVE_SURFACE_ACTION_RISK`, `transformPoint`, `RENDER_SURFACE_TOOL_DESCRIPTOR`,
   `AGENT_SKILLS_DISCOVERY_PATH`. Decide per domain whether the barrel is meant as API; for
   `AGENT_SKILLS_DISCOVERY_PATH`, the better change may be to use it where the path is spelled.
3. **Protected:** `protectedResourceMetadataUrl` needs an `authorized` pull request.
4. **Open findings above:** the colour inventory, the record barrel, three devDependencies.

Once those land, the default run can exit 0, and only then is it worth reconsidering it as a gate
(research F6); this note does not make that decision.
