# Cost safety

Hosting must never cost more than the subscription. This page holds the rules that keep it so, the
incident that produced them, and how to stop a project by hand. It is written to be copied to any
other project hosted on Vercel.

**Financial predictability comes before availability.** A site that is offline costs nothing. A
site that stays online through a crawl can cost more per day than the plan does per month.

## What happened (December 2026)

Between 2 and 5 December 2026 the `v10r` project served about 14.6 million function invocations
and billed about $80 beyond the plan in under four days. Before that it billed nothing beyond it.

| Charge period (UTC, 08:00 to 08:00) | Invocations | Active CPU | Origin transfer | Billed |
|---|---:|---:|---:|---:|
| 2 → 3 December | 1.79 M | 19.9 h | 40.9 GB | $15.53 |
| 3 → 4 December | 6.96 M | 91.6 h | 167.4 GB | $40.37 |
| 4 → 5 December | 4.98 M | 69.0 h | 126.4 GB | $26.25 |
| 5 December, 08:00 → 13:13 (paused) | 0.83 M | 12.7 h | 22.2 GB | $5.40 |

Three things had to be true at once:

1. **Every public page was a server render.** Only two pages were static. A request for a docs or
   ontology page cost one invocation, about 47 ms of CPU and about 24 KB of origin transfer:
   about $4.60 per million requests, with no ceiling.
2. **One page offered an address space with no end.** The Explorer (released 2 December, moved to
   `/ontology/<id>` on 3 December) keeps a reader's settled planner conditions in the address and
   offered each change as a plain link. `agentic-architecture` has eleven three-state conditions,
   and their order is part of the address: more addresses than a crawler can finish. A local crawl
   of that one page found 50,000 distinct addresses after 3,000 fetches and was still growing.
   Runtime logs show about 78% of the logged requests on that single path.
3. **Nothing stopped it.** Spend Management was set to pause at $1 on 3 December and did not
   pause. The firewall had no rule for it, `robots.txt` allowed it, and no part of the application
   refused it.

Who crawled is not known: user agents, addresses and query strings were not retained (runtime logs
keep one day and carry none of them; the application's own crawler record was in Upstash, which the
same crawl pushed over its quota). The traffic came through the crawler lane, from about 1,300
client addresses, and some of it named OpenAI's and Perplexity's crawlers.

## The rules

### 1. Money

- No paid add-on, plan upgrade or metered feature without the owner's written yes.
- A spend limit that pauses belongs on every team, at a small amount, and is not trusted alone.
  `scripts/cost/spend-watchdog.ts` reports one project's spend and never pauses (#297). Today the
  budget is unknown, the watchdog is not scheduled, and the plan credit is spent: usage is billed
  daily (§12).
- Anything metered per request that is not needed is off (Observability Plus, Speed Insights,
  Web Analytics, image optimization).

### 2. Static first

A page that is the same for every visitor is a file, not a function. Classify every route:

| Class | Example | Served by |
|---|---|---|
| Static | docs, ontology records, glyphs, Markdown, `robots.txt`, `llms.txt` | a prerendered file, or a function response the CDN caches (`s-maxage`) |
| Personal | account, desk, admin | a function, behind sign-in |
| Dynamic by request | search, forms, chat, MCP | a function, with a limit |

A static page may not depend on a cookie, a session, a random value or the query. What differs per
visitor (theme, style, sign-in state) is applied in the browser.

**State of this repository:** true for public pages since December 2026. The build writes every
public page as a file (`prerender = 'auto'` on the public layout); style, theme, sidebar width,
the locale cookie and the pageview are applied or sent by the browser. The exceptions are declared
in `#lib/server/http/static-delivery.ts`:

- `DYNAMIC_PUBLIC_ROUTES`: pages that cannot be a file (a form, live data, a search), each with
  its reason.
- `REQUEST_STATE`: pages that are a file at their bare address and are rendered when the request
  carries the listed query parameter or cookie. Parameters under `browserQuery` are read by the
  page itself and the file answers them: a record's page (`/ontology/<id>`) holds all five Explorer
  readings and opens the one `view` names. A page that lays itself out for a phone reads the screen
  in the browser rather than the request's device headers, so a phone (and a smartphone crawler) gets
  the file: the Atlas (`/ontology`) opens its default as the Plate, the filed list, on a narrow
  screen. A request-state value with a small closed set of values can be a file of its own
  (`files`): the build writes one file per value from the page's own address
  (`scripts/build/request-state-files.ts`), and the routing table answers a request that carries
  that value and nothing else of the route's state with it; the value the page's own file already
  draws (`pageDefault`) is answered by that file. Each Atlas perspective
  (`/ontology?perspective=wheel`, and a perspective remembered in the `atlas-perspective` cookie) is
  such a file, and it also answers the selection (`id`), the filters and `rel`, which the page
  reads in the browser (#277); a search (`q`), a personal shell and a client navigation's data
  request are still rendered. What is still rendered spends the render budget
  (`#lib/server/http/render-budget.ts`, 60 renders per instance per minute, counted in the
  process); past it the request is redirected to the page's file.
- `VISITOR_COOKIE_PATTERN`: the owner's debug pairing and a custom palette are rendered, whatever
  the page. A signed-in visitor is not: they get the same file as anyone, and the application
  shell asks `GET /api/account/shell` (private, `no-store`) for the account once per document,
  only in a browser that remembers a sign-in (`#lib/state/account-shell.svelte.ts`, #203). A page
  served as a file never reads the account in its load (`static-delivery.gate.test.ts`).

A page declared dynamic has no file, so each request is a render, with three exceptions (#414, #532).
`FORM_PAGE_FILES` names the form pages whose load takes no argument and whose component reads no account: the build writes their blank
form as a file (`scripts/build/form-page-files.ts`), and only a post, a client navigation's data
request or a personal shell runs the function. `SIGNED_OUT_PAGE_FILES` names pages that differ only by
account: their file answers a request without a session-shaped cookie, the function every other. `SIGN_IN_FIRST_PAGES` names the pages that do nothing
for a visitor without an account but send them to sign-in: the routing table sends them there when
no cookie has the shape of a session, and the page's load still decides for every other request.
Each such page renders at most 60 times per minute per instance for all visitors without an account
together, and as often for each account (`DYNAMIC_RENDER_BUDGET`, hook `dynamicRenderBudget`); past that the request gets a 503 before its load reads anything.

`scripts/build/static-delivery-routes.ts` writes all but the first into the deployment's routing table
after the build, with the security headers and the Markdown negotiation a file would otherwise
lose. Those routes match page addresses only (no dot in the path, or a page's `__data.json`): a
route with a rest parameter would otherwise hand the files published beside its pages to its
function, which answered a signed-in visitor's `package-browser.html` as an unknown product class
(#59). The build refuses a table in which any file under `static/` is not answered by the file,
for an anonymous, signed-in, paired, palette, Markdown or request-state visitor
(`unreachableFiles`). `CROSS_ORIGIN_FILES` (same file) names the folders any origin may read, for
the portable experience package. `static-delivery.gate.test.ts` fails when a public page opts out
without a declared reason.
The discipline behind it: [Cost-Efficient Design](../../foundation/cost-efficient-design.md).

A page served as a file is invisible to the server: a reader without scripting is not counted as a
pageview, and the crawler record sees only what reaches a function.

### 3. A bounded address space

The number of distinct addresses a non-interactive client can make the server render must be
finite and small, whatever links it follows.

- A public route answers a crawler only on its **crawlable address**: the path plus the query
  parameters it lists in `#lib/server/http/crawlable-address.ts`. Anything else is answered with a
  redirect to that address before any rendering (`crawlableAddressOnly` in the hook chain).
  A browser keeps the whole address, so a shared link still opens the state it names.
- A public route that reads the query must list its parameters there; a gate test fails otherwise.
- A listed parameter has a small closed set of values, or no link varies it.
- `robots.txt` disallows reader-state parameters, and links that settle reader state carry
  `rel="nofollow"`. These bind polite crawlers; the redirect binds the rest.
- `bun run scripts/perf/crawl-cost.ts` measures it: a crawl of a local production build must end.

### 4. Bounded server work

- Every function has a `maxDuration` no longer than its work needs: 30 s by default
  (`vite.config.ts`), and a route that needs longer says so in its `config`.
- A request does a bounded amount of work for an anonymous caller: no unbounded loops over
  caller input, no fan-out to other services per request.

### 5. Services the app depends on

- When a service fails or runs out of quota, the app does less. It does not retry per request.
- A limiter whose Redis is gone counts in the process instead (`onError: 'local'`, the default).
  None of them stops counting.
- Work that exists only for dashboards (crawler records, counters) is batched per instance and
  capped per interval, so its cost does not grow with traffic. The bot-hit buffer writes at most
  one command per instance every 30 seconds (`BOT_HIT_WRITE_INTERVAL_MS`).
- Free quotas are budgets: a per-request call to a metered free tier is a defect.
- A demonstration that shows a service's live state reads it once per interval per instance, not
  once per view (the cache showcase: one read per 30 s).
- An anonymous path to model inference has a per-address limit, a limit for all anonymous callers
  together and a prompt length cap. A presigned upload signs its length.
- Every model call reserves its tokens before it runs and settles after (a chat turn per step).
  While Redis is unreachable, optional AI work is refused and required work runs on a small
  per-instance allowance (`OUTAGE_INSTANCE_TOKEN_CAP`), never on the full site cap per instance.
  Optional covers the whole chain (an anonymous showcase's query embedding too), and outage
  spend is added to the shared totals before shared admission resumes.
- An endpoint with one address (the blog sitemap) redirects any query to it before reading anything.
- A caller-chosen page number is clamped (`readPage`): `OFFSET` work is the database's.

### 6. Automated traffic

- Crawlers and AI agents are wanted. They read the crawlable addresses, the Markdown layer,
  `llms.txt` and the sitemap. They are not blocked as a class.
- What is refused is unbounded work, not a kind of client.
- The platform's free bot challenge for non-browser traffic that is not a verified crawler is the
  first line against header-copying scrapers. Rate limiting billed per request is not used.

### 7. Logging

- A line per request is never logged in production. A failure that can repeat per request is
  logged once per instance per minute, through `logRepeatedFailure` (`#lib/server/errors`).
- Nothing is printed at module load in production.
- Log volume is billed where observability is metered: a flood of errors is a second bill.

### 8. Build and deploy

- Builds run locally; production takes prebuilt output (`vr dp`). No Git-triggered builds.
- A push to `main` deploys nothing.

### 9. Release check

Before a release that adds a public route, a query parameter or a link that changes the address:

1. `bun run test` passes (`crawlable-address.gate.test.ts` is in it), and `validate:build` runs
   `cost:crawl` (#285), a bounded crawl of the build's routing table.
   It then runs `cost:daily` (#312): a synthetic day routed through the same table, priced at
   `scripts/cost/daily-rates.json`. Function-run ceilings, the function-bundle byte ceiling and
   declared targets fail it; a known target miss is printed with its reason. `--assumptions`
   lists what the model cannot know.
   Last it runs `cost:access` (#338): every address the sitemap publishes is a file or a
   declared dynamic route inside its declared service work, and the anonymous exceptions
   (sign-in, consent, discovery, refused credentials, keep-alive) stay inside their ceilings.
2. For a new state-in-address page, run the crawl probe against `vite preview` with the page as
   start and scope. It must report `exhausted: true` for a crawler user agent.
3. Serve the build (`node --experimental-strip-types scripts/perf/serve-build-output.ts`) and
   request the page: `x-answered-by` says `file` where the table above says static.

### 10. Stopping a project by hand

- Dashboard: Project → Settings → Pause Project. API: `POST /v1/projects/<id>/pause?teamId=<team>`.
  A paused project answers 503 from the CDN and runs no function.
- While it is paused, set the firewall's Attack Challenge Mode on before unpausing if the cause is
  not yet removed.
- Unpausing is a person's decision, made after the cause is fixed and the watchdog is running.
- To stop only new downloads of the provisioned-voice runtime and keep the site up: the firewall
  deny rule in [the provisioned voice design](../../blueprint/design/read-aloud-provisioned-voice.md#protecting-the-hosted-runtime).

### 11. Before unpausing

The prerequisites, each a person's step outside this repository:

1. A build of `main` that carries the hardening, deployed by `vr dp`.
2. A spend limit set on the team, at a small amount (it pauses late; it is not the only line).
3. The watchdog scheduled on a machine the owner controls, with its limit and its Vercel token. It
   is report-only by design (#297) and stops nothing; today it is not scheduled.
4. The firewall's bot challenge for non-browser traffic that is not a verified crawler, and Attack
   Challenge Mode ready to switch on.
5. Every connected AI key confirmed free-tier, or a spend cap set at the provider for each paid one,
   and `SITE_DAILY_TOKEN_CAP` set to the value the owner accepts
   ([inventory](../../foundation/cost-exposure-inventory.md#provider-quotas-and-the-site-ai-allowance)).
6. The Upstash database on its free plan with its budget at zero (it fails closed on quota, which
   the application survives).

The release itself, its checks before and after, the watch on spend and the conditions to pause
again: [production-acceptance.md](./production-acceptance.md).

### 12. Safeguards by layer

Read 18 December 2026 on production `fabeb02` (#299). Each status includes the ones before it:
**implemented** (on `main`), **tested** (checked on `main`), **deployed** (live), **enabled**
(switched on), **verified** (production evidence). **Proposed**: the owner's; **unknown**: unreadable.

| Layer | Safeguard | Held by | Status |
|---|---|---|---|
| Prevention | Public pages and Atlas reader state are files (#278) | `static-delivery.gate.test.ts`, `cost:crawl` | verified: 16 Dec billed 8 % of 15 Dec's invocations |
| Prevention | Crawlable address only; reader state `nofollow` | `crawlable-address.gate.test.ts` | deployed |
| Prevention | Conditions settled by GET forms (#296) | `cost:crawl` | deployed |
| Prevention | Bot Protection, on Log first | provider | proposed (D5) |
| Containment | Render budgets, limiters, token caps (§4, §5) | their tests | deployed |
| Containment | Reserve levels (#286) | `redis-reserve-operation.test.ts` | deployed, not enabled: no-go (#298) |
| Containment | Provider budget with pause | provider | unknown (D1); failed on 3 December |
| Containment | Spend watchdog, one project, report-only (#297) | `spend-watchdog.test.ts` | tested; not scheduled (D2–D4) |
| Observability | One log line per repeating failure; Redis failures by class | `repeated-failure.test.ts`, `client.test.ts` | verified |
| Observability | Hourly rate warnings with a heartbeat (#284) | replay | proposed (D3, D4) |
| Resilience | Redis client suspends on refusal, one probe per cool-down, 10 min doubling to 1 h (#282) | `client.test.ts` | verified 17 Dec 13:26 → 18 Dec 11:20 UTC |
| Resilience | Crawl regression check (#285) | `cost:crawl` in `validate:build` | tested |
| Recovery | Pause by hand (§10), rollback | used 5 December | verified |

**Since #282 a log line is not a request**: a suspended client logs once per probe. The
`requests not recorded` warnings count page requests only up to each probe. Billing is the measure.

**Residual exposure.** No hard cap on Pro; billing trails usage by hours to a day. Each new instance
makes one refused Redis probe. Since #377 the Better Auth database call (which failed on cold starts
on 17–18 December, cause unknown) is made by the first request that needs authentication, not by
every instance ([auth.md](../../blueprint/auth.md#loaded-on-first-use)). Upstash's December quota is spent. The unlinked localized
`/de|ru/docs/pattern-library/explorer` 308 still runs a function.

**Owner decisions (#284).** D1 project budget; D2 schedule the watchdog; D3 notification channel;
D4 thresholds, and whether a wave like 11–16 Dec warns or pauses; D5 Bot Protection on Log; D6 the
production-acceptance §5 stop rule, unused while usage is billed daily. Redis reserve: keep off (#298).

**Next checks.** After `vr dp` of `98a10e6` or later: 24 h of runtime logs show no condition
`/ontology/<id>` function lines; the first whole billing day after it, read after 08:00 UTC the next
day, against 16 December in shares. Re-read 17 December after 19 December 08:00 UTC.

**Incident response.** Pause (§10); group runtime logs by path within their 24 hours; contain;
prove it with `cost:crawl --seed`; rebaseline the watchdog; unpause; compare the first whole billing
day after the fix with the last comparable one, in shares.

## What this does not guarantee

Vercel Pro has no hard cap. Spend Management is checked periodically and has failed here once;
billing records trail usage by hours, sometimes a day, so every control that reads the bill acts
after part of a crawl is spent; the watchdog adds its own interval; a paused project stops costing, an unpaused one can
still be driven by traffic that looks like browsers. A plan with a hard limit (Vercel Hobby, or a
host that stops serving at a quota) is the only arrangement in which the bill cannot exceed the
subscription by construction.
