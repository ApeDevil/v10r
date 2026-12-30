# Click paths

A script does each main task of a feature in a real browser, on the real backend of the
[local world](../../scripts/local-world/README.md), and counts what it takes. A task that needs more than
its budget fails. It uses no AI and no outside service.

```bash
bun run world:start --build         # once; the dev server works too, without the timing
bun run test:clicks                 # everything, about a minute
bun run test:clicks -g appeal       # one task, all three ways
```

## What is counted

A task begins on the page where a person would want it and ends when the page shows it is done.

| Counted | Limited by the budget |
|---|---|
| **Clicks:** every press on a button, link, menu item or choice; by keyboard, Enter or Space | yes, `clicks` (`clicksOnPhone` where the closed menu costs one more) |
| **Fields:** text fields a person has to go to before typing | yes, `fields` |
| **Keys to get there:** Tab and arrow keys, by keyboard alone | no, printed |

So "two clicks plus typing" for the first comment is `{ clicks: 2, fields: 1 }`: open, write, post. When an
interface needs fewer, lower the budget with it.

Every control is found by its role and the name a person sees or hears, never by a test id or CSS. Before each
press the whole page is checked, and any control without a name fails the task. So does a control that Tab
does not reach.

## Time to usable

On the production build, first visits measure from the start of loading until the control shows, until it
answers a press, and until the field takes text. The phone is slowed down like Lighthouse's: a quarter of the
processor and slow 4G. The numbers are printed, not judged. "Presses that came too early" hit a control that
was visible before the page had started. They compare two builds on one machine; they are not what visitors
of the live site get.

## Parts

| Part | File |
|---|---|
| Presses and types with one way of input, and counts | [`person.ts`](person.ts) |
| Finds controls without a name | [`nameless-controls.ts`](nameless-controls.ts) |
| Gives each task its own people, browsers and ground | [`stage.ts`](stage.ts) |
| Budgets | [`task.ts`](task.ts) |
| Proves that a longer path, a nameless control and an unreachable one are noticed | [`harness.spec.ts`](harness.spec.ts) |
| Everything about Tribe | [`tribe/tribe.ts`](tribe/tribe.ts) |

## Another feature

Add a folder with its tasks beside `tribe/` and name it in [`features.ts`](features.ts). What happened before a
task goes through the API; only what is inside `stage.count` is done by hand and counted.

## What it does not show

- **Whether something is pleasant or clear**, or whether a person finds the way the script knows.
- **Scrolling**, which costs a person effort and is not counted.
- **The question about cookies**, which is answered before a task begins.
