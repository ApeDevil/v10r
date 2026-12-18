# Production acceptance

How a release of `v10r` is checked before, during and after it reaches production, how it is
watched, when it is stopped and how it is undone. Written for the restoration that follows the
December 2026 pause ([cost-safety.md](./cost-safety.md)), and kept for every later release.

Nothing on this page has been run against production. It is a procedure for a person to follow
after a separate decision to restore; the evidence it rests on is local (§ Evidence).

**Who does what.** Every step below that touches Vercel, a provider console or maki is the
owner's. An agent builds and verifies locally and prepares the release; it never deploys,
unpauses, or changes billing, firewall or provider settings.

## 1. Before the release

Done in this order; stop at the first step that fails.

1. **Prerequisites** — every item of [cost-safety.md §11](./cost-safety.md#11-before-unpausing),
   including the open `SITE_DAILY_TOKEN_CAP` decision. They are not repeated here.
2. **The commit.** `main` holds the change; note its SHA. The tree is the one `vr dp` will build.
3. **Dry run on maki.** `vr down && git switch main && git pull --ff-only && vr dp --dry-run`:
   install, `validate:deploy`, production build; nothing is uploaded.
4. **Readiness probe on that build.** Serve `.vercel/output` and replay the hostile and ordinary
   cases against it, with the databases unset so every dependency fails:

   ```bash
   set -a; . ./.env.placeholder; set +a; export VERCEL=1 VERCEL_ENV=production
   node --experimental-strip-types scripts/perf/serve-build-output.ts --port 4180 &
   node --experimental-strip-types scripts/perf/readiness-probe.ts --origin http://localhost:4180
   ```

   It exits 0 when every case answers where it should (file, function or route) with the
   expected status and cache header, and prints the function runs, bytes and CPU per group.
   Compare with § Evidence; a page that moved from `file` to `function` is a cost change.
   `VERCEL=1` keeps the in-process job schedulers off, as on the platform; `VERCEL_ENV=production` serves the production `robots.txt`.
5. **Watchdog run** against the current bill (cost-safety §11.3). It reports and never pauses.

## 2. The release

1. Firewall: Attack Challenge Mode on for the restoration window (cost-safety §11.4).
2. `vr dp` on maki. It refuses to upload unless HEAD equals `origin/main` and the gate passes.
3. Unpause the project (dashboard or `POST /v1/projects/<id>/unpause`). Vercel's documentation
   says the production deployment resumes within minutes without a redeploy. Whether a
   deployment created while the project is paused becomes the one served on unpause is **not
   stated** there: check in the dashboard that the production alias points at the SHA from step 2
   before unpausing, or deploy after unpausing with Attack Challenge Mode on.

## 3. After the release

About fifteen requests in all, by hand, from one machine. Never the probe, the crawl tool or a
load generator against production.

| Request | Expected |
|---|---|
| `curl -sI https://www.v10r.dev/` twice | `200`; the second carries `x-vercel-cache: HIT` (or `PRERENDER`) |
| `curl -sI https://www.v10r.dev/ontology/agentic-architecture` | `200`, `HIT`/`PRERENDER` |
| `curl -sI -H 'cookie: better-auth.session_token=junk' https://www.v10r.dev/` | the same file, cached: junk sessions never reach a function |
| `curl -sI https://www.v10r.dev/en/ontology` | `308` to `/ontology` |
| `curl -sI -A GPTBot 'https://www.v10r.dev/ontology?perspective=wheel&q=x'` | a redirect to `?perspective=wheel`: reader state is not a crawler's address |
| `curl -sI 'https://www.v10r.dev/ontology?perspective=nonsense'` | `308` to `/ontology` |
| `curl -sI 'https://www.v10r.dev/ontology?perspective=wheel'` | `200` from a file: `x-vercel-id` with one hop, `HIT`/`PRERENDER` on the second request |
| `curl -sI https://www.v10r.dev/robots.txt`, `/llms.txt`, `/sitemap.xml`, `/sitemap-pages.xml` | `200`, served as files (`HIT`/`PRERENDER`); `robots.txt` names the `Sitemap:` and is not `Disallow: /` |
| `curl -sI https://www.v10r.dev/sitemap-blog.xml` | `200`, `s-maxage` present, `HIT` on the second request |
| `curl -s https://www.v10r.dev/_app/version.json` | the value in maki's `.vercel/output/static/_app/version.json` from step 2: production serves that build |
| Vercel → Settings → Cron Jobs | the two crons of `vercel.json`, once a day each |
| Sign in once, open `/account`, sign out | works; the only check that needs the database and Better Auth |

The served build is the routing table the probe replayed; a page that answers `MISS` on every
repeat, or a file page that answers from a function, is a regression to stop on (§5).

## 4. Watching spend and usage

For the first day, at 15 minutes, 1 hour, 6 hours and 24 hours after unpausing, then daily for a
week. Each look is read-only.

| Where | What | Healthy |
|---|---|---|
| Vercel → Usage, this project | Function invocations, Active CPU, Fast Origin Transfer, CDN requests | invocations a small fraction of CDN requests; no step change between looks |
| Vercel → Observability → top paths (if available on the plan) | which paths run functions | dynamic pages and APIs only; no file page |
| Watchdog report (maki), billing per day | this project's invocations and spend | no step change between days; the credit is spent, so usage is billed daily |
| Upstash console | daily commands | below the free quota; once it is spent, runtime logs show one suspension line per probe, not per request |
| Neon console | compute hours | inside the free allowance; the endpoint still reaches scale-to-zero |
| AI providers (AI Studio, Groq console) | requests and tokens | under the free quotas; 429s are acceptable, charges are not |

Billing data trails traffic (Vercel usage and Gemini spend caps by minutes); the watchdog and these
looks react late by construction.

## 5. When to stop

Pause the project ([cost-safety.md §10](./cost-safety.md#10-stopping-a-project-by-hand)) at once,
before diagnosing, on any of:

- any on-demand charge beyond the plan credit, or a watchdog report proposing a pause. Not followed
  while the credit is spent and usage is billed daily: decision D6 (cost-safety §12);
- function invocations rising faster than CDN requests between two looks, or above about
  10,000 an hour for a site with no known campaign (the December crawl ran at about 200,000);
- a file page (docs, ontology, showcase hub) answered by a function on repeat;
- one path, or one client, taking most invocations;
- Upstash, Neon or an AI provider reporting quota exhaustion for this project's traffic.

Pausing is the first action; Attack Challenge Mode alone still lets traffic that solves the
challenge through. Unpausing again is the owner's decision after the cause is fixed.

## 6. Rollback

| What went wrong | Undo |
|---|---|
| Cost or abuse | pause (§5); nothing else is fast enough |
| The release misbehaves, cost normal | Vercel → Deployments → *Instant Rollback* to the previous production deployment; then the code rollback of [shipping.md](./shipping.md#rollback) and `vr dp` |
| Data | the CED programme changed no schema; a release that does follows [cloud-database-changes.md](./cloud-database-changes.md), whose rollback is its own |

## What this procedure cannot show

- The routing replay is the Build Output API as documented, run on one machine. Vercel's router,
  CDN cache, regions, concurrency and billing are not reproduced; § 3 is the first time they are seen.
- Per-instance budgets (render budgets, limiter fallbacks, the AI outage allowance) multiply by the
  instances Vercel runs, which only production shows.
- Pages that read Postgres, Redis, Neo4j or R2 were exercised only with those dependencies failing;
  the healthy path with data was not walked (§ Evidence).
- No amount here is a cap. Vercel Pro has none; see cost-safety, "What this does not guarantee".

## Evidence

Recorded for CED-08 (issue #39), December 2026, on the build of the branch that added this page.
The measured cases and their cost are in [cost-exposure-inventory.md](../../foundation/cost-exposure-inventory.md#local-readiness-evidence).
