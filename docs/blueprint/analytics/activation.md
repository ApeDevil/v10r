# Analytics Collector — Active

## Status: active

`analyticsCollector` is wired into the `sequence(...)` in `src/hooks.server.ts` at the final position in the chain.

**Full sequence:**

```
securityHeaders → bodySizeFloor → stripBaseLocalePrefix → docsMarkdown
→ loadStyle → i18n → authCaptchaGate → authHandler → csrfProtection
→ sessionPopulate → consentLoader → debugOwnerLoader → devRouteGuard
→ analyticsCollector
```

`debugOwnerLoader` (position 12 of 14) verifies the `v10r_debug_owner` HMAC cookie and populates `event.locals.debugOwnerId`, so the collector can attribute events to a paired admin session without the phone being logged in.

`analyticsCollector` runs last — after route guards — so it only records requests that fully resolved through auth and routing.

**Dev gate.** All collectors (the hook and the three beacon endpoints) refuse while `dev` is true unless `ANALYTICS_DEV_TRACKING=true` is set, and the job scheduler is likewise muted without `JOBS_DEV_ENABLED=true`. There is ONE database for every environment (`NEON_DATABASE_URL_PROD`, by construction), so before this gate a dev server wrote localhost browsing into production analytics — measured at over 100 beacon pageviews on a single dev-work day.

## What it writes

The collector feeds **two lanes**; see [two-lane-model.md](./two-lane-model.md) for why they are separate and must stay that way.

**Anonymous lane** — public GET pageviews only, aggregate-first (#168):

- `analytics.page_request_counts` — every browser-shaped page request a function rendered, at every tier, confirmed or not, as a counter per (UTC day, templated route, edge country). No identifier, no path beyond the route. An instance folds its requests into counted entries and writes them to an Upstash list with one RPUSH per 30 s (`analytics/page-request-buffer.ts`, the bot lane's budget); the daily `page-requests-flush` job and the admin performance page drain the list into Postgres. Losses are stated, not hidden: an instance that ends before its next write loses up to one interval, Redis out of quota drops the entries, new keys past 200 per interval are dropped and counted in a warning, and a flush that crashes between insert and trim lands one batch twice.
- `analytics.events` — one row per pageview, with path, templated `route`, referrer, consent tier, and `debug_owner_id` when a debug cookie is present. Written **only at the `analytics` tier**: by the render, or by the landing ping of a page served as a file, already confirmed. **Below that tier** a render writes only the counter, no script sends anything, and a page served as a file is not counted — so a visit below consent leaves no row, no session and no visitor hash (#197).
- `analytics.sessions` — one row per session, updated on each event. Carries the counting model's two classification columns: `human_confirmed_at` (set once when client-side JS corroborates the session — see "Confirmation" below) and `ip_class` (connection origin, computed once by containment against `analytics.datacenter_ip_ranges`; the IP is compared and never stored). `debug_owner_id` on sessions is the PERMANENT copy of debug attribution — unlike `paired_admin_user_id`, which the cleanup reaper clears 2h after pairing — and every aggregate excludes on it.

## Confirmation — the counting line

`isBrowserNavigation` is a prefilter, not a bot defense: header-copying crawlers pass it freely (`curl-impersonate` ships the accepted header shape by default; one production week recorded 588 of 612 "visitors" with zero JavaScript execution). The number that holds is corroboration:

- At the `analytics` tier only, the root layout issues a per-document-load token (`analytics/confirm-token.ts`, HMAC-bound to the connection's address and browser, 10-min TTL, no visitor id derived); below it no token is issued and no hash computed.
- `confirm-ping.ts` POSTs it once to `/api/analytics/journey/confirm` at min(1.5s, first interaction) — early on purpose; unload-time beacons lose ≥9%. Consent is read when the ping leaves, so a withdrawal in the meantime stops it.
- The endpoint answers only at the `analytics` tier, verifies the token and sets `human_confirmed_at` on the cookie session the render wrote. A ping resent after a back-forward cache restore carries `?restored` in the URL. Error pages send no ping. Landing, journey and telemetry batches confirm too.
- Dashboards headline CONFIRMED sessions; unconfirmed traffic is reported alongside (never merged, never deleted). Below consent it exists only as rendered-request counters, so every confirmed session is a consented one, and the `ip_class` ranking and unconfirmed visitor counts cover consented sessions only. Consent coverage (consented ÷ confirmed sessions) therefore tends to 100 % as rows from before #197 age out of the 60-day window. The initial `enter` navigation is no longer enqueued by the SPA beacon — that page load is the server hook's row, and both client and server now enforce it (the double count this fixed produced 72 duplicate pairs in one week).

**Authenticated lane** — `/account/*` and `/desk/*`, only when a session exists and only at the `analytics` tier (an account is not consent):

- `analytics.user_events` — keyed by `user_id`, FK-cascading to `auth.user`; `user_surface` says which area (`account` · `desk`).

`/admin` is recorded by **neither** lane. Eligibility is decided in one place, `analytics/collect-policy.ts`, which the server hook and both beacon endpoints import — they previously disagreed, and client-side navigations into authenticated areas leaked into the anonymous lane as a result.

Deferred writes are wrapped in `waitUntil()` from `@vercel/functions`. This is load-bearing rather than decorative: on Vercel the function may be frozen the moment the response is returned, so a bare un-awaited promise silently loses an unbounded share of events.

## Consent gating

The collector reads the tier from `CONSENT_COOKIE` (`v10r_consent`). There are **two tiers**, `necessary` and `analytics` — a former `full` tier was removed because nothing gated on it while the banner promised it granted more.

**The `_v10r_sid` session cookie** writes to terminal equipment and is not strictly necessary, so under TDDDG §25 / ePrivacy Art 5(3) it needs `analytics` consent:

- `analytics` tier → set/read `_v10r_sid` (httpOnly, secure, 30-min sliding window).
- `necessary` tier → touch no cookie, actively delete a stale one from a prior grant, and derive the session id as `hash(visitorId + UTC day)` (Plausible/Fathom pattern, rotates at UTC midnight).

Session counting therefore works at both tiers without writing to the device.

**Referrer** is recorded only at the `analytics` tier.

An old `full` cookie value parses to `necessary`, not to `analytics` — the visitor consented to a description of the processing that no longer exists, so they are asked again rather than silently credited.

## Server-side enrichment

`analytics/enrich.ts` fills three columns that were previously always NULL in production. The tier split is legal, not stylistic:

- **`country`** — from `x-vercel-ip-country`, derived from the *connection* at the edge. No terminal-equipment access, so it is collected at **every tier**. Validated to `char(2)`; `ZZ` is discarded rather than stored as a country.
- **`device` + `browser`** — parsed from the User-Agent, which reports terminal configuration, so **`analytics` tier only**. Deliberately coarse: family only, never a version number. iPadOS 13+ Safari reports as Macintosh and is counted as desktop — telling it apart needs a touch-points or screen probe, which is exactly the entropy this subsystem refuses to add.

`upsertSession` backfills these when they become known mid-session, but never wipes a value already lawfully collected.

## Custom events and the cardinality budget

`analytics/event-schema.ts` is a **closed allowlist**. An event name not listed is dropped at ingest; a property key not listed for that event is stripped. Cardinality — not row count — is what kills hand-rolled analytics, and the damage is invisible until dashboards are already slow.

Two bounds:

- **Path templating at write time.** `route` stores `/blog/[slug]`, derived from SvelteKit's `event.route.id`. Aggregates group by `route`, so publishing more content cannot degrade the dashboards. `path` stays raw for detail views.
- **Declared value domains.** Enums, length caps, and integer ranges per property. Out-of-range integers are clamped rather than dropped — an outlier is still a real observation.

Allowed events: `rage_click`, `dead_click`, `scroll_depth`, `form_abandon`, `engagement`, `command_invoked`. `form_abandon` records which field was last touched and **never its content** — that is the line between behavioural data and potentially Art 9 data. `command_invoked` records a UI command label and the door it came through (`menu` · `sheet` · `shortcut` · `palette` · `context-menu` · `bar`) — the evidence a menu review needs (which rows are daily, whether the expert path is used); the label is a closed vocabulary from the composed menus, never a search query or a file name. Nearly all of these come from `/showcases/desk`, so they land in the **authenticated** lane and are read by `getCommandUsage()` on `/admin/analytics/human` (the *Commands* card).

## Client telemetry

`src/lib/analytics/telemetry.ts`, ingesting at `/api/analytics/journey/collect`:

- **Web Vitals with the attribution build** — LCP, INP, CLS, TTFB, FCP, each reporting the element responsible. A bare INP number says something is slow; attribution says which button. Dynamically imported, so the larger attribution bundle never sits on the critical path. Surfaced at `/admin/perf`.
- **Engaged time** via `visibilitychange`, not wall clock — a hidden tab contributes nothing.
- **Rage and dead clicks** — the aggregate signals session replay is normally used to hunt for, obtainable without recording anyone's screen.
- **Scroll depth**, bucketed to quartiles.
- **Uncaught errors and unhandled rejections**, message only, capped — never a stack, which can carry URLs and enclosing-scope values.

Consent is checked at push time **and re-checked on flush**, for signed-in users too, and the queue is discarded on withdrawal: a visitor who revokes mid-session must not have buffered events delivered afterwards. The SPA beacon follows the same rule.

The SPA beacon (`journey-beacon.ts`) handles bfcache restores via `pageshow` + `event.persisted`. Without it, back-navigation is an invisible pageview. Both it and the telemetry queue flush on `pagehide` and on `visibilitychange`, never on `unload` — registering `unload` would make the page bfcache-ineligible for no benefit. Both transports share the same ~64 KiB keepalive quota, so `fetch(keepalive)` is a fallback delivery path, not extra headroom.

## Daily rollup

`analyticsRollup()` aggregates yesterday's events into `analytics.daily_page_stats`. Both derived metrics were rewritten because both were wrong:

- **Duration** was wall-clock elapsed ÷ page count, which counts a tab left open over lunch as deep engagement. It now reads real engaged time from `engagement` events.
- **Bounce rate** was `page_count = 1`, which was doubly broken — the SPA beacon never advanced `page_count`, and a four-minute read is not a bounce. It is now a single-page session that also failed to clear a 10-second engagement threshold.

Today's events appear in the live feed immediately but not in the trend chart until the next rollup.

## Funnels

`/showcases/analytics/funnels` counts `count(distinct session_id)` per step in one grouped query. Session-level dedup means a reload mid-funnel is still counted once. The naive alternative — counting each step independently and joining — mixes cohorts across time and inflates conversion.

## Journeys

The Neo4j journey graph was **retired**: it was fed by a seed function with zero callers, so the Sankey rendered stale demo data while claiming to show real journeys. `/showcases/analytics/journeys` now computes page-to-page transitions in Postgres with a `LEAD()` window function over consecutive pageviews in a session, and reads entry/exit pages straight off `analytics.sessions`.

Presented as a ranked table rather than a flow diagram, deliberately: aggregate path diagrams merge visitors with opposite experiences into one indistinguishable ribbon, which looks explanatory without being able to answer "who, and why".

## Retention

One job, `analyticsCleanup()`, covers everything — Vercel Hobby rejects sub-daily crons and fails the *whole deployment* when it sees one, so extra retention jobs would each cost a scarce daily slot.

| Table | Window |
|---|---|
| `visitor_day_salts` | through its UTC day; the sweep removes any older than a day (#198) |
| `events`, `sessions` | 60 days |
| `user_events` | 180 days (or immediately, via FK cascade on account deletion) |
| `consent_events` | ~13 months (Art 7(1) demonstrability); no visitor key since #198 |
| `bot_hits` | 180 days |
| `page_request_counts` | 365 days |
| `daily_page_stats` | 365 days (`ANALYTICS_AGGREGATE_RETENTION_DAYS` — enforced since 2026-08; the constant existed unenforced before) |
| `pairing_codes` | 1h after expiry / 7d after consumption |

## Live feed

`/showcases/analytics/live` streams over SSE from `/api/analytics/stream`. **The events shown there are synthetic**, generated by `showcases/analytics/synthetic-event.ts`. Production pageviews land through the collector like every other page. The endpoint is unauthenticated, so it carries its own limits and the page never asks for more than a bounded amount of origin time.

- **Server** (`server/showcases/live-analytics/stream.ts`): 10 connects per IP per minute, 100 open streams per function instance (a per-instance ceiling, not a global one), and a 55 s deadline under the function's 60 s `maxDuration`. At the deadline the stream sends `{"type":"end"}` and closes itself, so the client can tell a finished demo from a failure.
- **Client** (`showcases/analytics/live-stream-session.ts`): one stream at a time. `end` stops the demo; continuing is a button, never automatic. A failed or dropped stream is retried with exponential backoff and jitter (1–2 s, 2–4 s) until three streams have run for that start, then the page shows a labelled local simulation, which costs no origin work, and a button to try again. A hidden tab closes its stream and resumes when it is visible again.
- **Bound**: one start costs at most 3 function runs and 165 s of stream time; an idle visible tab costs one 55 s run and then nothing. Before #202 a tab left open reconnected every ~58 s for as long as it stayed open (~62 runs and ~57 min of stream time per hour).

## Related

- [two-lane-model.md](./two-lane-model.md) · [legitimate-interest.md](./legitimate-interest.md) · [dpia-screening.md](./dpia-screening.md)
- [../../stack/capabilities/gdpr.md](../../stack/capabilities/gdpr.md) — consent tiers and privacy rationale
- [../architecture/jobs.md](../architecture/jobs.md) — rollup and cleanup jobs
