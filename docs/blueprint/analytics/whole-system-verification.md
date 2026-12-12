# Resource-Proportionate Architecture — Whole-System Verification

Evidence report for issue #171 (RPA-08), the last piece of program #163. It checks the program's
merged pieces (#164–#170) together on current `main`, against the census's baseline
([cost-attribution-census.md](./cost-attribution-census.md), measured at `ba43196`) and the #121
evidence in [cost-efficient-design.md](../../foundation/cost-efficient-design.md#before-and-after).
It found one regression, fixed with this report, and changes nothing else at runtime.

Labels as in the census: **measured** (local production build, `scripts/perf/serve-build-output.ts`
with `VERCEL=1 VERCEL_ENV=production` and `.env.placeholder`, no database, no Redis), **logged**
(Vercel runtime logs, read-only), **estimated** (derived, derivation shown), **unknown**.

## 1. What is deployed

Production runs `db42967` (deployed 12 December, about 07:08 UTC). Every program commit, from
`e98c300` (#164) to `f60b101` (#170), comes after it. **Nothing the program changed at runtime is
in production**, so no production figure below can show a program effect. The one schema change
(#168, `analytics.page_request_counts` and `bot_hits.hits`) is already applied in production and is
unused by the deployed code.

## 2. Production since the census (logged)

The census read logs up to 12 December 07:41 UTC. The same reads for 07:41–12:11 UTC on `db42967`:

| Read | Census (23 h) | Since (4.5 h) |
|---|--:|--:|
| Log lines on `/ontology`, `/ru/ontology`, `/de/ontology` | 2,912 | 3,120 |
| Pageview-limiter lines on the three Atlas paths (one per instance-minute at most) | 2,846 | 886 |
| `/robots.txt` lines | 65 | 11 |

The browser-shaped Atlas renders the census attributed most of 11 December's CPU and origin transfer
to have not stopped: at least 886 renders in 4.5 hours, the same order as the census's rate of at
least 2,846 in 23 hours. They are what C1 (#166) removes once deployed. The Upstash database is still
over its monthly quota: the logs still show "counting locally" and "bot hits are dropped". The `region`
on log lines (`cle1`, `gru1`, `bom1`, `sin1`, `fra1`) is where the request arrived. Every function's
`.vc-config.json` still names `fra1`.

**Billing.** No billing day has closed since the census (the 12 December day closes 13 December 08:00
UTC), so there is no new comparable day. It would show `db42967` in any case.

## 3. Requests that cost an origin run (measured)

The census's route probe, rerun on current `main` (10 requests each, warm process):

| Request | Census `ba43196` | `main` with this fix |
|---|---|---|
| Googlebot smartphone `/ontology` | function, 45 ms, 48.0 KB gz | **file**, 50.0 KB gz |
| Googlebot smartphone `/de/ontology` | function, 26 ms, 48.1 KB gz | **file**, 50.1 KB gz |
| Googlebot smartphone `/ru/ontology` | not probed | **file**, 50.4 KB gz |
| Phone browser `/ontology` (`sec-ch-ua-mobile: ?1`) | function (by the routing rule) | **file**, 50.0 KB gz |
| Googlebot desktop `/ontology` | file, 48.5 KB gz | file, 50.0 KB gz |
| Browser `/ontology?perspective=wheel` | function, 39 ms, 76.6 KB gz | function, 37–41 ms, 81.5 KB gz |
| Googlebot smartphone `/ontology?perspective=wheel` | function, 28 ms, 76.6 KB gz | function, 32–34 ms, 81.5 KB gz |
| Googlebot smartphone `/ced` | file, 42.8 KB gz | file, 51.9 KB gz |
| `robots.txt` | function, 0.7 ms, 0.4 KB gz | function, 0.8 ms, 0.4 KB gz |
| `sitemap.xml` | function, 4.7 ms, 6.2 KB gz | function, 4.2 ms, 6.3 KB gz |
| `llms.txt` | not probed | function, 2.4 ms, **34.9 KB gz** (109 KB raw) |
| Browser `/blog` (no database) | function, 7.2 ms, 6.7 KB gz | function, 6.7 ms, 6.7 KB gz |
| Contact showcase | function, 4.1 ms, 8.6 KB gz | function, 4.6 ms, 8.6 KB gz |
| Session-shaped cookie, `/ced` | function, 48 ms, 42.6 KB gz | function, 29–43 ms, 51.7 KB gz |

CPU is one local process's user and system time. It varies by about ±30 % between runs, so only
the function/file split and the bytes compare exactly.

**Visitor journeys (measured, three runs each, median).** Same Playwright script as the census:

| Journey | Function runs, census → `main` | Function bytes | Note |
|---|---|---|---|
| Land on `/` only | 1 → 1 | 0 → 0 | the landing ping |
| `/` + nav hover + four navigations | 3 → 3 | 0.2 → 0.2 KB | hover still preloads `/blog/__data.json` (C4 not done) |
| Same, `analytics` consent | 11 → 11 | 13.9 → 13.9 KB | unchanged |
| Phone: `/ontology`, then `/ced` | **3 → 2** | **383.7 → 0 KB** | the Atlas render and its confirm ping become one landing ping |
| Contact showcase, `/blog` | 4 → 3 | 79 → 79 KB | local artifact: `/blog` answers 500 without a database, and since #168 an error page sends no confirm ping |
| Session-shaped cookie, five pages | 6 → 6 | 212 → 212 KB | unchanged |

**Per 1,000 requests, estimated from the probe.** For the traffic that dominated 11 December
(smartphone-shaped `/ontology` in three locales), `main` moves 1,000 renders × 26–45 ms ≈ 26–45 CPU
seconds and ≈ 48 MB of origin transfer to 0 of either. The ≈ 50 MB of compressed bytes are then CDN
transfer, inside the included allowance. Reader parameters (`?perspective=`) still cost a function
run, now ≈ 81 MB origin transfer and 32–41 CPU seconds per 1,000. How much of production's mix is
which is not observable (`requestPath` carries no query), so no total saving is claimed. The
production figure is read after the deploy with the census's one-day read per request path.

## 4. Database, Redis and telemetry writes (code and tests, not measured in production)

| Request | Before the program | `main` | Held by |
|---|---|---|---|
| Rendered page, below consent | an event row, a session upsert and a pageview-limiter call | one in-process counter. One Redis list write per instance per 30 s, one batched upsert a day | `collector.hook.ts` returns before `recordAnonymousPageview` below `analytics`; `page-request-buffer.pglite.test.ts` |
| Script-confirmed visit | confirm ping sets `human_confirmed_at` | confirm ping also writes the pageview, from `Referer` (`?restored` only confirms) | `api/analytics/journey/confirm`; `analytics.pglite.test.ts` |
| Page served as a file | landing ping | unchanged (inventory finding 35, the accepted floor) | — |
| Bot hit on a rendered route | buffered in Redis, one row per hit at flush | buffered, folded into counted rows (`bot_hits.hits`) | `bot-hit-buffer.test.ts` |
| Admin measure comparison | several reads | one statement per view | `measure-inputs.pglite.test.ts` |
| Admin live feed | polls every 5 s, also while hidden | pauses while the tab is hidden | `LiveFeed.svelte` |

With Upstash over quota, the page-request counter has the bot lane's failure mode: counts are dropped
and the page is not. The measure comparison and the Bots view state that coverage. They do not show
it as zero.

## 5. Boundaries

| Boundary | Verified by | Result |
|---|---|---|
| A public file never holds account data | probe: a session-shaped cookie routes `/ced` to the function, without one the same address is a file | holds |
| Entitlement never reads analytics consent | `resource-allowances.test.ts` fails on a `consent` reference in the domain | holds |
| Crawlers refused paid inference; pages, docs and Markdown stay open | `admission.test.ts`, `caller.test.ts`; probe: crawler requests for `/ontology` and `/ced` answered by files | holds |
| No session cookie below `analytics` | `collector.hook.ts`: the cookie is set only at that tier and deleted when consent is withdrawn | holds |
| Bot coverage named | `/admin/analytics/bots` states "rendered routes only" and the Redis drop | holds. Crawlers that fetch files stay invisible, by design |
| Account is not consent | user lane still records signed-in page views without a consent tier | **open owner decision D3** (#167) |
| `/privacy` describes collection | §4 still says one record is stored per page view, and §11 says limiter keys live 60 s | **wrong since #168 and since the census**. Policy text is the owner's (D2) |

## 6. Teaching claims against the implementation

Every row of the before/after table on `/ced#entitlement` and in
[cost-efficient-design.md](../../foundation/cost-efficient-design.md#before-and-after) traces to
the code or a measurement:

- The Atlas for phones is a file, "0 function runs for 4 addresses": reproduced, §3 (5 addresses).
- Unconfirmed renders counted, not stored: `collector.hook.ts` and the PGlite tests, §4.
- At least 5,700 statements a day saved: estimated (2 × 2,846). Today's production rate is the same
  order, §2.
- Crawlers refused paid inference, caller resolution cost: `admission.test.ts`, and the figures in
  [resource-entitlement.md](../abuse/resource-entitlement.md).
- One read statement per admin view: `measure-inputs.pglite.test.ts`.
- "None of the program's changes is deployed": true, §1.

The status column says "tested", never "deployed", and the page says so. That stays true until the
owner's `vr dp`.

**Accessibility and structure (measured, `/ced#entitlement` in en, de, ru at 390 and 1,440 px).**
One `h1`, no skipped heading level, five tables, each with header cells, the page language set, no
horizontal page scroll. This is a structural check, not an audit with assistive technology.

## 7. Regressions found

| # | Regression | Since | Effect | Status |
|---|---|---|---|---|
| R1 | **`/ced` failed on the client.** The allocation section (#170) is a child component drawn last in the Contracts perspective. `svelte/server` closes it with an empty comment, and `{@html}` hydration ends at the first empty comment at its top level. The page's next block then met the wrong marker, and every `/ced` load with JavaScript turned into the error page after the file had painted. Script-less readers and crawlers got the full page. | `f60b101` (#170). Never deployed: production is `db42967` | every scripted visit to `/ced` in three locales | **fixed here.** `narrateHtml`, which every page drawn with `svelte/server` passes through, drops the comments. This also removes about 8 KB raw and 0.8 KB compressed from `/ced`. Tests: `narrate-html.test.ts` and `ced/perspectives.test.ts`, both failing without the fix |
| R2 | `/ced` file grew from 42.8 to 51.9 KB compressed | #121, #170 (teaching content) | CDN bytes only, no function run. Signed-in readers render it: 51.7 KB per page view | disclosed. Within the ceilings: `doc_html_kb` 97.7/99, `doc_total_kb` 36,210.8/37,300 |
| R3 | Atlas reader-parameter render grew from 76.6 to 81.5 KB compressed | Atlas changes since `ba43196` (#102, #166) | the remaining Atlas function path is 6 % heavier | disclosed |

The other top-level pages (`/`, `/scalability`, `/assurance`, `/code-garden`, `/studio/architecture`,
`/ontology`, `/showcases/lexicon`, `/docs`, `/showcases`, `/workflows`, `/privacy`) hydrate without a
client error on the same build. The browser suite opens `/ced` with JavaScript
(`read-aloud.spec.ts`), but it is not part of `validate`, so nothing ran it after #170.

## 8. Not done, and decisions that are not the program's

Census candidates left open, none started here:

- **C2**: `sitemap.xml`, `robots.txt` and `llms.txt` are still one function run per fetch. `llms.txt`
  is 34.9 KB compressed, not "tiny" as the census put it.
- **C4**: hovering a link into a dynamic route still preloads its `__data.json`, one function run.
- **C5**: signed-in readers render every public page (§3, last row). Signed-in renders are still
  uncounted by the render budget (`open` in `RESOURCE_ALLOWANCES`).
- **C6**: the public SSE showcase still reconnects on error.
- Atlas reader-parameter renders for crawlers (`CRAWLABLE_QUERY`).

Owner and legal decisions, unchanged by the program: D1 (consent-free pings under § 25(2) Nr. 2),
D2 (`/privacy` wording, §5), D3 (signed-in lane), D4–D7 (#167), C8 (deployment retention).

Production acceptance is the owner's and separate: `vr dp`, then the census's one-day read per
request path for `/ontology`, a real-phone check of the Atlas, a scripted `/ced` visit, and the
by-hand Vercel comparison (#169). `bun run refresh` rebuilds the corpus.

## 9. Reproduce

- Build: `NODE_ENV=production bun run build` with `.env.placeholder` sourced. Serve as in the census, §9.
- Route probe and journeys: the census's scripts (in #164's evidence), plus `/ru/ontology`, a phone
  browser with `sec-ch-ua-mobile: ?1`, and `llms.txt`.
- Hydration: open each page with JavaScript in Playwright and read the console. On `/ced` before the
  fix, the page's `h1` is the error page's.
- Logs: `get_runtime_logs`, `group_by: requestPath`, `since` the census's end, with and without
  `query: "rl:analytics:pageview"`. Deployments: `list_deployments`, target production.

## Related

- [cost-attribution-census.md](./cost-attribution-census.md) — the baseline (#164)
- [privacy-semantics-assessment.md](./privacy-semantics-assessment.md) — decisions D1–D7 (#167)
- [measure-comparison.md](./measure-comparison.md) — the measures and their coverage (#169)
- [resource-entitlement.md](../abuse/resource-entitlement.md) — the allocation (#165)
- Issues: #163 (program), #164–#170 (pieces), #121
