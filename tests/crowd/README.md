# The crowd

Many signed-in residents of the [local world](../../scripts/local-world/README.md) use one feature at the
same moment, through the site's API. Afterwards the crowd reads the API and the database and says which
rule did not hold. It uses no AI and no outside service.

```bash
bun run world:start                 # once; `--build` for the production build
bun run test:crowd                  # every gathering, under two minutes
bun run test:crowd --seed 7 --only spam
bun run test:crowd --broken-rules   # proves that each gathering notices a broken rule (dev server only)
```

## A failure and its seed

The seed decides who acts when and what each person does. Every run prints it, and a failure prints the
command that repeats it. The same seed asks the same things in the same order; which request the server
finishes first is still up to the machine, so a rare race can need several runs.

## Parts

| Part | File |
|---|---|
| Runs the gatherings, or the broken rules | [`run.ts`](run.ts) |
| Creates the people, starts their acts within a moment, collects what did not hold | [`crowd.ts`](crowd.ts) |
| Asks the site like a browser, each person from an address of their own | [`site-request.ts`](site-request.ts) |
| Takes one rule out of the copy the dev server runs from, never out of the checkout | [`broken-site.ts`](broken-site.ts) |
| Everything about Tribe | [`tribe/`](tribe/) |

Any answer of 500 or above is a failure, whatever the gathering checks.

## Another feature

Add a folder beside `tribe/` with its gatherings and its broken rules, and name it in `FEATURES` in
`run.ts`. Each gathering needs at least one broken rule; `crowd.test.ts` checks that, and that the code of
each rule is still there. Give every gathering ground of its own through `crowd.ground`, and compare people by
`crowd.nameOf(id)`, so a failure reads the same in each run.

## What it does not show

- **Speed.** Everyone shares one machine with the database, so times mean nothing for production.
- **The interface**, which people see and click.
