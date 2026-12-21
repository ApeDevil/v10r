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
they are; the new path is an addition, never a replacement.

| Piece | Where |
|---|---|
| Service descriptor (`PATTERN_READ_SERVICE`), the switch (`patternReadSurfaceEnabled`, `issuedMcpServices`) | `src/lib/server/auth/protected-mcp-services.ts` |
| Allowance parameters (`PATTERN_READ_ALLOWANCE`) | `src/lib/server/mcp/pattern-read/pattern-read-allowance.ts` |
| One-command allowance charge (`CHARGE_ALLOWANCE_SCRIPT`, Redis and in-memory ledgers) | `src/lib/server/http/allowance-ledger.ts` |
| The endpoint (`createPatternReadEndpoint`) | `src/lib/server/mcp/pattern-read/pattern-read.adapter.ts` |
| Routes: `/api/mcp/patterns`, `/.well-known/oauth-protected-resource/api/mcp/patterns` | `src/routes/` |
| Daily caps on new registrations and new authorizations (`OAUTH_ISSUANCE_CAPS`) | `src/lib/server/auth/oauth-issuance-caps.ts` |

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
| 3 | one Redis script charges the application, the account (minute and day) and the site together, all or nothing | one Redis command | 429 `exhausted` naming the bound, `Retry-After` = UTC reset + up to 30 s jitter; 503 if the store fails or is absent |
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

## Issuance caps

Two site-wide daily counters in the authorization server's before hook, shared by every
protected service: new client registrations (`/oauth2/register`, `/oauth2/create-client`) and
accepted consents (`/oauth2/consent` with `accept: true`). Past a cap the request answers 429
`OAUTH_ISSUANCE_CAPPED` with `Retry-After`, and the consent page shows its own localized
message. Sign-in, an authorization the account already gave, token exchange, refresh,
revocation and a denial never draw from them. They count per UTC day in Redis (one `INCR`);
without Redis, or when it fails, they count per instance in process memory.

A cap is reached by anyone who can send requests, so exhausting it delays new connections for
everyone until the next UTC day; it never touches existing ones. That is the trade it makes
for a bounded number of rows a day.

## Numbers are placeholders

`PATTERN_READ_ALLOWANCE` and `OAUTH_ISSUANCE_CAPS` (50 registrations, 25 new authorizations a
day) are conservative test values, not approved live quotas (#332 D4, D7, D10). Before live
use, measure from production (read-only): new `oauth_client` rows per day by
`registration source`, new `oauth_consent` rows per day, and their busiest day since MCP 3D
shipped; set each cap above the busiest observed day with a stated margin.
