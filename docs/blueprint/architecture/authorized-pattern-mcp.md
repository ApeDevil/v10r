---
draft: true
---

# Authorized Pattern MCP (opt-in, off by default)

**Status:** built, registered and tested offline for #336 (program #324). Off unless
`MCP_PATTERNS_SURFACE=on`; not activated anywhere.

A third protected service beside MCP 3D and v10r Lab ([mcp-authorization.md](./mcp-authorization.md)): the same read-only pattern tools as `/api/mcp/public`
(`patternRegistryWithExplorer`), served to a signed-in account through an application the
account authorized, with scope `mcp:patterns:read` and audience `<origin>/api/mcp/patterns`.
The anonymous public surface, the private and admin bearers and their clients stay exactly as
they are; the new path is an addition, never a replacement. Where it stands beside the other
surfaces, the activation order, rollback and the client tests still to run:
[access-guarantees.md](../abuse/access-guarantees.md).

| Piece | Where |
|---|---|
| Service descriptor (`PATTERN_READ_SERVICE`), the switch (`patternReadSurfaceEnabled`, `issuedMcpServices`) | `src/lib/server/auth/protected-mcp-services.ts` |
| Allowance parameters (`PATTERN_READ_ALLOWANCE`) | `src/lib/server/mcp/pattern-read/pattern-read-allowance.ts` |
| One-command allowance charge (`CHARGE_ALLOWANCE_SCRIPT`, Redis and in-memory ledgers) | `src/lib/server/http/allowance-ledger.ts` |
| The endpoint (`createPatternReadEndpoint`) | `src/lib/server/mcp/pattern-read/pattern-read.adapter.ts` |
| Routes: `/api/mcp/patterns`, `/.well-known/oauth-protected-resource/api/mcp/patterns` | `src/routes/` |
| OAuth issuance controls on new registrations and new authorizations (`OAUTH_ISSUANCE_CONTROLS`, `MEASURED_OAUTH_ISSUANCE_LIMITS`) | `src/lib/server/auth/oauth-issuance-controls.ts`, wired as the last Better Auth plugin in `auth/index.ts` |

## The switch

`MCP_PATTERNS_SURFACE=on` turns on three things together; anything else turns all three off:

- the authorization server issues the scope and seeds the resource (`issuedMcpServices`);
  otherwise `scopes_supported` omits it and no client can obtain a code for it;
- the endpoint answers; otherwise 404 before any work;
- the protected resource metadata answers; otherwise 404.

**No implicit grants.** An application's earlier authorization (for MCP 3D, say) never covers
this scope: the consent page asks again, naming the Pattern MCP, and a refresh token cannot be
widened to it. A client registered while the switch was off is not linked to the resource
and cannot ask for it (`invalid_target`). Once on, newly registered clients are linked to it
by default, like the other services; a client that identifies by a metadata document is linked
when its document is next refreshed. A link lets a client ask; only the account's consent
grants.

## Every call

| Stage | Check | Shared I/O | Refusal |
|---|---|---|---|
| 0 | the endpoint is enabled | none | 404, no other work |
| 1 | per-address entry limit, in process memory | none | 429 |
| 2 | `verifyResourceAccess`: signature, issuer, audience, expiry, scope, then liveness | one indexed Neon read (liveness) | 401 / 403 challenge; 503 if it cannot run |
| 3 | one Redis script charges the application, the account (minute and day) and the site together, all or nothing | one Redis request, billed per command in the script | 429 `exhausted` naming the bound, `Retry-After` = UTC reset + up to 30 s jitter; 503 if the store fails or is absent |
| 4 | in flight, per account and per instance | none | 503 `busy` |
| 5 | the pattern tools | none | — |

- **Immediate enforcement.** Liveness is read on every call, with no cache, so a revoked
  application or a suspended account is refused on its next call.
- **Fail closed.** When the allowance cannot be charged (Redis down, suspended by the client
  guard, or not configured in production) the call is refused with 503 and no tool runs.
- **No administrator bypass.** The machine bearers never open this endpoint, an OAuth token
  never opens theirs, and the owner's own account counts against the same pools.
- **Several applications, one account.** Each application has its own daily bound inside the
  account's; a second application adds no allowance.
- **No rows.** Refusals write nothing; one aggregate log line a minute
  (`mcp.pattern_read.refused`, counts by reason only).

## Connections page

`/account/connections` lists each application with its reach, dates and Revoke; the last
active date is the latest access renewal, so no call writes a row. With the switch on, an
account with a Pattern MCP connection also sees the shared allowance (static numbers) and
"Show today's usage": one Redis read of its own daily counter per press, at most 6 a minute
per account and instance, never on page load and never polled. Revoking needs no Redis, is
refused on the application's next call, and answers the same when repeated.

## OAuth issuance controls

A separate switch, `OAUTH_ISSUANCE_CONTROLS`, independent of `MCP_PATTERNS_SURFACE` and off by
default. Off: the plugin's matchers answer false, so no store, database or session read happens
on any path (`mcp-authorization.pglite.test.ts` asserts zero calls across every flow).

On, they bound two kinds of request, shared by every protected service: new client
registrations (`/oauth2/register`, `/oauth2/create-client`) and accepted consents
(`/oauth2/consent` with `accept: true`). They run as the **last** plugin, so the
authorization server has already verified the signed request before they count anything.

| Stage | What | Refusal |
|---|---|---|
| repeat | an accepted consent the account already gave for every requested scope and resource is a repeat, not a new authorization: not counted (one indexed `oauth_consent` read) | — |
| throttle | attempts per client address per hour (keyed by an HMAC of the address, never the address) | 429 `OAUTH_ISSUANCE_BUSY` |
| concurrency | leases in flight per issuance kind (30 s hold) | 429 `OAUTH_ISSUANCE_BUSY` |
| daily count | issued today + leases in flight against the day's bound, so concurrent successes cannot overshoot | 429 `OAUTH_ISSUANCE_CAPPED`, `Retry-After` to the next UTC day |
| settle | after the endpoint: only a success adds to the day's count; a failure, a denial, an invalid or forged request only returns its lease | — |

All of the first four checks are one Redis script; settling is a second. **Fail closed:** with
no Redis, a failing Redis, or no measured limits, new registrations and new authorizations are
refused (503 `OAUTH_ISSUANCE_UNAVAILABLE`); there is no per-instance fallback, because one
instance's count cannot hold a global ceiling. Sign-in, an authorization the account already
gave, token exchange, refresh and revocation are never inspected. The consent page shows its
own message for the daily bound and another for the short pauses.

Residual risks: an attacker spread over many addresses can still use up the day's bound with
*successful* registrations (each a real `oauth_client` row), delaying new connections until the
next UTC day; existing ones are untouched. A function that dies mid-request keeps its lease
until the hold lapses (30 s). A settle that fails after a success under-counts that success.

## Numbers are placeholders

`PATTERN_READ_ALLOWANCE` holds conservative test values, not approved live quotas (#332 D4, D7,
D10). `MEASURED_OAUTH_ISSUANCE_LIMITS` is `null`, so the issuance controls refuse until it is
set from measurement; switching them on before that pauses new connections, nothing else. Before live
use, measure from production (read-only): new `oauth_client` rows per day by
`registration source`, new `oauth_consent` rows per day, and their busiest day since MCP 3D
shipped; set each bound above the busiest observed day with a stated margin. Activation order:
limits → `OAUTH_ISSUANCE_CONTROLS=on` → `MCP_PATTERNS_SURFACE=on`, each a separate approval.

## Function bundle cost

Measured 2026-12-22 in one checkout, `NODE_ENV=production` builds, `measureBuildStorage`
over `.vercel/output/functions` (bytes):

| Build | Function bytes | Delta |
|---|---|---|
| main 12f4953 | 264,495,263 | — |
| main + #353 | 264,521,253 | +25,990 |
| main + #356 | 264,657,802 | +162,539 |
| main + #356 + #353 | 264,683,782 | +188,519 |

Most of the #356 delta is auth, manifest and endpoint code copied into each of the five
split functions. Owner decision 2026-12-22: one shared `MAX_FUNCTION_BUNDLE_BYTES` of
264,700,000 (was 264,500,000) covers #356 and #353 together, leaving 16,218 bytes; every
other ceiling is unchanged.
