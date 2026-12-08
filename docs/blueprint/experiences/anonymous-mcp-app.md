# Anonymous MCP App: the 3D Product Browser in ChatGPT (C3D-04)

Can an ordinary ChatGPT user, in a fresh chat, say "Check out the v10r.dev 3D Product Browser
and open it here." and get the **original** interactive 3D browser, with no v10r account and no
technical setup? Issue #62. This document records what OpenAI's platform offers for that, what
was built, what is verified and what only the owner can do.

**Status (2026-12-08): engineering verified locally. Real ChatGPT host: UNVERIFIED. Public
listing: NOT SUBMITTED** (owner action, §6). Nothing here claims a host ran it.

**Superseded in part (2026-12-08):** the experiences-specific plugin is no longer the release
path. The tools are now served as v10r Lab and Velociraptor
([mcp-distributions.md](./mcp-distributions.md)); the package lives in
`mcp/chatgpt-plugin/velociraptor/` and is generated. §5 and §6 below describe the earlier plan;
the current Lab test and owner steps are mcp-distributions.md §5–§6.

## 1. What the platform offers (primary sources, read 2026-12-08)

OpenAI's Apps SDK documentation now lives under "Plugins" on developers.openai.com
(`/plugins/deploy/submission`, `/plugins/deploy/app-review`, `/plugins/reference`,
`/plugins/build/auth`, `/plugins/build/chatgpt-ui`, `/plugins/guides/optimize-metadata`,
`/plugins/plugin-guidelines`) and the announcement "Developers can now submit apps to ChatGPT"
(2025-12-17). Read through a fetch tool; the cloud session's network refused the site directly.

| Question | Finding | Kind |
|---|---|---|
| Anonymous tools | a tool declares `securitySchemes: [{ "type": "noauth" }]`; `_meta["securitySchemes"]` is the back-compat mirror; without it a tool inherits the server's advertised default. "Many plugin MCP servers can operate in a read-only, anonymous mode." | documented |
| Submission | ZIP with `plugin.json`, `mcp.json`, `skills/get-started/SKILL.md`, four icons; uploaded at platform.openai.com/plugins; one remote MCP server per plugin; `auth.type` `none`/`oauth`/`mixed` | documented |
| Who may submit | organization owner (or a member with the apps-write role) of a **verified** organization (individual or business verification); EU data residency projects cannot submit MCP plugins | documented |
| Review needs | privacy policy and support URLs; five positive and three negative test cases; a demo recording URL; release notes; explicit `readOnlyHint`/`destructiveHint`/`openWorldHint` on every tool; a CSP that allows exactly what the UI fetches; domain verification at `https://<host>/.well-known/openai-apps-challenge` | documented |
| Widget domain | `_meta.ui.domain` (alias `openai/widgetDomain`) set to the app's domain, "still required when submitting a plugin with UI"; default sandbox origin `mcp-endpoint-<hash>.web-sandbox.oaiusercontent.com` | documented (value form origin vs host: **not confirmed**) |
| WebGL in the widget | not mentioned anywhere | unknown |
| Widget size limit | not stated | unknown |
| Discovery after publication | users find a published plugin in the directory (tools menu, chatgpt.com/apps, search by name); once connected it is triggered by @-mention or the tools menu. ChatGPT "experimenting with" surfacing apps in conversations; proactive suggestion is "enhanced distribution" OpenAI grants, developers cannot request it | documented |
| Connect/consent | on first use ChatGPT discloses what may be shared and shows the privacy policy | documented |
| Fees | none stated | — |

Consequence for the goal's prompt: after publication, the name-only prompt in a fresh chat **may**
lead to the directory suggestion and a one-click connect, but OpenAI documents no guarantee that it
does — suggestion in ordinary chat is at OpenAI's discretion. What is in v10r's hands is that the
plugin exists, is listed, and that its name, descriptions and tool metadata match the prompt.

## 2. What was built

- **Noauth, scoped**: the experiences MCP registry declares `securitySchemes: [{type:"noauth"}]`;
  `createToolServer` (`mcp/tool-server.ts`) puts it on every tool of that registry as
  `_meta.securitySchemes`. The Pattern MCP and MCP 3D registries declare nothing (a test pins it);
  MCP 3D keeps OAuth. The top-level `securitySchemes` field is not emitted: the official SDK's tool
  definition has no such field, and the documented `_meta` mirror carries the same value.
- **Widget domain**: the Product Browser View's `_meta.ui.domain` is `https://www.v10r.dev`.
- **Original 3D in the MCP App**: `ui://v10r-experiences/product-browser.html` now opens in 3D. It
  runs the *published* package browser script (`package-browser.js`, C3D-02) on the experience
  package it carries (`experience.json` and `glyphs.glb`, embedded at build time by
  `scripts/mcp/build-app-views.ts`). The runtime reads an embedded package from
  `window.v10rPackage` and nothing else, runs the same checks (package SHA-256, GLB SHA-256, 16
  glyph geometry digests), and reports moves, failure and the continuation link to the View
  (`window.v10rBrowserHost`). No CSP domain is opened: the View still fetches nothing.
- **Model context**: every 3D move sends `ui/update-model-context` with the class, its address and
  its description, as the SVG stage did; a tool result moves the 3D view (`v10rBrowserReport.open`).
  "Continue on v10r.dev" leaves through the host (`ui/open-link`); "Ask about this" sends a message.
- **SVG as fallback, never as 3D**: without WebGL, or when a check fails, the View says why and
  shows the SVG stage; where 3D works, the person can switch between the two.
- **Handshake after load**: the View greets the host one task after its `load` event, so a host
  that attaches its bridge on the frame's `load` does not miss `ui/initialize`.
- **Plugin package**: `mcp/chatgpt-plugin/` (`plugin.json`, `mcp.json`, onboarding skill, icons from
  the Heat Pump glyph, `bun run mcp:plugin:icons`); `chatgpt-plugin.test.ts` checks the stated
  limits and that it names this server, its tools and real classes.

| Resource | Bytes | gzip |
|---|---|---|
| `product-browser.view.html` before | 362 KB | — |
| after (SVG stage + 3D runtime + embedded package) | 748 KB | 189 KB |

The model viewer View of MCP 3D is 855 KB; no host limit is documented.

## 3. Results by condition

| Condition | What was run | Result |
|---|---|---|
| Protocol, anonymous | route tests: `tools/list` (every tool `_meta.securitySchemes = [noauth]`, explicit annotations), `resources/read` (`_meta.ui.domain`, empty CSP) | **VERIFIED locally** |
| MCP App lifecycle, 3D | official-packages host (`tests/browser/mcp-apps-host`), Chromium + SwiftShader WebGL: View opens at the tool result's class in 3D from the embedded package (retrieve `(embedded)`, integrity `= published`, identity 16/16), Split → Indoor Unit by pressing the models, model context updated per move, Up, Back, turn, zoom, continuation through the host, Ask, 2D/3D switch | **VERIFIED locally** |
| No WebGL | Chromium `--disable-3d-apis` | **VERIFIED locally**: falls back to SVG at the same class and says why |
| Real ChatGPT, temporary no-auth app (developer mode) | — | **UNVERIFIED** (no ChatGPT access here) |
| Real ChatGPT, published plugin, fresh chat, name only | — | **UNTESTED**: requires deployment, verification, submission and approval (§6) |
| Unregistered dynamic discovery | — | **not supported** by any documented mechanism; not attempted |

## 4. Limits

- The 3D stage keeps the light glyph stage in a dark host theme (as the package browser does).
- Whether ChatGPT's widget sandbox grants WebGL is undocumented; the fallback covers a refusal.
- `ui.domain` value form (origin vs bare host) is not confirmed from the source text; if the
  submission scan rejects it, change the one constant in `apps/product-browser.ts`.
- The plugin `category` ("Education") and `capabilities` values are not checked against an
  enumerated list (none was found); the dashboard's automated findings are the check.

## 5. Real-host test (after `vr dp`, optional control, ≈10 minutes)

Developer mode: Settings → Apps → Advanced → Developer mode. Add a custom app with URL
`https://www.v10r.dev/api/mcp/experiences`, authentication **No authentication**. Fresh chat with
the app enabled: "Check out the v10r.dev 3D Product Browser and open it here." Record: was
`open_product_browser` called, any prompt, did a view with a 3D canvas appear (its report lines
under the view say `retrieve … (embedded)`, `identity 16 of 16`, `render ok`) or the 2D fallback
with its reason; press Heat Pump → Air-to-Water → Split → Indoor Unit; Up, Back; drag and zoom;
ask "Which class is currently selected?" without naming it; press "Continue on v10r.dev".

## 6. Owner actions for public listing (not done by agents)

1. Deploy (`vr dp`) so the endpoint serves this revision.
2. Verify the OpenAI organization (individual verification publishes under your name).
3. Record a short demo (the §5 walk) and note its URL; it goes into
   `review.demo_recording_url` of `plugin.json` (left out until it exists).
4. Zip `mcp/chatgpt-plugin/` (its contents at the ZIP root) and upload it at
   platform.openai.com/plugins; resolve automated findings.
5. Domain verification: put the token the portal shows into
   `static/.well-known/openai-apps-challenge` (plain text, the token only), deploy, verify.
6. Review details, attestations, submit; after approval choose when to publish.

Each step is an external release action and needs the owner's own decision.
