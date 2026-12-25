# The function runs that are left

Which anonymous requests still run a function after #441, what each would take to save, and the
one reduction made (issue #532, program #506, 2026-12-25, base `952c6e0`).

**Decision: serve two signed-out pages as files and one redirect from the routing table; leave the
rest.** The crawler walk drops from 202 runs to 193. That is a small gain: most of what is left shows
live data, records security events or waits for an owner decision.

```bash
NODE_ENV=production bun run build
bun run cost:delivery     # the walk, and its runs by route
bun run cost:crawl        # 243 requests with their expected answer, the cases below among them
```

## Where the runs are

The month is the central normal month of `../monthly-demand` (99,377 runs, modeled, not measured).

| Source | Runs a month | Can it be saved here? |
|---|--:|---|
| Scanner probes | 27,000 | No: the answer feeds the security panel. A static 404 is an owner decision (#317) |
| Crawlers on function pages | 17,800 | In part: see the walk |
| Consent choice | 16,000 | No: it writes the decision record |
| MCP keep-alive | 14,400 | Owner decision (#309) |
| Journey beacon | 14,000 | No: it is the page view |
| Unknown docs pages | 5,000 | As the scanner probes |
| Blog, Atlas search, settled conditions, cron | 5,200 | No: live data or an answer to the request |

The walk of #441 gives the crawlers' share: 202 runs for 10,304 addresses.

| Family | Walk runs | Verdict |
|---|--:|---|
| 3D product browser | 60 | Largest, not taken: files would fix `EXPERIENCES_SURFACE`, the switch that turns the surface off without a build. Owner decision |
| Live showcases, blog, jobs, workers | 72 | Kept: they show a database or a service as it is now |
| Admin, account, desk, sign-in, pairing | 24 | Kept: access is decided and recorded by the function |
| Workflow downloads | 12 | Kept: already cached for a day by the CDN, so few of them run |
| Feedback, name check, captcha, AI budget, channels | 15 | Kept: a nonce, a timestamp or runtime configuration is in the page |
| Chatbot, saved draft | 6 | **Files for readers without a session** |
| Deskbot | 3 | Same rule fits, not taken: its three files need 59 KB and `doc_total_kb` had about 105 KB left for all pages |
| Cycle showcase, first address | 3 | **Redirect in the routing table.** The function also read 20 rows for a page it never showed |
| Agent card, skills index, search, MCP, model address | 7 | Kept: an API, or an address the registry prints (#445) |

## What changed

- `SIGNED_OUT_PAGE_FILES` (`src/lib/server/http/static-delivery.ts`): the build renders the page once per
  language, and the table serves it when no cookie has the shape of a session. Any session-shaped
  cookie, valid or expired, a debug pairing, a custom palette, a post and a data request reach the function.
- `/showcases/cycle` is written as a redirect, in each language.
- The chatbot page's sign-in link adds the return address when it is pressed. As a plain link it would
  have given crawlers a new sign-in address per page and language: a first build had 6 such runs.

## Before and after

| | Base | Now |
|---|--:|--:|
| Function runs in the walk | 202 | 193 |
| … without the signed-out files, same build | | 199 |
| Addresses in the walk | 10,304 | 10,318 |
| Document files, `doc_total_kb` (ceiling 38,600) | about 38,495 | 38,575 |
| Modeled runs, normal month | 99,377 | 98,560 |
| Modeled runs, crawler-heavy month | 221,399 | 216,526 |
| Modeled cost, normal / crawler-heavy month | $2.24 / $4.39 | $2.22 / $4.30 |

The modeled lines change only `crawlerFunctionShare`, from 0.0196 to 0.0187. `assumptions.json` keeps
0.0196: the difference is far inside its range of 0 to 0.04.

## Equivalence

- **Words:** each file says the same as the page the function renders, for 2 pages in 3 languages, against
  both the base build and this one. The visible difference is the look: a first visit rendered by the
  function draws a random palette, a file starts with the default, as every other file does.
- **Crawls:** browser, crawler and a remembered language get the file at the address asked for.
- **Account:** a session-shaped cookie gets the function; `cost:delivery` found no reader's data in a file or
  a cacheable answer, and the signed-in journey costs the same as before.
- **Browser** (Chromium, local router): pages open with no function run in three languages, the draft is
  offered after a reload, sign-in returns to the full address, a post still reaches the action.

## Limits

- The walk opens each address once. Real crawlers repeat some pages and skip others, so 9 of 202 is not
  a forecast, and no saving in production is claimed.
- The router is an emulation of the documented Build Output API, not the platform.
- A reader whose session has lapsed still costs a run on these pages.

## For the owner

Files for the product browser would save up to 60 of the 193 runs. It takes a decision that turning the
surface off may need a release, and room under the page and data ceilings.
