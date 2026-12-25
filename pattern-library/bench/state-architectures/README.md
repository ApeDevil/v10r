# Three ways to hold an edited document

A person edits a sheet in the browser while others change it on the server. What should the page
keep: the whole document with a history of versions, one plain value, or only the changes? The
three were given the same edits, saves, foreign changes and crashes. Run for goal #443.

**Decision:**

- **A document made of independent named parts** (cells, records, settings) should keep only the
  parts the person changed (`keyed-changes.ts`). It lost nothing, asked fewer questions and did the
  least work per key press. Its saves may still send the whole document, so the server does not
  have to change.
- **A document without such parts** (plain text) keeps today's design: the save engine
  `document-autosave.ts` with `document-drafts.ts`.
- **One plain value** is not enough where work must survive. It has by far the least code, but it
  loses text in ordinary situations.
- **The production Desk stays as it is.** Its sheets would gain from the first point, but this was
  measured on a fixture, not in the Desk.

The search also found a rare loss in today's code, which is now fixed (see "Ownership and
conflicts").

## What was compared

| Name | What the page holds | Code, gzip |
|---|---|---|
| current | The production modules: sheet state, save engine, drafts. Each draft and each save is the whole sheet. | 4,159 B |
| current, joining cells | The same, with the engine's optional merge function filled in: it joins two versions cell by cell. | 4,159 B |
| minimal | One value, one draft per person, one "changed" flag | 810 B |
| incremental | The server's sheet, plus one entry per changed cell. Drafts and saves hold those entries. | 2,125 B |
| incremental, whole saves | The same, but a save sends the whole sheet | 2,125 B |

Code size leaves out Svelte and the formula code, which all of them use. The first two and the last
two are each one file with a switch.

All of them sit behind the same interface (`sheet-editor.ts`), the same page (`SheetPage.svelte`)
and the same server stand-in (`sheet-server.ts`).

## Time and memory

Medians of 5 runs, with the lowest and highest in `results.json`. Chromium 159 slowed down four
times, on a 2.1 GHz Xeon. The page draws every cell.

| | Cells | current | minimal | incremental |
|---|---|---|---|---|
| Work per typed character, ms | 1,300 | 5.6 | 10.5 | 0.07 |
| | 10,000 | 28.7 | 72.1 | 0.09 |
| Finishing a cell, ms | 1,300 | 10.1 | 0 (done with each key) | 6.5 |
| | 10,000 | 56.0 | 0 | 37.3 |
| Taking in one foreign cell, ms | 1,300 | 15.5 | 10.3 | 11.5 |
| | 10,000 | 138.7 | 54.3 | 69.6 |
| Memory per open sheet, KB | 1,300 | 336 | 95 | 193 |
| | 10,000 | 2,021 | 469 | 1,098 |
| Draft after one edited cell, characters | 1,300 | 20,698 | 15,346 | 331 |
| | 10,000 | 167,178 | 126,618 | 331 |

- Joining cells changes none of these beyond the variation between runs. Neither do whole saves.
- Per typed character, today's cost comes from writing the whole sheet into the draft. It grows with
  the sheet; the incremental draft does not.
- **Minimal holds the least memory**, less than half of incremental.

**Rendering.** When one foreign cell arrives in a sheet of 1,300, current and minimal make the page
read all 1,300 cells again, incremental reads 1. In every design Svelte then writes only the one
changed text into the page, so the difference is script time, not visible redrawing.

## The same interaction trace

`interaction-trace.ts` opens a sheet, types, saves, edits ten cells, takes in a foreign cell, saves
after somebody changed another cell and then the same cell, and crashes with three unsaved edits.
All of them end with the same sheet. What it took, at 1,300 cells:

| | current | current, joining cells | minimal | incremental | incremental, whole saves |
|---|---|---|---|---|---|
| Questions the person has to answer | 4 | 4 | 4 | 2 | 2 |
| Edits typed again | 5 | 3 | 5 | 0 | 0 |
| Characters sent to the server | 144,341 | 144,341 | 144,341 | 418 | 144,341 |
| Characters written into drafts | 2,723,241 | 2,557,985 | 1,685,443 | 21,781 | 21,781 |

The two questions that remain are real ones: the same cell was changed twice, and work was found
after a crash.

## Ownership and conflicts

A fixed trace shows only the cases its author thought of. `every-order.ts` therefore plays every
order of up to five events: typing, saving, a lost answer, a foreign change, a crash, recovery, and
two tabs of one person. It counts text that vanished, foreign text replaced without a question, and
questions without a reason.

| Orders that ended badly | current | current, joining cells | minimal | incremental, both kinds |
|---|---|---|---|---|
| Orders with one tab, about 14,000: text lost | 0 | 0 | **604** | 0 |
| A conflict with the person's own save | 0 | 0 | 222 | 0 |
| A conflict although different cells were changed | 5,038 | 4,912 | 4,929 | 0 |
| Orders with two tabs, about 50,000: text lost | 0 | 0 | **976** | 0 |

- No design replaced foreign text unseen, offered a draft to another person, or got stuck.
- The shortest loss in minimal: type in A1, the page crashes, type in B1. The new draft overwrites
  the old one.
- Four faults planted on purpose were all noticed, so the zeros mean something.

**Found in today's code and fixed.** Before the fix, 8 of the two-tab orders lost text, in current
and incremental alike. One tab was recovering another tab's draft while that tab typed on, and the
newer text was deleted with the old draft. `document-drafts.ts` now deletes a draft only if it is
still the one that was listed.

## Adopting it

Six fresh AI agents (`sonnet`) each received the same need, a packing list with numbered slots
(`adoption/need.md`), and one design as starting code: two agents per design. The need and the
hidden check were committed first. `adoption/check.ts` then played about 8,000 orders against each
result.

| Start | Bad orders | Conflicts without a reason | Lines of code | Lines changed | Seconds |
|---|---|---|---|---|---|
| current | 0, 0 | 146, 146 | 404, 384 | 226, 332 | 120, 134 |
| minimal | 0, 0 | 654, 654 | 159, 168 | 152, 158 | 80, 81 |
| incremental | 0, 0 | 0, 0 | 267, 286 | 117, 127 | 91, 107 |

- All six lost nothing. Starting from minimal was quickest, but both agents had to rebuild drafts per
  page and the handling of lost answers, and both kept the needless conflicts.
- Starting from incremental needed the fewest changed lines.
- The agents also found faults in the incremental engine that the search had missed. They were fixed
  afterwards, with tests in `keyed-changes.test.ts`. The trial used the version before those fixes.
- Two agents read project notes although they were asked not to, and said so. They did not use them.

## Limits

- One machine, one browser, a slowed processor, and a fixture grid that draws all its cells. The
  differences between designs carry over better than the milliseconds.
- Two agents per design show that adoption works, not how long it takes on average.
- The search uses a different text for every edit, and five events at most. Faults that need equal
  texts or more events need their own tests.
- Incremental compares texts, not versions. If a save's answer is lost and somebody then puts the old
  text back, that change is overwritten without a question.
- Joining by cell is right only while names stay put. Inserting a row moves every address, and a
  formula can change its meaning when another cell changes.
- Drafts of a tab that is still open are offered too, in every design.

## Run it

```bash
bunx vitest run pattern-library/bench/state-architectures
node --experimental-strip-types scripts/perf/state-architectures-probe.ts --runs 5 --orders --write
bun pattern-library/bench/state-architectures/adoption/check.ts <src/index.ts>
```

The probe takes about five minutes and writes `results.json`. The trial's figures are in
`adoption/trials.json`. Base revision `76af5ab`, 2026-12-25.

## Sources that shaped it

- [Svelte, `$state`](https://svelte.dev/docs/svelte/$state): raw state "can improve performance with
  large arrays and objects that you weren't planning to mutate anyway". Minimal uses it.
- [Figma, How Figma's multiplayer technology works](https://www.figma.com/blog/how-figmas-multiplayer-technology-works/):
  "two clients changing unrelated properties on the same object won't conflict", and changes from the
  server that conflict with unacknowledged ones are held back. Incremental follows both. Figma also
  explains why a central server makes a full CRDT unnecessary, so none was tried here.
