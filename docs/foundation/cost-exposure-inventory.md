# Cost exposure inventory

Every operation of this repository, what starts it, what one call spends, what bounds it, and what
was done about it. Written for the CED programme (issue #17, December 2026) against the discipline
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
  build writes was checked, against its own tests.
- Production traffic after the pause: none exists.
- Third-party quotas (Groq, Neon, Upstash, R2, Resend, Neo4j Aura) were taken from what the code
  assumes, not re-read from each provider.

## What runs where

| Class | Operations | Runtime cost per request | Bound |
|---|---|---|---|
| Files | 2,026 public pages, their data files, 424 Markdown files, `llms.txt`, `robots.txt`, sitemap, glyphs, 3D models, workflow downloads | a CDN request and its bytes | none needed (CDN billed only) |
| Request-state renders | Atlas perspectives and filters, a record's planner conditions | one render | `RENDER_BUDGET` 60/min per instance, then the file |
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
| desk, preferences, privacy, pairing | signed in | Postgres, R2, Neo4j | 3 to 60/min per account; `page` offset unbounded (reported) | weak |
| experiences | anyone | CPU | per-client and per-instance gates, kill switch; one info line per MCP call | bounded |
| external-operations | signed in via proposals | external HTTP | 20/min | bounded |
| feedback | anyone | Postgres, email | 3/h per address, 10/day per account | bounded |
| imagemeta | signed in | R2, model | AI guard, check-then-charge budget, one retry | bounded |
| jobs | cron secret | everything | lease, 60 s, sequential | bounded |
| mcp | anyone, token holders | CPU, Postgres telemetry | 60 to 300/min per address, daily and in-flight caps | bounded |
| name-check | anyone | external APIs, Redis | 10/min, per-source daily quota and breaker | bounded |
| notifications | signed in, cron | Postgres, Redis, email, bots | 60/min API; showcase sends now 10/h per account | bounded |
| retrieval | signed in | embeddings, model, Postgres, Neo4j | ingest 5/h, 50 chunks; every embedding and per-chunk model call reserved against the token budget first | bounded |
| search | anyone | Postgres | 40 per 10 s, CDN 60 s | bounded |
| showcases | anyone | Postgres, Redis, Neo4j, R2, model | was open on several form actions; see findings | bounded after this change |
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
| 10 | Revocation-epoch read logs per request when Redis fails (`auth/revocation.ts`) | **medium** | Deferred: a protected path; same one-line change as finding 5, needs its own authorization |
| 11 | The circuit breaker logs on every guarded call while Redis fails (`resilience/breaker.ts`) | **medium** | Deferred: five log sites inside a state machine; next change, same helper |
| 12 | Retrieval ingest calls the model once per chunk (up to 50) without charging the token budget; SDK default retries sit inside a 6-attempt embedding wrapper (up to about 18 calls) | **medium**, signed in, 5 ingests/h | Fixed, verified: each context sentence, entity section and embedding batch reserves its estimate first (enrichments are optional and fall back when refused); the SDK's own retries are off under the wrapper, so at most 6 calls per batch |
| 13 | Image kit embedding is budget-checked but not charged, and has no limiter | **low**, signed in | Fixed, verified: caption, image and corpus embeddings reserve against the viewer's budget, optional (refused when the budget cannot be read) |
| 14 | `parsePagination` and the blog posts API accept any `page` (deep `OFFSET`) | **low**, signed in or author only | Deferred: a clamp changes API behaviour |
| 15 | The sitemap answers any query string from the function (the CDN keys on it) | **low**: one 500-row read per new query string | Deferred: the crawlable-address hook does not cover non-page routes; next change |
| 16 | Atlas stage perspectives (`/ontology?perspective=`) are rendered, not files | **accepted**: 5 values × 3 languages, inside the render budget; five full stages in one file would cost every reader the bytes of four they do not open |
| 17 | Every request that reaches a function is an invocation, including a refusal or a redirect | **accepted**: only the CDN or the firewall can refuse for less, and Pro has no hard cap |
| 18 | Query embeddings (chat grounding, docs search tool, desk search, `/api/retrieval/search`) were never charged, and the anonymous request-cycle showcase was count-limited but not token-budgeted | **medium**: every grounded turn spends one embedding outside any budget | Fixed, verified: `generateEmbedding` requires a budget and reserves before the call, paid by the person asking; anonymous runs share one daily budget |
| 19 | Per-account caps alone do not bound many accounts together | **medium**: the sum of the caps grows with sign-ups | Fixed: `SITE_DAILY_TOKEN_CAP` bounds every charge together; its value is provisional (a decision for ApeDevil) |
| 20 | A cache showcase read in flight during a write could re-cache the pre-write keys for 30 s (Codex review of PR #22) | **low**: stale display, no extra spend | Fixed, verified: writes fence reads before and after; a regression test fails on the old code |

## Remaining exposure

- **No hard cap.** Vercel Pro bills on demand; Spend Management pauses late and failed once. The
  watchdog (`scripts/cost/spend-watchdog.ts`) is written and matched the bill in report-only mode,
  but is neither scheduled nor armed. No zero-overage guarantee is claimed.
- **Budgets are per instance.** Every budget counted in the process bounds one instance; the
  platform starts more instances under load. The per-address limiters and the shared anonymous
  limit on model calls count in Redis, and per instance only while Redis is gone.
- **Token budgets are estimates until settled, and chat is not reserved.** A reservation is
  conservative (one token per three characters, plus every output token allowed), but the site
  cap is ours, not the provider's: no budget here is a commercial bound on the provider's bill.
  Chat and image analysis are checked, then charged, so a parallel burst can pass the gate
  before any charge lands. Required work falls back to a per-instance count when Redis is gone.
- **A forged session cookie** sends any public page to the function and costs one session read
  before any budget sees it; the visitor is then anonymous, so the render itself is counted.
- **Header-copying clients** are treated as browsers by the crawlable-address hook; the render
  budgets are what bound them.

## Evidence

All local, deterministic, on this branch: `render-budget.test.ts`, `render-budget.hook.test.ts`
and the handle-chain gate (finding 2); `showcases/cache/queries.test.ts` (4: one `KEYS` for any
number of concurrent and repeated views); `showcases/store/mutations.test.ts` (3: the signed
headers of a real presigned URL; with the length in the command but no `signableHeaders` they are
`content-length;host`, so the type was never bound either);
`repeated-failure.test.ts` (5: 501 failures, one line); `showcases/cache/queries.test.ts` again
(20: a read stalled on `KEYS` across a write is answered but not kept, and a view during the
write does not join it; both fail on the previous code); `ai/budget.test.ts` (19: reservation,
settlement, refusal and refund at the cap, ten parallel reservations admitting exactly four,
the site cap, optional work refused and required work kept local when Redis fails);
`retrieval/embed.test.ts` (12, 18: reserve before the call, no provider call when refused, one
reservation per batch across retries, `maxRetries: 0`); `retrieval/ingest/enrichment-budget.test.ts` (12:
a refused context sentence or entity section makes no model call and leaves the copy retryable); `ai/metered-calls.gate.test.ts` (every
model call in the server source is listed with its budget, and shows it). The full-site walks of the built deployment
from issue #15 are the before-and-after for static delivery; the dynamic pages could not be walked
here because their loads need the databases, which a cloud session does not have.
