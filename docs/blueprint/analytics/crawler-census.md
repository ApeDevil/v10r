---
draft: true
---

# Crawler census: the platform's view of who fetches the site

Started 2026-12-20 for a six-month study (to 30 June 2027) whose premise is that crawlers are
this site's first users: they arrive before people, they read every address a page links, and
in December 2026 three of their waves were the largest cost the site has had.

## Why the data comes from Vercel

Most pages are prerendered files. A file is served by the CDN and no app code runs, so the
first-party bot lane (`analytics.bot_hits`) never sees who fetched it, and it also drops hits
while Redis is unavailable. The platform records every request, files included. The census
reads those records once a day and keeps a summary in the app's own database, where
Admin › Analytics › Crawlers shows it.

## What one run reads

The standalone job `crawler-census` (`src/lib/server/jobs/crawler-census.ts`) runs at 04:50 UTC,
five minutes after `bot-ranges-refresh`, so Neon is already awake. It covers the 24 hours that
end at the last full hour (04:00 UTC) and makes at most 40 platform reads inside a 45-second
budget (`src/lib/server/crawler-census/census-take.ts`):

- one hourly series of the request count, which is exact;
- eight top lists of 50 (path, user agent, network, country, TLS fingerprint, verified bot,
  unverified bot category, firewall action);
- one page of at most 1,000 request records per hour. Each hour's records are weighted up to
  that hour's exact count and folded into bounded tables (200 keys each): caller, category,
  address family (route, or path plus sorted query parameter names), host, delivery, cache,
  status class, country, edge region, method and firewall action.

Vercel's runtime logs reach back one day on Pro, so the window ends at 04:00 UTC and not at the
08:00 UTC billing-day boundary; a census day is shifted four hours from a billing day.

A source that refuses (HTTP 401–403, for example when a plan does not include it) is recorded as
`refused` and not asked again in that run. The row stores which sources were read, refused,
failed or skipped, so the admin page says what a day's numbers rest on.

## Cost

One function run a day, under the cron route's 60-second ceiling, with no added Neon wake. The
reads are free API calls; no drain, no Observability Plus and no paid plan is used.

## Privacy and retention

No address is asked for or kept: the record fields exclude the client IP, and address literals in
paths and top-list values are replaced with `[address]`. Network names, countries and user
agents describe software and operators, not visitors. Rows age out after 400 days
(`retention/schedule.ts`, rule `crawler-census`).

## Setup

Three production environment variables: `CRAWLER_CENSUS_TOKEN` (a Vercel access token scoped to
the team), `CRAWLER_CENSUS_TEAM_ID`, and `VERCEL_PROJECT_ID`, which the platform sets itself.
The table `analytics.crawler_census` needs the runtime-role grant in
`scripts/db/changes/poe-stage-8/runtime-role.manifest.sql`.
