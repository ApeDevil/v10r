# Interaction Velocity

The half of Velocity the user actually feels. Every pattern here shortens the gap between
acting and seeing a result, mostly without making the server any faster.

Live showcase: `/showcases/velocity/interaction`

## Optimistic mutation

**Problem.** A reversible, predictable action — rename, toggle, reorder, move, favourite —
blocks the interface on a server round trip it did not need to.

**Use when** failure is uncommon, the intended result is predictable, rollback can genuinely
restore the previous state, and immediate feedback materially improves the experience.

**Do not use when** the action is a payment, an irreversible deletion, a permission or
security change, or anything whose server-side outcome the client cannot predict.
Authorization is never optimistic — a rollback that "restores" a privilege the user never
had is worse than a wait.

**Architecture.** `#lib/state/optimistic.svelte.ts` keeps the confirmed value and the pending
intents *separately*, and what the UI reads is the fold of one over the other:

```text
user intent
    │
    ├── intent pushed onto `pending`  →  `current` recomputes  →  UI updates
    │
    └── authoritative commit
             ├── success → base := server value (or the applied value)
             └── failure → intent dropped → `current` recomputes → rolled back
```

That is what makes rollback exact. Keeping a mutated copy and undoing it in place is where
optimistic UIs drift permanently out of sync, because a later mutation applied on top has to
be un-applied too. Re-folding cannot get that wrong.

Consequences of the design worth knowing:

- `apply` is re-run on every read and **must be pure**.
- `reconcile(next)` replaces the confirmed value and keeps pending intents folded on top, so
  an unrelated refresh mid-flight does not make an in-flight rename flicker away.
- `commit` may resolve with the server's value, which replaces the confirmed one (a server id
  for a `temporaryId()` placeholder), or with nothing, which accepts the intent in issue
  order. An answer overtaken by another confirmed change is not adopted, since it may predate
  that change: the intent is accepted instead and the outcome says `stale`. Where
  two writes to one row can overlap, give them the same `target`: they are sent one at a time,
  so the server ends on the last one. Resolving with nothing orders the screen, not the server.

**Duplicate protection.** Every mutation carries a `key`, which names the intent.
Two mutations with the same key are the same intent: the second joins the first instead of
running again, so a double-clicked button executes once. Derive it from what the mutation
*means*, target value included (`rename:file-7:notes.md`): without the value a second, different
rename is dropped, and a timestamp makes every double-click distinct. With a `target` only its newest
write can be joined, so on → off → on keeps the third click.

**Retrying a write that must not run twice.** The `key` joins clicks on one screen; the server never
sees it. An append or a batch also needs a request identity: `bindRequest(payload)`
(`#lib/state/bound-request.ts`) freezes a fresh UUID together with the serialised body. Pass it as
`request` and send exactly its two fields from `commit`. Two mutations then join only when `key` and
body are equal, so an edited batch is sent rather than answered by the one before it.

- *The answer was lost:* retry with the `request` in the failed outcome, not with the current
  screen. The server repeats its answer or does the work for the first time. Then send later edits.
- *The user means a new operation, equal content or not:* call `bindRequest` again.
- *The page may be reloaded before the retry:* store the request, which is plain data.

The browser cannot make a retry safe alone. The server must:

- keep the key under the signed-in account and the operation, with a hash of the body, and check
  authorization on every attempt;
- claim the key (unique index) and store effect and answer in one transaction;
- repeat the stored answer for the same key and body, and refuse the key with another body (`422`);
- answer `409` while the first attempt still runs;
- keep keys longer than any client retries, and publish how long. After that, read before retrying.

The status codes follow the IETF draft
[Idempotency-Key header](https://datatracker.ietf.org/doc/draft-ietf-httpapi-idempotency-key-header/).

**Failure behaviour.** `mutate` never throws and never rejects. It resolves with
`{ ok: false, error }` and records the failure on `.error`, because a fire-and-forget caller
that ignores the promise must not produce an unhandled rejection. A failure can also mean that
the write landed and its answer was lost: after a timeout, a dropped connection or a `stale`
outcome, `refresh(load)`, which drops a read that a confirmed change has overtaken.

**Invariants.**

- Optimistic UI never silently diverges permanently from canonical state.
- Failed mutations have deterministic recovery.
- A mutation repeated while the first is in flight does not execute twice.
- Server state remains authoritative.
- Security and authorization are never optimistic.

**Measurement.** `/showcases/velocity/interaction` runs the same mutation against an
artificial 500 ms server delay, both ways, and shows the failure and duplicate-submit paths.

**When one value is not enough: the desk explorer.** Tree moves and AI pins fold the same way,
but over a map of nodes, so `explorer-intents.ts` implements the fold locally rather than
wrapping `OptimisticValue`. Three things in `OptimisticValue` do not fit a tree:
- **Late answers.** It keeps issue order, but cannot know which write the server applied
  last unless the writes share a `target`. When an older move succeeds after a newer one is confirmed, the explorer re-reads
  the server.
- **Duplicate detection.** It joins intents by key, which would merge X → Y → X into X → Y
  unless both name one `target`. The explorer skips an intent only when the tree already shows its result.
- **Read cost.** Every tree row reads the folded map, so the fold must be memoised.

It replaced a capture-and-restore rollback: a failed move put back the parent it had saved,
which wiped out a later move that had succeeded.

**Implementation.** `src/lib/state/optimistic.svelte.ts`, tests in
`src/lib/state/optimistic.svelte.test.ts`; the lost answer against a simulated server in
`src/lib/state/bound-request.test.ts`; the tree variant in
`src/lib/components/desk/panels/explorer/explorer-intents.ts` (tests alongside).

## Intent-based preloading

**Problem.** The application knows what is probably next and waits to be asked anyway.

**Use when** there is a real signal: hover, pointer-down, touch, a focused command, a
workflow that strongly predicts its next screen, or the browser going idle after the
critical render.

**Do not use when** the data is expensive, highly volatile, or unlikely to be used; when
bandwidth may be constrained; or when preloading would pollute a cache or create real
backend work on a guess.

**Levels.** `#lib/nav/preload.ts` maps intent onto SvelteKit's own triggers:

| Intent | Code | Data | For |
|---|---|---|---|
| `none` | off | off | expensive, rarely-followed, or mutating links |
| `code` | viewport | off | an expensive route — warm the chunk, spend nothing on the server |
| `data` | hover | hover | the default case, matching the app-wide `<body data-sveltekit-preload-data="hover">` |
| `code-data` | viewport | tap | high-probability links: chunk early, data on pointer-down |
| `idle` | off | off | driven by `preloadOnIdle`, not by an attribute |

`viewport` never appears in the data column. On a page of forty links it would run forty
route loads for someone who scrolled past.

**Delivery-aware default.** The app-wide hover default is right for a page served as a file: its
`__data.json` is a file too, so a guess costs CDN transfer and nothing else. It is wrong for a page
a function renders (`DYNAMIC_PUBLIC_ROUTES`, a query or cookie in `REQUEST_STATE`, sign-in): there
each hover is a function run on a guess. `#lib/nav/preload-policy.ts` closes that gap without
touching call sites. The public layout installs one capturing listener for `mouseover`,
`mousedown` and `touchstart`; before SvelteKit reads a link's options it sets `data` to off and
`code` to hover on a link whose data a function would answer. The data of such a link loads once,
on the committed navigation (click, Enter, tap), never on a hover, a press dragged away, or a touch
that starts a scroll. Links that declare their own preload attributes keep them.

The client cannot import the server's declarations, so the policy carries its own list of rendered
addresses; `preload-policy.gate.test.ts` holds it equal to `DYNAMIC_PUBLIC_ROUTES` and
`REQUEST_STATE` and checks every public page against its delivery. A signed-in visitor's public
pages are rendered too; the policy does not narrow their preloading, and their account pages keep
the hover default.

Resting the pointer on the shell links of `/` runs one function instead of two; a click into a
rendered page waits for that one render (#201). On a connection the browser reports as 2g or
slower, a link to a file waits for the press too: a guess takes bandwidth from the page asked for.

**Returning to a page.** The router keeps no page data, so Back, Forward and a repeated visit each
asked the network again. `#lib/nav/page-data-reuse.ts` lets the browser's HTTP cache answer once this
tab has the file; rendered pages are still asked for every time. Numbers against the 50 ms goal:
`scripts/perf/warm-navigation.md`.

**Invariants.**

- Preloading is never required for correctness — every function here swallows its failures,
  so a warm cache cannot become load-bearing and let the cold path rot unnoticed.
- Speculation is cancellable or harmless; nothing here mutates.
- Nothing expensive fires from mere visibility.

**Measurement.** `/showcases/velocity/interaction` times `preloadData` against a cold URL
and against one already preloaded — which is exactly the work a navigation does before it
can render. The cold arm uses a fresh query string each run, because the router caches by
URL and re-measuring a resolved one would report a difference of zero.

**Implementation.** `src/lib/nav/preload.ts`, `src/lib/nav/preload-policy.ts`,
`src/lib/nav/page-data-reuse.ts`, `src/app.html`
(the app-wide default), tests in `src/lib/nav/preload.test.ts`, `preload-policy.test.ts`,
`preload-policy.gate.test.ts` and `tests/browser/intent-preload.spec.ts`.

## Virtualized rendering

**Problem.** A long list costs the size of the data instead of the size of the viewport — and
not only in DOM nodes. Layout, style recalculation and hit-testing are all proportional to
what is in the tree, which is why a long list gets slower to *scroll*, not merely slower to
appear.

**Use when** rendering long tables, trees, explorer lists, timelines, feeds, logs, or
thousands of cards. `VIRTUALIZE_ABOVE` (200) is the number to argue against, not a hard gate.

**Do not use when** the collection is small, or its full height passes the browser's element
limit: Chromium and Safari stop at ~33.5 million px (838,000 rows of 40 px), Firefox sooner.

**Architecture.** The arithmetic (`virtual-list.ts`) is separate from the component
(`VirtualList.svelte`): the maths has the edge cases worth pinning and can be tested without
a browser, while the component's half is effects, which vitest's node environment never runs.

A spacer element carries the full data height so the scrollbar describes the list rather than
the window, and the rendered block is translated into place.

**Uniform row height only, on purpose.** Variable heights need measurement, a resize observer
and a running offset table, and every one of those is a source of scroll jump. A list that
needs them is a different pattern, not an option on this one.

**Give rows a `key` when the data changes.** Without one a row is its position: insert a line above,
and every visible row renders again while typed text and the active row stay behind on the wrong item.

**Invariants.**

- Hidden items create no DOM or layout cost.
- Keyboard navigation and accessibility stay correct — the list owns focus and moves a roving
  `aria-activedescendant`, because the rows a user would Tab through mostly do not exist.
- Scroll position stays stable; a `scrollTop` past the end (the list shrank, or the browser
  restored a stale position) clamps instead of stranding the user on a blank screen.

**Implementation.** `src/lib/components/primitives/virtual-list/`, tests in
`virtual-list.test.ts` and `virtual-list.render.test.ts`.

## Idle and speculative work

**Problem.** The browser is idle after the critical render and the application does nothing
with it.

**Use for** warming caches, loading probable feature code, preparing command indexes,
initializing editors, decoding optional assets, computing low-priority derived data.

**Architecture.**

```text
critical render → interactive → idle capacity → speculative preparation
```

Where v10r does this: the app shell warms the command palette once the browser is idle
(`AppShell.svelte` — `requestIdleCallback` with a timer fallback, because Safari still lacks
it; late rather than never is the right failure for work nobody waits on), and
`#lib/actions/hydrate-embeds.ts` hydrates embeds on intersection rather than on load.
`preloadOnIdle` (`#lib/nav/preload.ts`) is the route-level helper; today only the velocity
showcase calls it. The PWA update toast never forces activation mid-task: it posts
`SKIP_WAITING` on the next navigation the user starts (`UpdatePrompt.svelte`).

**Invariants.**

- Idle work yields to real user work.
- Speculative work is never required for correctness.
- Expensive speculation needs a reasonable expected benefit, not a plausible one.

**Implementation.** `src/lib/nav/preload.ts` (`preloadOnIdle`), `src/lib/actions/hydrate-embeds.ts`,
`docs/blueprint/pwa.md` (update flow).
