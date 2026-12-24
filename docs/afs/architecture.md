---
draft: true
---

# Adaptive Feature Supply: Desk audit and lifecycle contract

AFS-01 for program #361. This is a research document. It audits how the Desk supplies its code
and data today, compares three techniques that are often confused, and proposes the event
contract that the playground (AFS-04), the inspector (AFS-05) and their integration (AFS-06)
build against. It changes no Desk code.

Every source reference is `path:line` at commit `018f066` (main when this audit was written).
Each finding carries one evidence label:

| Label | Meaning |
|---|---|
| **observed** | Read in the source, or measured by a committed gate, at that commit |
| **inferred** | Follows from observed facts by reasoning, not run or measured here |
| **unknown** | Not determinable from the source; needs a measurement (AFS-03, AFS-07) |
| **simulated** | Illustrative values, never a measurement |

---

## 1. Three techniques, three jobs

The program asks whether the Desk can grow in capability while staying discoverable and
lighter at startup. Three techniques answer different parts of that question, and the audit
keeps them apart.

| Technique | Question it answers | Layer | What it saves | What it can break |
|---|---|---|---|---|
| **Progressive disclosure** | What does the person *see* now? | Interface | Attention | Discoverability, when hiding replaces nesting |
| **Code splitting** | Which code ships in which file? | Build | Nothing by itself; it only makes deferral possible | Request count, cache granularity |
| **Lazy loading** | When does a file get *fetched and run*? | Runtime | Startup transfer and parse/run work | First-use latency, offline use, failure paths |

How they relate:

- Progressive disclosure is v10r's design principle 3, organized by
  [Explosive Discovery](../foundation/explosive-discovery.md): *nothing is hidden, everything is
  nested by meaning*. It is about the interface and needs no build support.
- Code splitting is a precondition for lazy loading, not a saving. In Vite and SvelteKit a
  dynamic `import()` is the split point; a static `import` keeps the code in the importer's
  closure ([Vite features](https://vitejs.dev/guide/features),
  [SvelteKit performance](https://svelte.dev/docs/kit/performance)).
- Lazy loading only pays when the deferred code is *not used in the common session*. A panel
  that almost every visit opens gains a first-use delay and saves nothing.
- The coupling that matters for AFS: **disclosure must never depend on loading.** A tool the
  person cannot see until its code has arrived is hidden, not nested. The catalog that makes a
  capability discoverable has to be available without the capability's code.

The [progressive disclosure article by NN/g](https://nngroup.com/articles/progressive-disclosure/)
states the interface side: defer secondary features to a secondary screen, while keeping their
existence evident. AFS adds the supply side: defer their code too, without breaking that
evidence.

---

## 2. Audit of the current Desk

### 2.1 Layers

The Desk has four layers that AFS treats as separately suppliable units. "Nested tool" means a
capability inside a panel instance with its own UI and code, opened by an explicit action.

| Layer | What it is today | Where |
|---|---|---|
| **Shell** | `DockLayout` and its chrome: split tree, tab bars, activity bar, mobile projection, shortcuts, preferences, unsaved-close confirm | `src/lib/components/desk/DockLayout.svelte:506` |
| **Catalog** | The panel types with label, icon and chord; the About prose | `src/lib/desk/panels.ts:3`, `src/lib/desk/help.ts:24` |
| **Panel** | One component per type, rendered per instance id | `src/routes/[[locale=locale]]/(public)/showcases/desk/+page.svelte:126` |
| **Nested tool** | Dialogs and drawers inside a panel: bot manager (tools, storage, provider, context sections), editor metadata drawer, explorer move-to dialog and preview | `panels/bot/ChatPanel.svelte:45`, `panels/bot/BotManagerDialog.svelte:6`, `panels/editor/EditorPanel.svelte:19`, `panels/explorer/ExplorerPanel.svelte:13`, `:29` |

### 2.2 Findings

| # | Finding | Evidence | Label |
|---|---|---|---|
| F1 | The Desk route is client-only (`ssr = false`), so all of it runs in the browser and module-level state is per tab. | `showcases/desk/+layout.ts:6` | observed |
| F2 | Seven of the eight panel components are static imports of the route page, so their code is in the route's closure whether or not a panel of that type is ever opened. | `showcases/desk/+page.svelte:4-10` | observed |
| F3 | One panel is already lazy: `record` loads through `{#await import(...)}` on first render, with a comment naming the reason (least-opened panel). There is no pending state, no error branch and no retry: a failed chunk renders nothing. | `showcases/desk/+page.svelte:146-150` | observed |
| F4 | The Desk is the heaviest route: 536.9 KB gzip JS+CSS against a ceiling of 546, measured at `98a10e6`. How much of it is each panel and nested tool is not broken down anywhere. | `src/lib/server/perf/snapshot.json` (`route_js_kb`, `heaviest_route`), `budgets.json` (`ceilings.route_js_kb`) | observed (total), unknown (split) |
| F5 | Every nested tool is a static import of its panel, so it ships with the panel. The bot manager's four sections arrive with the chat panel. | `ChatPanel.svelte:45`, `BotManagerDialog.svelte:6-9` | observed |
| F6 | The catalog is pure data with no component references. The activity bar, View menu, mobile drawer and About table all read it, so every panel *type* is discoverable without its code. | `panels.ts:15-46`, `DockLeaf.svelte:33-42` | observed |
| F7 | Panel *menus* are not in the catalog. A panel registers them on mount, keyed by instance id; the desktop kebab, mobile sheet, keyboard matcher and About shortcut table read the registry. A panel's commands and chords therefore exist only while its component is mounted. | `panel-menus.state.svelte.ts:45`, `DeskShortcuts.svelte:47`, `ExplorerPanel.svelte:411`, `EditorPanel.svelte:391` | observed |
| F8 | All tabs of a leaf stay mounted and are hidden with `display: none`; the mobile projection does the same for every open panel. Mount equals open, not visible. A hidden panel keeps its listeners, timers and bus subscriptions. | `DockLeaf.svelte:87-91`, `:133-138`, `DockMobileView.svelte:70-75` | observed |
| F9 | Closing removes the panel from the tree but keeps its definition in the panel registry, so undo is a plain re-add, which remounts the component. | `dock.state.svelte.ts:89-104`, `DockLayout.svelte:164` | observed |
| F10 | Whether a close loses work depends on the panel. Spreadsheet, record and bot keep a session outside the component (keyed by user and file, or user, workspace and panel), so close and reopen reuse it. The editor keeps its buffer in the component; closing an unsaved editor destroys it, which is why every close route asks the unsaved-close guard first. | `spreadsheet-session.svelte.ts:44`, `state/document-sessions.ts:27`, `state/desk-bot-session-registry.ts:21`, `EditorPanel.svelte:447`, `dock.state.svelte.ts:288-311` | observed |
| F11 | Unsaved work is drained on sign-out through sources that are themselves lazily imported, so the shell can ask without loading the Desk. | `state/unsaved-work.ts:36-45` | observed |
| F12 | Cross-panel messages go through the DeskBus. It keeps the last payload per channel and replays it to late subscribers that ask, which is how a panel mounted later catches up. Request/answer pairs (`ai:refresh_file` → `ai:file_refreshed`) only work if a panel showing the file is mounted; otherwise the bot session records that no panel answered. | `desk-bus.svelte.ts:38`, `:57`, `dispatch-desk-effect.ts:57`, `docs/blueprint/desk/README.md` (Desk Effect Contract) | observed |
| F13 | AI effects and client actions open panels through the same dock operations as the person (`addPanel`, `focusPanel`). A lazy panel would be opened by them too, without a user gesture. | `dispatch-desk-effect.ts:44-55`, `arrange-action-handlers.ts:185` | observed |
| F14 | Restoration has four sources: persisted layout (localStorage, merged with the catalog so stale ids drop out), workspace switch, deep links (`?open=`, `?panel=`, `?post=`) and undo. All of them call the same dock operations; on reload, every panel in the restored tree mounts at once. | `DockLayout.svelte:127-159`, `:466-503` | observed |
| F15 | Shared code: every panel reaches the dock, bus, panel-menus and context registries through `#lib/components/desk/index.ts`, and the primitives and composites through their barrels. Which of these land in shared chunks versus the route chunk after the build is not recorded. | `components/desk/index.ts`, `ExplorerPanel.svelte:7` | observed (imports), unknown (chunking) |
| F16 | Background work in the Desk is event-driven (listeners, debounces, bus subscriptions, the bot's stream). The only interval is the five-second delete-all countdown in bot storage, started by an explicit action. Idle CPU of a mounted but hidden panel has not been measured. | `BotStorageSection.svelte:63`, `SpreadsheetPanel.svelte:62-82` | observed (sources), unknown (cost) |
| F17 | The Desk blueprint still names a `desk-panels.ts` component registry and `panel-menus.svelte.ts`; neither file exists. The type-to-component mapping is the `{#if}` chain in the route page. | `docs/blueprint/desk/README.md:17`, `:27`, `:186` | observed (doc drift; out of scope here) |

### 2.3 What the audit means for AFS

- **The catalog is already the right shape** (F6): types are discoverable without code. The gap
  is F7: commands and chords are declared by mounted components, so a lazy panel's or tool's
  commands vanish from the kebab, sheet, `?` dialog and keyboard until it loads. An adaptive
  Desk needs a static command catalog per panel type, or it trades startup bytes for
  discoverability.
- **Mounted is not active** (F8). Today "open" means "mounted and running". The contract below
  separates *open*, *visible* and *working*, because that is where idle work hides.
- **State survival already has a pattern** (F10): a session that outlives the component. The
  editor is the exception and the playground should not copy it.
- **The one lazy panel shows the missing pieces** (F3): no pending state, no failure branch,
  no retry, no evidence of what was fetched.
- **The per-panel weight is unknown** (F4, F15). Whether deferring any panel saves enough to
  matter is AFS-03's and AFS-07's question; this document does not guess a number.

---

## 3. Proposed lifecycle contract

### 3.1 Names

`docs/naming.md` already spends several words this program uses in prose. Code must not reuse
them for a second concept:

| Program word | Already means | Proposed code name |
|---|---|---|
| capability | An AI assistant's capability (`AssistantCapability`) | **supply unit** (`SupplyUnit`) |
| activation | A per-turn AI rule (`Activation`) | **first use** for the event; *mount* and *visible* for the states |
| trace | A recorded AI turn (`TurnTrace`) | **supply log** (`SupplyLog`) |
| inspector | The AI turn inspector | **supply inspector** (`SupplyInspector`) |

AFS-04 adds the names it actually uses to `docs/naming.md` in the same change.

### 3.2 Supply units

A supply unit is one thing that can be declared, fetched, mounted and released. Each has a
stable id and, except the shell, a parent.

| Kind | Id shape | Parent | Example |
|---|---|---|---|
| `shell` | `shell` | none | Dock chrome and its state |
| `catalog` | `catalog` | `shell` | Panel types and their static command lists |
| `panel` | `panel:<type>:<instance>` | `catalog` | `panel:spreadsheet:spreadsheet-demo-1` |
| `tool` | `tool:<name>:<panel instance>` | its panel | `tool:formula-help:spreadsheet-demo-1` |
| `code` | `code:<module>` | none (shared) | A chunk or module group |
| `data` | `data:<resource>` | none (shared) | A demo fixture or saved edit |

`code` and `data` units are **dependencies**: shared, reference-counted, and never owned by one
panel. A panel or tool *acquires* them.

### 3.3 States

```
declared ─► requested ─► loading ─► mounted ─► visible
                │            │          ▲  ▲       │
                │            ▼          │  │       ▼
                │         failed ─retry─┘  │    hidden ─► closed ─► disposed
                │                          │                 │
                └──────────────── restored ┴─────────────────┘
```

- **declared**: in the catalog; discoverable; no code fetched.
- **requested**: a trigger asked for it.
- **loading**: its code or data is being fetched.
- **failed**: fetch, parse or mount failed; carries whether a retry is possible.
- **mounted**: component instance exists; menus, context and subscriptions registered.
- **visible / hidden**: on screen or not. Hidden units may still be working.
- **closed**: removed from the layout; state either kept outside the component or lost.
- **disposed**: component torn down, listeners released. Its *code* stays in the module map:
  browsers do not unload evaluated modules, so code is **retained**, never freed.

### 3.4 Event envelope

Every event is one JSON object appended to the supply log:

```ts
interface SupplyEvent {
  v: 1;
  seq: number;
  at: number;
  session: string;
  unit: { kind: 'shell' | 'catalog' | 'panel' | 'tool' | 'code' | 'data'; id: string; parent: string | null };
  type: SupplyEventType;
  evidence: 'observed' | 'inferred' | 'unknown' | 'simulated';
  source: string;
  detail: Record<string, unknown>;
}
```

- `seq` is monotonic per session; `at` is `performance.now()` milliseconds. Order by `seq`,
  never by `at`.
- `source` names the emitting module, so the inspector can show who claimed what.
- `evidence` is per event, not per log: an observed mount can be followed by an `unknown`
  cache state.

### 3.5 Event types

| Type | Emitted when | Required `detail` |
|---|---|---|
| `declared` | Catalog entry exists | `label`, `discoverableVia` (`activity-bar`, `menu`, `palette`, `shortcut`, `drawer`) |
| `requested` | A trigger asks for the unit | `trigger` (`user`, `deep-link`, `restore`, `undo`, `ai-effect`, `ai-action`, `prefetch`), `via` |
| `code-started` / `code-settled` | A dynamic import starts / settles | `module`; on settle `outcome` (`ok`, `error`), `bytes` (`{ transfer, encoded, decoded }` or `null`), `cache` (`network`, `http-cache`, `memory`, `unknown`) |
| `data-started` / `data-settled` | A data read starts / settles | `resource`; on settle `outcome`, `bytes`, `cache`, `revalidated` (boolean or `null`) |
| `acquired` / `released` | A unit starts / stops depending on a shared unit | `dependency`, `refs` after the change |
| `mounted` | Component instance created and registrations done | `registered` (`menus`, `context`, `bus:<channel>` …) |
| `shown` / `hidden` | Visibility changes | none |
| `work-started` / `work-stopped` | A timer, listener, stream, observer or subscription starts / stops | `work` (`timer`, `listener`, `stream`, `observer`, `subscription`), `name` |
| `first-use` | The person's first interaction after mount | `msSinceRequested` |
| `failed` | Fetch, parse or mount fails | `phase` (`code`, `data`, `mount`), `reason`, `retryable` |
| `retried` | A retry is started | `attempt` |
| `closed` | Removed from the layout | `state` (`kept`, `flushed`, `discarded`), `undoable` |
| `disposed` | Component destroyed | `openWork` (count still running, expected 0) |
| `restored` | Brought back | `from` (`undo`, `reload`, `workspace`, `deep-link`), `state` (`session-reused`, `reloaded`, `draft-recovered`, `lost`) |
| `retained` | Code of a disposed unit remains evaluated | `module` |

`bytes` is `null` when the browser does not expose it (cross-origin resources without
`Timing-Allow-Origin`, or a memory-cache hit that produces no resource entry). A `null` is
`unknown`, never `0`.

---

## 4. Ownership: producer and inspector

The program separates the system that does the work from the system that shows it.

| Role | Owns | Never does |
|---|---|---|
| **Producer** (AFS-04, AFS-06) | The Desk playground, its loaders, and the emit calls at each site that observes a fact: the loader wrapper (`code-*`, `failed`, `retried`), the panel host (`mounted`, `shown`, `hidden`, `closed`, `disposed`), the session owners (`restored`, `closed.state`), and a resource-timing collector that turns `PerformanceResourceTiming` entries into `bytes` and `cache` | Interpret, aggregate or label beyond its own observation; import the inspector |
| **Contract** (shared) | The `SupplyEvent` types, the event table above and a validator | Hold state, or carry UI |
| **Inspector** (AFS-05) | Reading the supply log, deriving views (open versus visible versus working, copy versus transfer, retained versus active), and drawing them as AFS-02 designs | Emit lifecycle events; observe the Desk directly; turn `unknown` into a number |

Rules that keep the roles apart:

1. The producer emits only what it observed at the emitting site. Anything derived is the
   inspector's job.
2. The inspector reads through one sink interface (append, subscribe, snapshot). Fixtures for
   AFS-05 are recorded or hand-written supply logs labelled `simulated`.
3. The inspector's own cost is measured separately (AFS-03): it emits nothing into the log it
   reads, and its bundle never counts toward the Desk's.
4. The contract is the only module both sides import. A change to it is a change to both.

---

## 5. Worked trace

One session in the adaptive playground, from a cold start to a restore. All values are
**simulated** and only show the shape; real numbers belong to AFS-07.

| seq | unit | type | detail | evidence |
|---|---|---|---|---|
| 1 | `shell` | `mounted` | `registered: [dock, bus, menus]` | observed |
| 2 | `catalog` | `declared` | `panel:spreadsheet`, `discoverableVia: [activity-bar, palette]` | observed |
| 3 | `catalog` | `declared` | `tool:formula-help`, `discoverableVia: [menu]` | observed |
| 4 | `panel:spreadsheet:s1` | `requested` | `trigger: user`, `via: activity-bar` | observed |
| 5 | `code:spreadsheet` | `code-started` | `module: spreadsheet` | observed |
| 6 | `code:spreadsheet` | `code-settled` | `outcome: ok`, `bytes: {transfer: 14200, …}`, `cache: network` | simulated |
| 7 | `panel:spreadsheet:s1` | `acquired` | `dependency: code:grid-core`, `refs: 1` | observed |
| 8 | `data:sheet-demo` | `data-settled` | `outcome: ok`, `cache: unknown` | observed / unknown |
| 9 | `panel:spreadsheet:s1` | `mounted` | `registered: [menus, context, bus:ai:refresh_file]` | observed |
| 10 | `panel:spreadsheet:s1` | `shown` | | observed |
| 11 | `panel:spreadsheet:s1` | `first-use` | `msSinceRequested: 310` | simulated |
| 12 | `tool:formula-help:s1` | `requested` | `trigger: user`, `via: menu` | observed |
| 13 | `code:formula-help` | `code-settled` | `outcome: error`, `bytes: null` | observed |
| 14 | `tool:formula-help:s1` | `failed` | `phase: code`, `retryable: true` | observed |
| 15 | `tool:formula-help:s1` | `retried` | `attempt: 2` | observed |
| 16 | `code:formula-help` | `code-settled` | `outcome: ok`, `cache: network` | observed |
| 17 | `tool:formula-help:s1` | `mounted` | | observed |
| 18 | `panel:spreadsheet:s1` | `closed` | `state: kept`, `undoable: true` | observed |
| 19 | `tool:formula-help:s1` | `disposed` | `openWork: 0` | observed |
| 20 | `panel:spreadsheet:s1` | `disposed` | `openWork: 0` | observed |
| 21 | `code:spreadsheet` | `retained` | | inferred |
| 22 | `panel:spreadsheet:s1` | `restored` | `from: undo`, `state: session-reused` | observed |
| 23 | `code:spreadsheet` | `code-settled` | `cache: memory`, `bytes: null` | observed / unknown |
| 24 | `panel:spreadsheet:s1` | `mounted` | | observed |

What the trace demonstrates:

- The tool was discoverable (seq 3) before any of its code existed.
- The first failure is visible and recoverable (13 to 17), unlike the current record panel (F3).
- Close disposes work (19, 20) but keeps the edit (18, 22): state lives in a session, as in F10.
- The second load transfers nothing new (23): `bytes: null` with `cache: memory` is reported
  as unknown transfer, and the inspector shows it as reuse, not as a zero-byte download.
- Code is retained (21), so reopening is cheap. The contract never claims memory was freed.

---

## 6. Testable invariants

Each invariant is written so a unit test over a supply log, or a browser test over the
playground, can fail on it. AFS-04 and AFS-05 cite them by id.

| Id | Invariant | Checked by |
|---|---|---|
| `declared-before-requested` | Every `requested` unit, and its parent, has a prior `declared` (tools included). Nothing is reachable only after its code loads. | log test |
| `commands-without-code` | Every command and chord of an unloaded panel or tool appears in the kebab, mobile sheet and `?` dialog from the catalog alone. | browser test |
| `initial-excludes-unopened` | In the adaptive run, before any `requested`, no `code-settled` names a module the catalog supplies on use. A part declared as startup code, like the Notes editor (#440), is no violation; its preview is. | log test + resource timing |
| `one-settle-per-start` | Every `code-started` and `data-started` has exactly one matching settle. | log test |
| `failure-is-visible` | Every `failed` leaves a visible error with a retry when `retryable`, and the panel's other units keep working. | browser test |
| `retry-converges` | After a transient failure, one `retried` followed by `ok` leads to `mounted` with no duplicate mount. | log test |
| `no-work-after-dispose` | After `disposed`, no `work-started` for that unit, and its `openWork` is 0. | log test |
| `hidden-work-declared` | Any `work-started` on a hidden unit is listed by name; the playground's target is none except the save path. | log test |
| `edits-survive-close` | A unit closed with `state: kept` restores with `session-reused` or `draft-recovered`, and the edit is present. | browser test |
| `refs-balance` | For every dependency, `acquired` minus `released` equals the number of mounted units holding it; it never goes negative. | log test |
| `unknown-is-not-zero` | A `bytes` or `cache` the browser did not expose is `null` / `unknown`, never `0` / `network`. | log test |
| `seq-orders` | `seq` strictly increases; consumers never sort by `at`. | log test |
| `inspector-is-passive` | With the inspector mounted and unmounted, the Desk's log is identical apart from `at`. | browser test |
| `demo-storage-only` | Every storage key the playground writes or clears starts with its own prefix; no other site key changes. | browser test |
| `eager-equivalence` | The eager and adaptive runs complete the same task script with the same final state; only timings and transfer differ. | browser test |

---

## 7. Limits of this audit

- Per-panel and per-tool weights are **unknown** (F4, F15). The program's target, lower cold
  startup bytes, cannot be judged from source; it depends on AFS-03's protocol.
- Idle cost of hidden mounted panels is **unknown** (F16).
- Browser exposure of transfer and cache state varies. Same-origin chunks normally expose
  `transferSize`; a memory-cache hit may produce no entry at all. The contract reports both
  cases as unknown rather than guessing.
- The contract is a proposal for the playground. Adopting it in the production Desk is outside
  #361 and needs its own goal; the production Desk stays unchanged.
- F17's documentation drift is recorded, not fixed, because this piece may only write this file.
