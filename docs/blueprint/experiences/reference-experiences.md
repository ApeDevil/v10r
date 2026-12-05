# Reference Experiences and Experimental Rounds (Phase II)

Phase II of [portable interactive experiences](./portable-experiences.md): the one contract
carried from a single experience (the 3D Product Browser) to six reference experiences, each the
smallest meaningful case of one capability, and the experimental rounds that test each exposure
without another influencing it.

**Status: experimental, isolated, awaiting human acceptance (2026-12-05).** Branch
`claude/cloud/portable-experiences`. Nothing here is a claim about ChatGPT or Claude: every
"verified" below names the environment it was verified in.

| Where | What |
|---|---|
| `/showcases/experiences` | The lab: experiences, rounds (pin / clear), runtime capabilities, MCP endpoint, acceptance steps |
| `/showcases/experiences/{static-image,pipe-specification,heat-flow-calculator,glyph-turntable,lit-cube}` | E1–E5 pages; the address is the state (`?param=value…`) |
| `/showcases/3d/product-browser/…` | E6, unchanged in look; renders under the pinned round too |
| `/api/experiences/<id>/state?…` | Any state as JSON (with `issues` for what the query could not use) |
| `/api/experiences/<id>/picture.svg?…&theme=` | E1, E4, E5, E6 as standalone images (deny-all CSP) |
| `/api/experiences/round/<r0…r5|clear>?return=/path` | Pin a round for this browser session |
| `/api/mcp/experiences` | The open MCP server: 5 read-only tools, 2 Views |

## 1. The six experiences

| Code | Experience | Demonstrates | Picture | View |
|---|---|---|---|---|
| E1 | Static image (`static-image`) | A fixed picture with its text alternative: discovery and description with nothing to change | ✓ | generic |
| E2 | Pipe specification (`pipe-specification`) | A form: five structured inputs, per-field and cross-field rules, editable state, a submit step, a deterministic result; no personal data, nothing sent or stored | — | generic |
| E3 | Heat flow calculator (`heat-flow-calculator`) | Local deterministic computation (volume flow, Carnot and estimated COP) driven by a person or an agent | — | generic |
| E4 | Glyph turntable (`glyph-turntable`) | A procedural SVG from the glyph kernel, turned and sized; detail follows the Visual Standard's size rule | ✓ | generic |
| E5 | Lit cube (`lit-cube`) | WebGL with capability detection and an identical SVG fallback; it reports which path it got | ✓ | generic |
| E6 | Product browser (`product-browser`) | The navigable hierarchy with animated transitions (Functional Glyph Visual Standard v1.0) | ✓ | its own |

E1–E5 are **parameter experiences** (`#lib/experiences/parameter-experience.ts`): fields declared
once (number, choice, switch, text) yield the state schema, parsing, validation, addressing, the
`view`/`set`/`reset`/`submit` actions, the snapshot and the description. E6 is written by hand.
That both kinds satisfy one contract unchanged is the evidence that the contract generalises
beyond the product browser and beyond heat pumps (E3 and E5 have nothing to do with a taxonomy).

## 2. Contract refinements, and why each was needed

Only what a demonstrated case required (the Phase I contract is otherwise unchanged):

| Refinement | Required by |
|---|---|
| `addressing` on the contract (path, `toParams`/`fromParams`, optional path suffix) | E1–E5 put state in the query, E6 in the path: the address module could no longer hard-code the product browser |
| `ExperienceIssue {field, message}` and `issues` on a refusal | A form must say *which* field is wrong; one message for five fields cannot be acted on |
| `StateReading {state?, issues}` | An address is read leniently (a wrong value falls back and is named), a tool's state strictly; both need the issues |
| `runtime()` on site-tool answers | E5: an agent must learn the rendering path the page really got, not assume WebGL |

**State policy.** A state is always valid. A mistyped address still opens the experience at the
fallback and lists what it could not use; a state that breaks a cross-field rule falls back as a
whole. `set` refuses invalid input atomically with one issue per field. The MCP tools refuse a
lenient address with issues rather than silently showing a fallback.

## 3. Experimental rounds

A round decides which exposures the pages offer. It is pinned per browser session by an
`HttpOnly`, `SameSite=Lax` session cookie (`v10r_experience_round`) from the lab, read on the
server so the first HTML already matches, and shown on every experience page while pinned. An
agent that keeps no cookies pins a round by address instead: `?round=r0`…`r5` on any experience
page wins over the cookie for that request only, stays out of the canonical URL, and its clear
link drops the parameter (Phase III, [connectionless product browser](./connectionless-product-browser.md)). An
unpinned page renders R4. The round is a presentation switch, never a grant: the MCP endpoint
and the JSON and picture routes stay public whatever is pinned (they are what R2 tests the
*discovery* of).

| Round | Site tools | JSON-LD + alternate | Handoff names MCP | Host condition |
|---|---|---|---|---|
| R0 Ordinary website | off | off | off | no experiences server added |
| R1 WebMCP only | on | off | off | no server added; a WebMCP browser |
| R2 Unconnected open MCP | off | on | on | no server added |
| R3 Connected open MCP | off | on | on | server added, no authentication |
| R4 Combined (default) | on | on | on | server added and a WebMCP browser |
| R5 Qualification | on | on | on | R4, repeated per host; outcomes into § 7 |

E2 has a second WebMCP variant, `?webmcp=declarative`: the form itself becomes the tool
(`toolname`, `tooldescription`, `toolparamdescription`) and the imperative tools stand down,
because Chromium refuses a duplicate tool name and the two kinds must be tested apart.

**Kill switch.** `EXPERIENCES_SURFACE=off` withdraws the MCP endpoint, the server card, the AI
catalog, the state and picture routes (404) and every page's tools and hints (pages render R0
with a notice). Read per request; nothing else on the site changes.

## 4. Resource consumption

**Decision: local, per-instance limits for this surface, never Upstash** (`#lib/server/experiences/surface-limits.ts`).

| Question | Finding | Decision |
|---|---|---|
| Fail-open on Upstash timeout | The shared limiter allows a request when Upstash times out (designed for sign-in UX) | Not used here: a local count has no remote dependency, so no fail-open path exists |
| Fallback when Redis is down | Shared limiters fall back to per-instance counting | Already per-instance; nothing degrades |
| Quota | Each shared check is one Upstash command from a free quota shared with sign-in, MCP and cron | An anonymous surface must not be able to spend it: zero Upstash commands |
| Per client / per surface | MCP 60/min per client (IPv6 by /64) and 600/min per instance; reads 120 and 1,200 | Bounds CPU per instance, which is the only resource a call uses |
| Serverless scaling | Allowances multiply by instance count | Accepted: a call is pure CPU (≈1–5 ms, no DB, no fetch), bounded by platform concurrency |
| Cacheability | State JSON `s-maxage=86400`, pictures `s-maxage=86400`, discovery `s-maxage=3600` | Repeated reads of one state never reach a function |
| Static delivery | Pages are SSR (the round cookie), not prerendered | A prerendered R4 is possible later; not needed at current traffic |
| Bundle every page loads | SvelteKit's route table ships to every page; six new routes added 0.6 KB to it and broke the shared-bundle and heaviest-route ceilings | The lab and E1–E5 are one route (`experiences/[[experience]]`, an unknown id 404s) and the round is read in page loads, not layouts: shared bundle 98.9 KB, as on `main` |
| Telemetry amplification | One `mcp.experiences` log line per MCP request; rate-limit rejections tallied into one line a minute (`experiences.rate_limited`) | A flood is not a log flood |
| Cost | No new service, database, external AI API or recurring cost | — |

## 5. Security and edge cases

| Case | Behaviour |
|---|---|
| Oversized address or query (> 2,048) | Refused before parsing (`414` on routes, an issue in tools) |
| A parameter > 256 characters | Refused unread |
| Broken percent-encoding | "The address has broken percent-encoding."; the URL parser's own lenient decoding is not trusted for paths |
| Unknown experience, class or path | Named refusal; tools add a next step (`list_experiences`, `find_product_class`) |
| Ambiguous or conflicting arguments | Refused, never guessed: `state` + `address`, an address of another experience than `experience`, `classId` + `address` |
| Free text in the form | One label, ≤ 32 characters, `[A-Za-z0-9][A-Za-z0-9 ._'-]*`; no personal data is asked for |
| Round switch `return` | Must start with `/`, not `//`, no backslash, ≤ 2,048; otherwise the lab |
| Concurrent person and agent | One page, one state: an agent's `set` moves what the person sees, the person's edit is what the agent's next `view` reads (browser spec); declarative WebMCP fills the form and waits for the person's Submit |
| Cross-session isolation | Tools are stateless; the state travels in each call (unit test) |
| WebMCP lifecycle | Tools load only where `document.modelContext` exists, are withdrawn on leaving, stand down under R0/R2/R3 and the declarative variant |
| MCP App lifecycle | The View disposes its WebGL context on teardown; it submits with a button (hosts sandbox without `allow-forms`, where a submit event never fires) |
| Unsupported rendering | E5 and its View fall back to SVG with the reason; context loss also falls back |
| Accessibility | Native labelled controls, issues as `role=alert` text, results in `aria-live`, pictures with accessible names, the same keyboard path as any form; reduced motion is irrelevant here (no animation outside E6, which already honours it) |
| Mobile | Single-column layout under 900 px; the View uses the host width |

The read-only annotations stay on the Experiences MCP only (ChatGPT asks for confirmation on a
tool without `readOnlyHint`; the ChatGPT plugin guidelines require explicit annotations, §6.3).
The Pattern MCP and MCP 3D still send none (B1), pinned by `tools.test.ts`.

## 6. Host research (2026-12-05)

- **ChatGPT desktop app on Linux.** Official preview since 2026-08-11: Ubuntu 24.04/26.04 (.deb),
  Debian 13, Fedora 43/44 (.rpm), Arch (script), x64 and ARM64; Wayland experimental; Computer Use
  not in the preview. Whether its built-in browser and **site tools (WebMCP)** run on Linux is
  **not documented**: the WebMCP page says site tools run "only in the ChatGPT desktop app's
  built-in browser" without naming an OS; the browser page mentions a shortcut "on Windows and
  Linux". Status: *conditional, untested*. ChatGPT Atlas: macOS only (third-party report).
- **MCP Apps sandbox and WebGL.** Neither the ChatGPT docs nor the MCP Apps spec state whether
  WebGL is allowed in the View iframe, nor a size limit; `_meta.ui.csp` and `_meta.ui.permissions`
  exist. E5's View is the probe: it reports the path it got to the conversation.
- **Claude.** MCP Apps do not mount in Cowork third-party deployments (anthropics/claude-ai-mcp#236,
  open). Claude.ai custom connectors: untested here.
- **Declarative WebMCP** (Chrome, 2026-09-25): verified in Chromium here (§ 7).
- **ChatGPT directory (not submitted, by decision).** Requirements, in case it is ever decided: a
  verified individual or organisation (owner or Apps Management Write), four HTTPS URLs (website,
  support, privacy, terms), exactly 5 positive and 3 negative test cases, a demo video, release
  notes; display name and short description ≤ 30 characters, long description ≤ 4,000, up to 3
  prompts ≤ 128 characters, a square icon ≥ 48 px ≤ 5 MiB, a brand colour with 2:1 contrast,
  ≤ 25 keywords; a domain token at `/.well-known/openai-apps-challenge`; one MCP server per
  plugin, scanned daily; auth none/OAuth/mixed; explicit annotations; content suitable for ages
  13–17; one active review at a time; a countries allowlist.

## 7. Compatibility matrix

Each cell: **reference environment** (Chromium with WebMCP; the SDK MCP Apps host in
`tests/browser/mcp-apps-host/`; the official MCP client) · **AI hosts** (ChatGPT web / desktop,
Claude). V verified, C conditional, U unsupported, ? untested, — not applicable.

Dimensions: **Disc**overy (the agent finds the experience), **Interp**retation (it understands
the state), **Exec**ution (it changes the state), **Embed**ding (the real experience renders in
the host), **Inter**activity (person and agent both act on it), **Port**ability (the state moves
to another exposure intact).

| Round | Exp. | Disc | Interp | Exec | Embed | Inter | Port |
|---|---|---|---|---|---|---|---|
| R0 | E1–E6 | — · ? | — · ? | U · U | U · U | U · U | V · ? |
| R1 | E1 | V · C | V · C | V · C | U · U | — · — | V · C |
| R1 | E2 (imperative / declarative) | V · C | V · C | V · C | U · U | V · C | V · C |
| R1 | E3, E4, E5 | V · C | V · C | V · C | U · U | V · C | V · C |
| R1 | E6 | V · C | V · C | V · C | U · U | V · C | V · C |
| R2 | E1–E6 | V · ? | V · ? | U · U | U · U | U · U | V · ? |
| R3 | E1, E4 | V · ? | V · ? | V · ? | C · ? | C · ? | V · ? |
| R3 | E2, E3 | V · ? | V · ? | V · ? | V · ? | V · ? | V · ? |
| R3 | E5 | V · ? | V · ? | V · ? | V · ? (path reported) | V · ? | V · ? |
| R3 | E6 | V · ? | V · ? | V · ? | V · ? | V · ? | V · ? |
| R4 | E1–E6 | as R1 + R3 | as R1 + R3 | as R1 + R3 | as R3 | as R1 + R3 | V · ? (site → MCP call verified) |
| R5 | E1–E6 | ? | ? | ? | ? | ? | ? |

Notes. R0/R2 "Disc" for an AI host means the host fetching the page or the hints unprompted;
no host is documented to read a Server Card or AI Catalog. R1 is "C" for hosts because the
only documented WebMCP host is the ChatGPT desktop app's browser, platform support unstated. R3
E1/E4 embedding is "C" in the reference host: the same generic View that is verified for E2, E3,
E5, but not separately asserted. E1 has nothing to interact with. R5 is the real-host run itself.

## 8. Telling a real embedding from a reconstruction

A host that *embeds* runs this View; a host that *reconstructs* describes or redraws from text.

1. **The View announces itself**: an embedded E1–E5 View shows the code badge (E2…) and the
   "Open on v10r.dev" / "Ask about this" buttons; E6 its own stage and Up button.
2. **An edit in place reaches the model**: change a field in the View, then ask "what value did I
   just set?" without typing it. Only a running View sends `ui/update-model-context`.
3. **E5 reports a path no text contains**: an embedded lit cube tells the model "Rendering:
   webgl2 / webgl / svg (reason)". A reconstruction cannot know it.
4. **The picture is exact**: compare with `/api/experiences/<id>/picture.svg` of the same address;
   a reconstruction draws something else (or a generic image).
5. **"Open on v10r.dev" opens the exact address** (`ui/open-link`), including every parameter.

Any of 2, 3 or 5 failing means the host reconstructed, whatever it looks like.

## 9. Pattern decision

One new record, **`portable-experience`** (kind `pattern`, deep): it composes `mcp-app-provider`
(conditional: when the hosts render MCP Apps) and references `webmcp` (the same browser API, but a
different publication with no consent catalogue) and `url-search-state` (the same idea for one
page's view state). The six experiences are its **reference implementation**, not records: none
is a concept of its own, and a record per experience would duplicate one concept six times. Not
a specialisation of either neighbour (it keeps neither's full invariant set) and not several
patterns (the exposures are not adopted apart: without the contract none of them is this
pattern). Maturity follows from its evidence; no host interoperability is claimed.

## 10. Evidence

| Check | Environment | Where |
|---|---|---|
| Contracts, rules, results, addresses, edge cases, rounds, limits, tally, tools, routes | node (unit) | `src/lib/experiences/*.test.ts`, `src/lib/server/experiences/`, `src/lib/server/mcp/experiences/tools.test.ts`, `src/routes/api/experiences/experience-reads.test.ts`, `src/routes/api/mcp/experiences/server.test.ts` |
| Every page, local edits, form, no-JS form, lenient address, glyph detail | Chromium | `tests/browser/reference-experiences.spec.ts` |
| WebGL2 on SwiftShader; SVG forced; SVG with WebGL disabled at launch | Chromium | same |
| Rounds R0–R4: tools, JSON-LD, MCP handoff; agent ↔ person on one page; E5 runtime in tool answers | Chromium `--enable-features=WebMCP` | same |
| Declarative WebMCP: schema from the form, agent fills, person submits, `respondWith` answers (Chromium leaves the switch `insulated` out of the derived schema: its checkbox shares its name with the hidden no-JS fallback) | Chromium `--enable-features=WebMCP` | same |
| Generic View in a host: E3 edit → `ui/update-model-context`; E2 submit; E5 path reported | SDK test host (official client + AppBridge) | same |
| E6 regressions | Chromium | `product-browser.spec.ts`, `portable-experiences.spec.ts` |
| ChatGPT, Claude | **not run** | acceptance package |
