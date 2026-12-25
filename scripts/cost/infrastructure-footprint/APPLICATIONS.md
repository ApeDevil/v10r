# The least infrastructure for three kinds of application

What a static reference, an authenticated editor and compute-heavy work need from this build, what
still works when a service fails, and where accounts and cost begin. EX-31 (#535) of Engineering
Excellence III (#506). It extends [the footprint of one build](./README.md) (#416). No live service
was called and none was added.

**Decision.** Pick the row by what the application does. Add a part only for a capability in its row.

| Application | Smallest configuration | Services | Variables | Third-party accounts |
|---|---|---|--:|---|
| Static reference | `static-only` | none | 0 | a file host |
| Compute-heavy, in the visitor's browser | `static-only` | none | 0 | a file host |
| Authenticated editor | `without-redis` | Postgres, mail | 10 | function host, Postgres, mail |
| Compute-heavy, on the server for programs | `without-redis` | Postgres, mail | 10 | function host, Postgres, mail |

- **Run heavy work in the browser first.** Browser and server built the same model file, byte for
  byte, and the browser needed no service. Use the server only for callers without a browser.
- **Leave Redis out of all four.** It changed no essential capability. Add it when several instances
  must share a limit.

```bash
NODE_ENV=production bun run build
PLAYWRIGHT_CHROMIUM_EXECUTABLE=/opt/pw-browsers/chromium \
  bun run cost:footprint:applications [--json <file>]   # about 80 s; bun, redis-server, Chromium
```

Leave the variable out where Playwright has its own browser. The check fails when an application is
not served from exactly its declared configuration upwards, when a service declared needed is not,
when an outage costs more or less than declared, when work does not resume after one, or when
browser and server build different files.

## Essential capabilities

`postgres-only` and `mail-only` leave one of the editor's two services out.

| Application | Essential capability | static-only | minimal-dynamic | postgres-only | mail-only | without-redis | full-service |
|---|---|---|---|---|---|---|---|
| Static reference | Read in three languages; quick search | served | served | served | served | served | served |
| | Reach all 673 docs and Atlas addresses by their links | served | served | served | served | served | served |
| | Read without scripts; read as Markdown from an index | served | served | served | served | served | served |
| Editor | Sign in by mailed code | unsupported | refused | refused | refused | served | served |
| | Create, save, open again | unsupported | refused | refused | refused | served | served |
| | Refuse a save over a newer version | unsupported | refused | refused | refused | served | served |
| | Keep it from others; sign out | unsupported | refused | refused | refused | served | served |
| Compute, server | Let a program use an account | unsupported | refused | refused | refused | served | served |
| | Build a model; refuse one over the limits | unsupported | refused | refused | refused | served | served |

In `postgres-only` everything after sign-in is refused only because nobody can sign in. An
application whose people sign in with a passkey or an external provider may not need mail; that was not run.

Compute in the browser, in Chromium, from a server without functions: build a model and download
it, build a changed one with the connection cut, refuse one over the limits. No address was missing.

## Degraded modes

The service is configured and stops answering, then comes back.

| Lost | Editor | Compute on the server |
|---|---|---|
| Mail | Open sessions keep reading and saving. Nobody new gets in. | Programs that have a token keep building. |
| Postgres | Nothing works. The saved text is there afterwards and saving goes on. | Nothing works: the account is checked on every call. |
| Redis | Everything here works. Limits count per instance. | As the editor. |

| Missing in the browser | Compute in the browser |
|---|---|
| Connection, after the first build | Goes on building |
| WebGL | Same file, no picture, and the page says so |
| The WebAssembly file | Builds nothing, and the page says so |

- A static reference has no service to lose. Without functions it lacks the Atlas search, the
  blog, feedback and a page for unknown addresses (the host answers a bare 404).
- With no mail key, the request for a code still answers 200. The visitor waits for a mail that never comes.
- What an open editor page keeps during an outage is browser work and was not run here; see
  [three ways to hold an edited document](../../../pattern-library/bench/state-architectures/README.md).

## Account boundary

- **Every one of the editor's variables is needed, except `CRON_SECRET`.** Each was left out once.
  Without `CRON_SECRET` the clean-up jobs do not run.
- **Four of them need no account.** The GitHub and Google values may be made up when nobody signs in
  that way, but sign-in does not work while one is unset. This is a setup trap for an application adapted from here.
- A program reaches server compute only through somebody's account: without a token the answer is 401 and nothing is built.

## Cost boundary

Counted on a warm instance. CPU includes the local Postgres, so it is an upper estimate for the function.

| One use | Function runs | Statements | Redis requests, if present | CPU |
|---|--:|--:|--:|--:|
| Sign in | 3 | 17 | 9 | |
| Save a sheet | 1 | 4, and a transaction of 5 | 2 | 26 to 70 ms |
| Let a program use an account, sign-in included | 7 | 59 | 11 | |
| Build a small model on the server | 1 | 1 | 4 | 30 to 38 ms |
| Read a page, or build a model in the browser | 0 | 0 | 0 | the visitor's |

What ends or costs first. Derived from published allowances and the rates in
[`daily-rates.json`](../daily-rates.json); none of it is a bill.

| Application | First boundary |
|---|---|
| Static reference, compute in the browser | Requests: 1 million a month are included on Vercel's Hobby plan and on Pro with the Flat Rate CDN. The visitor's device pays for the compute. |
| Editor | **Neon's free compute**: 100 CU-hours are 400 hours awake at 0.25 CU, about 13 hours a day. The hours are shared, so ten people writing at once cost what one does. Then the database stops until next month. |
| | **Mail**: Resend's free plan sends 100 a day and 3,000 a month, so about 100 sign-ins by code a day. |
| | Functions: about $0.003 to $0.011 for 1,000 saves. |
| Compute on the server | **CPU for each build.** One is stopped at about 8 seconds, checked between operations, so 1,000 at that limit cost about $0.41 in CPU. That is also one account's daily allowance. The number of accounts is not limited, and without Redis each instance counts for itself. |
| | Hobby's 4 CPU-hours a month are 1,800 builds at that limit. |

- Work longer than a function may run (Vercel: 300 seconds on Hobby, 800 on Pro) is unsupported here. It needs a
  host that keeps running, which is a standing cost and a decision of its own.
- The first euro is fixed: Vercel Pro is $20 a month. Whether a given use may stay on Hobby was not settled from the pages read.

## Limits

- Lab only, on one machine and base dbcd919, Node 22. Provider routing, cold starts, latency, quotas
  and concurrency were not exercised. The configurations and stand-ins are those of [README.md](./README.md).
- The editor is this repository's sheet interface, called as the page calls it. The Desk's screens were not driven.
- The model is small. A heavier one costs more CPU; only the 8-second limit bounds it here.
- Times ran beside other processes and vary by a factor of two. Counts and outcomes were the same in three runs.
- Transactions run over a stand-in for Neon's WebSocket. PGlite has one session, so a transaction makes everybody else wait.
- "Same file" was shown for one model in Chromium and Node.

## How it was checked

Four wrong claims were planted: a smallest configuration one step too large, two outage lists that
kept too much or too little, and another model on the server. Each made the check fail with an error naming it.

## Sources

Read on 25 December 2026, some as stored copies:
[Vercel Hobby](https://vercel.com/docs/plans/hobby),
[function duration](https://vercel.com/docs/functions/configuring-functions/duration),
[Resend quotas](https://resend.com/docs/knowledge-base/account-quotas-and-limits). Neon, Vercel Pro and the
CDN allowance as in [the monthly model](../monthly-demand/README.md).
