# AFS resource visualization — storyboard

Adaptive Feature Supply (program #361), piece AFS-02 (#363). This document designs the
picture the AFS playground shows beside the Desk: where each piece of code and data lives,
moves and works while a person discovers, opens, uses, closes and reopens a panel and its
nested tools. It is a design for AFS-05 (#366, the lifecycle inspector) to build and AFS-06
(#367) to wire. It names no events and fixes no schema: the event contract belongs to
AFS-01 ([architecture.md](./architecture.md)); this storyboard states only what each frame
must be able to show. Measurement protocol and success criteria belong to AFS-03
([measurement.md](./measurement.md)).

Every number below is **illustrative**. None was measured. The traces exist to fix the
shape of the picture, not to predict a result.

## What the picture must answer

A reader watching the playground should be able to answer, for any moment of a session:

1. Which code is on the page, which is not yet, and which choices are still discoverable
   without it.
2. What crossed the network for the last action, and how much — and what did not, because
   a copy already existed.
3. Where each copy lives: server, HTTP cache, service-worker cache, page memory.
4. What is doing work right now, and what is merely kept.
5. Where the person's edits are, and whether they survive closing, reopening and reloading.
6. How sure the picture is about each of the above.

## Grounding in the current Desk

The storyboard reuses the existing Desk model; these are the facts it depends on.

| Fact | Source |
|---|---|
| The desk route statically imports every panel component except Record, which loads through `import()` on first use | [`showcases/desk/+page.svelte`](../../src/routes/[[locale=locale]]/(public)/showcases/desk/+page.svelte) |
| Panel types, labels and activity-bar items are plain data, available without any panel's code — the catalog a person discovers from | [`src/lib/desk/panels.ts`](../../src/lib/desk/panels.ts) |
| Closing a panel removes its tree entry but keeps its registry entry, so undo re-attaches it | [desk-workspace record](../pattern-library/desk-workspace.md) (emulation notes), [`dock.state.svelte.ts`](../../src/lib/components/desk/dock.state.svelte.ts) |
| Some panel state outlives the panel: the spreadsheet session and the Desk Bot session are kept in registries, not in the component | [`spreadsheet-session.svelte.ts`](../../src/lib/components/desk/panels/spreadsheet/spreadsheet-session.svelte.ts), [`desk-bot-session-registry.ts`](../../src/lib/state/desk-bot-session-registry.ts) |
| Layout and workspaces persist to `localStorage` (`dock-layout` by default, the desk passes `desk-layout`; `desk-workspaces`) | [`dock.persistence.ts`](../../src/lib/components/desk/dock.persistence.ts), [`workspace.persistence.ts`](../../src/lib/components/desk/workspace.persistence.ts) |
| The service worker serves `/_app/immutable/` cache-first from its own `cache-<version>` and admits files only as they are used; HTML and `__data.json` are never cached | [`sw-policy.ts`](../../src/lib/pwa/sw-policy.ts), [`service-worker/index.ts`](../../src/service-worker/index.ts) |
| The desk renders client-only (`ssr = false`) | [`showcases/desk/+layout.ts`](../../src/routes/[[locale=locale]]/(public)/showcases/desk/+layout.ts) |

Two platform facts shape the picture more than any Desk detail:

- **An evaluated ES module cannot be unloaded.** Once a panel's chunk has run, it stays in
  the page's module map until the page goes away. Closing a panel can stop its work and
  drop its component, never its code. The picture therefore never shows code "leaving" the
  runtime on close; it shows it turning from *active* to *retained*.
- **The browser exposes transfers, not copies.** Resource Timing reports what a request
  cost; it does not list what sits in the HTTP cache or in memory. Most "where is the copy"
  answers are inferred from what did or did not travel, and the picture must say so.

## The five places

The picture is the Desk plus four places, side by side, in this order (left to right on
desktop, top to bottom on a phone): **Desk**, **Server**, **Network**, **Browser storage**,
**Runtime**. The order follows a first fetch: from where the person acts, to the origin,
across the wire, into the browser's keeping, into running code.

| Place | Holds | Rows inside it |
|---|---|---|
| Desk | What the person sees and can choose | catalog entries (activity bar, panels drawer, a tool's menu entry), open panels, the focused panel, the person's edit |
| Server | The deployed files (origin and CDN, not split — the playground cannot see the difference) | shell, catalog data, panel chunks, tool chunks, shared chunks, fixtures |
| Network | Transfers of the last action, one row per request | file, bytes on the wire, outcome |
| Browser storage | Durable copies the browser keeps across page loads | HTTP cache, service-worker cache (`cache-<version>`), `localStorage` (layout, demo edits), any demo IndexedDB |
| Runtime | The current page's memory and work | module map (evaluated code), mounted components, live sessions, timers / observers / workers |

A copy is one card in one place. The same file can have a card in Server, Browser storage
and Runtime at once; that is the point of the picture.

## Marks

Each distinction the program asks for has its own mark. Shape and text carry the meaning;
colour only repeats it, so the picture survives greyscale, forced colours and colour-vision
differences.

| Distinction | Mark | Text on the mark |
|---|---|---|
| **Code copy** vs **data copy** | code: card with a square corner tab; data: card with a folded corner | kind word: `code` / `data` |
| **Transfer** (bytes crossed the network) | a filled arrow in Network, from Server to Browser storage or Runtime, with a byte label | `12.4 KB` |
| **Cache reuse** (a stored copy served, nothing crossed) | no arrow; the storage card gets a ring and a reuse count | `reused ×2` |
| **Revalidation** (the browser asked, the server answered "unchanged") | a thin two-headed arrow in Network with a header-only byte label | `revalidated · 0.3 KB` |
| **Active work** (code running, timers or observers live) | a solid runtime card with a pulse dot | `active` |
| **Retained** (evaluated, kept, idle) | the same card, outline only, no dot | `retained` |
| **Not loaded** (catalog knows it, no code on the page) | a dashed card in Desk only, with a catalog glyph | `not loaded` |
| **Edit** (the person's data) | a pen badge on a data card, wherever that copy lives | `edit · saved 10:42` / `edit · unsaved` |
| **Failure** | a broken arrow ending in a cross, card stays in Server | `failed · retry` |

Colour mapping, tokens only (`src/app.css`): transfer `--color-primary`, reuse
`--color-success`, revalidation `--color-info`, active `--color-accent`, retained and not
loaded `--color-muted`, failure `--color-error`, unknown `--color-warning`. Each mark pairs
its fill with the matching `-fg` / `-bg` token for text contrast (WCAG 2.1 AA).

### Copy is not transfer

A reused copy is a second card without an arrow; a transfer is an arrow that creates a
card. The byte total of an action counts arrows only. A reader must never see a reuse
count added to transferred bytes.

### Retained is not active

Closing a panel turns its runtime card from solid to outline and removes the pulse dot.
The card stays. Its size label stays. The idle-work counter for the panel drops to zero.
If the panel's session outlives it (spreadsheet, bot), the session gets its own card in
Runtime and stays solid while it still has live work.

## Evidence labels

Every card and arrow carries one of four evidence labels, required by #361. The label is
text, always visible on hover, focus and in the text alternative, and is also encoded in the
outline style. These are **evidence labels**; they are not the pattern library's *pattern
evidence* nor the scalability *capacity evidence kind*, and AFS-05 should add the term to
`docs/naming.md` when it lands code.

| Label | Meaning | Outline | Typical source |
|---|---|---|---|
| `observed` | The browser reported it | solid | a Resource Timing entry with `transferSize > 0`; a `localStorage` read; the playground's own event that a panel mounted |
| `inferred` | Follows from what was observed plus a stated rule | dashed | no resource entry for an `import()` that resolved → copy already in the module map; `transferSize` header-sized with `encodedBodySize > 0` → revalidation |
| `unknown` | The browser cannot or will not tell | dotted, with `?` | `transferSize` 0 from a response that could be HTTP cache, service worker or a timing-blocked cross-origin file; memory size (no supported API outside cross-origin isolation) |
| `simulated` | The playground staged it because the real state cannot be produced or controlled | double, with a `sim` tag | offline, a cleared HTTP cache, a failing chunk |

A card shows the weakest label of the evidence behind it. A frame summary states how many
cards are not `observed`.

## Storyboard

One illustrative session, shown for the **adaptive** variant with the **eager** variant's
difference stated per frame. The playground uses two representative panels and a nested
tool (AFS-04); this storyboard names them **Sheet** (a spreadsheet-like panel) and its nested
tool **Chart**, with a **Shared** chunk both use. The names are placeholders for whatever
AFS-04 picks.

Each frame lists what changes in each place, then its text alternative — the sentence the
live region announces and the text view lists.

### F0 · Cold start

| Place | Adaptive | Eager difference |
|---|---|---|
| Desk | Activity bar shows Sheet; Sheet's menu shows Chart. Both dashed `not loaded` | Both solid: code present |
| Server | shell, catalog, Sheet, Chart, Shared | same |
| Network | shell 90 KB, catalog 2 KB | shell + Sheet + Chart + Shared, 170 KB |
| Browser storage | HTTP cache: shell, catalog. SW cache: empty (no controlling worker on a first visit) | also Sheet, Chart, Shared |
| Runtime | shell `active` | shell `active`; Sheet, Chart, Shared `retained` (evaluated, never shown) |

Text: "Cold start. 2 files transferred, 92 KB, observed. Sheet and Chart are listed but not
loaded. Eager start would transfer 170 KB."

### F1 · Discover

The person opens Sheet's menu without opening the panel. Desk highlights Chart's dashed
entry. Network: nothing. Runtime: unchanged.

Text: "Chart is discoverable from the Sheet menu. Nothing transferred."

### F2 · First open of a panel

| Place | Change |
|---|---|
| Desk | Sheet solid, focused; a loading state replaces its body until code arrives |
| Network | Sheet 38 KB, Shared 24 KB, fixture `sheet.json` 6 KB |
| Browser storage | HTTP cache gains the three files; SW cache gains the two code files (worker now controls) |
| Runtime | Sheet, Shared `active`; fixture data card under Sheet |

Text: "Opened Sheet. 3 files transferred, 68 KB, observed. Sheet is active."

Eager difference: "No transfer; code already present since cold start."

### F3 · First use of the nested tool

| Place | Change |
|---|---|
| Desk | Chart solid inside Sheet |
| Network | Chart 21 KB. **No arrow for Shared** |
| Browser storage | Chart added |
| Runtime | Chart `active`; Shared gets `reused ×1`, label `inferred` |

Text: "Opened Chart. 1 file transferred, 21 KB. Shared code reused from memory, inferred."

### F4 · Edit

The person changes a cell. A pen badge appears on the Sheet data card in Runtime
(`edit · unsaved`), then on a `localStorage` card in Browser storage once the demo saves
(`edit · saved`). The server card never gets a pen: the playground stores edits locally only.

Text: "Edit saved to this browser. Nothing sent to the server."

### F5 · Close the panel

| Place | Change |
|---|---|
| Desk | Sheet and Chart back to the catalog, solid outline (code present) but not open |
| Runtime | Sheet, Chart, Shared turn `retained`; pulse dots gone; idle-work counter 0. The Sheet data card stays if the session outlives the panel, else it goes |
| Browser storage | Edit card unchanged |

Text: "Closed Sheet. Code retained in memory, no work running. Your edit is kept in this
browser."

### F6 · Reopen in the same page

Network: nothing. Runtime: the retained cards turn `active`; reuse counts rise. Desk shows
the edit restored. Evidence: reuse `inferred` (no resource entry), edit `observed` (read
from storage).

Text: "Reopened Sheet. Nothing transferred. Code reused from memory, edit restored."

### F7 · Reload (warm)

| Place | Change |
|---|---|
| Runtime | Everything cleared, then the shell reloaded; Sheet `not loaded` again in the adaptive variant |
| Network | Shell: `reused` (`transferSize 0`, label `unknown`: HTTP cache or SW cannot be told apart in every browser). Fixture `sheet.json`: `revalidated · 0.3 KB`, `inferred` |
| Browser storage | Ring on every reused card |

Opening Sheet now shows reuse, not transfer, for its code.

Text: "Reloaded. 0 KB of code transferred; 1 file revalidated. Where the shell came from is
unknown."

### F8 · Failure and retry

Simulated: the Chart chunk request fails. The Network row shows a broken arrow, the Desk
entry shows the failure in place with a retry action, the Sheet panel and its edit stay
usable. Retry turns the arrow whole. Every card in this frame carries `simulated`.

Text: "Chart failed to load (simulated). Sheet and your edit are unaffected. Retry
succeeded, 21 KB."

### F9 · What the picture cannot see

A standing frame reachable at any time, not a step: it lists the cards labelled `unknown`
and why — memory size, HTTP-cache contents, whether a `transferSize 0` came from disk, memory
cache or the worker, and anything after the tab is backgrounded. A picture that hides its
blind spots would be worse than none.

### Reopen after a cleared demo reset

AFS-06 owns the reset; the storyboard only requires that a reset removes the edit card and
the playground's own storage cards, leaves the site's other storage untouched (#361), and says
so: "Demo data cleared. Code caches untouched."

## Layouts

### Desktop (≥ the desk breakpoint)

```
┌───────────────┬──────────┬──────────┬──────────────────┬──────────┐
│ Desk          │ Server   │ Network  │ Browser storage  │ Runtime  │
│ (live Desk)   │  cards   │  arrows  │  HTTP │ SW │ LS  │  cards   │
├───────────────┴──────────┴──────────┴──────────────────┴──────────┤
│ ◀ F2 First open of a panel ▶   Step 3 of 10   [Eager | Adaptive]   │
│ Opened Sheet. 3 files transferred, 68 KB, observed.  [Text view]   │
└────────────────────────────────────────────────────────────────────┘
```

The Desk stays the real, interactive Desk. The four places are a fixed-height band beside
it; arrows run horizontally Server → Network → Storage/Runtime. A totals strip under the band
shows the action's transferred bytes, reused copies and active items, each with its evidence
label.

### Phone

The Desk mobile chrome is a projection over the same state (desk-workspace invariant
`desktop-tree-persisted`); the picture follows the same rule and adds no second model.

```
┌──────────────────────┐
│ Desk (mobile chrome) │
├──────────────────────┤
│ Step 3/10  ◀  ▶      │
│ Opened Sheet. 68 KB  │
├──────────────────────┤
│ [Network][Storage]   │
│ [Runtime][Server]    │
│  → selected place,   │
│    cards as a list   │
└──────────────────────┘
```

On a phone the places become a segmented control under the Desk; the selected place lists
its cards as rows. Arrows become row prefixes (`↓ 38 KB`, `↺ reused`, `⇄ 0.3 KB`). No
horizontal scrolling, no pinch, nothing that needs hover.

## Interaction, accessibility and motion

- **Stepping, not scrubbing.** Frames advance with explicit Previous / Next buttons and
  keyboard arrows on the step control; in live mode the picture follows the person's real
  actions. No scroll-driven animation.
- **Structure.** Each place is a labelled region (`role="region"`, `aria-label`); its cards
  are a list. The frame summary sits in a polite live region, announced once per step, never
  per card.
- **Focus.** Every card and arrow is focusable in reading order (place by place); focus shows
  its full label: kind, file, bytes, evidence label, and for `unknown` the reason.
- **Variant switch.** Eager / Adaptive is a two-option control that keeps the current step,
  so the same moment can be compared.
- **Reduced motion** (`prefers-reduced-motion: reduce`). Arrows appear complete instead of
  travelling; the pulse dot is a static dot with the word `active`; state changes are instant,
  each changed card shows a `changed` marker until the next step. Nothing conveys meaning
  only through motion in either mode.
- **Contrast and colour.** Tokens only; every mark carries its text; forced-colours mode keeps
  outlines (solid, dashed, dotted, double) as the evidence encoding.
- **Touch.** 44 px targets for the step control and place selector (matching the Desk's mobile
  tab strip).

## Text alternative

The text view is the same data, not a description of the picture. It is a table, one row per
change in the current step, plus the frame summary:

| Step | Place | Item | Kind | Change | Bytes | Evidence |
|---|---|---|---|---|---|---|
| F2 | Network | `sheet.js` | code | transferred | 38 KB | observed |
| F2 | Network | `shared.js` | code | transferred | 24 KB | observed |
| F2 | Network | `sheet.json` | data | transferred | 6 KB | observed |
| F2 | Runtime | Sheet | code | active | — | observed |
| F3 | Runtime | Shared | code | reused from memory | 0 | inferred |
| F7 | Network | shell | code | reused | 0 | unknown — HTTP cache or service worker |

The text view can show all steps at once and is printable and copyable as plain text, so a
benchmark run (AFS-07) can paste it into a report.

## Requirements this puts on the event contract

The storyboard needs AFS-01's events to make these distinguishable; it does not choose their
names.

1. Catalog presence of an item without its code (discoverable, not loaded).
2. Load requested, load settled (with the files involved), load failed, retry.
3. Mounted / activated, deactivated (work stopped), and whether a session outlives the panel.
4. A link from a runtime item to the files it needed, including shared files, so reuse can be
   shown without a transfer.
5. Edit changed, edit stored (where), edit restored.
6. Per-file network facts as the browser gave them (`transferSize`, `encodedBodySize`,
   `decodedBodySize`, `deliveryType` where available) so the inspector — not the producer —
   derives transfer, reuse, revalidation and `unknown`.
7. A `simulated` flag on anything the playground staged.
8. Idle-work counts (timers, observers, workers) per item, or an explicit `unknown`.

## Checks for AFS-05

The inspector built from this storyboard should be testable for:

- every frame F0–F8 rendered from a labelled fixture, in both variants;
- transferred bytes never include reused copies; a reuse card never has an arrow;
- closing a panel turns active to retained and never removes the code card;
- each of the four evidence labels appears in at least one fixture, `unknown` with a reason;
- keyboard-only stepping through all frames, with one live-region announcement per step;
- reduced motion: no animation, same information (compare the text view in both modes);
- phone layout: every place reachable, no horizontal scroll at 360 px;
- text view equals the picture's data for every step.

## Limitations

- The traces are illustrative; byte sizes and file counts are placeholders.
- Memory size of retained code is not shown as a number: no supported API measures it on
  this site (`measureUserAgentSpecificMemory` needs cross-origin isolation). It stays
  `unknown`.
- HTTP-cache contents are never listed directly; their cards come from transfers and reuse
  and carry `inferred` or `unknown`.
- CDN and origin are one Server place; the playground cannot tell them apart without server
  telemetry, which #361 rules out.
- Background-tab throttling and bfcache restores are out of the storyboard; F9 lists them as
  unseen.
