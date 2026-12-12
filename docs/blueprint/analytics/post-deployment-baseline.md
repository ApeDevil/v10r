# Post-Deployment Acceptance and Cost Baseline — 12 December 2026

Evidence report for issue #196 (RPA2-01, program #195). It checks what program #163 delivered once
deployed, and fixes the baseline that later RPA2 pieces compare against. It reads existing provider
metadata and sends about thirty ordinary requests to production by hand. It changes nothing at
runtime: no load, no paid call, no configuration.

Labels, as in the [census](./cost-attribution-census.md): **billed** (Vercel FOCUS export,
`list_billing_charges`), **logged** (Vercel runtime logs, one day of retention), **observed**
(a request sent to production by hand, or a provider's usage figure), **estimated** (derivation
shown), **unknown**. Unknown is never counted as zero.

## 1. What runs in production (observed)

| Fact | Value |
|---|---|
| Production deployment | `dpl_3DeHDJ2LDUcwvL28oxfzPV6CBDCD`, READY, built from `bc1a5fc` (#171), created 12 Dec 13:21 UTC by the owner |
| Previous deployment | `dpl_DQJD2dP1WrorPcRV5xCfurWBSAkZ`, `db42967`, 12 Dec 07:08 → 13:21 UTC |
| Served build | `/_app/version.json` answers `bc1a5fc1f962…` |
| `main` now | `a63f41e` (#190, Code Garden pruning). It is not deployed; it changes no route |
| Window after the deploy read here | 13:21 → 14:06 UTC, **45 minutes** |

Program #163 (#164–#171) is therefore in production for the first time. Everything in this report
about "after" covers 45 minutes, so it can confirm behaviour, not a rate.

## 2. Readiness: the documented after-release requests (observed)

The table of [production-acceptance.md §3](../../stack/ops/production-acceptance.md#3-after-the-release),
one request each unless stated, plus the program's own cases. "File" means a one-hop `x-vercel-id`
(`cle1::…`), "function" a two-hop one (`cle1::fra1::…`).

| Request | Result | As expected |
|---|---|---|
| `/` twice | file, `MISS` then `HIT` | yes |
| `/ontology/agentic-architecture` | file, `MISS` (first fetch at this edge) | yes |
| `/` with a junk session cookie | file, `HIT` | yes |
| `/en/ontology` | function, `308` → `/ontology` | yes |
| GPTBot `/ontology?perspective=wheel&q=x` | function, `302` → `?perspective=wheel`, `private, no-store` | yes |
| `/ontology?perspective=nonsense` | function, `308` → `/ontology` | yes |
| `robots.txt`, `llms.txt`, `sitemap.xml`, each twice | function responses served from the CDN cache, `HIT` both times | yes (a function runs on a `MISS` per edge and expiry) |
| **Phone (`sec-ch-ua-mobile: ?1`, Android UA) `/ontology`** | **file**, same ETag as desktop, 52.9 KB compressed | yes: C1 (#166) is live |
| Desktop `/ontology` | file, 52.9 KB compressed | yes |
| `/ontology?perspective=wheel` (browser) | function, `server-timing` 69 ms, 84.5 KB compressed | yes: reader parameters still render (open) |
| `/ced` | file, 54.3 KB compressed | yes |

**Scripted visits with JavaScript (observed, Playwright, one load each).** Desktop `/ced` and a
Pixel 7 profile on `/ontology` both hydrate with no page or console error, show their own `h1`, and
have no horizontal scroll. Each made exactly one function request, the landing ping. That is the
`/ced` hydration fix of #171 working in production, and the phone journey's Atlas render gone (the
census measured 3 function runs for phone `/ontology` then `/ced`; production now needs one per file
page).

Not done here: the Cron Jobs view and the sign-in round trip (§3's last two rows) need the owner's
dashboard and account.

## 3. The #171 acceptance checklist

| Item ([whole-system-verification.md §8](./whole-system-verification.md#8-not-done-and-decisions-that-are-not-the-programs)) | Status | Evidence |
|---|---|---|
| `vr dp` of the program | **verified** | §1 |
| Census one-day read per request path for `/ontology` | **partly**: 45 minutes, not a day | §4. A full day after the deploy ends 13 Dec 13:21 UTC |
| Real-phone check of the Atlas | **owner acceptance pending** | a phone-shaped request and a phone-profile browser get the file (§2); no real device was used |
| Scripted `/ced` visit | **verified** | §2 |
| By-hand Vercel comparison (#169) | **owner acceptance pending** | needs the dashboard; [measure-comparison.md](./measure-comparison.md) |
| `bun run refresh` | **owner acceptance pending** | needs the database; no evidence it ran |

## 4. Atlas renders before and after the deploy (logged)

The census's reading: a line in the runtime log is written by a function, so each line is at least
one render. **The line changed with the deploy.** `db42967` logged the pageview limiter's
"`rl:analytics:pageview` — counting locally", at most once per limiter per instance-minute, on every
browser-shaped render. Since #168 a render below consent no longer calls that limiter. `bc1a5fc`
logs "page-request counts are dropped", at most once per instance-minute, and only when a 30-second
write is due. Both are lower bounds of about one per active instance-minute, so they compare in
order of magnitude only.

Lines on `/ontology`, `/de/ontology` and `/ru/ontology`, per hour (UTC):

| Window | Deployment | Lines | Per hour |
|---|---|--:|--:|
| 07:08–08:08 | `db42967` | 172 | 172 |
| 08:08–09:08 | `db42967` | 820 | 820 |
| 09:08–10:08 | `db42967` | 10 | 10 |
| 10:08–11:08 | `db42967` | 23 | 23 |
| 11:08–12:08 | `db42967` | 32 | 32 |
| 12:08–13:21 | `db42967` | 33 | 27 |
| 13:21–14:06 | `bc1a5fc` | 16 | 21 |

**What this shows.** The burst that drove 11 December stopped at about 09:08 UTC, four hours
**before** the deploy, on the old code. From then until the deploy, and after it, the Atlas paths
log 10–33 lines an hour. The deploy is not visible in that series. So **no fall in Atlas renders can
be attributed to C1 from these logs**: the traffic that C1 removes was not present when it shipped.

**What still renders.** In production a phone-shaped request for `/ontology` is a file (§2), yet
`bc1a5fc` logged 16 lines on the three Atlas paths, from `bom1`, `sin1`, `cdg1`, `gru1`, `cpt1`,
`iad1` and `fra1` (where the request arrived). The routes left to a function on those paths are a
reader parameter (`?perspective=`), a session-shaped cookie, and a redirect of a bad parameter.
`requestPath` carries no query, so which of them is unknown. The census's open item, Atlas
reader-parameter renders for crawlers, is the likely share. It is now the remaining Atlas cost.

**Other paths, same windows.** `robots.txt` 18 lines on `db42967` and 2 on `bc1a5fc`; `sitemap.xml`
5 and 0. The admin views account for 35 of the 64 lines after the deploy: the owner's own checking.

## 5. Billing (billed)

**No billing day has closed since the deploy.** Vercel's day runs 08:00 → 08:00 UTC. The 12 December
day (closes 13 Dec 08:00) mixes `db42967`, including the 08:08–09:08 burst, with 18.7 hours of
`bc1a5fc`. **The first day that is `bc1a5fc` alone is 13 Dec 08:00 → 14 Dec 08:00**, if nothing else
is deployed. That is the first comparable post-deploy window. This report does not wait for it.

**Revision of the census's last day (reporting delay).** Read again one day later, the 11 December
day (11 Dec 08:00 → 12 Dec 08:00) has grown:

| v10r, 11 Dec day | Census (read 12 Dec) | Now | Change |
|---|--:|--:|--:|
| Invocations | 85,504 | 97,010 | +13 % |
| Active CPU h | 1.861 | 1.990 | +7 % |
| Fast Origin Transfer GB | 5.828 | 5.828 | 0 |
| Runtime $ (CPU, origin transfer, memory, invocations) | — | 0.869 | |
| v10r $ (with build, function storage, Web Analytics) | 0.89 | 0.926 | +4 % |
| Team usage $ (no subscription) | 0.95 | 0.982 | +3 % |

The five days before it (6–10 Dec) are unchanged: team usage $1.206 against the census's $1.21. So a
day's figures can still grow for at least a day after it closes. **Read a day no earlier than 24 hours
after it closes**, and say when it was read.

**The baseline, per billed day (v10r, runtime services).** Revised 6–11 December, the program's
pre-deploy evidence:

| | Quiet floor (9 Dec, no deploy) | Crawl day (11 Dec, revised) |
|---|--:|--:|
| Invocations | 2,734 | 97,010 |
| Active CPU h | 0.168 | 1.990 |
| Fast Origin Transfer GB | 0.083 | 5.828 |
| ms CPU per invocation | 222 | 74 |
| KB origin transfer per invocation | 30 | 60 |

Per-invocation figures, estimated: 1.990 h × 3,600 s ÷ 97,010 = 74 ms; 5,828,300 KB ÷ 97,010 = 60 KB.

**Credit.** The billing cycle runs 25 Nov → 25 Dec. The 2–5 December incident spent the $20 Pro
credit, so every unit since is billed on demand (census §1). A day after 25 December is covered by a
fresh credit and shows $0 at this workload; compare **units** (invocations, CPU hours, GB), not
dollars, across that boundary.

## 6. Redis and Neon (observed)

**Upstash (`v10r`, free, `eu-central-1`).** This month: 617,197 counted commands (609,038 writes,
8,159 reads) against the 500,000 limit; storage 96.0 MB against a 250 MB disk threshold; billed $0.
Since 8 December the daily count is 14–92: commands refused at the limit appear not to be counted.
The logs confirm the refusals ("max requests limit exceeded. Limit: 500000"), so every limiter runs
per instance and every analytics buffer write is dropped until the quota resets. Figures are
**commands**, the billable unit; HTTP calls are not reported. One admin view logged a bot-hit backlog
of 471,611 list entries at 13:25 and tried to trim it to the cap; whether the trim was accepted over
quota is unknown.

**Consequence for analytics.** In production the page-request counters of #168, the bot lane and
the measure comparison of #169 currently record nothing new. Their counts for December are coverage
gaps, not zeros ([measure-comparison.md](./measure-comparison.md)).

**Neon (`v10r`, Free, `aws-eu-central-1`).** Project active time this month: 623,546 s, 173.2 h over
12.6 days, about 13.8 h a day. Compute-unit seconds are not readable on the Free plan (the
consumption endpoint answers 403), so CU-hours lie between 43 (all at the 0.25 CU minimum) and 346
(all at the 2 CU maximum): **unknown** within that range. Active time is a project total; it cannot
be split before and after the deploy. #84 projected December above the Free plan's 100 CU-hours.
Whether #168 lowered wakeups needs the active time a day apart, read again after 13 December.

## 7. Normalization and what cannot be concluded

| Factor | Effect here |
|---|---|
| Window length | before: 6.2 h on `db42967` today, 23 h in the census; after: 45 min. Rates only, and only to an order of magnitude |
| Traffic mix | the 11 December crawl ended before the deploy. Any later day with less Atlas traffic looks cheaper whatever the code does |
| Deployment revision | the 12 Dec billing day holds two revisions; only 13 Dec onward is `bc1a5fc` alone |
| Log semantics | the counted line changed with #168 (§4); a fall in lines is partly a change in what is logged |
| Regions | requests arrive at many edges; every function runs in `fra1` (unchanged) |
| Credit | billed dollars since 2 Dec are on demand; after 25 Dec the credit returns. Compare units |
| Reporting delay | a closed day grew 3–13 % on the next day's read (§5) |
| Retention | runtime logs keep one day: today's before-window cannot be re-read after 13 Dec 07:08 UTC. Billing has a year, Upstash daily counts five days, Neon a monthly total only |
| Upstash quota | over its limit since 3 Dec: application counts are dropped, so no first-party count can corroborate the bill this month |

**Causal claim.** None. The program's routing change is verified to behave as designed in production
(§2). Its cost effect is not yet observable: the traffic it targets had stopped, and no comparable
billed day exists.

## 8. How to read the comparison when it exists

1. After 15 Dec 08:00 UTC (24 hours after the 13 Dec day closes), read `list_billing_charges` for
   13 Dec 08:00 → 14 Dec 08:00 and take v10r's invocations, Active CPU hours and Fast Origin
   Transfer from the sample (it held 96–98 % of a day's dollars).
2. Compare units with 9 December (quiet floor) and 11 December (crawl day), §5. Check first that no
   deploy fell in that day (`list_deployments`, target production).
3. Read the same day's logs grouped by `requestPath` (`since` 23 h) for the Atlas paths and
   `robots.txt`; the lines are lower bounds as in §4.
4. Name the day's traffic: a day without an Atlas burst is the floor, not a saving.

This is one read, not monitoring. Program pieces #207 and #208 own the provider assessment and the
unit economics built on it.

## 9. Seen while reading, outside this piece

- **OAuth provider seed fails at cold start (logged).** On every new instance of the last three
  deployments, Better Auth's oauth-provider logs "could not seed `resources` at startup" over a failed
  `auth.oauth_resource` query (53 lines in 23 hours). The cause is cut off in the log. It retries on
  first use; whether that succeeds is unknown. Not investigated: it is outside this program.
- **Admin AI views read usage from Redis** and log "Failed to read usage" while the quota is spent.

## 10. Reproduce

- Deployments: `list_deployments`, `app: v10r`, `target: production`.
- Logs: `get_runtime_logs`, `group_by: requestPath`, with `deploymentId` for each side and
  `query: "rl:analytics:pageview"` for `db42967`'s hourly windows.
- Billing: `list_billing_charges` per 08:00 UTC day; split the sample by `Tags.ProjectName`.
- Upstash: `redis_get_stats` on the `v10r` database. Neon: `list_projects` (`active_time`).
- Requests: `curl -sI` as in production-acceptance §3, plus a phone user agent with
  `sec-ch-ua-mobile: ?1`. Hydration: one Playwright load of `/ced` and of `/ontology` with a Pixel 7
  profile, counting two-hop `x-vercel-id` responses as function runs.

## Related

- [cost-attribution-census.md](./cost-attribution-census.md) — the baseline before the program (#164)
- [whole-system-verification.md](./whole-system-verification.md) — the program checked on `main` (#171)
- [production-acceptance.md](../../stack/ops/production-acceptance.md) — the after-release requests
- Issues: #195 (program), #196 (this piece), #163 (the program verified here)
