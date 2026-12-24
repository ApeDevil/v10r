# The minimum infrastructure footprint

What one production build can do with files only, with functions and no service, and with the
services beside it. EE-11 (#416) of Engineering Extremes (#397), for the records `deployment-target`
and `scale-appropriate-architecture`. No live infrastructure was changed or called.

**Result.** 356 of the 521 published addresses need no function: 321 are files and 35 are redirects
in the routing table. Functions with two secrets and no service add Atlas search, form validation
and the public Pattern MCP. Postgres is the one service most of the rest waits for. Redis adds two
things a visitor could notice here: the cache showcase, and limits that hold across instances.

**Decision.** Keep the wired target (files plus functions). Start a project adapted from v10r at
the smallest row below that has the capability it needs, and leave Redis out until several
instances must share a limit.

```bash
NODE_ENV=production bun run build
bun run cost:footprint [--json <file>]   # about 25 s; needs bun and redis-server on the PATH
```

The check fails when a capability is not served from exactly the configuration `capabilities.ts`
declares upwards, when a spent limit is shared without Redis or not shared with it, when a required
variable turns out not to be required, or when a page fails with every service present.

## The configurations

All four run the same `.vercel/output`, routed by its own table (`buildOutputSite` of the crawl
check), each in its own process with only the variables listed.

| Configuration | Runs | Variables set by hand |
|---|---|--:|
| `static-only` | files and the routing table | 0 |
| `minimal-dynamic` | plus functions | 2: `ALTCHA_HMAC_KEY`, `ENCRYPTION_KEY` |
| `without-redis` | plus Postgres and mail | 11 |
| `full-service` | plus Redis | 13 |

Postgres is PGlite with the repository's schema and seed behind Neon's SQL-over-HTTP protocol. Redis
is a real `redis-server` behind Upstash's REST protocol. Mail is a stand-in that keeps the message.
Object storage, Neo4j, AI providers, push, chat channels and the external service have no local
stand-in, so `full-service` means every service in this list, not every one the app can use.

## Capability

Words as in the scale doctrine: served, degraded, refused, unsupported.

| Capability | static-only | minimal-dynamic | without-redis | full-service |
|---|---|---|---|---|
| Read a page in three languages; quick search | served | served | served | served |
| Atlas search; server form validation | unsupported | served | served | served |
| Public Pattern MCP | unsupported | served, its telemetry is lost | served | served |
| Search documents and posts together | unsupported | degraded: no posts | served | served |
| Blog; feedback | unsupported | refused (500) | served | served |
| Sign in by mailed code; keep a preference | unsupported | refused | served | served |
| Daily jobs | unsupported | refused | 16 of 17 | 16 of 17 |
| Live relational showcase | unsupported | refused, the page says so | served | served |
| Live cache showcase | unsupported | refused, the page says so | refused, the page says so | served |

The seventeenth job, `blog-orphan-reaper`, needs object storage.

| Of the 55 English pages a function answers | As with every service | With less | Failed |
|---|--:|--:|--:|
| static-only | 0 | 0 | 55 |
| minimal-dynamic | 35 | 12 | 8 |
| without-redis | 51 | 4 | 0 |

The eight failures are the blog, the sign-in page, the four cycle pages, jobs and workers. Compared
is the text and form fields of the main region, with numbers and generated ids masked.

## Fallback limits

- **Limits count per instance without Redis.** After 30 captcha challenges on one instance, a second
  instance answers the next request with 200; with Redis it answers 429. The bound is then the
  limit times the number of instances.
- **Two more Redis duties have a weaker local form**, read in code and not run here: a captcha solution is
  single-use per instance (`abuse/altcha.ts`), and a revoked session can stay valid for the
  lifetime of its cookie cache (`auth/revocation.ts`).
- **A preference saved before the account has a preferences row is lost**, with every service too:
  `POST /api/preferences` only updates the row, which a visit to a signed-in page such as
  `/account/settings` creates, yet answers 204.
- **An unset database is not recognised as unset.** The driver falls back to `localhost`, so each
  query is attempted and fails. Pages that catch the failure say so; the others answer 500.
- **Both required variables stop the functions at import.** There is no reduced mode without them.

## Cost drivers

Counted here per use, on a warm instance. Money and allowances belong to `cost:daily` and the scale model.

| Part | Grows with | Counted |
|---|---|---|
| Files | requests and bytes | 321 addresses, no run |
| Functions | runs, CPU, stored bundles of each retained deployment | 0.239 GB of bundles per build; one run per page |
| Postgres | time awake, then queries | 39 statements for the 55 pages; sign-in 17; daily jobs 84 |
| Redis | commands | sign-in 8 requests; feedback 1; Atlas search 1 |

A statement also wakes a scale-to-zero database, so spreading few queries over a day costs more than many at
once ([scale doctrine](../../../docs/foundation/scale-appropriate-architecture.md)). `static-only`
has neither standing cost nor bundles.

## Limits

- Base b6db0a2, Node 22, three runs with the same counts and outcomes. In one of them the relational showcase
  page counted as different, because a latency printed without decimals; decimals are masked since.
- Lab only: Vercel's router, cold starts, real provider latency and quotas were not exercised.
- `static-only` still uses the routing table Vercel reads. Another file host needs its own form of
  those routes for clean addresses, languages and headers.
- PGlite has one connection, so nothing here speaks about concurrency. A transaction over a WebSocket would fail
  the run; none of these capabilities opens one.
