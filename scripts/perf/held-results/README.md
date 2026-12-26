# Results that must not slip back

What 94 goals of the three excellence programs (#397, #465 and #506, all but the closing #543) achieved, and what
notices when it is lost. 57 results are held by a gate, 17 have a tool to run by hand, 20 are advice only.

**Decision.** Enforce a result only when the same tree always gives the same number. Most results already
had such a test. Four goals had a number without one, and now have a limit:

| Result | Before | Accepted | Limit | Checked by |
|---|--:|--:|--:|---|
| Files an ordinary route names at the start (#410) | 124 | 107 | at most 112 | `validate:build`, `validate` on the committed snapshot |
| Bytes of 50 recorded Pattern MCP calls (#435) | 367,403 | 304,784 | at most 317,000 | `validate` |
| Right record first, of 84 requests (#434) | 47 | 75 | at least 72 | `validate` |
| Unclear requests adopted silently, of 30 (#434) | 14 | 2 | at most 3 | `validate` |
| Highest cognitive complexity in the decision engine (#422) | 15 | 11 | at most 12 | Biome, in `validate` |

"Before" was measured with today's counters on the older revisions: `16c9dab` for the calls, `3029358` for
discovery, `90630f6` for the engine. The file count is the snapshot committed at `98a10e6`. Each of these
values breaks its limit. No existing ceiling was raised or lowered.

## Who holds what

The program names no list of disciplines; this grouping is ours.

| Discipline | Gate | On demand | Advice only |
|---|---|---|---|
| First load and delivery | #410, #441, #532, #533 | none | #398 |
| Interaction and rendering | #411, #413, #442, #522 | #399, #412, #440, #520, #521, #523, #524, #525 | none |
| Server work, data and network | #400, #401, #414, #415, #473 | none | none |
| Infrastructure footprint | #402 | #404, #416, #531, #534, #535, #536 | none |
| Security and privacy | #417, #418, #419, #420, #507, #508, #509, #510, #511, #512, #513, #516 | none | none |
| Correct work under failure | #405, #421, #425, #426, #427, #443, #466, #467, #468, #469, #470, #471, #472, #474 | none | none |
| Architecture and clarity | #422, #423, #424 | #403 | #475 |
| Independent adoption | none | none | #406, #428, #429, #430, #431, #432, #433, #530, #537, #538, #539, #540, #541, #542 |
| Discovery and AI use | #434, #435, #527, #528 | none | #407, #436, #526, #529 |
| Assurance | #408, #409, #437, #439, #444, #445, #514, #515, #518, #519 | #438, #517 | none |

`held-results.json` names the guards of each result. `held-results.test.ts` fails when a guard is deleted,
renamed, skipped or no longer run by `validate` or `validate:build`. It does not judge whether the guard
tests enough: `pattern-library/review/test-sensitivity` does that for critical guarantees.

## What stays out of the gates

- **Timing:** key delay, frame time, first paint and warm navigation differ between runs and machines.
- **Field data:** none was collected for these goals, and no phone and no energy was measured. Its budgets stay targets on `/admin/perf`.
- **AI trials:** adoption, reading cost and accuracy depend on a model that answers differently each time.
- **Counts that need a browser** repeat, but `validate` starts no browser. Their specs run with `bun run test:browser`.
- **The number of unverified guarantees:** a limit on it would reward writing fewer guarantees down.
- **Cost estimates:** they follow prices and traffic, not the tree.
- **Removable layers and dependencies:** measured, nothing was removed, so there is no improvement to hold.

## When a limit fails

Find what grew and take it out. If the growth is wanted, change the limit in `count-limits.json` (or
`budgets.json`, `biome.json`) in the same commit and say why, as for every ceiling. The answer bytes grow with the
pattern records; the 4 % of room is meant for that. The 144 requests are no longer blind, so the discovery limits show a
regression and never an improvement.

To see a loss before a limit breaks, compare with the recorded counts: [benchmark-index](../benchmark-index/README.md).

```bash
bunx vitest run scripts/perf/held-results    # 3 seconds
bun run patterns:intent-bench --sets intent2 --misses
bun run mcp:payload --base <checkout of an older revision>
```
