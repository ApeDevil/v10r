# Warm navigation against 50 ms

How long after an input does a page the reader has already opened appear again? `warm-navigation-probe.ts`
opens six representative pages (`/`, `/showcases`, `/docs`, `/ced`, a docs article, `/workflows`),
then opens each again by every kind of input. Time runs from the browser's timestamp of the click,
Enter or history step to the first frame that holds the new heading. For a click that is the release
of the button, so the 80 ms press counts as head start.

```bash
bun run build
node --experimental-strip-types scripts/perf/serve-build-output.ts --port 4180 --conditional &
node --experimental-strip-types scripts/perf/warm-navigation-probe.ts --rtt 50 --kbps 10000 --laps 2
node --experimental-strip-types scripts/perf/warm-navigation-probe.ts --rtt 1800 --kbps 250 --sweep 5
```

The functions need the placeholder environment (`.env.placeholder`) to answer rendered pages.

## Result (#411, 2026-12-24)

Lab: production builds of main d58af32 (before) and this change (after), headless Chromium, one
machine, software rendering. Medians in ms, 95th percentile in brackets.

**50 ms latency, 10 Mbit/s, full CPU, two runs of two laps (216 navigations a side)**

| Input | Before | After | Within 50 ms, before → after | Data requests, before → after |
|---|--:|--:|--:|--:|
| Back | 84, 83 (107) | 33, 34 (64) | 12 → 47 of 60 | 48 → 0 |
| Forward | 84, 84 (102) | 34, 35 (51) | 12 → 56 of 60 | 48 → 0 |
| Enter on a focused link | 87, 86 (119) | 43, 40 (84) | 4 → 17 of 24 | 20 → 0 |
| Click after a 300 ms rest | 28, 31 (62) | 32, 31 (80) | 20 → 20 of 24 | 20 → 0 |
| Click at once | 38, 38 (52) | 35, 38 (57) | 22 → 22 of 24 | 20 → 0 |
| Tap | 46, 45 (74) | 45, 51 (88) | 17 → 16 of 24 | 20 → 0 |
| All | | | 87 → 178 of 216 (40 → 82 %) | 176 → 0 |

**150 ms latency, 1.6 Mbit/s, CPU slowed four times (108 navigations a side):** Back 334 → 146,
Forward 322 → 163, Enter 357 → 191, click at once 275 → 123, tap 240 → 190, click after a rest
138 → 110. None is within 50 ms on either side: drawing the page alone takes longer.

**What changed.** SvelteKit's router keeps at most one preloaded page and no visited ones, so every
return fetched `__data.json` again, one round trip even when the answer was "not modified".
`src/lib/nav/page-data-reuse.ts` asks the browser's HTTP cache instead (`cache: 'force-cache'`) once
this tab has downloaded the file. Rendered pages answer `private, no-store` and are asked for every
time, so nothing personal or changing is reused and no function runs more often than before.

## Wasted preloads on a slow connection

The pointer rests on links never opened before, then clicks the last one. "Five links" is four wrong
guesses and one right one; "one link" is a right guess. Three runs each, spread under 5 %.

| Connection | Case | Preload on hover | Preload on press |
|---|---|--:|--:|
| 1,800 ms, 250 kbit/s (`2g`) | five links, 100 ms each | 13.8 s, 77 KB | 4.3 s, 20 KB |
| | one link, 400 ms | 7.3 s | 7.7 s |
| 300 ms, 700 kbit/s (`3g`) | five links, 100 ms each | 2.1 s, 77 KB | 0.8 s, 20 KB |
| | one link, 400 ms | 1.0 s | 1.4 s |

On `2g` a wrong guess costs far more than a right one saves, so preloading waits for the press. On
`3g` a right guess is worth 0.4 s of 1.4 s, so hover stays. Only Chromium reports the connection;
elsewhere hover stays too. The five-link row lands on another page than the one-link row, so
compare across a row, not down a column.

## Alternatives not taken

- **Drawing the page ahead of the click** (Svelte `experimental.async` with Kit's
  `experimental.forkPreloads`): one lap a side; hover 35 → 31 ms, and 165 → 116 ms on the slowed CPU.
  Back, Forward and Enter gain nothing because no hover precedes them. Two experimental flags for the
  whole app, so not adopted; worth another look when they are stable.
- **`max-age` on `__data.json`:** also answers without a request, but survives a reload, so a new
  build could read the previous build's data, and `/ontology` could ignore a perspective just chosen.
- **Caching data in the service worker:** breaks its contract that no page data is ever stored.
- **Preloading a link on keyboard focus:** Tab crosses links on the way to others and gives no sign
  of rest. The first opening by keyboard keeps its round trip.

## Limits

- The first return to the page the visit started on still costs one round trip: its data came inside
  the document, never as a file. Fetching it ahead would spend a request on every visitor.
- No real phone, CDN or other browser was measured. The local server compresses nothing.
- What remains above 50 ms is drawing: `/showcases`, `/ced` and `/` take 45 to 67 ms on a full CPU.
- History positions, a second choice made while the first still loads, and rendered pages are checked in
  `tests/browser/intent-preload.spec.ts`.
