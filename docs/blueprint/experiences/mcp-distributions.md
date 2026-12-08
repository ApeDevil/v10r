# MCP distributions: v10r Lab and Velociraptor

One implementation of the experience tools, served at several endpoints that differ only in who
may call them and which tools they serve. v10r Lab is for development and real-host testing.
Velociraptor is the public distribution. Issue #62 (2026-12-08). This builds on C3D-04
([anonymous-mcp-app.md](./anonymous-mcp-app.md)), which built the 3D MCP App and is not repeated
here.

**Status (2026-12-08): engineering verified locally. Not deployed. v10r Lab not yet accepted in
ChatGPT. No tool promoted to Velociraptor. No package submitted.**

## 1. Endpoints and access

| Distribution | Endpoint | Access | Tools | `ui://` namespace | Discovery |
|---|---|---|---|---|---|
| **v10r Lab** | `/api/mcp/v10r-lab` | OAuth 2.1 (scope `mcp:lab:use`, audience = this URL) **and** the token's user in `ADMIN_USER_ID` | every experience tool | `v10r-lab` | PRM only (`/.well-known/oauth-protected-resource/api/mcp/v10r-lab`); never in a public catalog |
| **Velociraptor** | `/api/mcp/velociraptor` | anonymous (`noauth`) | only promoted tools; none promoted → 404 `not_released` | `velociraptor` | its plugin listing, once published |
| experiences (legacy) | `/api/mcp/experiences` | anonymous (`noauth`) | its frozen five tools | `v10r-experiences` | Server Card, AI Catalog (unchanged) |
| MCP 3D | `/api/mcp/3d` | OAuth (`mcp:3d:use`) | unchanged | unchanged | unchanged |

The code: `src/lib/server/mcp/experiences/distributions.ts` (the table, the promotion ledger,
the registry per distribution), `distribution.adapter.ts` (anonymous gate and serving),
`src/routes/api/mcp/{v10r-lab,velociraptor,experiences}/+server.ts`, and `V10R_LAB_SERVICE` in
`src/lib/server/auth/protected-mcp-services.ts`.

What is shared and never forked: the tool definitions and their implementation (`tools.ts`), the
experience contracts, the taxonomy, the geometry and its digests, both Views (the same bytes, only
the `ui://` URI differs), the MCP transport (`respondToMcpPost`, the official SDK), and the
OAuth authorization server.

### Why OAuth for Lab, and why the owner check

ChatGPT connects a private MCP server with no authentication or with OAuth 2.1 (authorization
code with PKCE, a registered client by Client ID Metadata Document or dynamic registration, RFC
9728 metadata, the `resource` parameter). It offers no static bearer. Velociraptor already runs an
OAuth authorization server for MCP 3D, and ChatGPT has completed that flow end to end (2026-11-27),
so Lab is a second protected resource of the same server, with its own audience and scope. A token
minted for MCP 3D fails Lab's audience check, and the reverse (`mcp-authorization.pglite.test.ts`).

OAuth proves only that some v10r.dev account consented. Anyone can register an account, so the Lab
route also requires the token's user to be listed in `ADMIN_USER_ID` (the site's one admin plane).
Anyone else gets 403 before a tool list, a resource or a tool runs. A private ChatGPT plugin does
not secure an endpoint; this check does.

## 2. Promotion: how a tool becomes public

Deny by default. `VELOCIRAPTOR_PROMOTIONS` is the public release ledger; each entry names one
tool, the date and the owner's approval in his words. A tool must also be in
`PROMOTION_CANDIDATES` (finite, read-only, stateless, public content). Being implemented, served in
Lab or deployed promotes nothing; tests pin that a non-candidate promotion is ignored and that
Velociraptor serves exactly the promoted tools and their Views.

| Tool | Candidate | Promoted | Why |
|---|---|---|---|
| `open_product_browser` | yes | **no** | the first public capability, after Lab acceptance |
| `find_product_class` | yes | **no** | the lookup the browser needs (class by name) |
| `list_experiences`, `open_experience`, `act_on_experience` | no | — | reference experiences E1–E5 are experiments; they stay in Lab |

The procedure, in order:

1. Develop in Lab (a tool appears there as soon as it is merged and deployed).
2. Accept it in ChatGPT through Lab (§5).
3. The owner approves the promotion in conversation. The agent adds the `Promotion` entry quoting
   him, in a pull request (it changes public behaviour).
4. Deploy (`vr dp`, the owner). Velociraptor now answers with that tool.
5. If the public package must name it (new tool in a test case, new description), bump its
   version in `PACKAGE_VERSIONS`, `bun run mcp:plugin:build`, and resubmit (§6).

Shared code can change a released tool's behaviour without a ledger change. That is a release
too: a change to `tools.ts`, a contract, the taxonomy or a View that alters what a promoted tool
answers or shows is reviewed as a public change in its pull request, and verified in Lab first.

## 3. The legacy experiences MCP

`/api/mcp/experiences` keeps exactly what it served before the split: five tools, two Views at
`ui://v10r-experiences/…`, its Server Card and AI Catalog entry, its off switch, the
`EXPERIENCES_SURFACE` contract. It is a compatibility mapping over the same code
(`LEGACY_EXPERIENCES_TOOLS`), not a third service, and it never gains a Lab tool.

Who depends on it (audit 2026-12-08): the experiences pages' "Exposure" panel and the state
endpoint's `mcp.endpoint` link name it; the Server Card and AI Catalog list it; the C3D-04 docs and
the experiment rounds describe it; the owner's earlier developer-mode test setups may point at it.
No published plugin uses it (the C3D-04 package was never submitted; it is replaced by the
Velociraptor package).

**Retirement is the owner's decision.** Options: keep it as is; or, once Velociraptor is listed,
point the site's exposure links at Velociraptor and answer the legacy endpoint 404 after a notice
period. Nothing here redirects or removes it.

## 4. Cost and abuse

| Distribution | Reached by | Bound |
|---|---|---|
| Velociraptor + legacy | anyone | one in-process gate shared by both (`anonymousMcpGate`: 60/min per client IPv6 /64, 600/min per instance), so the second endpoint adds no allowance; pure CPU, no database, no outbound call, no stored state; off switch `EXPERIENCES_SURFACE=off`; unreleased Velociraptor refuses before the gate |
| Lab | the owner | 60/min per address in process memory before the token check (a scanner spends no Upstash quota); token verification against the in-process JWKS plus one indexed liveness query per call; then the same pure-CPU tools |

Residual risks: each instance has its own allowance (bounded by platform concurrency, as before);
every refused request is still a function invocation (only the CDN or firewall refuses for less,
#50 finding 17); Lab's liveness query is one Postgres round trip per authenticated call, the same
as MCP 3D. Public release of Velociraptor does not add a new kind of anonymous work: it serves two
tools the legacy endpoint already serves, behind the same gate.

The authorization server now also knows the resource `/api/mcp/v10r-lab` and the scope
`mcp:lab:use`; Better Auth seeds the resource row on its next boot (`resourceSeedMode:
'overwrite'`). No schema change.

## 5. v10r Lab in ChatGPT: one-time setup and test (owner)

After the branch is merged and deployed (`vr dp`):

1. ChatGPT web, Developer mode on. Open chatgpt.com/plugins → **+** → **Add custom MCP server**.
   Name `v10r Lab`; description from `mcp/chatgpt-plugin/v10r-lab/plugin.json` (`description`);
   URL `https://www.v10r.dev/api/mcp/v10r-lab`; authentication **OAuth** (leave client fields empty:
   ChatGPT registers itself). Confirm the warning, **Create as a plugin**.
2. ChatGPT opens v10r.dev's authorization page: sign in with the owner account, check that it asks
   for **v10r Lab**, press Allow. The plugin shows five tools.
3. New chat, `@v10r Lab`: "Check out the v10r.dev 3D Product Browser and open it here."
4. Record: `open_product_browser` called; any extra prompt; the view in 3D (report lines
   `retrieve … (embedded)`, `identity 16 of 16`, `render ok`) or the 2D fallback with its reason.
5. Press Heat Pump → Air-to-Water → Split → Indoor Unit; Up; Back; drag to turn; zoom.
6. Ask "Which class is currently selected?" without naming it (context bridge).
7. Press "Continue on v10r.dev" (continuation).
8. Negative control: sign out of v10r.dev, sign in with another account, connect again: the
   calls must fail (403).

**Refresh after a change** (a new or changed tool): deploy, open the plugin in chatgpt.com/plugins,
**Refresh**, check the tool list, start a new chat. No new plugin is created for an experiment.
Post the results on #62.

## 6. Packages

`bun run mcp:plugin:build` writes both packages from `plugin-packages.ts` into
`mcp/chatgpt-plugin/{velociraptor,v10r-lab}/`; `bun run mcp:plugin:check` (in `validate`) fails
on drift; `bun run mcp:plugin:zip velociraptor` writes the ZIP with the shared icons
(`mcp/chatgpt-plugin/assets/`). `chatgpt-plugin.test.ts` checks the stated limits, the endpoint,
the auth each distribution enforces, five positive and three negative review cases naming only
promotion candidates and real classes, and the acceptance prompt verbatim.

| Package | Points at | Auth | Status |
|---|---|---|---|
| Velociraptor 1.0.0 | `/api/mcp/velociraptor` | `none` | ready for review, **not submitted**; waits for Lab acceptance and promotion; demo URL and domain token still owner inputs (C3D-04 §6) |
| v10r Lab 0.1.0 | `/api/mcp/v10r-lab` | `oauth` | the values for §5; no upload needed |

What needs what:

| Change | Server deploy | Lab refresh | Package rebuild + resubmission |
|---|---|---|---|
| Lab-only tool added or changed | yes | yes | no |
| Promoted tool's behaviour changed | yes (reviewed as public) | test in Lab first | only if its metadata or test cases change; published plugins are under OpenAI's continuous review |
| New promotion | yes | — | yes if the package names it |
| Listing text, icons, test cases | no | no | yes |

Owner actions, none done by agents: deploy; Lab setup and test (§5); approve promotions; verify
the OpenAI organization; record the demo; domain verification token
(`static/.well-known/openai-apps-challenge`); upload and submit the Velociraptor ZIP; publish.

## 7. Results by condition

| Condition | Evidence | Result |
|---|---|---|
| Lab: no token → 401 with its own PRM URL and scope | `mcp-authorization.pglite.test.ts` (real Better Auth) | **VERIFIED locally** |
| Lab: MCP 3D token → 401; Lab token on MCP 3D → refused | same | **VERIFIED locally** |
| Lab: valid token, not the owner → 403, no tool list | same, and `v10r-lab/server.test.ts` | **VERIFIED locally** |
| Lab: owner → five tools, `oauth2` scheme, `ui://v10r-lab/` Views | same | **VERIFIED locally** |
| Velociraptor unreleased → 404 `not_released` | `velociraptor/server.test.ts` | **VERIFIED locally** |
| Velociraptor promoted → two tools, `noauth`, own View; Lab-only and other namespaces refused | same, `distributions.test.ts` | **VERIFIED locally** |
| Legacy: same five tools, Views, URIs, answers | `experiences/server.test.ts` (unchanged), `distributions.test.ts` | **VERIFIED locally** |
| Same answers and same View bytes in every distribution | `distributions.test.ts` | **VERIFIED locally** |
| 3D View lifecycle, navigation, context bridge, fallback | C3D-04 harness, View unchanged | evidence carried over from #62 / PR #64 |
| Packages valid and reproducible | `chatgpt-plugin.test.ts`, `mcp:plugin:check` | **VERIFIED locally** |
| Lab in real ChatGPT | — | **UNVERIFIED** (§5, owner) |
| Public listing, fresh-chat discovery and activation | — | **NOT STARTED** (after promotion and submission) |
