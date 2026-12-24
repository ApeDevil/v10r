---
draft: true
---

# Repeat activation: where the time goes when the code is already there

AFS-13 (#390) of the Adaptive Feature Supply follow-up (#389). The playground benchmark
([benchmark.md](benchmark.md) §4) found every activation of already loaded code slower in the
adaptive variant and named two candidate causes without measuring either. This piece isolates the
cause, removes it in the playground and prices the next step, keeping closed panels alive.

Lab readings only: a local production build in headless Chromium at 1440×900, real mouse input
through the DevTools protocol, 1× and 4× CPU slowdown, no network emulation. Tool, columns and
commands: [`scripts/afs/repeat-activation`](../../scripts/afs/repeat-activation/README.md); raw
visits: `scripts/afs/repeat-activation/results/2026-12-23.jsonl.gz`. Medians in ms, 24 reopens per
cell (18 with the inspector).

## 1. The cause: one extra frame

`supply()` awaited `import()` on every activation. For evaluated code that promise settles in a
later task, not in the task of the click. After an input event Chromium drew a frame before it ran
that task, so the panel's Loading state was laid out and painted first and the panel arrived one
frame later (at 4× CPU usually two frames for the panel). In eager the component came from a
resolved promise, in the same task, with no frame between.

| Part of an adaptive reopen before the change | 1× panel | 1× tool | Evidence |
|---|---|---|---|
| Scheduling: `requested` → `code-settled` | 13.0 | 13.4 | observed; 1 frame ran inside it in 48 of 48 reopens, 0 in eager |
| – `import()` of loaded code, on an idle page | 0.4 | 0.4 | observed, called directly with no input event |
| – the producer's Resource Timing scan (170 entries), at most | 0.1 | 0.1 | observed; with the scan returning nothing the reopen took 15.8 and 15.0, unchanged |
| Mounting: `code-settled` → `mounted` | 1.8 | 1.5 | observed; the panel's own initialization is inside it |
| Until `shown` | 1.2 | 0.0 | observed |

A synthetic `element.click()` did not show the frame reliably. Only real input does, so a probe of this
path has to use it.

## 2. The change

The producer keeps the value of each successful load and hands it back synchronously
(`reuse`). The host asks for it before it loads, so a reopened panel or tool is in the first render
and no Loading state is built. Both variants use the same path; the first load, failures and Retry
still go through `supply`. Nothing is kept from a failed load. The map holds component references
the browser's module map retains anyway.

| Reopen, `requested` → `shown` | Eager before | Adaptive before | Eager after | Adaptive after |
|---|---|---|---|---|
| panel, 1× | 4.2 | 16.0 | 4.0 | **4.0** |
| tool, 1× | 1.6 | 14.9 | 1.4 | **1.3** |
| panel, 4× | 19.6 | 32.2 | 17.9 | **18.2** |
| tool, 4× | 7.3 | 19.9 | 6.5 | **6.5** |

| Reopen, `requested` → frame drawn | Eager before | Adaptive before | Eager after | Adaptive after |
|---|---|---|---|---|
| panel, 1× | 12.8 | 29.4 | 13.3 | **13.5** |
| tool, 1× | 13.3 | 30.2 | 13.4 | **13.1** |
| panel, 4× | 33.3 | 41.0 | 32.0 | **32.4** |
| tool, 4× | 19.4 | 28.8 | 18.8 | **18.7** |

The adaptive penalty is gone on repeat use: the two variants differ by 0.4 ms at most.

The #368 task script on the changed build (1440×900, no throttling, 5 trials per arm) agrees, and
shows what the change does not reach:

| `requested` → `shown` | Eager | Adaptive |
|---|---|---|
| reopen panel / tool in the same page (S9) | 4.4 / 1.6 | 4.5 / 1.7 |
| first use after a reload (C1): sheet / tool / Notes | 9.0 / 2.1 / 5.5 | 16.3 / 15.9 / 17.1 |
| first use on a return visit (C2): sheet / tool / Notes | 27.8 / 3.9 / 13.7 | 34.0 / 18.1 / 23.2 |

After a reload or on a return visit the code comes from a cache but has not run in this page yet,
so `import()` is still needed and the extra frame stays: 6 to 14 ms. Criterion M5 of the protocol
counts these visits as repeat use. Only fetching or evaluating the code before the click would
remove that, which is the prediction the program leaves out.

This piece does not re-judge M4, M5 or the
adoption recommendation; #393 and #440 repeated the protocol: [revalidation.md](revalidation.md).

## 3. The inspector

An open inspector redraws on every log event in the page it observes. It adds 0.7 to 1 ms to a
reopen at 1× and 2 to 5 ms at 4×, and at 4× the frame after a reopen takes about 20 to 27 ms
longer. It costs both variants the same, so it hides no difference between them, but times read
while it is open are not the Desk's own.

## 4. Keeping the initialized panel: tested, not adopted

A prototype kept a closed panel's component and DOM, stopped its listener on close and started it
again on reopen, on top of §2.

| | §2 alone | with kept panels |
|---|---|---|
| panel reopen, `shown`, 1× / 4× | 4.0 / 18.2 | 2.4 / 10.8 |
| panel reopen, drawn, 1× / 4× | 13.5 / 32.4 | 12.9 / 24.7 |
| heap still held after closing the sheet | baseline | +318 to +324 KB (one kept panel, the sheet) |
| tab return (panel already kept by the dock), `shown`, 1× / 4× | 13.8 / 19.1 | 13.7 / 18.7 |

- At 1× the person sees both in the same frame; the prototype has nothing to win.
- At 4× it saves about 8 ms, half a frame, and in return holds the memory of every closed panel.
- It asks every panel for a suspend and resume path next to mount and dispose, and it weakens the
  rule that a closed panel has no work, which today is checked by `openWork: 0`.
- Edits do not need it: they already live outside the component.

The dock already keeps open but hidden panels mounted. That is the retention that pays, and this
piece leaves it as it is.

## 5. The limiting cost now

What remains is the panel's own work, the same in both variants: building and laying out the grid
(about 4 ms at 1×, 18 ms at 4×) and then the wait for the next frame. Reducing it means a cheaper
grid, a Desk component outside this piece.

## 6. Checks

`tests/browser/supply-repeat-activation.spec.ts`, both variants unless noted: a reopened panel and tool never
show a Loading state and keep the edit; ten quick closes and reopens leave one mounted panel, ten
`disposed` events with `openWork: 0` and no page error; a panel closed before its code arrives
never mounts and opens at once afterwards (adaptive). Failure and Retry, edits, cleanup and storage
stay covered by `tests/browser/supply-desk.spec.ts`. No timer, listener or request was added, so
nothing new runs while the page rests; the heap with the sheet open stays within 30 KB of the earlier build.

## 7. Limits

- Headless Chromium on a server CPU. Whether other browsers draw a frame at that point is unknown,
  and the change does not depend on it.
- Real phones are unknown, and 390×844 was not run here; [revalidation.md](revalidation.md) §5 has it in emulation.
- Three small units; a unit with a heavy initialization moves the balance of §4.
