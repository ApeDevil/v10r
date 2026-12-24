# Can a stranger adopt the Foundations patterns?

Trials of 24 December 2026 for issue #406. Library revision `650afef`. No product surface reads this directory.

**Decision: yes for the six patterns tried, at a price the cards do not mention.** Six fresh workers, given only a card and its
links, each built a working app. The cost was reading: 16 to 32 library files each, mostly to find files, settings and versions the
card leaves out. With a one-page guide they opened 69 files instead of 127. The apps were not better, only cheaper to reach.
The fix belongs on the cards; the guides here are its draft. The other 52 records stay untried.

## What was compared

`reconciliation.json` lists all 60 Foundations records with the method of their earlier review. All earlier adoption results were the
reviewer's own: 34 read-throughs and 26 self-checks. None was independent, so nothing was repeated.

The file also counts, for each record, the files its cited code imports that the card does not cite. 18 records pull in 100 files or
more, 32 pull in translated messages, 7 pull in nothing. The count follows whole files, so it is an upper bound on what an adopter needs.

Tried: the shell (required), and five building blocks a small app needs early. `locale-routing` has one uncited import, but its rules
live in a hook the card does not name, which the count cannot see. `responsive-sidebar` and `design-tokens` were exercised in part.
Records with higher counts were left out because they need an identity server, a database or a model (`mcp-authorization`,
`auth-forms`, `dynamic-attributes`, `hosted-mcp`) or are conventions over a whole product (`rest-api-conventions`). `read-aloud`,
`command-palette` and `form-draft-recovery` are the next candidates.

## Method

1. `needs.md` and `checks/` were written and committed before the first trial. A blank SvelteKit app was measured first.
2. **Card only**: one new worker per record, with `worker-instructions.md`, a blank app, the local MCP package and a reader for the
   card's links at `650afef`. Every read was logged. Workers never saw the checks.
3. The reports became `guides/`, committed before the retest.
4. **Card and guide**: six new workers, the same need, the same blank app.
5. Every app was built and checked three times with the final checks. All three runs agreed everywhere.

The transcripts were searched afterwards: no worker opened the repository, project memory or another trial.
Workers are the same kind of AI agent as the author of the guides. They are independent in context, not in skill.

Versions: SvelteKit 3.7.0, Svelte 5.63.0, `adapter-node` 6.0.8, Vite 8.4.6, Node 22.24.0, Chromium through Playwright 1.56.1.

## Results

Each pair is card only → card and guide, one worker each. All values are lab measurements; details and every reported gap are in `trials.json`.

| Record | Blank app | Checks passed | Worked on try | Library files opened | KB read | Seconds | Tokens (thousand) |
|---|---|---|---|---|---|---|---|
| `app-shell-layout` | 0 of 10 | 10 → 10 | 1 → 2 | 26 → 9 | 163 → 73 | 273 → 243 | 167 → 144 |
| `middleware-hook-chain` | 2 of 10 | 10 → 10 | 2 → 1 | 16 → 12 | 151 → 158 | 293 → 214 | 176 → 182 |
| `component-system` | 1 of 8 | 8 → 8 | 1 → 2 | 32 → 21 | 260 → 129 | 268 → 293 | 215 → 158 |
| `file-uploads` | 0 of 7 | 7 → 7 | 1 → 2 | 20 → 9 | 94 → 49 | 182 → 190 | 158 → 144 |
| `locale-routing` | 4 of 11 | 11 → 11 | 2 → 1 | 16 → 9 | 189 → 94 | 222 → 125 | 153 → 127 |
| `visitor-style-resolution` | 0 of 9 | 9 → 9 | 2 → 1 | 17 → 9 | 191 → 94 | 161 → 199 | 147 → 141 |
| **Sum** | 7 of 55 | 55 → 55 | 9 → 9 | 127 → 69 | 1,048 → 597 | 1,399 → 1,264 | 1,016 → 895 |

"KB read" leaves out the guide itself, 2 to 4 KB. "Worked on try" is the worker's own statement.
With one worker per cell, differences in seconds and tokens are within what two workers may differ by. The drop in files opened
is the only effect seen in all six records.

## Hidden prerequisites

For every record: SvelteKit 3, the `#lib` alias, `@types/node`, `ORIGIN` with `adapter-node`.

| Record | Not on the card |
|---|---|
| `app-shell-layout` | Rail, drawer, stored state and the script in `app.html`; that the pin has no button; that a pinned sidebar covers the page |
| `middleware-hook-chain` | SvelteKit's own form check answers before any hook; `handle` does not see every response; the content policy covers pages only |
| `component-system` | Six packages, the UnoCSS wiring, `app.css`, who sets `.dark`, what each primitive brings along |
| `file-uploads` | The ticket's files, its secret, limits and schemas; `forms.md` describes another way |
| `locale-routing` | The hook and `safe-path.ts`; Paraglide 2; compile before the type check; `/de/` redirects |
| `visitor-style-resolution` | The hook, the two endpoints, the client state; that only custom palettes need the database |

## Corrections made after seeing results

The checks were wrong more often than the apps. Changed after the first trials, then used for all apps alike:

- uploads: accept a relative upload address; send only the headers the app asked for (the check had sent `Content-Type` twice);
- locale: allow two redirects for `/en/`, since SvelteKit removes the slash first;
- components: accept "Enter a name." as an error text;
- hooks: send `X-Requested-With` on allowed writes; look for the counter anywhere on the page;
- style and components: fail when there is nothing to check.

Three checks were added from what the first workers found: an encoded language prefix, no home link that points at a redirect, and
encoded addresses in the hook chain. Because these came from the first round, the second round's guides already named them.
After the review of the pull request the checks became stricter: canonical and hreflang addresses, the language shown to a reader
with a cookie for another one, colors inside `<style>`, and transparent colors. All apps passed those too.
The guides were edited again after the retest. Each has a last section for that, and a few sentences above it were reworded; neither was tested.

## Limits

One need and one worker per cell, one kind of worker, Chromium only, local servers, no real object store, no human adopter.
The checks cover what the need states, not every invariant of a record. The apps are not in the repository.

## Run it

```bash
bun pattern-library/review/foundations-adoption/carry-along.ts foundations
PLAYWRIGHT_CHROMIUM_EXECUTABLE=/path/to/chromium node pattern-library/review/foundations-adoption/checks/locale-routing.mjs <built app>
```

The first prints `reconciliation.json`. The second starts `node build` in the app and prints each check.
A new trial: a blank SvelteKit app with `adapter-node`, one section of `needs.md`, `worker-instructions.md`, and a worker that sees nothing else.

## Sources

- [Node servers](https://svelte.dev/docs/kit/adapter-node): origin and body limit defaults. [Hooks](https://svelte.dev/docs/kit/hooks): what `handle` does not see.
- [Localized versions](https://developers.google.com/search/docs/specialty/international/localized-versions): alternate addresses must be fully qualified.
- `@sveltejs/kit` 3.7.0, `src/runtime/server/csrf.js` and `respond.js`: the form check, decoded and raw paths.
