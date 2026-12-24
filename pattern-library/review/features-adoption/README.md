# Can a stranger adopt the Features patterns?

Trials of 24 December 2026 for issue #431, with the method of [`../foundations-adoption`](../foundations-adoption/README.md).
Library revision `d8a1a64`. No product surface reads this directory.

**Decision: yes for the six patterns tried, also for the editor and the Desk panels without v10r's shell.** Six fresh workers, given only a
card and its links, each built an app that passes every check. The cards still mislead: two say or imply that the pattern needs what it does not
need (the desk, a database), and all six leave out files or rules the workers had to find. With a one-page guide the workers opened 44 library
files instead of 75. The apps were not better, because they already passed. The fixes belong on the cards (list below, for #445).

## Which records are tried

`reconciliation.json` lists all 39 Features records. Before this issue none had an independent trial: 24 read-throughs and 15 self-checks by the
reviewer. The records tested here:

| Tested | Records |
|---|---|
| Own trial and retest | `markdown-editor`, `desk-workspace`, `job-scheduling`, `multi-source-aggregation`, `node-graph-layout`, `service-worker-caching` |
| In part, inside another trial | `markdown-pipeline` (inside the editor), `desk-mobile-chrome` (inside the workspace) |
| Only assessed, by an earlier review and by counting imports | the other 31 |

25 of the 39 import 100 files or more that the card does not cite. The six were chosen for friction and spread: an editor whose card says it does not work
outside the desk, the largest desk record, jobs and aggregation because their cited code reaches a database or Redis, graphs because the card names only a folder.
`service-worker-caching` imports nothing uncited; it is the control for what that count cannot see. Next candidates: `notification-stream`,
`adaptive-spatial-rendering`, `desk-spreadsheet-panel`, `comments`. `blog-engine`, `agentic-parametric-modeling` and `name-check` need a database, a sign-in server or vendor keys.

## Method

1. `needs.md` and `checks/` were committed before the first trial (`22a9c20` on the branch). A blank SvelteKit app was measured first.
2. **Card only**: one new worker per record, a blank app, the local MCP package and a reader for the card's links. Every read was logged.
3. The reports, checked against the code, became `guides/`, each with a minimal example, committed before the retest.
4. **Card and guide**: six new workers, same needs, same blank app.
5. The final checks ran three times on each of the 12 apps, with the same result every time. A blank app passes 1 of 64.
6. One fault was planted in each card-only app. The checks caught all six.

Versions: SvelteKit 3.7.0, Svelte 5.63.0, `adapter-node` 6.0.8, Vite 8.4.6, Node 22.24.0, Chromium through Playwright. Four processors, six workers at a time.

## Results

Each pair is card only → card and guide, one worker each. All values are lab measurements; `trials.json` has every reported gap and the planted faults.

| Record | Blank app | Checks passed | Worked on try | Library files opened | KB read | Seconds | Tokens (thousand) |
|---|---|---|---|---|---|---|---|
| `markdown-editor` | 0 of 11 | 11 → 11 | 2 → 1 | 13 → 5 | 111 → 98 | 379 → 227 | 177 → 134 |
| `desk-workspace` | 0 of 13 | 13 → 13 | 2 → 1 | 16 → 9 | 107 → 50 | 430 → 315 | 176 → 148 |
| `job-scheduling` | 0 of 11 | 11 → 11 | 1 → 2 | 13 → 9 | 87 → 82 | 186 → 153 | 138 → 131 |
| `multi-source-aggregation` | 1 of 10 | 10 → 10 | 1 → 1 | 15 → 9 | 85 → 55 | 218 → 154 | 177 → 155 |
| `node-graph-layout` | 0 of 9 | 9 → 9 | 3 → 2 | 9 → 4 | 39 → 18 | 287 → 231 | 132 → 129 |
| `service-worker-caching` | 0 of 10 | 10 → 10 | 1 → 1 | 9 → 8 | 47 → 42 | 343 → 560 | 144 → 157 |
| **Sum** | 1 of 64 | 64 → 64 | 10 → 8 | 75 → 44 | 476 → 345 | 1,843 → 1,640 | 945 → 853 |

"KB read" leaves out the guide itself, 3 to 5 KB. "Worked on try" is the worker's own statement, less a build that failed for the reason below.

**The seconds and tokens cannot be compared.** The card-only folders were copied without directories named `build`, so each of those workers first had to
repair the installation. The retest folders were complete. Besides, there is one worker per cell. Less library reading, in files and KB, is the only effect seen in all six.

## Hidden prerequisites

For every record: SvelteKit 3, the `#lib` alias, `@types/node`.

| Record | Not on the card |
|---|---|
| `markdown-editor` | The preview panel and its endpoint, six packages, three server calls, where Ctrl+S lives; that it works outside the desk; that parsing time grows with the square of some texts |
| `desk-workspace` | Which files are the core; no server rendering; panel content must live outside the panel; "split" copies instead of moving; no database for a browser-only workspace |
| `job-scheduling` | The hook that starts the scheduler, the guard, `src/env.ts`, the four store operations; order holds only inside one sweep |
| `multi-source-aggregation` | The files behind its own quota, breaker and deadline rule; that memory is enough for one process |
| `node-graph-layout` | `d3-dag` must be imported lazily or the build fails; left to right only; the layout runs on the server; no words for an empty or circular graph |
| `service-worker-caching` | The offline route, `paths.relative`, the second `tsconfig` rule; links inside the app are not covered; the kill release must not register the worker |

## Proposed card and doc edits for #445

1. `markdown-editor`: drop "outside the desk workspace" from `avoid_when`; say it is a behaviour to rebuild; cite `panels/preview/PreviewPanel.svelte`,
   `api/blog/preview/+server.ts` and `blog/pipeline.ts`; the risk is not "frontend only"; bound the text when authors are not trusted.
2. `desk-workspace`: `relational-db` conditional on signed-in layouts, `schema-field-parity` too; cite `layout.types.ts` and `dock.persistence.ts`; add the four rules above.
3. `job-scheduling`: cite `hooks.server.ts`, `cron-guard.ts`, `src/env.ts`; name the store operations; qualify `registry-order-run-order`: "within one sweep".
4. `multi-source-aggregation`: cite `quota.ts`, `errors.ts`, `fetch-json.ts`, `deadline.ts`, `breaker.ts`; make `sealed-admin-credentials` conditional on sources that need a key.
5. `node-graph-layout`: cite `dag/dag-layout.ts` and the package per layout; state the lazy import, the direction, and that the layout runs on the server.
6. `service-worker-caching`: cite `src/routes/offline` and the worker's `tsconfig.json`; state `paths.relative: false` or inline styles; say that in-app links offline need their own answer.
7. Docs: `jobs.md` (20 calls a minute per client, not 5 an hour per job; the routes return the reason of a failure), `viz.md` (`d3-dag` runs on the server),
   `pwa.md` (offline navigation means page loads; the kill switch acts some seconds after the visit), `blog.md` (the publish question closes after 10 seconds).

## Findings about v10r itself, not changed here

Read in the code at `d8a1a64`, not reproduced in the product unless it says so.

- **Two sweeps at once can run a job before its maker has finished.** The second sweep skips the running job and goes on to the next. Both card-only and guided apps had to solve this themselves.
- The preview keeps the old text when the author empties the editor (`PreviewPanel.svelte` renders only non-empty content).
- The Desk writes its local arrangement 300 ms after a change; its `pagehide` handler saves only for signed-in users with a workspace.
- `DockResizeHandle.svelte` is a `slider`; the ARIA guide asks for a `separator`. In `DockTabBar.svelte` the arrow keys reorder tabs and the close control sits inside the tab.
- Markdown parsing time grows with the square of some inputs: `*a_ ` repeated to 8,000 characters took 0.6 s in `remark-parse` alone (measured once). Posts may have 500,000 characters; only trusted authors reach it.
- `mayCache` tests `Set-Cookie`, a header browsers do not show to a worker.

## Corrections made after seeing results

- `service-worker-caching` hung: the helper waited for a server that had already been stopped. No result had been counted.
- Its kill-switch check first asked for the update and waited a fixed time. It now visits once and polls, since Chromium looks for the new worker by itself.
- Six checks were added or made stricter from what the first workers found: a link pressed offline, an offline address three levels deep, `summarise` after
  `collect` with two sweeps, an emptied preview, a change right before a reload, and the note's text after a move. The guides of the second round already name these rules.
- The review of the pull request found two weak checks. The search now has a time limit of its own, and "build files come from the cache" now
  fetches the stored files with the server stopped; before, storing them was enough. Both records were measured again, three runs per app, all passed;
  a worker that stores files but never serves them is caught.
- After the retest each guide got a last section. The editor's guide was wrong in one place: its sanitize setting broke footnote links. The last sections were not tried by a worker.

## Limits

One need and one worker per cell, one kind of AI worker, Chromium only, local servers, no human adopter. The checks cover what the need states, not every rule of a record.
Four of the 12 workers opened the index of the project's notes before they had read the rule against it; all say they used nothing from it, and it describes none of the needs.
A search of all transcripts found no worker that opened the repository, the library's files or another trial.
The apps are not in the repository.

## Run it

```bash
bun pattern-library/review/features-adoption/reconcile.ts
PLAYWRIGHT_CHROMIUM_EXECUTABLE=/path/to/chromium node pattern-library/review/features-adoption/checks/desk-workspace.mjs <built app>
```

The first prints `reconciliation.json`. The second starts `node build` in the app and prints each check. `service-worker-caching.mjs` also builds two more releases, about a minute.

## Sources

- [Window splitter](https://www.w3.org/WAI/ARIA/apg/patterns/windowsplitter): "the focusable splitter has role separator", its values and arrow keys.
- [Service workers](https://svelte.dev/docs/kit/service-workers): registered automatically, and that this can be switched off.
- [Migrating to SvelteKit 3](https://svelte.dev/docs/kit/migrating-to-sveltekit-3): `#lib` in `package.json`, hook types in `@sveltejs/kit/hooks`.
