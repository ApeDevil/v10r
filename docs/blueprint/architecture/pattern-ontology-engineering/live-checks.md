# Live checks: procedure

Live checks are read-only probes of a running deployment. They are the `live` lane of the verification
ledger and are recorded by `bun run patterns:live` (`scripts/patterns/live-checks.ts`). Each one is
declared as `live-check` evidence on its record in `registry.json`, carrying a claim and no invariant
coverage: a live check shows a deployment working, and it never verifies an invariant.

## Rules

- **Read-only.** A probe is an unauthenticated `GET` or an MCP `initialize` that the endpoint refuses.
  Nothing is created, changed or billed, and no credential, account or token is used. Live
  infrastructure is never modified.
- **A deployment result is not branch proof.** An observation is bound to the deployment that answered
  (the origin, a label and the `x-vercel-id` header), not to the branch's files. The derivation reports
  it as a deployment result ("passed on a deployment, not current proof for this code") and never counts it as
  applicable to the code on the branch.
- **Unreachable is `unavailable`.** An endpoint that cannot be reached is recorded as `unavailable`,
  never as a pass or a failure.
- **Own lane.** The recorder replaces only `live`-lane observations of the checks it ran. Vitest and
  other lanes are untouched, and `patterns:evidence` keeps the live observations as they are.

## The checks

| Evidence | Endpoint | What passes |
|---|---|---|
| `agentic-parametric-modeling/live-3d-account` (MCP 3D) | `POST /api/mcp/3d` (initialize, no token) | 401; a `Bearer` challenge naming `resource_metadata` and `scope="mcp:3d:use"`; the metadata resolves and names its resource and an authorization server |
| `mcp-authorization/live-discovery` (MCP authorization) | `/.well-known/oauth-protected-resource/api/mcp/3d` → the issuer's `/.well-known/oauth-authorization-server/api/auth` | the same challenge; the protected resource names an issuer; the issuer's RFC 8414 metadata answers 200 with that issuer, the authorization and token endpoints, and `S256` PKCE |
| `agent-to-agent/live-agent-card` (A2A) | `GET /.well-known/agent-card.json` | 200; a JSON card with a name, a version, an interface URL and at least one skill |

## Running them

```bash
bun run patterns:live                                     # https://www.v10r.dev, labelled production
bun run patterns:live --deployment "production, main <sha>"
bun run patterns:live --origin http://localhost:5173 --deployment "branch dev server"
bun run patterns:evidence --derive                        # regenerate the projection
```

Then rebuild the surfaces that show the projection (`patterns:build`, `skills:build`) and commit the
ledger, the projection and the surfaces together.

A run against a local dev server is still a deployment result: the identity is the deployment's, not
the files', so it never upgrades an invariant. Upgrading an invariant needs a machine check in the
`vitest` (or, later, `playwright`) lane.

## Not covered by these probes

Anything behind sign-in. An authenticated tool call, token issuance and revocation, the 3D tools and
an A2A task would need an account and a token. They are therefore left to the in-process tests
(`mcp-authorization.pglite.test.ts`, the A2A server tests), which run against the real library and
database engine, not a deployment.

## Recorded runs

| When (UTC) | Origin | Deployment | Results |
|---|---|---|---|
| 2026-11-29 | `https://www.v10r.dev` | production, `origin/main 5720c963` at the time of the check | 3 passed. The first two attempts targeted the wrong surfaces and are not recorded as findings: `/api/mcp/private` is the operator's static-token (`MCP_PRIVATE_TOKEN`) surface, not the OAuth resource, and RFC 8414 metadata for the issuer `…/api/auth` lives at the path-suffixed well-known URL |
