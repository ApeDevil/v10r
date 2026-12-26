---
description: "One interactive experience works on the website, in browser agents and in AI conversations."
---

# Portable Interactive Experiences

One interactive experience — the 3D Product Browser — that a person or an agent can discover,
operate, embed and hand over across websites, browser agents and conversational AI hosts,
without its domain logic existing more than once.

**Status: experimental, isolated, awaiting human acceptance.** Phase I (2026-12-04) is this
document; Phase II (2026-12-05) carried the contract to six reference experiences with
experimental rounds, local limits and a kill switch: [reference-experiences.md](./reference-experiences.md).
Branch `claude/cloud/portable-experiences`. Not consolidated with the Pattern MCP or MCP 3D, by
decision.

| Where | What |
|---|---|
| `/showcases/3d/product-browser/…` | The website (unchanged look), now with structured data, a JSON twin and WebMCP site tools |
| `/showcases/experiences` | The laboratory (Phase II): experiences, rounds, runtime, MCP connection, discovery |
| `/api/mcp/experiences` | The open MCP server `v10r-experiences` (no authentication, read-only) |
| `ui://v10r-experiences/product-browser.html` | Its MCP App View: the product browser inside an AI host |
| `/api/experiences/<id>/state?…` (`product-browser`: `?class=`) | One state as JSON |
| `/api/experiences/<id>/picture.svg?…&theme=` | One state as a standalone image |
| `/api/mcp/experiences/server-card`, `/.well-known/ai-catalog.json` | Discovery documents |

## 1. What the research found (2026-12-04)

Primary sources were read for each claim; third-party articles were used only to find them.
**Documented** = the vendor or the specification says so. **Experimental** = shipped behind a
flag, an origin trial or as a draft. **Unsupported** = no source supports it.

### WebMCP

- **Specification:** W3C Web Machine Learning Community Group draft (dated 2026-12-03). The API is
  `document.modelContext` (moved from `navigator.modelContext` in July 2026):
  `registerTool(tool, { signal, exposedTo })` returning a promise; unregistering is aborting the
  signal (there is no `unregisterTool`); `getTools()`, `executeTool()`. A tool is `name` (1–128
  of `[A-Za-z0-9_.-]`), `title`, `description`, `inputSchema`, `outputSchema`, `execute(input,
  { signal })` and `annotations` (`readOnlyHint`, `untrustedContentHint`, `consequentialHint`,
  `debugging`). Whatever `execute` resolves to is JSON-serialised for the agent. Gated by the
  `tools` Permissions Policy (default `self`) and a secure context. *Documented (draft).*
- **Declarative API** (`<form toolname tooldescription>`, `toolparamdescription`,
  `toolautosubmit`, `SubmitEvent.agentInvoked`, `respondWith`): Chrome's documentation and origin
  trial only; the draft leaves it out. *Experimental.* Not used here: ChatGPT does not expose
  form tools, and the browser has no form to annotate.
- **Browsers:** Chrome origin trial (149 onward; local flag `chrome://flags/#enable-webmcp-testing`,
  and `--enable-features=WebMCP` in Chromium 158 here); Edge origin trial (150); Brave Leo
  experimental; Firefox and Safari: no implementation. *Experimental.*
- **ChatGPT:** "WebMCP is supported in ChatGPT Desktop" (implementation-status.md); OpenAI's docs:
  site tools run only in the ChatGPT desktop app's built-in browser (macOS, Windows), on by
  default, with a safety review of every call and normal confirmation rules; the page must be open
  ("closing or navigating away from a page can make its tools unavailable"); top-level page tools
  registered with JavaScript. Not on chatgpt.com in an ordinary browser, not on mobile, not form
  tools. *Documented.*
- **Agent discovery:** "Clients and browsers must visit a site directly to know if it has callable
  tools" (Chrome). There is no crawlable WebMCP manifest. *Documented.*

### Open MCP and MCP Apps

- **Protocol:** MCP 2025-11-25 and 2026-07-28 over Streamable HTTP, served by the official SDK
  already in v10r (`#mcp/tool-server.ts`). Authentication is optional in MCP; an unauthenticated
  server is legitimate. "Open MCP" is a working description here, not a standard.
- **MCP Apps** (SEP-1865, `io.modelcontextprotocol/ui`, stable 2026-01-26): a tool names a
  `ui://` resource (`_meta.ui.resourceUri`), served as `text/html;profile=mcp-app`, rendered in a
  sandboxed iframe, talking JSON-RPC over `postMessage` (`ui/initialize`, tool input/result,
  `tools/call`, `ui/update-model-context`, `ui/message`, `ui/open-link`). *Documented.*
- **ChatGPT** "implements the open MCP Apps standard for UI returned by an MCP server";
  `window.openai` is now optional, only for what the standard lacks
  (developers.openai.com/plugins/build/chatgpt-ui). *Documented.*
- **Using a server in ChatGPT needs it to be added:** in developer mode (web; paid plans per
  OpenAI's developer-mode guide as reported) with "No authentication" as an option, or as a
  published directory app. Directory submission needs a verified OpenAI Platform organisation,
  website/support/privacy/terms URLs, five positive and three negative test cases, a demo video,
  a domain challenge at `/.well-known/openai-apps-challenge`, one MCP server per app, and accurate
  tool annotations (ChatGPT treats a tool without `readOnlyHint` as a write that needs
  confirmation). *Documented.*
- **Server Cards** (SEP-2127, extension `io.modelcontextprotocol/server-card`, final 2026-10-06):
  served at `<endpoint>/server-card`; lists no tools and no capabilities on purpose; domain-level
  discovery through an **AI Catalog** at `/.well-known/ai-catalog.json` (Agent-Card project,
  pre-0.9 draft). No source shows ChatGPT or Claude reading either. *Documented format, no
  documented consumer.*

### Connection-free consumption

| Mechanism | What happens in ChatGPT without a configured connection | Status |
|---|---|---|
| Public web page, semantic HTML, JSON-LD, Open Graph | ChatGPT (search/browse) can *read* the page and describe it; it reconstructs, it does not embed | Documented (reading), never embedding |
| Prefilled prompt link `chatgpt.com/?q=…` | Opens a chat with the prompt; the model then reads the URL in it | Undocumented convention |
| WebMCP site tools | The agent *operates* the real page — only in the desktop app's built-in browser, page open | Documented, desktop only |
| A public MCP endpoint | Nothing: publishing it does not make it callable; the person must add it once (developer mode) or install a published app | Documented |
| MCP Apps (interactive UI in the conversation) | Only through an added server or an installed directory app | Documented |
| Server Card / AI Catalog / llms.txt | No documented host consumption | Unsupported as a ChatGPT mechanism |

**The assumption challenged:** there is today no way to *embed* an externally provided interactive
application in a ChatGPT conversation without the person adding a server or installing an app.
The closest connection-free paths are (a) WebMCP in the desktop app's browser — the person and the
agent operate the real page together, and (b) reading: the page, its structured data and its JSON
twin let a model reconstruct the state in words. A published, unauthenticated directory app is the
lowest-friction embedding (no account on v10r, one click to add), and needs ApeDevil's OpenAI
organisation to submit it (see § 8).

### Portability

No existing standard covers a portable *experience* contract (state schema + semantic actions +
snapshot). What exists covers the pieces: JSON Schema for state and inputs, MCP tool definitions
and WebMCP tool descriptors for actions (both are name/description/inputSchema/annotations, so one
action definition maps to both without translation), URLs for stateless handoff, schema.org for
reading. So **no new manifest format was introduced**; the contract is code that every exposure
imports, and its outward forms are the existing standards.

## 2. Decisions

1. **One contract, framework-free** (`#lib/experiences/experience-contract.ts`): semantics, state,
   actions with JSON Schema inputs and a read-only flag, pure `apply`, a snapshot and a text
   description. The product browser's contract
   (`product-browser-experience.ts`) runs over the existing taxonomy, class view and stage: it
   reuses the browser's logic, it does not restate it.
2. **The address is the state** (`experience-address.ts`). The browser already made the URL its
   only navigation state; the handoff format is therefore the website URL itself. Any origin and
   any locale prefix is accepted (only the path counts), so preview and production hand off alike.
   No token, no session, nothing to expire.
3. **Reconstruction, not screenshots.** Every exposure that holds a state draws it with the same
   stage layout, glyph library and SVG backend (`product-browser-picture.ts`): the MCP App View
   bundles them; the standalone picture resolves the same token colours to plain sRGB
   (`#lib/styles/css-tokens.ts`). The Functional Glyph Visual Standard v1.0 is preserved because
   it is the same code: look, detail by size, day/night context tones, the unfold/collapse motion
   (`layoutFrame`).
4. **The View navigates locally.** It receives a state from the tool result, then moves without
   a server round trip (the contract travels with it) and reports each move to the conversation
   with `ui/update-model-context`. "Ask about this" uses `ui/message`; "Open on v10r.dev" hands the
   state back to the website with `ui/open-link`. Its CSP lists are all empty.
5. **SVG only in the View.** WebGL works in some host sandboxes, but the SVG backend is the
   browser's baseline and needs nothing from the host; 3D stays on the website.
6. **Read-only annotations on this surface only.** `ToolRegistry.annotations` is opt-in; the
   Pattern MCP and MCP 3D still send none (B1: an annotation once made Claude Code drop a whole
   tool list). Here they are needed: ChatGPT asks for confirmation on a tool without
   `readOnlyHint`. Risk recorded in § 8.
7. **WebMCP without a consent switch** (unlike `#lib/client-actions/webmcp.ts`): these tools read
   public content and move between public addresses, exactly what a link does; the host reviews
   every call. A 60-calls-a-minute budget bounds a looping agent. Registered only where
   `document.modelContext` exists; the module is loaded only then; one `AbortSignal` withdraws
   every tool when the page leaves.
8. **Discovery is cheap and honest.** A Server Card, an AI Catalog entry, schema.org JSON-LD, an
   `alternate` JSON link. None is claimed to make the server appear in a host.

## 3. Isolation

| Concern | Experiences MCP | Pattern MCP / MCP 3D |
|---|---|---|
| Endpoint | `/api/mcp/experiences` | `/api/mcp/{public,private,admin,3d}` |
| Server identity | `v10r-experiences`; `_meta` `{surface: experiences, experiment}` | `v10r-mcp-public`, `v10r-mcp-3d`, … |
| Tool registry | `#lib/server/mcp/experiences/tools.ts` (5 tools since Phase II) | own registries; `tools.test.ts` pins that no name is shared either way |
| Resources | `ui://v10r-experiences/…` | `ui://v10r/…` |
| Security boundary | no credential; read-only; no DB, no outbound call | OAuth (3D), bearer (private/admin) |
| Rate limits | local, per instance (Phase II): 60/min per client, 600/min per instance; no Upstash | own prefixes |
| Telemetry | one `mcp.experiences` JSON log line per request (no args, answers or addresses); not in `mcp.call_log`, whose surface enum is for qualified surfaces | `mcp.call_log` |

Shared, unmodified in behaviour: the HTTP adapter, the SDK bridge (one additive optional field),
the rate limiter, the MCP Apps build. Shared domain logic: the taxonomy, glyphs and stage, read
only.

## 4. Exposures

**Website.** `ProductBrowserExposure` (`#lib/components/experiences/`) adds JSON-LD (`WebPage`,
`BreadcrumbList`, `ItemList` of the kinds on show), `<link rel="alternate" type="application/json">`
and, where WebMCP exists, the site tools. Nothing visible changes.

**WebMCP site tools** (`experience-site-tools.ts`): `product_browser_view`, `_open`, `_up`, `_find`
(from the contract's actions) and `_handoff` (the address, an assistant prompt, the MCP endpoint
and the exact call that reopens the state). A move calls the page's own `goto`, so the agent and
the person drive one interface; the answer is the new snapshot. A person's click is visible to the
next `view`.

**Open MCP server**: `open_product_browser {classId? | address?}` (with the View) and
`find_product_class {query}`. Every answer is complete as text, as `structuredContent`, and
carries the website address and the picture URL. `address` accepts any product-browser URL —
the inbound handoff from the website or from WebMCP's `_handoff`.

**Picture and state.** Standalone SVG (light or dark, labels drawn in, deny-all CSP) and JSON,
CDN-cacheable, from the same contract.

## 5. Bidirectional handoff

| From → to | How |
|---|---|
| Website → AI host with the server | Paste the page URL; the host calls `open_product_browser {address}` |
| Website → any assistant | Lab "Ask ChatGPT / Claude" links (prefilled prompt with the URL); the model reads the page |
| Browser agent → MCP host | `product_browser_handoff` returns the endpoint and the call |
| MCP App → website | "Open on v10r.dev" (`ui/open-link`) opens the same state |
| MCP App → conversation | Each move `ui/update-model-context`; "Ask about this" `ui/message` |

## 6. Security

No credential, so the guarantees are structural: every tool is pure CPU over bundled, public
data; arguments are bounded (`maxLength` in the schema, enforced in the contract); class ids are
checked against the closed list before anything is drawn; nothing is stored or fetched; the View
and the SVG carry deny-all CSPs; per-IP and surface limits run before any work. The View renders
answer text only as text nodes; its SVG markup is generated from numbers and token names.
WebMCP tools carry `untrustedContentHint: false` (v10r's own content) and run in the page's
origin only (`exposedTo` unset).

## 7. Evidence

| Check | Result | How |
|---|---|---|
| Contract, address round trip, picture parity, site tools, registry isolation, telemetry, route | 50 unit tests pass | `bunx vitest run src/lib/experiences src/lib/styles/css-tokens.test.ts src/lib/server/mcp/experiences src/routes/api/mcp/experiences` |
| **WebMCP in a real browser** | Chromium 158 `--enable-features=WebMCP`: the page registers 5 tools; `executeTool(open)` navigates the page; a click is read back by `view`; `up`, `handoff`, refusal; leaving withdraws all tools | `tests/browser/portable-experiences.spec.ts` |
| **MCP App in a host** | Official MCP client + `AppBridge`, sandboxed iframe: the View draws the state, navigates (click, Up, search), sends `ui/update-model-context`, `ui/open-link`, `ui/message` | same spec, `mcp-apps-host/host.ts` |
| Structured data, JSON twin, picture | JSON-LD on the page, alternate link resolves, picture is `image/svg+xml` | same spec |
| ChatGPT (developer mode, web) | **Not run** — needs ApeDevil's account | § 8 step A |
| ChatGPT desktop browser (WebMCP) | **Not run** — needs the desktop app | § 8 step B |
| Claude (custom connector), other hosts | **Not run** | § 8 step C |

## 8. Acceptance procedure (on v10r.dev after `vr dp`)

A. **ChatGPT, open MCP + MCP App** (web, developer mode on): Settings → Apps → Create app; URL
`https://www.v10r.dev/api/mcp/experiences`; authentication: none. In a chat: "Open the heat-pump
product browser at the split system." Expect the inline browser; click a kind; ask "what am I
looking at?" (the model should know, from the model-context update); press "Open on v10r.dev".
Then paste a product-browser URL and ask to continue there.

B. **ChatGPT desktop app, WebMCP**: open `https://www.v10r.dev/showcases/3d/product-browser` in its
built-in browser; the address bar's **Site tools** menu should list five `product_browser_*` tools.
Ask "open the brine-to-water class" and watch the page move; click something yourself and ask
what is shown; ask for the handoff.

C. **Claude** (custom connector, same URL, no auth), MCP Inspector: same as A.

D. **Connection-free reading**: from the lab, "Ask ChatGPT about it" — expect a description built
from the page (a reconstruction, not an embedding).

E. **Isolation**: the Pattern MCP and MCP 3D behave as before (their tool lists carry no
annotations).

Open questions for ApeDevil: submit an unauthenticated **directory app** (needs his verified
OpenAI organisation, four policy URLs, a demo video, the domain challenge route)? Should
annotations stay on if Claude Code is ever pointed at this server (B1 risk)? Consolidate with the
Pattern MCP after acceptance, or keep the experiences surface separate?

## 9. Where it lives

| Part | Path |
|---|---|
| Contract, address, picture, structured data, site tools | `src/lib/experiences/` |
| Token reading outside the stylesheet | `src/lib/styles/css-tokens.ts` (also used by `scripts/mcp/build-app-views.ts`) |
| WebMCP detection (shared with client actions) | `src/lib/client-actions/model-context.ts` |
| Page exposure component | `src/lib/components/experiences/ProductBrowserExposure.svelte` |
| MCP registry, telemetry, discovery docs | `src/lib/server/mcp/experiences/` |
| MCP App View | `src/lib/server/mcp/apps/product-browser.ts`, `view/product-browser.{ts,css}` → `product-browser.view.html` (`bun run mcp:apps:build`) |
| Picture palette | `src/lib/server/experiences/` |
| Routes | `src/routes/api/mcp/experiences/`, `src/routes/api/experiences/`, `src/routes/.well-known/ai-catalog.json/`, `…/showcases/experiences/` |
| Browser spec and test host | `tests/browser/portable-experiences.spec.ts`, `tests/browser/mcp-apps-host/` |
