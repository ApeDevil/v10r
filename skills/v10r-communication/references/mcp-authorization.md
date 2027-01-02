# MCP authorization

> Generated from `pattern-library/registry.json` by `scripts/agent-skills/build.ts` — do not edit; change the registry and run `bun run skills:build`.

**Kind:** pattern — build it in the target project

**Category:** Agents · **Tier:** deep · **Maturity (derived):** demonstrated (health: 1 stale) · 5/7 invariants verified, 2 partial · **Risk:** high — an authorization server; verified in-process against the real library, and its deployed discovery and challenge by a read-only probe; the full flow with a real MCP host is not recorded as evidence

A specialized MCP service that needs a user account becomes an OAuth protected resource with its own audience and scope, and the app becomes its own OAuth 2.1 authorization server on the Better Auth it already runs — PKCE, RFC 9728/8414 discovery, resource-bound JWT access tokens with a per-request liveness check, Client ID Metadata Documents first and bounded Dynamic Client Registration, an authorization page that labels untrusted client metadata, and a connected-applications page whose revoke takes effect on the next request.

**When to use:** Use when an MCP host (Claude, ChatGPT, an IDE agent) should call one of your MCP endpoints on behalf of a signed-in user of your app, with per-user quotas, consent the user can review and revoke, and no static shared secret.

**Capabilities:** mcp authorization · oauth authorization server · protected resource · per-user mcp quota · client registration · token revocation · connected applications

[Explore its composition, dependencies, evidence and adoption plan](https://www.v10r.dev/ontology/mcp-authorization)

**Needs:** required email-delivery (via passwordless-auth), relational-db · conditional key-value-store (when more than one instance serves and each cap must hold globally: only the shared store counts a key across instances; the in-process fallback bounds it per instance, so a caller spread over N instances can get up to N × max per window; via rate-limiting)

## Avoid when

- The surface is read-only and reveals nothing per user — keep it public and rate-limited
- Only the operator's own tools call it — a static bearer realm (the private Pattern MCP) is simpler
- The app has no user accounts — there is no one for the host to act on behalf of

## Alternatives

- **A static bearer token per deployment** — prefer when the only caller is the operator's own projects and per-user identity does not matter
- **An external identity provider as the authorization server (Auth0, Keycloak, Clerk)** — prefer when the app's own auth cannot issue OAuth tokens, or enterprise federation is the requirement
- **Public endpoint with IP rate limits** — prefer when the service reads and writes nothing per user and abuse is not observed

## Docs

- `docs/blueprint/architecture/mcp-authorization.md` — Decision record: shape, adding a service, registration comparison, tokens and revocation window, authorization page, quotas and worst case, refusals, CSRF, privacy, account lifecycle ([GitHub](https://github.com/ApeDevil/v10r/blob/main/docs/blueprint/architecture/mcp-authorization.md) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/docs/blueprint/architecture/mcp-authorization.md))

## Code

- `src/lib/server/auth/protected-mcp-services.ts` — One entry per protected service: id, path, scope; audience and metadata URL derive from it ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/auth/protected-mcp-services.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/auth/protected-mcp-services.ts))
- `src/lib/server/auth/resource-access.ts` — verifyResourceAccess: challenge, upstream JWT verification, liveness; protected resource metadata ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/auth/resource-access.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/auth/resource-access.ts))
- `src/lib/server/auth/application-authorizations.ts` — Liveness query, one-transaction revocation, the list a user reviews ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/auth/application-authorizations.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/auth/application-authorizations.ts))
- `src/lib/server/auth/application-identity.ts` — Verified domain vs self-declared, recognized by domain never by name ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/auth/application-identity.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/auth/application-identity.ts))
- `src/lib/server/auth/index.ts` — jwt + oauthProvider + cimd configuration ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/auth/index.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/auth/index.ts))
- `src/routes/[[locale=locale]]/auth/authorize/+page.svelte` — The authorization page ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/routes/[[locale=locale]]/auth/authorize/+page.svelte) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/routes/[[locale=locale]]/auth/authorize/+page.svelte))
- `src/routes/[[locale=locale]]/account/connections/+page.svelte` — Connected applications with revoke ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/routes/[[locale=locale]]/account/connections/+page.svelte) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/routes/[[locale=locale]]/account/connections/+page.svelte))
- `src/routes/api/mcp/3d/+server.ts` — A protected service: entry limit, resource access, per-account limits, in-flight bound ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/routes/api/mcp/3d/+server.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/routes/api/mcp/3d/+server.ts))

## Evidence

_What each check covers and its current result (generated ledger)._

- db-test `src/lib/server/auth/mcp-authorization.pglite.test.ts` (5 selected test groups) — verifies (passed, current) · covers bearer-challenge, json-refusals (partly) ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/auth/mcp-authorization.pglite.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/auth/mcp-authorization.pglite.test.ts))
- db-test `src/lib/server/auth/mcp-authorization.pglite.test.ts` (1 selected test group) — verifies (passed, current) · covers insufficient-scope, json-refusals (partly) ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/auth/mcp-authorization.pglite.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/auth/mcp-authorization.pglite.test.ts))
- db-test `src/lib/server/auth/mcp-authorization.pglite.test.ts` (1 selected test group) — verifies (passed, current) · covers revocation-next-request ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/auth/mcp-authorization.pglite.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/auth/mcp-authorization.pglite.test.ts))
- unit-test `src/lib/server/auth/application-identity.test.ts` — verifies (passed, current) · covers unverified-names ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/auth/application-identity.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/auth/application-identity.test.ts))
- db-test `src/lib/server/auth/mcp-authorization.pglite.test.ts` (2 selected test groups) — verifies (passed, current) · covers unverified-names ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/auth/mcp-authorization.pglite.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/auth/mcp-authorization.pglite.test.ts))
- db-test `src/lib/server/auth/mcp-authorization.pglite.test.ts` (5 selected test groups) — supports claims only (passed, current; covers no invariant) · claims: Discovery metadata, bounded registration, the PKCE authorization-code flow with resource indicators and refresh rotation work against the real Better Auth instance and Postgres. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/auth/mcp-authorization.pglite.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/auth/mcp-authorization.pglite.test.ts))
- db-test `src/lib/server/auth/mcp-authorization.pglite.test.ts` (1 selected test group) — supports claims only (passed, current; covers no invariant) · claims: Allow and Deny through the real SvelteKit action; manipulated, expired, replayed and signed-out answers are refused; CSP form-action names only the registered callback. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/auth/mcp-authorization.pglite.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/auth/mcp-authorization.pglite.test.ts))
- unit-test `src/lib/server/auth/authorization-request.test.ts` — supports claims only (passed, current; covers no invariant) · claims: An authorization request survives sign-in as returnTo, without its signature parameters. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/auth/authorization-request.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/auth/authorization-request.test.ts))
- live-check `https://www.v10r.dev/.well-known/oauth-authorization-server/api/auth` — passed on a deployment, not current proof for this code · claims: The deployed authorization server publishes RFC 8414 metadata (issuer, authorization and token endpoints, S256 PKCE), and the protected 3D service it guards answers an unauthenticated request with 401 and a Bearer challenge whose metadata names that issuer. ([live](https://www.v10r.dev/.well-known/oauth-authorization-server/api/auth))
- db-test `src/lib/server/auth/mcp-authorization.pglite.test.ts` (2 selected test groups) — partially verifies (passed, current) · covers no-secret-logging (partly) ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/auth/mcp-authorization.pglite.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/auth/mcp-authorization.pglite.test.ts))
- unit-test `src/routes/api/mcp/3d/account-quota.test.ts` — verifies (passed, current) · covers per-user-quotas · claims: Either allowance, short-window or daily, refuses every client of the user who spent it and no one else, users on one address included. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/routes/api/mcp/3d/account-quota.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/routes/api/mcp/3d/account-quota.test.ts))
- db-test `src/lib/server/mcp/pattern-read/pattern-read.pglite.test.ts` (1 selected test group) — verifies (passed, current) · covers revocation-next-request ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/mcp/pattern-read/pattern-read.pglite.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/mcp/pattern-read/pattern-read.pglite.test.ts))

## Invariants

- `bearer-challenge` [verified] Every JSON-RPC request to a protected service, initialize and app-only tools included, is refused with a 401 bearer challenge before any body is parsed unless it carries a valid, live token for that service's audience.
- `insufficient-scope` [verified] A valid token for the service's audience that lacks the service scope is refused with 403 insufficient_scope.
- `json-refusals` [partially verified] A JSON-RPC client never receives an HTML redirect: refusals are JSON with WWW-Authenticate.
- `revocation-next-request` [verified] Revocation and suspension take effect on the next request: the liveness check runs on every call, and revoking deletes the authorization and its tokens in one transaction.
- `unverified-names` [verified] A client's self-declared name is never presented as verified; recognition keys on the verified metadata-document domain.
- `per-user-quotas` [verified] Quotas key on the user, not the IP: all of one user's clients share one allowance.
- `no-secret-logging` [partially verified] No token, code, secret or PKCE verifier is logged, and the MCP endpoint never reads the session cookie.

## Emulation notes

- Infer native for loopback DCR redirects (clientRegistrationDefaultApplicationType: 'infer'), or MCP Inspector and Claude Code fail with invalid_redirect_uri.
- Include offline_access in each resource's allowedScopes, or the first refresh returns no rotated refresh token.
- Link clients to the resources at registration (clientRegistrationDefaultResources), or authorize fails with invalid_target.
- Upstream delete-consent leaves refresh tokens alive; revoke tokens yourself.
- The PRM resource must equal the URL the user pastes, exactly (Claude compares them).
- If another server issues the tokens, rebuild only the resource half (resource-access.ts, application-authorizations.ts, application-identity.ts); it sends no email.
- Give the key read and the liveness query a time limit of your own: here only an error becomes 503, and silence waits.

## Relationships

**Builds on (must be available; the target’s own equivalent satisfies it)**

- [Hosted MCP](https://github.com/ApeDevil/v10r/blob/main/docs/pattern-library/hosted-mcp.md) — Authorization protects an MCP service that is already served over HTTP; any MCP endpoint satisfies it.
- [Passwordless auth](https://github.com/ApeDevil/v10r/blob/main/docs/pattern-library/passwordless-auth.md) — The app becomes its own authorization server on the user accounts and sessions it already runs; any session-based sign-in satisfies it.
- [Rate limiting](https://github.com/ApeDevil/v10r/blob/main/docs/pattern-library/rate-limiting.md) — Per-user quotas on the protected service and bounded client registration are enforced by a limiter; the target's own limiter satisfies it.

**Applies (principles to review the work against)**

- [Secure by Design](https://github.com/ApeDevil/v10r/blob/main/docs/pattern-library/secure-by-design.md) — Records that add a connection, a secret, an endpoint or stored personal data answer its seven questions in order, and write down an answer that does not hold.

**Assumes (platform conventions in scope)**

- [Multi-client core](https://github.com/ApeDevil/v10r/blob/main/docs/pattern-library/multi-client-core.md) — Server-side records put their logic in a framework-free domain module behind thin adapters (UI, AI tools, REST, jobs).

**Part of**

- [Agentic parametric modeling](https://github.com/ApeDevil/v10r/blob/main/docs/pattern-library/agentic-parametric-modeling.md) (required)

**Referenced by**

- [Crossing contract](crossing-contract.md)


---

_Machine-readable record: `mcp-authorization` in `pattern-library/registry.json`._
