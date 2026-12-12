# Cost Attribution and Resource Census — 6–11 December 2026

Evidence report for issue #164 (RPA-01, program #163). It explains what the residual Vercel usage after the cost incident consisted of, how much of it analytics can account for, which operations still cost an origin run, and which candidates later pieces should take. Read-only: no runtime, routing or configuration change came with it.

Every number below carries its source and one of four labels:

- **billed**: read from Vercel's FOCUS billing export (read-only `list_billing_charges`).
- **logged**: read from Vercel runtime logs or error clusters (read-only, one day of retention).
- **measured**: a local production build at `ba43196`, served by `scripts/perf/serve-build-output.ts` with `VERCEL=1 VERCEL_ENV=production` and the placeholder environment (no database, no Redis).
- **estimated**: derived from the above, with the derivation shown.

Unknown stays unknown and is never counted as zero.

## 1. What the bill says

Vercel bills a Pro team per day from 08:00 UTC to 08:00 UTC. The billing export splits charges by project (`Tags.ProjectName`) and service, but the tool returns at most 100 records per day out of 213–272. That sample held 96–98 % of each day's billed dollars. Deployment Storage was never in it, so that service stays at team level.

**v10r, per billing day (billed):**

| Day (08Z) | Team usage $ (no subscription) | v10r $ | Invocations | Active CPU h | Fast Origin Transfer GB | ms CPU per invocation | KB transfer per invocation |
|---|--:|--:|--:|--:|--:|--:|--:|
| 11-30 | 0.00 | 0.00 | 1,714 | 0.155 | 0.023 | 326 | 14 |
| 12-01 | 0.00 | 0.00 | 310 | 0.054 | 0.005 | 626 | 15 |
| 12-02 – 12-05 (incident) | 84.88 | 80.01 | 14,561,478 | 193.2 | 356.9 | 48 | 25 |
| **12-06** | 0.18 | 0.08 | 8,264 | 0.162 | 0.174 | 71 | 21 |
| **12-07** | 0.28 | 0.17 | 30,362 | 0.290 | 0.429 | 34 | 14 |
| **12-08** | 0.37 | 0.20 | 27,721 | 0.330 | 0.924 | 43 | 33 |
| **12-09** | 0.11 | 0.06 | 2,734 | 0.168 | 0.083 | 222 | 30 |
| **12-10** | 0.27 | 0.17 | 15,119 | 0.411 | 0.683 | 98 | 45 |
| **12-11** | 0.95 | 0.89 | 85,504 | 1.861 | 5.828 | 78 | 68 |
| **6–11 Dec** | **2.15** | **1.57** | **169,704** | **3.22** | **8.12** | 68 | 48 |

The subscription line (`Pro`, $0.667 a day, $4.00 over the six days) is excluded throughout.

**Where the six days' $2.15 went (billed):**

| Service | v10r $ | Other projects $ | Unattributed $ |
|---|--:|--:|--:|
| Fluid Active CPU | 0.593 | 0.068 | |
| Fast Origin Transfer | 0.505 | 0.004 | |
| Build CPU Minutes | 0.154 | 0.252 (densho 0.196) | |
| Fluid Provisioned Memory | 0.129 | 0.023 | |
| Function Invocations | 0.102 | 0.001 | |
| Function Storage | 0.083 | 0.047 | |
| Deployment Storage | | | 0.173 |
| Web Analytics Events | 0.006 | 0.007 | |

v10r's runtime services (CPU, origin transfer, memory, invocations) come to **$1.33**: 85 % of v10r and 62 % of team usage. Build, storage and Web Analytics make up the rest.

**Why these days are billed at all (billed, with [Vercel's plan terms](https://vercel.com/docs/plans/pro-plan)).** Pro has no included allowance for Active CPU, Provisioned Memory, Invocations or Fast Origin Transfer. A $20 monthly credit covers them "from the first unit you use", and once it is used, Vercel "bills additional usage on-demand" until the cycle resets. This cycle runs from 25 November to 25 December. 30 November and 1 December show usage at $0 because the credit still covered it. The incident spent the credit on 2 December, so every unit since has been billed. At this workload, $2.15 over six days is well inside a normal month's $20 credit. **The residual is a real cost only because the incident spent the credit.** It is still worth reducing, because it says which operations would scale with traffic.

**The Dec 11 screenshot.** The issue cites $0.78 for Dec 11 ($0.31 origin transfer, $0.31 CPU). The export shows $0.95 of team usage for 11 Dec 08:00 → 12 Dec 08:00Z, including $0.34 CPU and $0.37 origin transfer for v10r. The two windows differ: the dashboard's day boundary is not 08:00 UTC, and its total may include or exclude storage. They agree in proportion: CPU and origin transfer are the two halves of the runtime cost. No incremental invoice is inferred from either figure.

**Comparable workload.** No earlier day matches this workload. Before the incident (30 Nov, 1 Dec), 310–1,714 invocations a day were all server renders, because public pages were not yet files. After restoration (7 Dec, `d43eda7`), public pages are files, and the remaining invocations are what this report is about. Dec 9 (2,734 invocations, no deploy) is the quiet floor. Dec 11 (85,504) is 31 times that floor.

## 2. What drove Dec 11

Per-route attribution does not exist for these days. The observability queries need Observability Plus (paid, disabled, not to be re-enabled). Runtime logs keep one day. Most invocations write no log line. What can be read narrows the cause considerably:

1. **The logged routes are the Ontology Atlas, in every locale (logged, 11 Dec 08:41 → 12 Dec 07:41Z).** Log lines by request path: `/ontology` 1,875, `/ru/ontology` 530, `/de/ontology` 507, then `/api/mcp/admin` 80, `/api/mcp/public` 80, `robots.txt` 65, and every other path at 14 or fewer. Filtered by message, 2,846 of the Atlas lines are the pageview limiter's "Redis unavailable for `rl:analytics:pageview` — counting locally", and only 20 are the bot lane's "bot hits are dropped". The pageview limiter writes at most one line per instance per minute. It runs only for a request the collector took for a browser navigation with no crawler user agent. So the lines prove a lower bound: **at least 2,846 browser-shaped requests rendered `/ontology` in some locale in 23 hours**, in at least 2,846 distinct instance-minutes, which means near-continuous activity. The true count is not observable.
   **Those requests did not run JavaScript (logged, estimated).** The confirm-ping limiter, which a rendered page's script hits once per load, logged 49 lines in seven days, against 3,839 for the pageview limiter. Both are throttled alike. So at most a few percent of browser-shaped renders were followed by a confirm ping. The Atlas traffic is clients that present as browsers but do not execute scripts: undeclared crawlers, scrapers or monitors, recorded as **unconfirmed** pageviews. Real phone visitors are a small share, at most what the confirm ping shows.
2. **On desktop, `/ontology` is a file. A phone, or a request with a reader parameter, gets a render (measured).** `REQUEST_STATE` gives the Atlas `compactScreen: true`. The routing table therefore sends every request with `sec-ch-ua-mobile: ?1` or a `Mobi|Android` user agent to the function. Google's primary crawler, Googlebot smartphone, sends such a user agent. The `perspective` parameter, which crawlers may follow by design (`CRAWLABLE_QUERY`), also renders.
3. **Those renders are heavy (measured, 10 requests each).**

| Request | Answered by | CPU per run | Body | Gzip estimate |
|---|---|--:|--:|--:|
| Googlebot smartphone `/ontology` | function | 45 ms | 384 KB | 48 KB |
| Googlebot smartphone `/de/ontology` | function | 26 ms | 385 KB | 48 KB |
| Googlebot desktop `/ontology` | file | — | 401 KB | 49 KB |
| Browser `/ontology?perspective=wheel` | function | 39 ms | 472 KB | 77 KB |
| Googlebot smartphone `/ced` | file | — | 205 KB | 43 KB |
| `sitemap.xml` | function | 5 ms | 249 KB | 6 KB |
| `robots.txt` | function | 1 ms | 1 KB | 0.4 KB |
| Session-shaped cookie, `/ced` | function | 48 ms | 205 KB | 43 KB |
| Dynamic showcase (contact form) | function | 4 ms | 45 KB | 9 KB |

4. **Dec 11's per-invocation averages match an Atlas render (estimated).** 5.83 GB ÷ 85,504 = 68 KB of origin transfer per invocation, between the Atlas's 48 and 77 KB compressed. Origin transfer counts both the request and the response ([Vercel: Manage CDN usage](https://vercel.com/docs/manage-cdn-usage)). 1.861 h ÷ 85,504 = 78 ms of CPU per invocation, against 26–45 ms locally on a warm process. Production adds cold starts and a slower virtual CPU.
5. **A crawl window on Dec 11 (logged).** The "bot ranges for anthropic unavailable" cluster appears only on 11 Dec 05:50–15:35Z (19 events, four instances). It is written when a request claiming a ClaudeBot user agent reaches a function and the verification ranges cannot be read. Two deploys fell on that day (11:56Z `cfaa610`, 13:45Z `6ffff80`). Whether new deploys draw crawler revisits is not shown by anything here.

**Attribution, with confidence.** Medium confidence: most of Dec 11's CPU and origin transfer came from renders of `/ontology` in three locales for automated clients that present as browsers. The renders were triggered by the phone condition or a reader parameter: `requestPath` carries no query, so the split between the two is unknown. Also unknown: who the clients were. Their user agents are not retained, and they carry no crawler token. The human share is bounded by the confirm pings at a few percent. The other days follow the same pattern at lower volume (Dec 10: 45 KB per invocation). That is consistent, but not shown by logs, which no longer reach back that far.

## 3. How much is analytics

The analytics subsystem cannot account for the residual. It is a measurable but small share.

**Human lanes (measured locally, estimated from counts).** A page served as a file costs one function run, the landing ping: 4.5–10.6 ms CPU and a body under 1 KB (inventory finding 35, accepted). A rendered page costs its render plus one confirm ping. For scale, the issue's own counts are 396 confirmed pageviews in 30 days (first-party) and 213 pageviews in 7 days (Vercel, consented visitors only). Even at ten times that, about 300 pings a day × 10 ms is 3 CPU-seconds a day, about $0.0002 a day of Active CPU plus $0.0002 of invocations. **That is under 0.1 % of the residual.**

**Unconfirmed anonymous lane (logged, by construction).** Every browser-shaped render, including the Atlas traffic above, writes an `analytics.events` row and updates its session (`recordAnonymousPageview`, deferred after the response). That is a Neon write per render. It does not show on the Vercel bill. It keeps the free Neon compute awake (duty cycle, the binding Neon limit found in #84). The ~100k unconfirmed pageviews in the 30-day screenshot are this lane.

**Bot lane (logged).** The bot lane does its work inside requests that were already function runs: classification, range verification, and one `RPUSH` per instance per 30 s. It adds no invocations of its own beyond the daily `bot-ranges-refresh` cron. Its cost is a share of the render it rides on, and it is not separable.

**Per-visit function runs (measured, three runs each, identical counts):**

| Journey (desktop 1440×900 unless stated) | Function runs | Files answered | Notes |
|---|--:|--:|---|
| Land on `/` only | 1 | 136 | the landing ping |
| `/` + nav hover + four client navigations | 3 | 248 | 2 landing pings, 1 `/blog/__data.json` from hovering a dynamic link |
| Same, `analytics` consent | 11 | 251 | +2 `/_vercel/insights/script.js` (served by Vercel in production, a local artifact); the other +6 are telemetry and journey beacons (`collect`, `journey`) |
| Phone: `/ontology`, then `/ced` | 3 | 150 | Atlas render 393 KB, confirm ping, landing ping |
| Dynamic pages: contact showcase, `/blog` | 4 | 168 | two renders, two confirm pings |

A consented visitor costs about six more function runs per five page views than one who did not consent. That is the price of the deep lane (Web Vitals, engaged time, scroll depth), and it is small next to a single Atlas render.

## 4. Resource census

Operations that cost an origin run, by purpose and who can trigger them. "Bound" names what limits the operation today. Delivery facts come from the build (`static-delivery-routes`: 2,162 page files, 448 Markdown documents and 3 extensionless JSON files answered by files; 685 routes in the table).

| Operation | Trigger / who | Cost drivers | Bound today | Delivery, prefetch, cache | Candidate privilege |
|---|---|---|---|---|---|
| Public page as file | anyone | CDN only | Flat-rate CDN (1 M requests and 1 TB included) | file; hover-preloads `__data.json` files | none needed |
| Atlas `/ontology` on a phone or with a reader parameter | anyone, including crawlers | render CPU, 48–77 KB compressed origin transfer | render budget (60/instance/min), crawlable-address hook | function per request, no CDN cache | **none: should be a file** (C1) |
| `/ontology/[id]?cond=`, Explorer parameters | anyone | render | render budget | function | none |
| 55 `DYNAMIC_PUBLIC_ROUTES` (forms, live showcases, blog, chat pages, product-browser rounds) | anyone | render, some DB or Redis | per-route limiters, render budget | function; **hover over a link preloads its `__data.json` = a function run** | allowance or tap-only preload (C4) |
| Any public page with a session-shaped cookie | signed-in readers | 48 ms, 205 KB per page | none beyond the shape check | function for every page and `__data.json` | entitlement: personal shell only where needed (C5) |
| `sitemap.xml`, `robots.txt`, `llms.txt` | crawlers | 249 KB for the sitemap; tiny for the rest | none | function per fetch | none: build-time files (C2) |
| Landing ping (file pages) | human browsers | 5–10 ms, under 1 KB; a Neon write | 30/min/IP limiter (local while Redis is out) | beacon | none: accepted floor (finding 35) |
| Confirm ping (rendered pages) | human browsers | same | limiter | beacon | none |
| Journey and telemetry beacons | consented browsers | same; about +1.2 runs per page view | limiters | beacon on hide | deep lane, consent-gated (C7) |
| Vercel Web Analytics | consented browsers | $0.006 for v10r over six days | consent | Vercel-hosted | duplicate lane (C7) |
| `/api/analytics/stream` (public live showcase) | anyone | holds a function up to 55 s (provisioned memory), synthetic data | 100 concurrent streams, limiter | SSE that reconnects every 3 s on error | bounded public demo (C6) |
| Admin LiveFeed `/api/admin/analytics/recent` | admin | a Neon query every 5 s while the tab is open, with no pause when hidden | admin auth, limiter | polling | pause when hidden (C6) |
| MCP endpoints (`public`, `admin`, `experiences`, `velociraptor`, `v10r-lab`, `3d`) | agents | per call; MCP telemetry writes | limiters, OAuth or bearer where private, the experiences kill switch | function | existing privilege kept |
| AI chat (`/api/ai/chatbot`, `deskbot`) | anyone, or by grant | model calls on free-tier keys, Neon | `guardAiRequest` allowance, surface admission, grants | function | #165 to review |
| Cron `/api/cron/due` (03:00), `bot-ranges-refresh` (04:45) | platform | 2 runs a day plus the jobs' DB work | schedule | function | none |
| Deploys via `vr dp` | owner | 4 build CPU minutes ($0.014) per deploy; function storage 4.2 GB ($0.014 a day); deployment storage (team-wide $0.029 a day) | owner's choice | n/a | deployment retention (C8) |

**Shared dependency, degraded now (logged, Upstash read-only stats).** The free Upstash database has used 617,142 of its 500,000 requests this month, spent by the burst when it was recreated on 3 December. Since then, every limiter counts per instance ("counting locally": 3,839 events on the pageview limiter, 335 and 333 on the MCP limiters in seven days). The cache misses, and the bot lane drops every hit (7,755 drop events). Allowances that assume a shared counter are therefore per-instance until the quota resets.

## 5. The bot collection gap

The bot dashboard's "last seen 1 December" is explained by two independent causes, and the second persists after the first ends:

1. **The quota (logged, high confidence).** Since 3 December, the bot lane's only write path (`bot-hit-buffer.ts` → Upstash list) fails, and the daily flush has nothing to drain. The bot record stays stale until the monthly quota resets.
2. **Static delivery (by construction, high confidence).** Since static-first delivery went live on 7 December, the collector hook runs only on function-answered requests. A crawler that fetches a page served as a file runs no code at all. Crawlers do not execute the landing ping, and its endpoint refuses bot user agents anyway. So after the quota resets, the bot lane will see only crawlers that hit rendered routes: phones and parameters on the Atlas, dynamic showcases, sitemap and robots. Crawl volume on files will be invisible. The 28,765 classified bot hits in the 30-day screenshot predate both causes, or come from function routes.

There is no Vercel-side substitute within existing access. CDN request logs per user agent require paid observability. Any fix must therefore name its coverage ("rendered routes only") rather than collect more.

## 6. Duplicate-telemetry hypotheses

| # | Hypothesis | Status |
|---|---|---|
| D1 | A consented page view is counted by both the first-party lane and Vercel Web Analytics | **true by design**: `vercel.ts` calls it the cross-check lane. The cost is trivial ($0.006 over six days). Its value depends on #169 actually reconciling the two lanes |
| D2 | A rendered page is counted twice, by the hook and by the landing ping | **rejected (measured)**: the landing ping loads only when `data.staticDelivery` is set; the phone journey's ping belonged to the following `/ced` file page |
| D3 | Confirmation is sent several times per session (confirm ping, journey batch, telemetry batch) | **true by design** ("confirm redundantly", `activation.md`). It costs up to two extra runs per consented visit and is idempotent at the database |
| D4 | The SPA beacon re-counts the entry page | **already fixed** (`enter` skipped client- and server-side) |
| D5 | Unconfirmed pageviews (about 100k in 30 days) are mostly automated clients counted as browsers | **likely (logged)**: the window includes the 2–5 Dec crawl of rendered pages. The Atlas traffic in §2 still adds to it at ≥ 2,846 renders a day, with almost no confirm pings. They are kept apart from the headline by design, but each one is a Neon write |

## 7. Ranked candidates and proposed scopes

Ranked by measured or estimated impact, then complexity and risk. Impact is against the Dec 6–11 runtime residual ($1.33 for v10r).

| Rank | Candidate | Impact | Complexity / risk | Depends on | Proposed piece and exact scope |
|---|---|---|---|---|---|
| C1 | **Serve the Atlas to phones as a file.** Drop `compactScreen` from `/ontology`'s `REQUEST_STATE`. Lay out the compact form in CSS or the browser, as the shell already does for the sidebar, or prerender a compact variant that the routing table answers as a second file | **high**: the dominant Dec 11 route (≥ 2,846 browser-shaped renders in 23 h, almost none confirmed; 48–77 KB and 26–45 ms each). Likely most of the residual's CPU and transfer (medium confidence) | medium: visual equivalence on phones, the budgets on the Atlas page | none | **#166**: Area `src/routes/[[locale=locale]]/(public)/ontology/` and `src/lib/server/http/static-delivery.ts` (only the `/ontology` entry). Accept with a crawl-cost run using the Googlebot-smartphone user agent showing 0 function runs for the bare address, phone screenshots equivalent, and the gate green |
| C2 | `sitemap.xml`, `robots.txt`, `llms.txt` as build-time files | low–medium: one function per crawler fetch, 249 KB uncompressed sitemap | low; the environment-dependent robots content must stay correct for production | none | **#166**: the three `+server.ts` routes with `prerender = true` and their tests; robots must still disallow on non-production builds |
| C3 | Name the bot lane's coverage: "rendered routes only" plus the quota outage, shown on the admin view and in the docs, instead of a silently stale "last seen" | no cost; restores meaning | low | quota reset for data, not for the label | **#169** (admin meaning). **#168** keeps aggregate-first collection and must not add per-request work on file pages to close the gap |
| C4 | No hover preload of `__data.json` for links into `DYNAMIC_PUBLIC_ROUTES`: tap-only, or `preload-code` only | low: one function run per hover over such a link | low: `#lib/nav/preload.ts` already has the intents | none | **#166**: preload policy for dynamic targets only, measured with the journey probe (`/blog` hover → 0 function runs) |
| C5 | Signed-in readers: render the personal shell only where personal content is needed; elsewhere the file plus client-side session chrome | low today (few accounts); grows with every account | medium: auth and shell, and the protected-path review if hooks change | #165's entitlement model | **#165** decides what a signed-in reader is entitled to; **#166** implements file delivery for entitled readers without private data in any cached file |
| C6 | Public live SSE demo: one bounded stream per visitor with no automatic reconnect loop. Admin LiveFeed: pause polling while the tab is hidden | low | low | none | **#166** for the showcase stream; the LiveFeed pause fits the **#169** admin piece |
| C7 | Decide D1 and D3: keep Vercel Web Analytics only if #169 uses it for reconciliation; fold redundant confirmations into one per session | very low cost; meaning and data minimization | low | #167's legal and semantic review | **#167** (semantics), then **#168** (collection) |
| C8 | Deployment retention: older deployments hold 4.2 GB of function storage and team-wide deployment storage (about $0.04 a day together) | low | owner decision in the dashboard; no code | none | owner action, outside the program's runtime pieces. Listed for #171's verification |
| C10 | Unconfirmed lane: count browser-shaped renders that never confirm as an aggregate (route × day counter, flushed in batches) instead of a row and a session per render; write rows only for confirmed sessions | medium on Neon (one write per unconfirmed render, ≥ 2,846 a day on the Atlas alone; Neon's duty cycle is its first limit), none on Vercel | medium: counting semantics, rollups and dashboards change | #167 (semantics) | **#168**: Area `src/lib/server/analytics/` collector and `anonymous-pageview.ts`, rollup jobs; equivalence for confirmed numbers, explicit unknown coverage for the rest. C1 shrinks this traffic first |
| C9 | Allowances must hold when Redis is down: today every limiter is per-instance until the Upstash quota resets | correctness of any entitlement | — | — | constraint for **#165**: any entitlement or allowance is designed and tested for the per-instance fallback, and states its effective bound with N instances |

**Not candidates.** The landing ping (finding 35, the accepted floor of a file page) and the human analytics lanes (under 0.1 % of the residual) are not candidates. Neither is the cron (two runs a day), nor build minutes as such ($0.014 per deploy; deploy frequency is the owner's).

## 8. Gaps and how to close them without spending

| Unknown | Why | Cheapest honest way to learn it |
|---|---|---|
| Per-route invocations for 6–11 Dec | Observability Plus disabled (paid); logs keep one day | none retroactively. Going forward, the same one-day `group_by requestPath` read on a few days after C1 ships, compared with the billed invocations per day |
| Phone users vs mobile crawlers on the Atlas | no user agent in retained logs | none needed: C1 removes the function run for both |
| Human vs crawler share of the residual | same | bounded from above for humans in §3; not needed for C1–C4 |
| How the dashboard's $0.78 day was cut | dashboard, not API | owner's view; the export is the reference |
| Deployment Storage per project | not in the 100-record sample | the dashboard's usage tab, or a smaller date window per call |

## 9. Reproduce

- Billing: `list_billing_charges` for each 08:00Z day, team `ape's projects`. Sum the `sample` records by `Tags.ProjectName` and `ServiceName`, and keep `byService` as the team total.
- Logs: `get_runtime_logs` with `group_by: requestPath` and `since: "23h"` (24 h is refused on Pro), and `get_runtime_errors` with `since: "7d"`.
- Local: `bun run build`, then serve with `node --experimental-strip-types scripts/perf/serve-build-output.ts --port 4180` with `VERCEL=1 VERCEL_ENV=production` and `.env.placeholder` sourced. Fetch with the user agents in §2 and read `/__build-output/stats` before and after. The visitor journeys are a Playwright script driving the same server (in the issue's evidence); the crawler case is `scripts/perf/crawl-cost.ts`.
- Local numbers have no database or Redis. Pages that read the database rendered their error or empty state, so their CPU and bytes are lower bounds. The Atlas, `/ced` and the sitemap read no database.

## Related

- [cost-safety.md](../../stack/ops/cost-safety.md) — the incident this residual follows
- [cost-exposure-inventory.md](../../foundation/cost-exposure-inventory.md) — findings 30–35; C1–C4 are new findings for its next revision, which is not edited here
- [activation.md](./activation.md) — the lanes and pings counted in §3
- Issues: #163 (program), #93, #120, #121 (DME/DCE evidence this builds on), #75 (finding 35's measurement)
