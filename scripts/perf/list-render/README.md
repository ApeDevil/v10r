# What a long list renders

How much `VirtualList` does per scrolled frame, key press and edit, what of it was redundant, and
whether focus and row state survive edits. EE-05 (#412) of Engineering Extremes (#397), for the
record `virtualized-rendering`.

**Result.** Main already dropped no frames. Two kinds of redundant work are gone: the window is cut
and compared once per row passed instead of once per scroll event, and with the new `key` an inserted
or removed row renders 1 row's content instead of every visible one. Neither makes a frame measurably
cheaper with rows this plain. `key` also fixes a fault: without it, a note typed into row 2 sits
on row 1 after a row is inserted above.

## Counts

10,000 rows of 32 px in a 640 px viewport, per frame, key press or edit. Counts repeat exactly
between runs, except key presses (scroll events merge). Base: main d78c455.

| Step | Main | Now | Now, with `key` |
|---|---|---|---|
| scroll 4 px: windows cut | 1 | 0.13 | 0.13 |
| scroll 4 px: rows made | 0.13 | 0.13 | 0.13 |
| scroll 40 / 400 px: rows made | 1.25 / 12.5 | same | same |
| change a visible row: contents rendered | 1 | 1 | 1 |
| change a row out of view: contents rendered | 0 | 0 | 0 |
| append a row: contents rendered | 0 | 0 | 0 |
| insert a row at the top: contents rendered | 25 | 25 | 1 |
| remove a visible row: contents rendered | 20 | 20 | 1 |

An edit that shifts positions still writes the position of every visible row (`aria-posinset`, id),
and one that changes the length writes `aria-setsize`: a screen reader needs both.

## Times

4x CPU throttle, 120 frames per scroll, 3 runs, main-thread milliseconds per frame, median (range).

| Step | Main | Now, with `key` |
|---|---|---|
| scroll 4 px | 2.46 (2.32–2.79) | 2.35 (2.16–2.73) |
| scroll 40 px | 5.92 (5.68–6.66) | 6.08 (5.65–6.19) |
| scroll 400 px | 8.30 (8.24–9.53) | 8.40 (8.40–8.48) |
| insert a row at the top | 7.16 (6.15–7.77) | 7.83 (7.45–8.45) |

Every range overlaps: no time is claimed as saved. Late frames (above 25 ms): 0 for both in these runs;
one arm without `key` had a single one in one of three. The gain from `key` grows with what a row's content costs.

## Alternatives

| Alternative | Outcome |
|---|---|
| Render every row, `content-visibility: auto` | Rejected. At 1,000 rows: 11 late frames in 120 at 40 px a frame (0 windowed), 46 ms per insert against 7 |
| Reuse row elements while scrolling (key by slot) | Rejected. About 10 % at best with overlapping runs, and a row's own state would pass to another item |
| `contain` on the window and rows | Rejected. About 8 % at best with overlapping runs, and it clips what a row lets overflow |

## Focus, scrolling and assistive technology

`tests/browser/virtual-list.spec.ts` covers the showcase list: no window is cut while scrolling inside
a row; arrows, Page Down, Home and End keep focus on the list with one selected row, named and in view;
Chromium's accessibility tree resolves the active row at the end of 10,000; a list that shrinks
still shows rows. The probe checks edits, which the showcase has none of.

Not covered: a real screen reader, other browsers, real phones. Rows inserted above a reader who has
scrolled still push the text down by their height, as before.

## Run

```bash
node --experimental-strip-types scripts/perf/list-render-probe.ts --against d78c455 --key
node --experimental-strip-types scripts/perf/list-render-probe.ts --rows 1000 --runs 1 --key --full
```
