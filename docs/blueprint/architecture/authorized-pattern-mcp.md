---
draft: true
---

# Authorized Pattern MCP (opt-in, not wired)

**Status:** built and tested offline for #336 (program #324); not reachable. Its registration as
a protected service is a shared edit of `src/lib/server/auth/`, held back for coordination with
#344/#345 (see "Remaining integration").

A third protected service beside MCP 3D and v10r Lab ([mcp-authorization.md](./mcp-authorization.md)): the same read-only pattern tools as `/api/mcp/public`
(`patternRegistryWithExplorer`), served to a signed-in account through an application the
account authorized, with scope `mcp:patterns:read` and audience `<origin>/api/mcp/patterns`.
The anonymous public surface, the private and admin bearers and their clients stay exactly as
they are; the new path is an addition, never a replacement.

| Piece | Where |
|---|---|
| Service descriptor and allowance parameters (`PATTERN_READ_SERVICE`, `PATTERN_READ_ALLOWANCE`) | `src/lib/server/mcp/pattern-read/pattern-read-service.ts` |
| One-command allowance charge (`CHARGE_ALLOWANCE_SCRIPT`, Redis and in-memory ledgers) | `src/lib/server/mcp/pattern-read/allowance-ledger.ts` |
| The endpoint (`createPatternReadEndpoint`) | `src/lib/server/mcp/pattern-read/pattern-read.adapter.ts` |

Every POST passes these stages in order, and stops at the first refusal:

| Stage | Check | Shared I/O | Refusal |
|---|---|---|---|
| 0 | the endpoint is enabled | none | 404, no other work |
| 1 | per-address entry limit, in process memory | none | 429 |
| 2 | `verifyResourceAccess`: signature, issuer, audience, expiry, scope, then liveness | one indexed Neon read (liveness) | 401 / 403 challenge; 503 if it cannot run |
| 3 | one Redis script charges the application, the account (minute and day) and the site together, all or nothing | one Redis command | 429 `exhausted` naming the bound, `Retry-After` = UTC reset + up to 30 s jitter; 503 if the store fails or is absent |
| 4 | in flight, per account and per instance | none | 503 `busy` |
| 5 | the pattern tools | none | — |

- **Immediate enforcement.** Liveness is read on every call, as for MCP 3D: no cache, so a
  revoked application or a suspended account is refused on its next call.
- **Fail closed.** Optional metered work: when the allowance cannot be charged (Redis down,
  suspended by the client guard, or not configured in production) the call is refused with
  503 and no tool runs.
- **No administrator bypass.** The machine bearers never open this endpoint, an OAuth token
  never opens theirs, and the owner's own account counts against the same pools.
- **Several applications, one account.** Each application has its own daily bound inside the
  account's; a second application adds no allowance.
- **No rows.** Refusals write nothing; they are counted in process memory and logged as one
  aggregate line a minute (`mcp.pattern_read.refused`, counts by reason only).
- **Numbers.** Every value in `PATTERN_READ_ALLOWANCE` is a placeholder for offline tests. None
  is a measured or approved live quota (#332 D7).

**Remaining integration (shared, protected, held for coordination):**
1. Add `PATTERN_READ_SERVICE` to `PROTECTED_MCP_SERVICES` in `auth/protected-mcp-services.ts`
   (id `'patterns'` in `ProtectedMcpServiceId`). Side effect to decide: newly registered DCR
   clients default to every service's scope and resource.
2. Serve `/.well-known/oauth-protected-resource/api/mcp/patterns` and
   `src/routes/api/mcp/patterns/+server.ts`. The route calls `createPatternReadEndpoint` with an
   off-by-default flag and `redisAllowanceLedger(redis)` (no ledger in production without
   Redis, the in-memory one only in development), and is registered in
   `authz-coverage.gate.test.ts`.
3. Add the consent page's scope line (`auth_authorize_scope_*`, en/de/ru).
4. The daily caps on new authorizations and dynamic registrations (#332 D4, D10) live in the
   authorization server configuration and are not built here.

The test `pattern-read.pglite.test.ts` performs step 1 in a module mock and runs the whole
journey against the real Better Auth instance: discovery, PKCE, consent, code and refresh
replay, expiry, audience, scope, administrator isolation, revocation, suspension, per
application and per account bounds, liveness and store failures, and the unchanged public
surface.
