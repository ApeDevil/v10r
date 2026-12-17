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
- A spend limit that pauses belongs on every team, at a small amount, and is not trusted alone:
  `scripts/cost/spend-watchdog.ts`, run on a machine the owner controls, is the second line. Neither
  is armed and verified today, and the watchdog cannot be armed as written (§12, #284).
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

A page declared dynamic has no file, so each request is a render. For visitors who are not signed in
each such page renders at most 60 times per minute per instance (`DYNAMIC_RENDER_BUDGET`, hook
`dynamicRenderBudget`); past that the request gets a 503 before its load reads anything.

`scripts/build/static-delivery-routes.ts` writes the last two into the deployment's routing table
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
- The Redis client suspends itself on a provider failure (`cache/client.ts`, #282). A request
  times out after 2 s; a quota, configuration or refused answer suspends it, a refused write only
  the writes, so reads go on. After each cool-down one probe per instance runs, the cool-down
  doubling up to an hour. A command error is the caller's and suspends nothing.
- Optional work slows before a metered allowance runs out: a reserve level per allowance
  (`#lib/server/reserve/`, #286) spaces analytics writes and stops them at `essential`. It is off
  until the owner approves its thresholds.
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

1. `bun run test` passes (`crawlable-address.gate.test.ts` is in it), and `bun run validate:build`
   runs `bun run cost:crawl` (#285): a bounded crawl of the build's own routing table fails on a
   static address that runs a function, an undeclared function family, a redirect loop, a
   truncated crawl or a service call. `--seed <name>` shows it failing.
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
3. The watchdog scheduled and armed on a machine the owner controls, with its limit and its
   Vercel token, after one more report-only run against the current bill. Today it is report-only,
   unscheduled and unarmed: it stops nothing. Its period sum latches after an incident, so it is
   rebaselined or disarmed before every unpause (§12).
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

Every safeguard, the check that holds it and how far it has come (program #281). **Tested**: held
by a check on `main`, not yet in production. **Deployed**: live on the production domain.
**Inactive**: built, but off or unarmed. **Proposed**: the owner's decision, not in place.
**Unknown**: not readable from here.

| Layer | Safeguard | Held by | Status |
|---|---|---|---|
| Prevention | Public pages are files; reader state the file can answer is read in the browser, Atlas included (#278) | `static-delivery.gate.test.ts`, the routing-table test, `cost:crawl` | deployed |
| Prevention | A crawler gets only the crawlable address; reader state is `nofollow` and disallowed | `crawlable-address.gate.test.ts` | deployed |
| Prevention | Settled conditions as GET forms instead of links: no page publishes a `cond` address (#283) | — | proposed |
| Prevention | The platform's bot challenge, Bot Protection on Log first | provider setting | proposed (off) |
| Containment | Render budgets, limiters, token caps and the outage allowance (§4, §5) | their tests | deployed |
| Containment | Reserve levels for a metered allowance (#286) | `reserve-level.test.ts`, `list-buffer.test.ts` | inactive |
| Containment | A project budget with pause at the provider | provider configuration | unknown (failed to pause on 3 December) |
| Containment | The spend watchdog | `spend-watchdog.ts`, replayed offline in #284 | inactive: unscheduled; arming it as written pauses every team project |
| Observability | A repeating failure logs once per instance per minute; a Redis failure names its class and the provider's words | `repeated-failure.test.ts`, `client.test.ts` | deployed; class lines tested |
| Observability | Billing units per day from the FOCUS export | `scripts/cost/billing-units.ts` | tested, read by hand |
| Observability | Short-window rate warnings (invocations in the last hour, serving cost over 6 h) with a heartbeat | replay in #284 | proposed |
| Resilience | The Redis client suspends on refusal and recovers through one probe (#282) | `client.test.ts`, `redis-refusal.test.ts` | tested |
| Resilience | Crawl regression check before every release (#285) | `cost:crawl` in `validate:build` | tested |
| Recovery | Pausing by hand (§10) | used on 5 December | deployed |
| Recovery | Rollback | [production-acceptance §6](./production-acceptance.md#6-rollback) | deployed |

Thresholds named in #284 and #286 are illustrative. Activating any proposed or inactive line is a
decision for the owner; none is implied by its code being on `main`.

**Responding to an incident.** In this order:

1. Pause first (§10) when a stop condition of
   [production-acceptance §5](./production-acceptance.md#5-when-to-stop) holds.
2. Attribute within a day: runtime logs keep 24 hours, so group them by path before they go. A
   "requests not recorded" warn line carries a per-instance count; requests are the sum of those
   counts, not the number of lines.
3. Contain: make the address a file, stop publishing it, or bound it; Attack Challenge Mode while
   the fix is built.
4. Prove the fix offline: `bun run cost:crawl`, with a `--seed` that reproduces the case.
5. Rebaseline or disarm the watchdog, then unpause; raising a budget resumes nothing.
6. Read the first whole billing day after the fix at least a day after it closes, beside the last
   comparable day, with `billing-units.ts`. Keep amounts in the owner's private files; a public
   report gives shares.

## What this does not guarantee

Vercel Pro has no hard cap. Spend Management is checked periodically and has failed here once;
billing records trail usage by hours, sometimes a day, so every control that reads the bill acts
after part of a crawl is spent; the watchdog adds its own interval; a paused project stops costing, an unpaused one can
still be driven by traffic that looks like browsers. A plan with a hard limit (Vercel Hobby, or a
host that stops serving at a quota) is the only arrangement in which the bill cannot exceed the
subscription by construction.
