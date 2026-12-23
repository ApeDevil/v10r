---
draft: true
---

# AFS scenarios: the playground and the inspector, connected

AFS-06 (#367) of the Adaptive Feature Supply program (#361). The playground
([playground.md](playground.md)) produced a supply log nobody read; the supply inspector
([visualization.md](visualization.md)) drew a hand-written one. This piece connects them and
adds the cache scenarios the storyboard asks for. The contract is
[architecture.md](architecture.md); the measurement protocol that reads the same log is
[measurement.md](measurement.md).

## 1. What is connected

Both playground pages, `/showcases/supply/desk/eager` and `/showcases/supply/desk/adaptive`,
have a **Show supply inspector** action below the dock. It draws the page's own supply log: the
events of this page load, preceded by the logs of up to two earlier loads in the same tab.

| Part | Where | Role |
|---|---|---|
| `SupplyRecording` | `#lib/desk/supply-log.ts` (the contract) | what a page hands the inspector: variant, earlier events, the live log |
| `supply-log-history.ts` | `components/desk/supply/` | keeps this load's log for the next one, in `sessionStorage` under the playground prefix, written once on `pagehide` |
| `recordedSteps` | `#lib/showcases/supply/supply-recording.ts` | cuts a recorded log into the steps a person took |
| `RecordedSupplyInspector.svelte` | `components/showcases/supply/` | subscribes to the log and hands the recorded fixture to the same `SupplyInspector` the fixture page uses |

Rules kept from architecture.md §4:

- The inspector code is not in either playground page's startup: the route passes a loader and
  the page calls it on the action (or at mount, when the inspector was open before a reload in
  this tab). The files it fetches are disowned (`ignoreResourcesSince`), so a panel load never
  claims them.
- The inspector appends nothing. `inspector-is-passive` is checked in the browser: the same task
  with the inspector mounted and unmounted gives the same log, apart from times, sizes and
  instance ids.
- The producer still reports only what it saw. Delivery (transfer, reuse, revalidation, unknown)
  stays the inspector's reading.

Steps of a recorded log (`recordedSteps`): a new page load (`Page load`, then `Reload`), a
`requested` that is not a restore (`Open …`, or `Reopen …` when that unit was mounted before in
the page), a `closed` (`Close …`), a `retried` (`Retry …`), the first saved edit after another
step (`Edit`) and a cleared edit (`Clear demo data`). Every event lands in exactly one step.

## 2. What the producer now records

| Addition | Events | Evidence |
|---|---|---|
| The page itself | `code:page-html`, settled from the `PerformanceNavigationTiming` entry | observed |
| The startup code | `code:shell`: every script and stylesheet the page had fetched when the Desk shell started, as one settle with `files`, `fromWire` and `headerOnly` counts | observed |
| Edits as their own unit | `data:<document>-edit` with `data-started` and `data-settled` (`store`, `edit`), acquired by the panel that holds it | observed |
| A cleared edit | `data-settled` with `store: local-storage`, `edit: cleared` | observed |
| A failure's network state | `failed.detail.online` (`navigator.onLine` at the failure) | observed |
| A staged failure | the same `code-settled` (`error`) and `failed`, labelled `simulated` | simulated |

Three corrections to the AFS-04 emission came with it:

- Edits were settled on the panel unit without a start, which broke `one-settle-per-start` as
  soon as a checker read a real log. A document opened from its fixture no longer claims an edit.
- Resource entries were claimed by URL, so a retry that fetched the same file again had no
  sizes. They are claimed by URL and start time.
- A page reached by a client-side navigation has no navigation entry of its own; its
  `code:page-html` and `code:shell` settle with `bytes: null`, `cache: unknown`. The link between
  the two variants is a full page load for that reason.

`fromWire` and `headerOnly` exist because a settle can cover many files. Summed sizes of forty
files, two of them fetched, look like a header-only answer (`transfer < encoded`). The inspector
reads a multi-file settle as revalidation only when every file was header-only, and otherwise as
a transfer that names how many files crossed the wire.

## 3. Scenarios

| Scenario | How it is produced | What is real | Label |
|---|---|---|---|
| **Cold start** | open the page in a new private window | everything: the page cannot empty the browser's caches, and never clears site storage, so it does not stage this one | observed |
| **Warm reload** | **Reload page** | the reload and what the browser reports for the page, the shell and each unit opened afterwards | observed; store behind a `transferSize` of 0 unknown unless `deliveryType` says `cache` |
| **Same-page reopen** | close a panel's tab, open it again | no resource entry, the module was evaluated before | inferred (reuse from memory) |
| **Cleared demo data** | **Reset demo data** | the playground's own `localStorage` keys are removed, the page reloads | observed |
| **Offline** | **Simulate offline** | nothing leaves the page: the loader refuses code this page has not evaluated | simulated |
| **Offline, real** | switch the network off in the browser | the failed `import()` and `navigator.onLine` | observed |

Why offline is simulated: a page cannot switch the browser offline, and it cannot ask what the
HTTP cache or the service worker would still serve. The simulation takes the worst case, every
unit not evaluated in this page is unavailable, and says so on each event and card. Units that
were opened keep working, edits keep saving, and in the eager variant nothing fails, because
everything arrived with the page. That last point is a cost of adaptive supply, not a defect of
the simulation.

Revalidation is shown where it really happens. The build's code files are immutable and are not
revalidated; the page document is. On a reload the browser asks for it conditionally, and a 304
shows as `revalidated` with the header bytes. The lab server answers conditional requests only
when started with `--conditional` (off by default so the byte counts of the other probes do not
move); without it the document shows as a transfer, which is what that server did.

## 4. Code cache and saved edits are separate

| | Where | Written by | Removed by |
|---|---|---|---|
| Saved edits, layout, theme | `localStorage`, keys starting `afs-playground:<variant>:` | the playground | **Reset demo data** |
| Log history, inspector open | `sessionStorage`, same prefix | the playground | closing the tab |
| Code | HTTP cache, service-worker cache, module map | the browser and the site's service worker | never by the playground |

Reset removes the first row and nothing else, then reloads. The next load says "Demo data
cleared. Code caches untouched." and its `code:shell` settle shows the code came back without a
transfer. The inspector removes the edit card from Browser storage and keeps the code copies.
The reverse holds too: a failed or refused code load never touches an edit, and the failure
state offers **Reload page** after a failed retry because a reload is safe for the edits.

## 5. Version skew (measurement condition C4)

Defined, minimal: when a retry of a failed load fails again, the failure state adds **Reload
page** next to **Retry** and says that a reload fetches the current build and that saved edits
stay in this browser. Nothing reloads by itself, and nothing polls for a new version. AFS-07 can
run C4 against this: the old page's request for a replaced file fails, Retry fails, Reload page
recovers with the edits intact.

## 6. Checks

`src/lib/showcases/supply/supply-recording.test.ts` and
`src/lib/components/desk/supply/supply-log-history.test.ts` (unit), and
`tests/browser/supply-scenarios.spec.ts` (production build, as measurement §3 prescribes; start
the lab server with `--conditional` to see the 304 path):

| Check | Where |
|---|---|
| `inspector-is-passive`, both variants | browser |
| warm reload: shell and panel code not from the wire, edit read back from storage, page document shown as the network answered it (304 → revalidated, 200 → transferred) | browser |
| same-page reopen: reuse without an arrow, nothing transferred | browser |
| reset isolation: unrelated `localStorage`, `sessionStorage` and Cache Storage entries unchanged, the demo's saved edits gone, code not fetched again, edit card removed, code copies kept | browser |
| simulated offline: no request made, failure in place, labelled simulated, other panel and its edits keep working, Retry converges with one mount (adaptive); no failure at all (eager) | browser |
| network really off: a loaded unit reopens, an unloaded one fails as observed with `online: false`, a second failure offers Reload page, the reload keeps the edit | browser |
| steps, cleared edit, mixed multi-file load, simulated labels, history bounds and validation | unit |

## 7. Limits

- The dock does not restore panels the activity bar opened (their instance ids are new each
  time), so a reload starts with an empty dock and the edit comes back when the panel is opened
  again. The `restored` lifecycle event with `from: reload` is therefore not produced here.
- `code:shell` is one settle for all startup files. In the eager variant it contains the panel
  and tool code; the inspector cannot split it.
- With the site's service worker in control (seen on the lab server), startup files report a
  `transferSize` of 0 and the inspector labels their store unknown; the page document passes
  through the worker to the network, and the inspector labels that reading unknown as well. The
  browser checks that need a definite answer block service workers.
- The log history holds two earlier loads and at most 600 events, and lives as long as the tab.
- The inspector's own cost is not part of the Desk's: AFS-07 measures the playground with the
  inspector closed.
- English only, as the playground.
