# Stage 8D — Frontend reconciliation and release preparation

Stage 8D, authorized 2026-11-30 ("POE — Stage 8C Approval and Stage 8D Authorization"), on top of
the accepted Stage 8C (`28403f8`). **Governing objective:** the frontend expresses coherent
engineering concepts through its components, navigation, state, interaction contracts and design
vocabulary; reusable components, meaningful names and explicit ownership over duplicated
implementation and unnecessary abstraction; the approved backlog completed, so that Stage 8E is
final integration and release readiness, not another exploratory refactoring stage.

**What this stage did not do.** Nothing touched a live database, Neo4j, a deployment, production
logs or secrets, or `main`. No production preflight ran. M10 is written and rehearsed, not applied;
M6 is approved in design only and not run. No unwired external surface was activated. No paid
evaluation ran. Stage 8E has not started.

**Accepted** by ApeDevil on 2026-12-01 (`3d4de2c`) subject to the corrections recorded in §7.

## 1. Outcome

| Requirement | Result | Where |
|---|---|---|
| A2A audience (row 43) | Admin-only by default, one rule for MCP and A2A (`audienceAdmits`); audience decides who may ask, never replaces policy, consent, approval or execution authorization; no compat layer | row 43, D-56 |
| Neo4j timeout (row 42) | A **mandatory release condition**: finite, ≤ 5 minutes, not overridden or disabled; unknown is not a pass; alternatives are ApeDevil's Aura setting or a reviewed raise of `GRAPH_WRITE_SETTLE_MS`, otherwise row 28 stays blocked. No production config touched | row 42, D-63 |
| R-1 uncertain write | A write without an answer (timeout, transport failure, 5xx) keeps its settle deadline; only an answered refusal clears the lease. M10 widens the state CHECK | M10, D-61 |
| Job semantics (row 44) | Claim, skip, lease, renewal and the execution ceiling documented; a skipped start writes no `job_execution` row; row 44 corrected | row 44, `jobs.md`, D-62 |
| Component-first gate | Syntax-aware (Svelte parser), stable ids (`file::signature::hash`, ordinals for twins), positive and negative fixtures, parse errors fail; every listed native control has a disposition | `component-first.gate.test.ts`, `component-first.exceptions.ts`, D-64 |
| Missing primitives | Built: `IconButton`, `Select` with `name` and number binding, `SelectableCard`, `SidebarAction`, `FileInput` (`loading`), `Checkbox` (`indeterminate`), sortable `TableHeaderCell`, `Textarea` (`look="composer"`, `autosize`), `Button`/`Textarea` bindable `ref`; `TagSelectable` reused for presets | `src/lib/components/primitives/`, `shell/` |
| Colour-token gate | Every presentation colour is a token; colour data listed by path or occurrence with its kind and reason; new tokens `--color-scan-surface`, `--chart-label-on-fill`, success/warning `fg` | `color-token.gate.test.ts`, `color-token.exceptions.ts`, D-65 |
| F-3 navigation | One model: section tabs from `#lib/nav/`, one active rule (`sectionTabActive`) | D-66 |
| F-6/F-7 state | Sidebar width has one owner (`sidebar-width.ts`, `sidebarGeometry`, mirrored by `app.html` and held equal by a test); six state kinds; feature state files are `*.state.svelte.ts` (gate) | `state.md` "State conventions", D-67 |
| F-8, F-9, F-15, F-16 vocabulary | `chatbotConversation`, `OpenRecord`, `RenderedSurface`; drafts named apart; `View` only for MCP App Views, `panel` only in the Desk; routes: `_components`, `_sections`, `_state`, nothing loose (gate) | `naming.md` "Frontend vocabulary", `naming.gate.test.ts`, D-68 |
| F-10 forms | One approach per responsibility; server-authoritative commands read through `commandFields` (21 adapters); a cast `get('…') as string` fails the gate | `command-form.ts`, `command-form.gate.test.ts`, `forms.md`, D-69 |
| F-11 overlays | Layer stack owns dismissal order; `modals.svelte.ts` owns only the three app-level dialogs' exclusivity; the mobile drawer yields to a layer opened from it and now returns focus to its menu button | `state.md` "Overlays", D-70 |
| F-12 selection | One authority: `createSelection` (`KeySelection`): keys not records, scoped all/some, mixed header via `Checkbox indeterminate` | `state/selection.svelte.ts` |
| F-13 | `VizDemoCard` is one component (`components/showcases/viz-demo/`) | — |
| Desk (D-14) | Dispositions only: 56 controls and 4 colour literals recorded as `desk`; no Desk code changed beyond import updates for renamed shared names | §2, §3 |
| Icon CSS per route | Built with UnoCSS's own mechanism, measured against a control build, **not kept** (it made every per-route ratchet worse) | §4 |
| Write fence | Enforced by the database: `default_transaction_read_only` plus terminated sessions, an explicit opt-out for the migration runner, a verify script that probes a write; rehearsed | `write-fence.*.sql`, D-71 |
| Verification classes | Step 8 of the procedure classifies each check as read-only or writing; recovery is the restore point plus the previous deployment | release checklist |
| M6 | Approved in design only; not run | row 36 |

## 2. Inventories, before and after

Full method and per-occurrence lists: [stage-8d-inventory/](./stage-8d-inventory/README.md).

| Measure | Slice 8 (before) | 8D (after) |
|---|---|---|
| Native control occurrences in `src/` | 428 | 292 |
| Auto-allowed (hidden input, inside a primitive, headless trigger child) | 201 | 204 |
| Listed with a disposition | — | 88: 19 specialized, 13 justified, 56 Desk |
| Debt: reuse an existing component (class 4) | 65 | 0 |
| Debt: missing reusable component (class 5) | 99 (IconButton 46) | 0 |
| Desk controls (D-14) | 59 | 56, dispositioned `desk` |
| Hardcoded presentation colours that should be tokens | ≈118 | 0 outside the Desk |
| Colour literals accepted, by occurrence | — | 18: 3 3D material, 2 data, 1 measurement, 2 manifest, 6 domain value, 4 Desk |
| Colour sources accepted by path (data) | — | 8 |

## 3. Every frontend finding's disposition

| Finding | Disposition |
|---|---|
| F-1 `panel` outside the Desk | **Fixed.** `QuotaSummary`, `PartDetails`, `CustomizerControls`, `ArchitectureDraftList`, `DevelopmentSection`; gate: no `*Panel.svelte` outside `components/desk/` |
| F-2 `workspace` names three things | **Fixed outside the Desk.** Studio is a "top-level area", Studio models are "architecture drafts"; `workspace` stays the Desk's term (D-14) |
| F-3 nav registry vs local lists | **Fixed.** D-66 |
| F-4 three `focusedPanelId` authorities | **Desk, D-14:** recorded for the Desk refactor; not changed |
| F-5 Desk layout persisted three times | **Desk, D-14:** recorded for the Desk refactor; not changed |
| F-6 sidebar width persisted twice | **Fixed.** One owner, `sidebarGeometry`; `app.html` mirrors it and a test holds them equal |
| F-7 three state-file conventions | **Fixed.** `*.state.svelte.ts`; gate in `naming.gate.test.ts` (reactive adapters listed) |
| F-8 "session" overloaded | **Fixed outside the Desk.** `chatbotConversation`, `OpenRecord`, `RenderedSurface`; `Session` is the auth session only; Desk `record-session` and `document-sessions` wait for D-14 |
| F-9 three drafts | **Fixed.** Named apart in `naming.md` ("Frontend vocabulary") |
| F-10 two validation approaches | **Fixed.** D-69; `admin/ai/peers` included (its refusals reuse the existing invalid-config message) |
| F-11 overlay models | **Fixed.** D-70; browser-verified, including a focus-loss bug fixed in this stage |
| F-12 hand-rolled selection | **Fixed** for Specimen, Cartograph and the SelectionBar section; Desk selection waits for D-14 |
| F-13 `VizDemoCard` duplicate | **Fixed.** One component |
| F-14 non-component logic in `components/desk/` | **Desk, D-14:** recorded; not moved |
| F-15 `View` | **Fixed.** `ProduceEditor`, `ComposeEditor`, `ToolTopology`; gate: `*View.svelte` only in the Desk or listed MCP App Views (none) |
| F-16 page/section/component hierarchy | **Fixed.** `naming.md` rows; `codebase-organization.md` route rule; gate: nothing loose in `src/routes/` |

## 4. Icon CSS per route (experiment, not kept)

Hypothesis: the root stylesheet carried every Lucide icon (274 rules, 13.9 KB gzip), so moving
each icon beside the chunk that uses it would shrink the baseline. Built as a Vite plugin with
UnoCSS's own generator and the same `presetIcons` options, the `dist-chunk` mechanism
(`renderChunk` → asset in `importedCss`), the global sheet blocklisting all but the DB-authored and
edge icons. Every icon had exactly one owner chunk (shared icons owned by the root layout), so no
rule loaded twice. Measured against a control build of the same tree (`V10R_ICON_CHUNKS=0`):

| Variant | route_js_kb | baseline_js_kb | median_route_js_kb |
|---|---|---|---|
| Control (all icons global) | 529.0 | 98.1 | 243.2 |
| Per chunk, shared icons in a root icon sheet | 531.9 | 96.5 | 244.6 |
| Same, chunks under 10 icons give theirs to the root | 530.9 | 100.0 | 245.1 |
| Same, threshold 25 | 531.7 | 100.8 | 245.9 |

Most icons are shared (152 of ~270 ended at the root), small sheets compress worse than the rules
they move, and each adds a request and a preload entry. Only the baseline improved, and only in the
first variant, at the cost of the heaviest route crossing its ceiling. Removed; no ceiling raised.

## 5. Validation

| Check | Result |
|---|---|
| `bun run validate` | **Passed**: typecheck 0 errors (13,777 files), biome clean, **6,228 of 6,228 tests**, MCP tests, registry, evidence (ledger re-recorded from that run), skills, excerpts, i18n, content and opacity checks |
| `bun run validate:build` | **Fails on one ratchet**: `baseline_js_kb` 98.1 / 98. route 529.1 / 530, median 243.2 / 245, total 2,574.5 / 2,600, doc HTML 3.9 / 5 pass. See §6 |
| Browser lane (`bun run test:browser`) | **21 of 21**, including six new frontend contracts (`frontend-contracts.spec.ts`): overlays, selection, sorting, section tabs, server refusal. The compose specs needed a warm dev server (first compile) |
| Screenshots | Light and dark, desktop and 390 px; checked by eye |
| `test:neo4j` (local engine) | **21 of 21** |
| `mcp:conformance` | Every revision matches its baseline |
| `patterns:bench` · `mcp:bench` | All scenarios ok · ran clean |
| Interop | MCP client **19/19**, A2A **24/24** (Python SDK peers) |
| tools/list | **2,653** ≈tokens (ceiling 2,695) |
| Migration rehearsal (Postgres 16) | M1–M10 pass; write fence opened, verified (write refused) and closed |
| Not run | Production preflight, migrations, M6, ingest, sweep, live Neo4j; paid evaluation |

## 6. Limits and open items

- **`baseline_js_kb` 98.1 against the 98 ceiling: ruled (D-72).** HEAD (`48f840c`) measured 97.7.
  The +0.4 KB is `app.js`'s per-route preload lists, which now name the shared primitives the
  routes use (IconButton alone in 79 routes, +860 references). Two further attempts (IconButton
  styles in the root sheet; as utilities) each measured 98.2. ApeDevil approved 98 → 99 on
  2026-12-01; every other ceiling and the method are unchanged.
- **`--color-on-warning`: ruled (D-73).** Added in the Stage 8D corrections, distinct from
  `warning-fg`, with a two-theme contrast test.
- **Desk (D-14).** 56 controls, 4 colour literals, F-4, F-5, F-14 and the Desk parts of F-2, F-8
  and F-12 are recorded for the Desk refactor (owner ApeDevil).
- **Visible changes.** In dark mode, text on primary is dark (the palette's `on-primary`); the
  switch thumb is white; the session warning banner uses `on-warning` on a solid warning fill (Stage 8D corrections). Screenshots in light and
  dark were checked (attached to the 8D report).
- **Cold dev server.** The compose 3D specs can time out on the very first compile of the route in
  the dev server; warm, they pass.

## 7. Corrections after acceptance (made in Stage 8E)

| Ruling | Change | Verification |
|---|---|---|
| D-72 baseline ceiling | `budgets.json` `baseline_js_kb` 98 → 99, dated entry naming 98 / 97.7 / 98.1 / 99, the cause and the rejected alternatives | `validate:build` on the release candidate ([stage-8e.md](./stage-8e.md)) |
| D-73 `--color-on-warning` | New token (light `oklch(0.15 0.03 55)`, dark `oklch(0.18 0.04 55)`), `text-on-warning`; the session banner fill is solid warning, its primary action inverts the pair, its secondary action is outlined; filled warning button and demo slide use it; `tokens.md` documents both tokens | `on-warning-contrast.test.ts` (8 checks, both themes); browser screenshots |

The icon CSS experiment stays recorded in §4 as engineering evidence; its code was not kept.
