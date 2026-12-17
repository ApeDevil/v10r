# Cost exposure inventory

Every operation of this repository, what starts it, what one call spends, what bounds it, and what
was done about it. Written for the CED programme (issue #17, December 2026), hardened and reconciled
with the code in #24 (CED-07), corrected in #38 (CED-R1), checked for release readiness in #39
(CED-08) and consolidated at the close of the engineering programme in #42 (CED-10C) against the discipline
in [cost-efficient-design.md](./cost-efficient-design.md) and the rules in
[cost-safety.md](../stack/ops/cost-safety.md). Production was paused throughout: nothing here was
observed in production after 5 December 2026.

**Status words.** *Verified*: read in the code and held by a test or measured on the built
deployment. *Reported*: found by the repository sweep and not re-read line by line. *Estimate*: a
number derived, not measured. A verdict is for the cheapest caller that can reach the operation.

## Method and coverage

Every directory under `src/lib/server/` (47 domains plus `shiki.ts`) and every `+server.ts` under
`src/routes/` (grouped by path) was read for: who can trigger it, which metered resources one call
touches, its limits, and its amplification (fan-out, retries, loops over caller input, logging per
request). Page loads and form actions of the pages declared dynamic were read too, because they are
not endpoints and no endpoint gate sees them. Depth followed exposure: anonymous paths to a metered
service were read in full; build-only and admin-only code by its entry points.

Not covered, and why:

- Vercel's own router, CDN and billing behaviour: the project is paused; only the routing table the
  build writes was checked, against its own tests, and replayed locally with hostile requests in
  #39 ([Local readiness evidence](#local-readiness-evidence)).
- Production traffic after the pause: none exists.
- Third-party quotas (Neon, Upstash, R2, Resend, Neo4j Aura) were taken from what the code
  assumes, not re-read from each provider. The AI providers' were re-read in #24 (below).

## What runs where

| Class | Operations | Runtime cost per request | Bound |
|---|---|---|---|
| Files | 2,026 public pages, their data files, 424 Markdown files, `llms.txt`, `robots.txt`, sitemap, glyphs, 3D models, workflow downloads | a CDN request and its bytes | none needed (CDN billed only) |
| Request-state renders | an Atlas search, a record's planner conditions | one render | `RENDER_BUDGET` 60/min per instance, then the file |
| Declared dynamic pages | 53 entries in `DYNAMIC_PUBLIC_ROUTES`: blog, search, feedback, forms and live showcases | one render, often a database, Redis, R2 or model read | `DYNAMIC_RENDER_BUDGET` 60/min per page per instance for anonymous visitors (new), plus route limiters |
| Anonymous endpoints | analytics beacons, search, name check, MCP, A2A, Experiences, captcha, showcase APIs, webhooks | one invocation, a limiter command, sometimes a write | per-address limiters that count locally when Redis is gone |
| Signed-in | AI chat, Desk, retrieval, image kit, account, notifications | model tokens, database, storage | per-account limiters, a daily token budget per account and one for the site |
| Scheduled | 21 jobs in one daily sweep, notification outbox | database, email, bots | lease, 60 s, batches of 25, 5 attempts |
| Build | prerender, pattern builds, MCP bundle | local CPU on maki | no metered build minutes |

## Domains

Verdict: **bounded** (a fixed most per call and per caller), **weak** (bounded per call, not per
caller or not per instance), **open** (a caller can drive it without limit), **n/a** (no runtime cost).

| Domain | Reached by | Metered resources | Bound | Verdict |
|---|---|---|---|---|
| a2a | anyone | CPU | 30/min per address, 10 s, 512 KB, delegation depth 1 | bounded |
| abuse | anyone | Redis | captcha 30/min; per-email limit fails closed | bounded |
| admin, dbops, neon, monitoring | admin | Postgres, Neon API | admin only; audit export 10/min | bounded |
| ai | signed in | model, Postgres, Redis | 20/min, account and site token budgets, step and output caps; every model call listed in the metered-call gate | bounded |
| analytics | anyone | Postgres, Redis | 30 to 120/min per address; bot hits batched, one write per instance per 30 s | bounded |
| asset-production | anyone | CPU | 20/min, body cap | bounded |
| auth | anyone | Postgres, Redis, email | limiters, captcha (protected path, not changed here) | bounded |
| blog | anyone reads, authors write | Postgres, R2 | write and comment limiters; reads now under the dynamic render budget; feed now cached by the CDN | bounded |
| cache, graph, db, http, platform, errors, schemas, security, retention, store | infrastructure | — | — | n/a |
| content, workflows, docs, patterns, perf | build, files | — | — | n/a |
| desk, preferences, privacy, pairing | signed in | Postgres, R2, Neo4j | 3 to 60/min per account; `page` at most `MAX_PAGE` (#24) | bounded |
| experiences | anyone; v10r Lab: the owner | CPU | per-client and per-instance gates, one gate shared by every anonymous distribution (legacy experiences MCP, Velociraptor), kill switch; Lab behind OAuth and the owner check; one info line per MCP call | bounded |
| external-operations | signed in via proposals | external HTTP | 20/min | bounded |
| feedback | anyone | Postgres, email | 3/h per address, 10/day per account | bounded |
| imagemeta | signed in | R2, model | AI guard, reserved before the call (optional work), no retry | bounded |
| jobs | cron secret | everything | lease, 60 s, sequential | bounded |
| mcp | anyone, token holders | CPU, Postgres telemetry | 60 to 300/min per address, daily and in-flight caps | bounded |
| name-check | anyone | external APIs, Redis | 10/min, per-source daily quota and breaker | bounded |
| notifications | signed in, cron | Postgres, Redis, email, bots | 60/min API; showcase sends now 10/h per account | bounded |
| retrieval | signed in | embeddings, model, Postgres, Neo4j | ingest 5/h, 50 chunks; every embedding and per-chunk model call reserved against the token budget first | bounded |
| search | anyone | Postgres | 40 per 10 s, CDN 60 s | bounded |
| showcases | anyone | Postgres, Redis, Neo4j, R2, model | was open on several form actions; see findings | bounded after this change |
| showcases/cross-device (#264) | anyone | Postgres, Redis (limiter) | per address: start 10/10 min, ceremony 30/min, status 120/min; 16 KiB bodies; 300 live demo accounts; polling stops at the 3-min transfer expiry; daily sweep | bounded |
| style | anyone | Postgres (signed in only) | 10 to 60/min | bounded |

## Findings

Ordered by exposure: what an anonymous caller can spend, on what, and how fast.

| # | Finding | Exposure | Status |
|---|---|---|---|
| 1 | `/showcases/cycle/ai` ran an embedding and a model call for anyone, with no limiter, no budget and no length cap on the prompt | **critical**: anonymous model inference against the site's free quota | Fixed, verified: 5 runs/min per address, 60/h for all anonymous visitors together, 500 characters |
| 2 | Pages declared dynamic had no bound on renders: every request ran the load and its database, Redis, R2 or Neo4j reads | **high**: one invocation plus a service read per request, for every crawler that ignores robots | Fixed, verified: `dynamicRenderBudget` refuses with a 503 before the load past 60 anonymous renders per page per instance per minute |
| 3 | The storage showcase's presigned upload URL did not sign the length (nor, by default, the type); the 2 MB limit was the caller's word | **high**: anonymous writes of any size to R2 storage, billed per GB-month | Fixed, verified: `Content-Length` and `Content-Type` are signed; a test reads the signed headers |
| 4 | The cache showcase read Redis on every view: `KEYS` twice and about four commands per key | **high** against the Upstash free quota a crawl had already spent once | Fixed, verified: one read per 30 s per instance, coalesced, forgotten on a write |
| 5 | Failures that repeat per request were logged per request (session, grants, AI budget, search lanes, captcha replay, name-check quota, MCP telemetry, cache write and refresh claim) | **medium**: a log flood exactly during an outage, billed where logs are metered | Fixed for those twelve lines: `logRepeatedFailure`, once per channel per minute per instance |
| 6 | The feedback band linked to `/feedback?from=<page>` from every page | **medium**: one redirect invocation per page per crawl | Fixed: the page file links to the plain form; the browser adds `from` |
| 7 | `/blog/feed.xml` queried Postgres on every poll (`max-age` only) | **medium** | Fixed: `s-maxage=3600` |
| 8 | Storage showcase listings looped over every listing page of a prefix that private uploads share | **low** | Fixed: at most five pages per view |
| 9 | Showcase notification sends fan out to email and bots without a limit | **low**: signed in, to one's own channels | Fixed: 10/h per account |
| 10 | Revocation-epoch read logs per request when Redis fails (`auth/revocation.ts`) | **medium** | Fixed in #24, verified: `logRepeatedFailure`; 200 failing reads, one line (`revocation.test.ts`). A protected path: merges only with the `authorized` label |
| 11 | The circuit breaker logs on every guarded call while Redis fails (`resilience/breaker.ts`) | **medium** | Fixed in #24, verified: the five Redis failure sites log once per policy and operation per minute; 900 failing operations, three lines (`breaker.outage.test.ts`) |
| 12 | Retrieval ingest calls the model once per chunk (up to 50) without charging the token budget; SDK default retries sit inside a 6-attempt embedding wrapper (up to about 18 calls) | **medium**, signed in, 5 ingests/h | Fixed, verified: each context sentence, entity section and embedding batch reserves its estimate first (enrichments are optional and fall back when refused); the SDK's own retries are off under the wrapper, so at most 6 calls per batch |
| 13 | Image kit embedding is budget-checked but not charged, and has no limiter | **low**, signed in | Fixed, verified: caption, image and corpus embeddings reserve against the viewer's budget, optional (refused when the budget cannot be read) |
| 14 | `parsePagination` and the blog posts API accept any `page` (deep `OFFSET`) | **low**, signed in or author only; the public blog lists are anonymous | Fixed in #24, verified: `readPage` clamps to `MAX_PAGE` (500) on the signed-in APIs, the blog author API, the three public blog lists and account notifications; `?page=Infinity` no longer reaches SQL. Behaviour change: a deeper page answers the deepest page and says so in `pagination.page`. Admin lists keep their own parsing (admin only) |
| 15 | The sitemap answers any query string from the function (the CDN keys on it) | **low**: one 500-row read per new query string | Fixed in #24, verified: any query is a cached 308 to the bare address before anything is read (`publication.test.ts`). Still one invocation per new query string: only the platform firewall could refuse for less |
| 16 | Atlas stage perspectives (`/ontology?perspective=`) are rendered, not files | **low**: 5 values × 3 languages, inside the render budget; five full stages in one file would cost every reader the bytes of four they do not open | Fixed in #200, verified: each value is a file, written by the build from the page's address (`RequestState.files`; the default Strata is the page's own file), and a perspective remembered in the cookie is answered by the same file; a reader still downloads only the stage they open (`static-delivery-routes.test.ts`, the build stops when a value does not answer `200`). Since #277 the selection, the filters and `rel` are read in the browser and answered by the same files; still rendered: a search (`q`) and a client navigation's data request, inside the render budget |
| 17 | Every request that reaches a function is an invocation, including a refusal or a redirect | **accepted**: only the CDN or the firewall can refuse for less, and Pro has no hard cap |
| 18 | Query embeddings (chat grounding, docs search tool, desk search, `/api/retrieval/search`) were never charged, and the anonymous request-cycle showcase was count-limited but not token-budgeted | **medium**: every grounded turn spends one embedding outside any budget | Fixed, verified: `generateEmbedding` requires a budget and reserves before the call, paid by the person asking; anonymous runs share one daily budget |
| 19 | Per-account caps alone do not bound many accounts together | **medium**: the sum of the caps grows with sign-ups | Fixed: `SITE_DAILY_TOKEN_CAP` bounds every charge together; its value is provisional (a decision for ApeDevil) |
| 20 | A cache showcase read in flight during a write could re-cache the pre-write keys for 30 s (Codex review of PR #22) | **low**: stale display, no extra spend | Fixed, verified: writes fence reads before and after; a regression test fails on the old code |
| 21 | Chat and image analysis were checked, then charged: a parallel burst passed the gate before any charge landed, and a desk turn without a stored conversation was never charged | **medium**, signed in | Fixed in #24, verified: chat reserves each step in `prepareStep` before its model call and settles it in `onStepEnd` (`step-admission.ts`); image analysis reserves before the call; ten parallel turns against a nearly spent budget start at most the three that fit (`step-admission.test.ts`) |
| 22 | A failed or cut chat attempt was charged as nothing (usage unknown), and a fallback provider's attempt ran on the same admission | **medium** | Fixed in #24, verified: a step that never ends keeps its reservation; each attempt reserves its own steps; image analysis no longer retries inside one reservation (`maxRetries: 0`) |
| 23 | During a Redis outage, required AI work (chat) was admitted on each instance's own count against the full site cap: the cap multiplied by the instances | **medium** | Fixed in #24, verified: required work is admitted locally only up to `OUTAGE_INSTANCE_TOKEN_CAP` (50,000) per instance per day; optional work (now including image analysis) is refused (`budget.test.ts`) |
| 24 | Any `better-auth.session_token` cookie, whatever its value, sent a public page to the function and to the session read | **medium**: one invocation per request for a trivial forgery | Fixed in #24, verified: the routing table and the session hook match only the shape Better Auth signs (`SESSION_COOKIE_PATTERN`, tested against its token generator and signer); other values get the file. A forgery of the right shape still costs one invocation and one HMAC check, no database read |
| 25 | `?page=Infinity` on a public blog list produced a non-finite `OFFSET` | **low**: a 500 per request | Fixed with finding 14 |
| 26 | Spend admitted during a Redis outage stayed in one instance's memory: once Redis returned the same day, shared admission read only the shared totals, so an account could spend its outage tokens on top of its whole cap (50,000 + 100,000 against 100,000), and the site total never saw them (Codex review of 121c8eb) | **medium** | Fixed in #38, verified: outage reservations and settlements, and settlements Redis refused, are held as unsynced and added to the shared account and site counts in the first round trip that reaches Redis, ahead of its own charge; taken before the trip and put back on failure (no double add from a race), a lost reply counts twice rather than never, refunds and earlier days are dropped, a full tally refuses new outage work (`budget.test.ts`, "after an outage"). Limit: an instance that stops before Redis returns takes its unsynced spend with it, bounded by `OUTAGE_INSTANCE_TOKEN_CAP` |
| 27 | The anonymous request-cycle showcase refused its generation as optional work while Redis failed, but its query embedding inside `retrieve` was admitted as required work: anonymous traffic spent the outage allowance and called the embedding provider (Codex review of 121c8eb) | **medium** | Fixed in #38, verified: `RetrievalOptions.optional` carries the policy to the embedding; the showcase sets it; a Redis failure refuses it with zero provider calls and leaves the allowance untouched (`retrieval/optional-admission.test.ts`); the metered-call gate requires `optional: true` on every admission in the anonymous showcase sites |
| 28 | `/sitemap.xml` reads the blog posts; with the database down it answered 500, which the CDN does not keep: every crawler fetch during an outage was a function run, a failed query and an error line (found by the CED-08 readiness probe) | **medium**: crawlers fetch the sitemap more than any page | Fixed in #39, verified: without the posts it serves every other page with `s-maxage=300` and logs once per minute per instance (`publication.test.ts`, the probe's `sitemap (database unset)`) |
| 29 | `/ontology?perspective=<anything>` rendered the default stage for any made-up value (about 370 KB per render): the listed parameter was not a closed set, so a client inventing values got one render each, up to the render budget (CED-08 probe) | **low**: inside `RENDER_BUDGET`, nothing links to such addresses | Fixed in #39, verified: a perspective the Atlas does not have is a 308 to the address without it, before the render budget is asked (`ontology/perspective-address.test.ts`) |
| 30 | Refusals and failures that SvelteKit answers with the error page carry the whole shell: the search limiter's 429 and the blog's 500 without a database are about 31 KB each, the render budgets' 503 is 44 B | **low**: origin transfer per refused request, bounded by the limiters | Open, recommended: answer limiter refusals on public pages with a short body like the render budgets do. Not changed here: the error page is shared, and the bytes are small next to an admitted render |
| 31 | The search shard (`/api/search-index/<locale>`, 287 KB decoded) is fetched on every full page load, although it is documented as fetched when the palette first opens: `AppShell` sets the engine's locale and query on mount, and both load the shard (issue #75) | **low**: CDN transfer per page view, on every page; extensionless, so served as `application/octet-stream`, which the CDN may not compress (not verified in production) | Fixed in #103, verified: the shard loads on the palette's first use, once per locale (`search.svelte.test.ts`), and leaves the build as `application/json` (`static-delivery-routes.test.ts`). Census at `54d574a`: 0 shard requests per cold and repeat view of `/`, `/ced`, `/ontology` and the product browser, against 1 at `3a7b167`. Production encoding not observed |
| 32 | `static/favicon.svg` is 407 KB (about 108 KB brotli), requested on every page; the footer logo is 51 KB (issue #75) | **low**: the largest single text resource on most pages, 13 % of the estimated encoded transfer of a cold `/ced` view | Fixed in #105, verified: the shell links 16, 32 and 48 px Chromium rasters, pixel-identical to the SVG at those sizes; a cold view fetches 2 KB instead of 407 KB. The footer logo was compacted losslessly (50 KB, 22 KB brotli); a simpler source is a design decision |
| 33 | No ceiling holds fonts, icons, images or prerendered data: the ratchets in `budgets.json` cover scripts with their stylesheets and documents (`CEILING_CLASSES` in `src/lib/ced/movement-census.ts`) | **low**: findings 31 and 32 could come back unnoticed | Fixed in #120, verified: `served-file-class.ts` classifies every served file (an undeclared kind fails the snapshot) and 15 ceilings hold data, documents, fonts, icons, images, models and Wasm, with the search shard and one client navigation as operations. Request counts per view are not ratcheted (finding 42) |
| 34 | The graph retrieval tier binds the 1,536-dimension query vector as text twice in one statement (select list and `ORDER BY`, about 32 KB each); the contextual tier binds it once (issue #75) | **low**, signed in: bytes to the database per graph query; what the Neon driver's framing costs is not measured | Fixed in #107, verified: the seed query orders by the distance alias and binds the vector once, 32,466 B less per statement on the fixture, same plan and results (`graph.pglite.test.ts`). A compact encoding (float4 text about 21 KB, binary 6 KB) stays unmeasured on Neon |
| 35 | Every page view of a page served as a file still runs one function: the landing ping that records the page view (4–15 ms CPU locally, issue #75) | **accepted**: the page view record is the analytics pattern's purpose; it is the runtime floor of a file page, stated in `data-computation-efficiency` | Accepted. Re-measured in #121: one run per view, 3.6–5.7 ms CPU locally |
| 36 | The shell's sidebar rail resized on hydration without a `sidebar-width` cookie, and a pinned rail slid open on every load: about 230 ms of main thread on `/ontology`, a 5 px shift (issue #108) | **low**: device CPU per desktop view | Fixed in #236 and #262, verified: CSS defaults equal the computed geometry, a pinned rail is drawn open; shell load transitions 25 → 0, `/ontology` cold 720 → 487 ms (Chromium) |
| 37 | Every motion picture of the product browser's 3D stage re-uploaded every glyph's buffers, about 311 KB (issue #110) | **low**: device GPU bus traffic while motion is on | Fixed in #235, verified: only changed ranges upload, about 48 KB per picture, 0 per turn, same pictures (software WebGL; real GPUs unmeasured) |
| 38 | Other 3D canvases kept a frame loop running at the display rate while nothing draws (issue #110) | **low**: device CPU per open tab | Fixed in #233, verified: every Threlte canvas sleeps through `DemandCanvas`, still model ~1,000 → 0.2 ms CPU/s, same pictures |
| 39 | A chatbot turn read the whole conversation to use its last ten messages' tool parts (318 KB at 50 turns), and tier-1 retrieval moved 72 content rows for 4 prompt chunks (issue #111, PGlite) | **low**, signed in: database transfer per turn | Fixed in #231 and #234, verified: one statement reads the window's rows (18.6 KB), tier 1 the fused pool (112 → 19 KB), equal results; Neon unmeasured |
| 40 | `generative-ui-guidance` is 61 % of the chatbot's stable prompt (10.8k characters), sent on every step of every turn (issue #111) | **medium**, signed in: input tokens per step against the site's AI allowance | Open, deferred in #237: the stable prefix stays cache-eligible (`prompt-cache-audit.test.ts`) and trace frames send only changes (−75 %); a conditional guidance (a paired provider run) and deduplicated stored traces (a schema change) are a person's decision |
| 41 | The blog search computed `ts_rank_cd` twice per matched row (issue #109, PGlite: 2–18 % of the query) | **low**: database CPU per blog search | Fixed in #232, verified: ordered by the selected rank, identical rows and ties; Neon unmeasured |
| 42 | A cold view makes about 130 requests, four in five script chunks, and no ceiling counts them; the binding CDN limit is requests (issue #121) | **low** today: the flat request allowance per month | Open, measured in #239: `median_route_files` 123, uncapped; no grouping was safe and smaller. Deploy checks 60 → 12 per tab-hour |
| 43 | A docs page carries its body twice, as markup and as hydration data: 22 % of docs gzip, about 6 KB brotli per load (issues #238, #260) | **low**: CDN transfer per docs view | Open: sending it once needs SSR-only load data SvelteKit lacks |
| 44 | The Redis SDK pipelined every command, so quota refusals came back inside `200` answers and the client never suspended: about one write attempt per instance every 30 s through a month over quota (issues #253, #282) | **medium**: free-tier commands and an error line per attempt | Fixed in #282, tested: refusals classified, writes suspended while reads go on, one probe per cool-down; 2 h of refusal sends 7 writes instead of 240. Not deployed |
| 45 | A record's Anatomy page links every settled-condition set (`cond`): `agentic-architecture` alone reaches 3^11 addresses, each a function run or a refusal that still runs one (issue #283) | **medium**: invocations bounded per instance by the render budget, not per site | Open: GET forms instead of links proposed; `cost:crawl` holds the family under its ceiling (#285) |
| 46 | The spend watchdog sums the whole billing period and pauses every team project; empty data reads as nothing spent (issue #284) | **high** if armed: a pause loop across projects, or blindness until the period ends | Open: an armable monitor needs a per-project, rebaselined, rate-based design; report-only until the owner decides |
| 47 | The localized bare `/de` and `/ru` Explorer address answers its redirect from a function (issue #285) | **low**: nothing links to it | Open |

## Remaining exposure

Reconciled with the code in #24 (December 2026, production still paused).

- **No hard cap.** Vercel Pro bills on demand; Spend Management pauses late and failed once. The
  watchdog (`scripts/cost/spend-watchdog.ts`) matched the bill in report-only mode and is neither
  scheduled nor armed: it pauses nothing today. No zero-overage guarantee is claimed.
- **Invocations below the application.** Every request that reaches a function is billed, its
  refusal included: a redirect, a 429, a 503 from a render budget, a session cookie of the right
  shape. Only the CDN (files, `s-maxage`), the routing table (what is routed to a function at all)
  and the platform firewall refuse for less. The firewall is a provider setting, outside this
  repository; adding rules there is a decision for the owner.
- **Per-instance bounds.** The render budgets (60 per minute per instance, and per page for
  declared-dynamic pages) and every limiter's fallback count in the process: under scale-out the
  bound is that figure times the running instances, which the platform chooses. The shared
  limiters count in Redis, one command per limited request, and fall back per instance only when
  Redis is gone (`cache/client.ts` suspends the client on any provider refusal, finding 44, so an
  outage does not cost a round trip per request).
- **AI budgets are this application's, not the provider's.** Reservations are conservative (one
  token per three characters, every output token allowed), settled to reported usage; unknown
  usage keeps the estimate. The site cap bounds what this application asks for; it does not bound
  what a provider bills. During a Redis outage the bound is `OUTAGE_INSTANCE_TOKEN_CAP` per
  running instance. That spend joins the shared totals when Redis returns (finding 26), but not
  before: instances do not see each other's outage spend, and an instance that stops before
  Redis returns takes its unreconciled spend with it (still within its allowance).
- **Billing lag.** Vercel usage, Gemini spend caps (about ten minutes, experimental) and Groq's
  own counters all trail the traffic; a limit that reacts to a bill reacts late. Vercel's billing
  records trailed a closed day by hours to about a day in #284.
- **Atlas search** (finding 16) stays rendered: a ranking needs the server, inside the render
  budget. The selection, the filters and `rel` are files since #277.
- **Header-copying clients** are treated as browsers by the crawlable-address hook; the render
  budgets are what bound them.

## Boundaries (CED-08)

What bounds spend at each boundary where a bill is made, and what kind of claim that is.
*Provider constraint*: read from the provider's documentation (dates in the sources).
*Repository bound*: held by code and a test here. *Assumption*: not verifiable from this repository.

| Boundary | What bounds it | Kind | What it cannot stop |
|---|---|---|---|
| Invocations (functions) | the routing table sends 2,000 page files, Markdown and assets to the CDN; junk session cookies stay on files; render budgets, limiters and the crawlable-address redirect refuse before a load | repository bound, verified locally (§ Local readiness evidence) | each refusal is still an invocation; per instance only; Vercel's router is not replayed exactly |
| CDN requests and transfer | 218 MB in 5,559 static files: one fetch of every file is about 0.22 GB; Pro's flat-rate CDN includes 1 M requests and 1 TB a month at its lowest tier | provider constraint (vercel.com/docs/plans/pro-plan, Sept 2026) + measured size | requests past the flat-rate tier are billed; no hard cap |
| Origin transfer | file answers have none; a render sends 30 to 420 KB, a refusal 0 to 31 KB (finding 30) | measured locally | usage-based on Pro, no included amount stated |
| Active CPU and memory | about 5 to 25 ms of local CPU per render; render budgets cap renders per page per instance | measured locally, not on Vercel hardware | the count of instances, which Vercel chooses |
| Scale-out | every per-instance figure (render budgets, limiter fallbacks, `OUTAGE_INSTANCE_TOKEN_CAP`) multiplies by running instances | assumption: the instance count is not observable before release | nothing in this repository |
| Third-party quotas | Upstash, Neon, R2, Resend, Neo4j Aura on free plans that refuse past quota; AI keys free tier (owner, 2026-12-06) | owner's statement + code assumptions; Groq and Gemini re-read (below) | a key or plan changed to paid outside this repository |
| Spend as a whole | Spend Management pause (late, failed once), the watchdog (report-only, unarmed), the owner pausing by hand | external, owner-operated | Vercel Pro has no hard cap; no amount here is a guarantee |

## Local readiness evidence

CED-08 (#39), December 2026: the production build of this branch served by
`scripts/perf/serve-build-output.ts` with `.env.placeholder` (every database, Redis, Neo4j and R2
unreachable) and `VERCEL=1` (job schedulers off, as on the platform), replayed by
`scripts/perf/readiness-probe.ts`. Local CPU and timings, one machine; the routing is the Build
Output API as documented, not Vercel's router.

| Group | Outcome |
|---|---|
| Files | home, Atlas, a pattern page, a German page, `/ced` and a crawler on the Atlas: files, no run. `llms.txt`, `robots.txt`: function, `s-maxage=3600` (one run per CDN hour) |
| Cookies | `better-auth.session_token=junk` and a 4 KB junk value: the file. A forged value of the signed shape, under either name: one render, read as anonymous, no database read |
| Canonical addresses | `/en/…`: 308, 0 B. `/en//evil.example`: 404, no redirect. Unknown query on a file: the file. Browser-read query (`view`): the file. Crawler with reader state: redirect to the crawlable address. Sitemap with a query: 308, cached |
| Render budget | 61 Atlas perspective requests: 60 renders (about 418 KB and 25 ms of CPU each), then 307 to the file, 0 B |
| Dynamic render budget | 61 searches: 19 renders, then the search limiter's 429 (in-process count, Redis down), the 503 of the budget at the 60th request |
| Dependencies down | search, the relational, cache and graph showcases and `/feedback` render a degraded page (200); `/blog` answers 500 (inside the dynamic render budget); the sitemap answers without the posts (finding 28) |

Not run, and what each needs: the healthy path with data (blog, search, showcases, sign-in, AI)
needs Postgres reachable over the Neon serverless HTTP protocol, an Upstash-compatible REST
Redis, Neo4j and R2. A cloud session has none and no container runtime; on maki the local stack
uses the production database, which this work may not touch. A Neon development branch would be
the owner's call. Database query budgets are held offline by the PGlite gate tests
(`db/query-budget.gate.pglite.test.ts`).

## Provider quotas and the site AI allowance

Read on 2026-12-06 from the providers' own pages; nothing billable was called and no account was
read (this repository has no access to the owner's provider consoles).

| Provider | What applies | Charges | Source |
|---|---|---|---|
| Groq, `openai/gpt-oss-120b` | 30 req/min, 1,000 req/day, 8,000 tokens/min, **200,000 tokens/day**, per organization | none on the base plan; past the limit Groq answers 429 | console.groq.com/docs/rate-limits |
| Gemini API, free tier | limits per **project** (not per key), shown only in AI Studio; daily quotas reset at midnight Pacific | none unless a billing account is linked | ai.google.dev/gemini-api/docs/rate-limits |
| Gemini API, paid | project spend cap: monthly, experimental, about ten minutes late, overages possible; tier caps pause every project of the billing account | billed | ai.google.dev/gemini-api/docs/billing (now aistudio.google.com/docs/billing), Google blog 16 March 2026 |
| OpenAI | rolling limits per account tier | billed per token whenever a key is connected | platform.openai.com/docs/guides/rate-limits |

What follows:

- **On free tiers the AI bill is zero by construction**: a provider past its quota refuses, it
  does not charge. The financial risk is a *paid* key connected in the admin area (a Gemini
  project with billing, an OpenAI key), which this application cannot see from its side.
- **Every connected AI key is on a free tier** (the owner, 2026-12-06): no paid key is connected,
  so no AI call here can be billed. Connecting a paid key would end that; it needs its own decision
  and a provider-side spend cap. What else shares the Groq organization and the Gemini project's
  free quota is not visible from here.
- **Proposed final site allowance: 200,000 tokens/day** (`SITE_DAILY_TOKEN_CAP`), the smallest
  documented free daily quota of a connected chat provider (Groq). Above it, the application asks
  for tokens the free tier will refuse anyway; below the provider's own counter, it fails with
  this site's budget message instead of a provider error. It is a decision for the owner: it
  lowers the provisional 1,000,000 and lets two accounts at their 100,000 cap spend the site's
  day. Any paid key needs its own decision and, on Gemini, a project spend cap set in AI Studio.

## Status at the close of the engineering programme

Programme #37 (December 2026) ended with production still paused. What it is, by kind of claim:

| Kind | Status | Where |
|---|---|---|
| Engineering in this repository | Complete: both review findings fixed (26, 27); readiness probe findings fixed (28, 29); cost comparisons in Architecture Engineering and in `explore_architecture`; adoption guidance | Findings above; [cost-efficient-design.md](./cost-efficient-design.md); [adoption](./cost-efficient-design-adoption.md) |
| Application protection | Bounds what this application asks for (render budgets, limiters, token budgets), per instance where it counts in the process | [Remaining exposure](#remaining-exposure) |
| External spending caps | None armed and verified (#284): Vercel Pro has no hard cap; Spend Management and the watchdog are owner steps, the watchdog unscheduled, unarmed and unarmable as written (finding 46) | [cost-safety.md §11](../stack/ops/cost-safety.md#11-before-unpausing) |
| Local evidence | Gates in `bun run validate` and `validate:build`; the readiness probe on the built output with every dependency unset | [Local readiness evidence](#local-readiness-evidence) |
| Provider and production verification | Not done: the data-backed walk, Vercel's own router, instance counts and the bill are seen only after a release | [production-acceptance.md](../stack/ops/production-acceptance.md) |

Open, each a decision for the owner and none implied by the programme: the site AI allowance
(`SITE_DAILY_TOKEN_CAP` stays at the provisional 1,000,000; 200,000 proposed above); the
prerequisites before unpausing (spend limit, watchdog, firewall, provider settings); the release
and its acceptance; finding 30; adopting the discipline in other projects (CED-11, not started).

## Evidence

All local, deterministic, on this branch: `render-budget.test.ts`, `render-budget.hook.test.ts`
and the handle-chain gate (finding 2); `showcases/cache/queries.test.ts` (4: one `KEYS` for any
number of concurrent and repeated views); `showcases/store/mutations.test.ts` (3: the signed
headers of a real presigned URL; with the length in the command but no `signableHeaders` they are
`content-length;host`, so the type was never bound either);
`repeated-failure.test.ts` (5: 501 failures, one line); `showcases/cache/queries.test.ts` again
(20: a read stalled on `KEYS` across a write is answered but not kept, and a view during the
write does not join it; both fail on the previous code); `ai/step-admission.test.ts` (21–23: the real SDK loop reserving per step, refusing before any model call, a parallel burst, a failed call keeping its estimate, the outage allowance); `http/session-cookie-shape.test.ts` (24); `http/pagination.test.ts` (14, 25); `auth/revocation.test.ts` and `resilience/breaker.outage.test.ts` (10, 11); `ai/budget.test.ts` (19: reservation,
settlement, refusal and refund at the cap, ten parallel reservations admitting exactly four,
the site cap, optional work refused and required work kept local when Redis fails; 26: outage
spend reconciled before shared admission, 50,000 local + 100,000 shared refused against the
100,000 cap, combined site totals, one add across a race and a failed retry, the day boundary);
`retrieval/optional-admission.test.ts` (27: the showcase's embedding refused with zero provider
calls, required retrieval still embedding);
`retrieval/embed.test.ts` (12, 18: reserve before the call, no provider call when refused, one
reservation per batch across retries, `maxRetries: 0`); `retrieval/ingest/enrichment-budget.test.ts` (12:
a refused context sentence or entity section makes no model call and leaves the copy retryable); `ai/metered-calls.gate.test.ts` (every
model call in the server source is listed with its budget, and shows it). The full-site walks of the built deployment
from issue #15 are the before-and-after for static delivery; the dynamic pages could not be walked
here because their loads need the databases, which a cloud session does not have.
