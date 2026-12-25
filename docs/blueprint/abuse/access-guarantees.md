---
draft: true
---

# Access Guarantees and Migration Readiness

What each kind of caller may reach, what that costs, what is promised to stay, and what would
have to happen before anything changes. It closes program #324 (pieces #329 to #358) and is the
one place that states the access picture across reading, the hosted MCP surfaces and the local
ones. The mechanisms are owned elsewhere and only linked here:
[resource-entitlement.md](./resource-entitlement.md) (classes and allowances),
[authorized-pattern-mcp.md](../architecture/authorized-pattern-mcp.md) (the authorized surface),
[mcp-authorization.md](../architecture/mcp-authorization.md) (the authorization server),
[hosted-mcp.md](../architecture/hosted-mcp.md) (public, private and administrator surfaces),
[`mcp/local/README.md`](../../../mcp/local/README.md) (the offline package).

**No cutover is announced or scheduled.** Every existing anonymous endpoint keeps working as it
does today. The authorized Pattern MCP is an addition that is switched off. Sign-in is not
required for anything that is anonymous today, no endpoint is retired, and none of that changes
without a separate owner decision.

Read on 23 December 2026, 12:50 UTC: production serves `7ffb5b8`
(`https://www.v10r.dev/_app/version.json`), which contains #336, #337, #338 and the connection
guide on `/showcases/mcp`. One anonymous `GET` each of `/api/mcp/patterns` and its resource
metadata answered 404: the authorized surface is deployed and off. This record itself is newer
than that deploy.

## Status words

| Word | Meaning here |
|---|---|
| implemented | the code is on `main` |
| tested | an offline test in `validate` or `validate:build` holds it; no provider, no production |
| deployed | production serves it (the commit above contains it) |
| verified | a person ran it against the real thing and recorded the result |
| off | implemented, and answers 404 or refuses until a switch is set |

A stronger word never follows from a weaker one. "Tested" says nothing about a real client.

## Guarantees

1. **Reading is open and costs no function.** Pages, documentation, Markdown, the search shard,
   `llms.txt` and the sitemaps are files for every caller, crawlers and signed-in readers
   included. Tested: `bun run cost:access` (517 published addresses, 576 file answers, every
   other address a declared dynamic route inside its declared service work).
2. **The anonymous Pattern MCP stays.** `POST /api/mcp/public` serves the nine read-only tools
   without an account, 60 requests a minute per address. Clients that cannot do OAuth keep it.
3. **Authorized access is asked for, never assumed.** The authorized surface needs the account's
   consent to that application for `mcp:patterns:read`. An earlier consent to another service
   does not cover it.
4. **Revocation is immediate.** A revoked application or a suspended account is refused on its
   next call; liveness is read on every call and never cached.
5. **No tier is unlimited and nobody bypasses.** The owner's own account draws from the same
   pools. The machine bearers never open the authorized surface and an OAuth token never opens
   theirs.
6. **Metered optional work fails closed.** When the shared counter cannot be charged, the call is
   refused with 503 and no tool runs. Sign-in, recovery, consent and revocation never depend on it.
7. **More applications do not mean more allowance.** All applications of one account share the
   account's daily bound.
8. **The offline package has no account, no network and no telemetry**, and answers exactly as
   the anonymous hosted surface does at its snapshot.

## Entitlement matrix

Tiers are the caller classes of [resource-entitlement.md](./resource-entitlement.md). `trusted`
maps to `entitled`, which no request resolves to today.

| Surface | crawler | public (no account) | registered, with an authorized application | suspended | administrator |
|---|---|---|---|---|---|
| Public reading (files) | open | open | open | open | open |
| Declared dynamic pages | render budget | render budget | the account's own render budget | render budget | as registered |
| Pattern MCP, anonymous: `/api/mcp/public` | 60/min per address | 60/min per address | 60/min per address | 60/min per address | as public |
| Pattern MCP, offline package or repository container | unbounded, own machine | unbounded, own machine | unbounded, own machine | unbounded, own machine | the same |
| Pattern MCP, authorized: `/api/mcp/patterns` (**off**) | refused 401 | refused 401 | bounded: application, account and site pools | refused 401 on the next call | as registered, no bypass |
| MCP 3D: `/api/mcp/3d` | refused 401 | refused 401 | bounded (`MCP_3D_QUOTA`) | refused | as registered |
| v10r Lab: `/api/mcp/v10r-lab` | refused 401 | refused 401 | refused 403 | refused | owner account only |
| Private and administrator MCP | refused 401 | refused 401 | refused 401 | refused 401 | machine bearer only |
| Experience tools: `/api/mcp/experiences`, `/api/mcp/velociraptor` | anonymous gate | anonymous gate | anonymous gate | anonymous gate | as public |
| Connected applications: `/account/connections` | sign-in | sign-in | own applications, Revoke, usage on request | no session | as registered |

Not in the matrix because it does not exist: a trusted tier with a larger bound (#332 D2, D3). It
needs an audited, revocable grant set by an administrator and its own review.

## Where each surface stands

| Surface | implemented | tested | deployed | verified with a real client |
|---|---|---|---|---|
| Public reading as files | yes | `cost:access`, `cost:crawl` | yes | billing reads, #319 |
| `/api/mcp/public` | yes | `public/server.test.ts`, conformance lane | yes, still anonymous | in use by the owner's hosts (#309) |
| Repository container (stdio) | yes | `test:mcp` | not applicable | Claude Code (pattern-mcp.md) |
| Offline package `v10r-patterns-local` | yes | parity 82 calls, launcher and signature tests, `mcp:local:rehearse` | **not released**: no key, no distribution repository, no signed release | Claude Code 2.1.353 and Codex 0.179.0 connected to a rehearsal build in isolated configurations; no model turn, no other client |
| `/api/mcp/patterns` and its resource metadata | yes | 21 cost expectations, 16 seeded regressions, PGlite flow | yes, **off**: 404 read once | none |
| OAuth issuance controls | yes | zero calls when off; throttle, leases, caps, settle | yes, off by default (not observable from outside); limits unmeasured (`null`) | none |
| Consent page for the Pattern MCP (en, de, ru) | yes | PGlite action pipeline | yes, unreachable while the scope is not issued | none |
| `/account/connections`: reach, last active, Revoke | yes | PGlite, Chromium keyboard journey | yes | none against production |
| MCP 3D | yes | 29 PGlite cases | yes | ChatGPT, by the owner, 27 November; Claude untested |
| Declared crawler, sitemap and dynamic route ceilings | yes | `cost:access`, 6 seeded regressions | build-time only | not applicable |

Still anonymous, also once everything above is switched on: reading, `/api/mcp/public`,
the experience tools, protocol discovery documents, sign-in pages and the consent choice.

## Client setup

The exact resource address matters: `https://www.v10r.dev/api/mcp/patterns`, with `www` and no
trailing slash. Claude compares it with the address typed.

| Client | Anonymous hosted (today) | Authorized hosted (when on) | Local |
|---|---|---|---|
| Claude Code | `claude mcp add --transport http v10r https://www.v10r.dev/api/mcp/public` | the same command with `/api/mcp/patterns`, then `/mcp` and Authenticate; client ID metadata document | offline package or the container |
| Claude apps (web, desktop, phone) | add a connector with the public address | add a connector with the patterns address; registers dynamically, shown as self-declared | desktop only, through the offline package |
| Codex (CLI, IDE, ChatGPT desktop) | `codex mcp add v10r --url <address>` | the same, then `codex mcp login v10r`; client ID metadata document | offline package |
| VS Code (Copilot) | MCP: Add Server, HTTP, the public address | the same with the patterns address; returns by loopback `127.0.0.1:33418` or `vscode.dev/redirect` | offline package |
| Cursor | remote entry with the address | not examined | offline package |
| ChatGPT on the web | remote connector | not examined for this service | none: remote only |
| Copilot cloud agent, Copilot CLI, JetBrains, Eclipse, Xcode, Visual Studio | static address | **none**: no third-party OAuth documented | where the host starts local servers |

Only the Claude Code hosted command is stated on the site; other clients get the bare address,
because no other host has been run. Offline registration per client:
[`mcp/local/README.md`](../../../mcp/local/README.md). The authorized column follows each
vendor's documentation as read on 20 December 2026 (#330) and our server's offline behaviour
(13 cases); none of it was run in a client.

## Local or hosted

| | Hosted, anonymous | Hosted, authorized (off) | Offline package | Repository container |
|---|---|---|---|---|
| Setup | one address | address, sign-in, consent | Node 22, one signed download | clone and Podman |
| Account | none | required | none | none |
| Our cost per call | one function, one Redis request (billed per command in the script) | one function, one Neon read, one Redis request | none | none |
| Our cost otherwise | none | none | none (GitHub serves the release) | none |
| Bound | 60/min per address | application 500/day, account 1,000/day and 30/min, site 10,000/day (placeholders) | none | none |
| Freshness | each deploy | each deploy | the installed snapshot, updated by hand | `git pull` |
| Interactive `explore_patterns` view | yes | yes | text only | text only |
| Clients without local processes | yes | if they support OAuth | no | no |
| What we learn | one row per call, no identity | nothing per call | nothing | nothing |

Choose hosted for a first try and for remote-only hosts, the offline package for daily use from
a coding agent once it is released, and the container when working on this repository.

## Limits

**Enforced constants (code).** `/api/mcp/public` 60/min per address. Authorized surface
(`PATTERN_READ_ALLOWANCE`): 60/min per address in memory, 500/day per application, 30/min and
1,000/day per account, 10,000/day for the site, 2 in flight per account and 8 per instance.
A refusal's `Retry-After` runs to the end of the window that refused it, a minute or a day, with
up to 30 s of jitter. These are conservative test
values, not approved quotas (#332 D7). Issuance controls: `MEASURED_OAUTH_ISSUANCE_LIMITS` is
`null`, so there is no number to state.

**Measured (offline, on the build, mocks counting every outbound call; #338).**

| Request | Database | Redis |
|---|--:|--:|
| A file page, any caller | 0 | 0 |
| Authorized surface while off (404) | 0 | 0 |
| Authorized surface: no token, bad signature, expired, wrong audience, missing scope, address over its bound | 0 | 0 |
| Authorized surface: revoked or suspended, next call | 1 | 0 |
| Authorized surface: admitted call or keep-alive ping | 1 | 1 |
| Authorized surface: a bound reached | 1 | 1 |
| `/api/mcp/public` ping / `initialize` | 0 / 2 | 1 / 1 |
| Wrong bearer on the private or administrator MCP | 2 | 1 |
| Consent choice | 1 | 1 |

45 concurrent calls through 3 instances against an account bound of 10 served exactly 10.

**Modeled.** 1,000 refused or keep-alive requests are 1,000 function runs: 0.33 C at the mix
average, 1.77 C at the settled factor (`daily-rates.json`). Entitlement saves what follows the
gate, never the run. The offline package moves that cost to zero per call; one install is about
2.3 MB from the release host.

**Unknown.** Any production volume for the authorized surface; behaviour against real Upstash and
Neon; CPU and memory per call; database counts beyond the first statement (the mock refuses
there); Neo4j calls; whether real clients behave as their documentation says.

## Privacy

- **Reading and the offline package** record nothing about the reader beyond what the consent
  tier allows for page analytics; the package sends nothing anywhere.
- **Anonymous hosted MCP** writes one `mcp.call_log` row per call: the tool, the outcome and a
  daily keyed pseudonym (`HMAC` of address, user agent and UTC date). The query text is kept
  only when nothing matched, capped at 200 characters, shown only after three distinct callers
  asked it, and blanked after 30 to 37 days. No raw address is stored.
- **Authorized hosted MCP** writes no row per call and no row per refusal. It keeps the consent
  (client, scope, resource, dates), the tokens Better Auth needs, and a daily counter in Redis
  keyed by account id and by application. Refusals appear as one aggregate log line a minute,
  counts by reason only. No token, code or header is logged.
- **Connections page** shows the account its own applications. The last active date is the latest
  token renewal, so no call writes one. Usage is read only when asked, the account's own counter.
- **Issuance controls** throttle by an HMAC of the client address, never the address.
- **Account export and deletion** cover authorizations (`applicationAuthorizations` in the
  Art. 15 report; `ON DELETE CASCADE`). Registered client rows carry no person.
- Identity, entitlement, analytics consent and cost stay four separate answers. Authorizing an
  application is not analytics consent, and declining analytics removes no allowance.

## Exceptions and why they remain

Anonymous requests that still run a function, each bounded and held by `cost:access`:

| Exception | Why it stays | Bound |
|---|---|---|
| Sign-in, recovery, token and revocation endpoints | nobody can sign in or leave otherwise | auth limiters per address, captcha, per-email quota |
| Consent choice | Art. 7(1) evidence | 10 an hour per address |
| Protocol discovery and client registration | MCP clients cannot connect without them | per address; site caps exist and are off |
| `/api/mcp/public` | agents without an account are the audience | 60/min per address, daily row budget, pings folded |
| Refused bearer on private and administrator MCP | the row is the security signal | 120/min per address; 2 statements each (#332 D8 open) |
| Live showcases and the blog | the live read is the demonstration; the blog comes from the database | render budget per route and instance (#329 decisions 1 and 2 open) |
| Scanner probes and unknown addresses | the security panel needs them | no service call |
| The authorized surface's liveness read | immediate revocation was chosen over a cache | one indexed read per call |

## Fallback and recovery

| Situation | What the caller gets | Way back |
|---|---|---|
| Authorized surface off, or switched off again | 404 before any work | use `/api/mcp/public` or the offline package; consents stay listed and revocable |
| No or invalid token | 401 with the challenge | the client signs in again |
| Application revoked, account suspended | 401 on the next call | authorize again; a suspended account cannot |
| A daily bound reached (application, account, site) | 429 naming the bound, `Retry-After` to the end of that window plus jitter | wait until then; another application adds nothing |
| The account's minute bound or the address bound reached | 429 with that bound's own short `Retry-After` (the end of the minute for the account) | retry within a minute |
| Too many calls in flight | 503 `busy`, `Retry-After` 2 s | retry |
| Counter store failing, suspended or absent | 503, no tool runs | `/api/mcp/public` and the offline package are unaffected |
| Database unreadable | 503 | the same |
| New connections capped or issuance store down | consent page shows its own message; 429 or 503 | existing connections, sign-in, refresh and revocation keep working; try after the UTC day |
| A client that cannot do OAuth | never reaches the authorized surface | stays on `/api/mcp/public`, or installs the offline package |
| Offline package altered or unsigned | refused at install or at start | the newest earlier release that verifies is served; `launcher.mjs rollback` |
| Offline snapshot old | keeps answering; the digest in every answer shows its age | install a newer signed release |

## Migration readiness

**Legacy clients.** Nothing has to move. `/api/mcp/public`, the private and administrator bearers,
MCP 3D, v10r Lab and the experience tools are unchanged by the program; with the switches off
the issuance controls make no storage call on any OAuth flow (asserted). A client registered before the switch is turned on
is not linked to the new resource and gets `invalid_target` until it registers again or its
metadata document is refreshed; that never affects its existing access.

**Order, each step a separate owner approval.**

| Step | What | State |
|---|---|---|
| 0 | A deploy of `main`: ships the code, everything off | done 23 December (`7ffb5b8`) |
| 1 | Read production once, read-only: new `oauth_client` rows a day by registration source, new `oauth_consent` rows a day, their busiest day; set `MEASURED_OAUTH_ISSUANCE_LIMITS` above it with a stated margin | not started |
| 2 | `OAUTH_ISSUANCE_CONTROLS=on` | not approved |
| 3 | Decide the live values of `PATTERN_READ_ALLOWANCE` from provider allowances minus the essential reserve (#332 D7) | open |
| 4 | `MCP_PATTERNS_SURFACE=on`, then the client tests below. The switch admits **every** account that authorizes an application, not the owner alone: unlike v10r Lab, the endpoint has no owner check. An owner-only window therefore needs one built first, or a separately protected deployment | not approved; the owner check is not built |
| 5 | Announce the authorized surface as an option | not approved |
| 6 | Anything that changes what `/api/mcp/public` offers | not proposed; its own decision |

Before step 2 the program's owner asked to see how failed settlements and expired reservations
are detected and bounded: a lease is held 30 s and returns by itself; a settle that fails after
a success under-counts that one success; both are covered offline and neither is observable in
production until the controls run there.

**Rollback.** Unset `MCP_PATTERNS_SURFACE`: the endpoint and its metadata answer 404, the scope
leaves `scopes_supported`, no new code is issued for it. Unset `OAUTH_ISSUANCE_CONTROLS`: no
store, database or session read on any path. Both are read at build time, so each change is an
environment change followed by a new build and deploy. No schema was added, so there is nothing
to migrate back. Consents and registered clients stay in the database, listed and revocable. A code rollback is the usual one: `main`
back on the previous commit's tree, on the owner's word. For the offline package: `rollback` on
the user's machine; a bad release is answered by a newer signed version, because older ones are
refused.

## Outstanding client tests

None of these has been run. Each needs step 4 and records its result as verified.

| Client | To show |
|---|---|
| Claude Code | discovery, metadata-document registration, loopback callback on a random port, call, refresh after 15 minutes, `claude mcp logout` |
| Claude on the web or desktop | dynamic registration, callback to `claude.ai`, the self-declared label, a second connection creating a second client |
| Codex CLI | metadata-document registration, `127.0.0.1` callback on any port, the `/callback/<id>` variant that failed offline against the stable document |
| VS Code (Copilot) | both redirect addresses, the appended `offline_access` |
| Any of them | revocation in Connections refused on the next call; disconnecting inside the client and how long the access token still works (up to 15 minutes, #330 D2) |
| Two applications, one account | the shared daily bound and the per-application bound |
| Real Upstash | the charge script and the issuance script outside the offline fakes |
| Offline package | a clean-machine install of a signed release and one question in a real client; Claude Desktop, VS Code, Cursor, Windows and macOS are not shown |
| Deployed `/account/connections` | the list, Revoke and usage against production |

## Owner decisions

**Taken (#324, #336, relayed 20 to 22 December).** The scope is `mcp:patterns:read`. Existing
accounts, OAuth with PKCE, a separate explicit consent. Revocation is immediate, with no
liveness cache. No administrator bypass and no unlimited role. Optional metered work fails
closed. Clients without OAuth keep public access and may use the offline package; no header
credential. Bounds per account, per application and for the site, in one counter command. Daily
caps on new registrations and new authorizations, measured before use. The offline package is
distributed from a separate GitHub Releases repository with signed artifacts. One shared
`MAX_FUNCTION_BUNDLE_BYTES`.

**Open.**

| Decision | From | Note |
|---|---|---|
| Measured issuance limits, then each activation | #336 | steps 1, 2 and 4 above |
| How a first test window is kept to the owner | #330 step 1 | the switch opens the surface to every account; no owner check exists on it |
| Live allowance values, essential reserve, site pools | #332 D7 | placeholders today |
| A trusted tier: the grant kind and class shares | #332 D2, D3 | not built; separate review |
| Entitlement rows for protocol, hosted tool, modeling, live showcase, showcase action, registration | #332 D1 | the table still has five operations |
| Rejection rows on refused bearers | #329 4, #332 D8 | 2 statements each today |
| Blog as files; live queries on a crawler's GET | #329 1, 2 | ceilings freeze today's counts |
| Sweep of never-authorized registered clients | #330 D4, #332 D10 | cleanup was not authorized; the table only grows |
| Client-side disconnect: drop the authorization or state the 15-minute bound | #330 D2 | the note on Connections is not built |
| Recognize clients by exact client ID address | #333 C2 | recognition is still by domain, so Codex reads as ChatGPT |
| "Use another account" on the consent page; the "password" wording | #333 C4 | not built |
| Release key, `allowed_signers`, distribution repository, first signed release, acceptance | #358 | [`RELEASING.md`](../../../mcp/local/RELEASING.md) |
| Announcing the offline package on the site | #334 D3 | the site says "not released yet" |
