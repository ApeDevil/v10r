---
draft: true
---

# AFS playground: eager and adaptive Desk

AFS-04 (#365) of the Adaptive Feature Supply program (#361). This file records what the
playground is, the choices [measurement.md](measurement.md) §10 left to this piece, and what a
first lab run showed. The lifecycle contract is [architecture.md](architecture.md); the picture
of it is [visualization.md](visualization.md).

## 1. What it is

Two pages built from one commit, differing only in how panel and tool code reaches the browser:

| Variant | Route | Supply |
|---|---|---|
| **E** eager | `/showcases/supply/desk/eager` | the page statically imports every panel and tool component (`supply-modules-eager.ts`), as the Desk does today |
| **A** adaptive | `/showcases/supply/desk/adaptive` | the page statically imports the dock, the catalog, the producer and the Notes editor; the sheet, its tool and the Notes preview each arrive through `import()` on first use (`supply-modules-adaptive.ts`) |

Both render the Desk's own `DockLayout` with the same catalog, markup, accessible names, fixtures
and persistence. No account, no database and no request to another origin: the routes are
prerendered client-only pages (`ssr = false`) and every fixture is in the build.

The code lives in `src/lib/components/desk/supply/`:

| File | Owns |
|---|---|
| `supply-catalog.ts` | panel types, the nested tool, their static command lists and the code units each one needs |
| `supply-producer.ts` | the producer of [architecture.md](architecture.md) §4: the loader wrapper, synchronous reuse of loaded code, Resource Timing attribution, reference counts, the work registry |
| `SupplyPanelHost.svelte` | one panel instance: request, load, failure and retry, mount, visibility, first use, its tool, close and dispose |
| `supply-sessions.state.svelte.ts` | the edits, kept outside the components and keyed by the demo document, not the panel instance |
| `SheetPanel.svelte`, `DocumentPanel.svelte`, `NotesPreview.svelte`, `ColumnSummaryTool.svelte` | the supplied units; `NotesPreview.svelte` is the part of Notes that loads on use |

The contract is `#lib/desk/supply-log.ts`, the only module the producer and the supply inspector
(AFS-05) share. The live log of a page is `globalThis.__afsSupplyLog` (`snapshot()`), for the
AFS-07 runner.

## 2. Choices for the dependent pieces

**Supply units under test** (measurement §2):

| Id | Unit | Why |
|---|---|---|
| **P1** | Budget sheet (`panel:sheet:*`) | the Desk's spreadsheet grid, formula bar, status bar and formula engine, reused as they are |
| **P2** | Notes (`panel:document:*`) | a different panel with the Desk's markdown rendering and prose styles. Since #440 a split unit: the editor is startup code in both variants, the preview (`code:notes-preview`) loads on use in A and has its own failure and Retry while the editor keeps working |
| **T1** | Column summary (`tool:column-summary:*`), inside P1 | a nested tool with its own UI; it shares the formula engine with P1 |

**Variant switch**: two routes, not a query parameter. A single route that picked the variant at
run time would have to import both supplies, and the eager imports would then sit in the
adaptive page's closure.

**Discoverability without code**: the catalog declares each panel and the tool (`declared`
events carry the type-level id, `panel:<type>` or `tool:<name>`, and `detail.modules`). The host
draws each panel's commands as a toolbar and registers them in the dock's panel menus from the
catalog, so the Column summary command is visible and keyboard-reachable before its code loads.
This closes finding F7 for the playground: commands no longer depend on a mounted component.

**Edits** belong to a demo document (`documentKey`, the panel type), not to the panel instance:
the activity bar gives a reopened panel a new instance id, and the edit must survive that. They
are written under `afs-playground:<variant>:` only; Reset demo data removes those keys and nothing
else. `DockLayout` gained an optional `storageNamespace` so the demo's theme and workspace keys
stay out of the Desk's own; unset, the Desk behaves as before.

**Background work** is real and declared: each panel listens for cross-tab storage changes and
debounces its save; the host observes visibility and waits for first use. Every piece registers
through `startWork`, so `disposed.openWork` is a count, not a claim.

## 3. Event emission

The producer follows architecture.md §3.5 with these readings, agreed with AFS-05:

- `declared` uses the type-level unit; an instance counts as declared when its first two id
  segments were.
- An instance `acquired`s its own code unit and every dependency on mount and `released`s them on
  dispose. A code unit whose count returns to zero after it was evaluated gets `retained`
  (evidence `inferred`: the browser cannot unload it, so this is reasoning, not observation).
- `code-settled` takes `bytes` and `cache` from the `PerformanceResourceTiming` entries that
  started after `code-started` and are not yet claimed by another settle. No entry means
  `bytes: null`; `cache` is then `memory` when the module was evaluated earlier in the page (and
  in E at startup), otherwise `unknown`.
- A reopened panel or tool takes its component from `reuse`, in the same task as the request:
  `code-started` and `code-settled` (`cache: memory`, `bytes: null`) follow each other at once
  ([repeat-activation.md](repeat-activation.md)).
- Eager loads still emit `code-started` and `code-settled` (`cache: memory`), so both variants
  bound the same windows (measurement §2 item 4).
- Edits are a data unit of their own (`data:<document>-edit`) with `data-started` and
  `data-settled` carrying `store` and `edit`, as AFS-05 reads them; the page and its startup code
  settle as `code:page-html` and `code:shell` ([scenarios.md](scenarios.md) §2).
- A new `session` id per page load; `seq` restarts with it.

## 4. Deferrable set, first lab reading

Taken before Notes was split (#440); current sizes are in [revalidation.md](revalidation.md).

One reading, not the AFS-07 result: a local production build served by
`scripts/perf/serve-build-output.ts` (uncompressed), headless Chromium 1440×900 and 390×844, cold
context, gzip sizes computed from the served files (**observed** files, **inferred** gzip).

| | E | A |
|---|---|---|
| startup JS + CSS (shell ready + 2 s) | 447.9 KB gz, 158 files | 432.8 KB gz, 142 files |
| after opening P1, T1 and P2 | 447.9 KB gz | 448.4 KB gz |

The deferrable set, the code fetched on first use of P1, T1 and P2 in A, is 15.6 KB gz in 16
files; A's startup is 15.1 KB gz lower. Both viewports load the same startup files. Most of the
page weight is the site shell and the dock, which both variants need; the panels used here are
small. Whether the difference holds across repeated trials and conditions is for AFS-07.

## 5. Checks

`tests/browser/supply-desk.spec.ts` (run against the production build, as measurement §3
prescribes) holds these invariants of architecture.md §6 for both variants unless noted:
`declared-before-requested`, `seq-orders`, contract validity of every event,
`initial-excludes-unopened` (A), first use fetches code from the network (A) and finds it in
memory (E), the tool's command shown before its code (A), `failure-is-visible` and
`retry-converges` with every script request refused until Retry (A), `edits-survive-close`
across a tab switch and a close, `no-work-after-dispose` with `openWork: 0`, no network code on
reopen plus `retained` (A), `demo-storage-only`, and `eager-equivalence` of the final sheet.
`tests/browser/desk-mobile-bar.spec.ts` repeats `edits-survive-close`, `no-work-after-dispose` and
the reopen from memory through the phone bar, in an emulated phone viewport.

## 6. Limits

- The copy is English only; the playground is a lab exhibit, not a translated page.
- Resource attribution is by time window. Two loads that overlap would split their files by
  which settles first; the task script never overlaps them.
- Against a server that does not compress, `transfer` is the uncompressed size. Compressed
  figures are estimates.
- `docs/afs/` is not served, so the server docs glob (`src/lib/server/docs/manifest.ts`) leaves it
  out: every file it reads is inlined into each of the five functions and counts against
  `cost:daily`'s function-bundle ceiling (this page alone is ~41 KB there).
- The supply inspector is loaded on request below the dock, and the cache scenarios sit next to
  Reset demo data: [scenarios.md](scenarios.md) (AFS-06). The findings page is `/showcases/supply`,
  the record is `adaptive-feature-supply`, and the published reading is
  `docs/blueprint/architecture/adaptive-feature-supply.md`.
