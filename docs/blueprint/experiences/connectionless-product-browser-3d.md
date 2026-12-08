# Connectionless Interactive 3D Product Browser (C3D-02)

After [one original glyph in 3D](./connectionless-3d-glyph.md) (C3D-01): can a fresh ChatGPT
conversation, with no connection, app or upload, open the **whole** 3D Product Browser as one
interactive view — original 3D models, selected by pressing them, unfolding into their kinds,
up and back, turned and zoomed? Issue #57.

**Status: engineering verified locally (2026-12-07). Real-host acceptance: UNVERIFIED** — no run
in ChatGPT has been observed for this browser; §8 is the procedure. Nothing here claims that a host
runs it. C3D-03 (#59) repaired the delivery of these files and added the compact launch: §10.
C3D-04 (#62) runs the same published script inside the experiences MCP App on an embedded
package: [anonymous-mcp-app.md](./anonymous-mcp-app.md).

## 1. What the C3D-01 observation does and does not show

A person's fresh ChatGPT conversation (2026-12-07) showed the original Heat Pump glyph with turn,
zoom and reset controls and a report (224 triangles, 282 vertices, digest `ea62bad6` verified,
WebGL, 156 frames); the assistant said it took the GLB from the public GitHub repository and parsed
it. That supports: model-side retrieval of a public binary (GitHub, not the website) and a preview
that runs WebGL. It does not show: which code ran (the controls named, "reset", are not in the
published viewer, so the host most likely **wrote its own viewer** around the retrieved numbers),
whether the preview fetched anything at run time, whether turning worked, or that the session was
anonymous. Classification: **host-native composition from authoritative geometry** (level 3 below),
with integrity reported by the host's own code.

## 2. Host research (primary sources, checked 2026-12-07)

| Finding | Source | Kind |
|---|---|---|
| Code blocks preview HTML, React, SVG, Mermaid, Vega; "select Preview to view the result inside ChatGPT" | OpenAI Help, "Working with writing blocks and code blocks in ChatGPT" | documented |
| "If a preview requires outside resources, ChatGPT may ask for permission before connecting"; previews are sandboxed; admins control code execution and network access | same article | documented |
| JavaScript, WebGL, three.js in previews; size limits | not stated in the article | unknown |
| Lockdown Mode turns off canvas networking; browsing limited to cached content | OpenAI, "Introducing Lockdown Mode" (2026-02, updated 2026-06) | documented |
| Embedding a third-party running application without an app or connector | no mechanism documented; Apps/MCP need a connection (out of scope) | none found |

Consequence for the three delivery alternatives of the issue:

1. **Original application in the conversation**: no supported host mechanism without a connection
   was found. Not attempted; no framing or permission workaround.
2. **Velociraptor-authored portable browser** (built here): a small document — the runtime only —
   that a preview runs as is; it loads the package by URL (a consented outside resource) and
   verifies it. This is the highest-fidelity form a code-block preview can carry: the geometry
   (220 KB) cannot travel through a model's reply, the runtime (19 KB) can.
3. **Host-native composition** (what C3D-01 observed): remains the fallback; the package now gives a
   host everything to compose faithfully — every state's layout, every model's digest.

## 3. What is published

| File | Bytes | gzip | What |
|---|---|---|---|
| `package-browser.html` (the **package browser document**) | 22,731 | 9,426 | the runtime; served, it reads the package next to it |
| `package-browser.md` (its guide) | 26,270 | — | prompt, provenance, the document in a code block for a preview (names the package on www.v10r.dev, then on GitHub) |
| `experience.json` (grown) | 84,125 | 7,595 | + per state `layout.wide`/`layout.narrow` (the website's `classStage` boxes, roles, `from`), + `models.sha256`, `models.bytes`, per node `digest`, + `models.browser` |
| `glyphs.glb` (unchanged) | 220,176 | 48,227 | the kernel's triangles, 16 glyphs, 8,228 triangles |

Discovery: llms.txt (product browser section), every class's Markdown page (Navigate, first link),
the index `classes.md`, `experience.json` (`models.browser`), the sitemap (the document).
No route, no component, no client JS of the site changed.

## 4. The runtime (`package-browser-runtime.ts`)

- **Provenance**: sources in order (this site or www.v10r.dev, then
  `raw.githubusercontent.com/ApeDevil/v10r/main`); the first whose `experience.json` has the SHA-256
  the document was published with is used; the GLB is checked against the description's SHA-256,
  every glyph against its geometry digest. A mismatch is reported, never hidden.
- **Stage**: one WebGL 1 canvas; each glyph stands in the website's own box for it, in the website's
  isometric view (orthographic × √1.5 = the kernel's `projectPoint`); at rest it matches the
  website's stage picture. A shared orbit turns every glyph about its own centre; zoom grows them in
  place.
- **Picking**: a press casts a ray through the glyph's triangles (Möller–Trumbore); a kind opens, a
  trail glyph goes up to it; a drag over 6 px is a turn, not a selection. Buttons under the glyphs,
  the trail, Up and Back do the same for keyboard and assistive technology.
- **Moves**: the website's unfold stages (`UNFOLD_STAGES`, 560 ms = the page's `TRANSITION_MS`,
  checked by a test) at slot level: branch, travel, reveal, conceal; a collapse is the unfold
  backwards. Reduced motion settles at once.
- **State**: internal history (Back), `?class=` to start at a class, a continuation link to the
  same state on the website, **Copy state** (class and address to the clipboard).
- **Report** (`window.v10rBrowserReport`): retrieve, integrity, parse, identity, render, interact,
  navigate, state. Bounded work: input marks the frame dirty, one draw per animation frame; hover
  picks at most once per frame; the render check reads back once per settled state in one call;
  the event log keeps 12 entries. No telemetry, no storage.

## 5. Fidelity against the website

| Carried | Not carried (gap) |
|---|---|
| original geometry and colours (light theme), every class, hierarchy, depiction notes, the website's layout per state (wide, narrow), slot-level unfold and collapse with the website's stages and duration, selection by the model, trail, up, continuation address | the pose blend while a glyph specialises into a kind (the travelling copy swaps glyph half-way), functional motion (fans, flow), detail by size (models are `full`), dark theme, technology explainers, the slim (< 300 px) layout |

## 6. The #55 P1 finding (diagnostic hot path)

Reproduced on main: the C3D-01 viewer read 225 single pixels on **every** draw, and every input
event drew. Fixed in `glyph-model-viewer.ts`: input is drawn once per animation frame, the render
check reads the canvas back **once, in one call, on the first frame**. Regression checks: browser
specs count `readPixels` (60 drag moves → 1 call in the viewer; turning the package browser → 1
call), and `readbacks` is in both reports.

## 7. Results by condition

| Condition | What was run | Result |
|---|---|---|
| Local browser, served | Chromium headless, SwiftShader WebGL; `tests/browser/package-browser.spec.ts` | **VERIFIED**: integrity and 16/16 digests; Heat Pump → Air-to-Water → Split → Indoor Unit by pressing the models; up, back, trail step, trail glyph, label button; turn, wheel, button and key zoom, reset; every one of 19 classes plus the entry opens and every kind and trail glyph on its stage is pickable; one readback while turning; reduced motion |
| Simulated preview (not a host) | the guide's block in a `sandbox="allow-scripts"` `srcdoc` frame (opaque origin) | **VERIFIED locally**: loads the package cross-origin under CORS and is browsed by pressing; falls back to the second source when the first is refused; reports `no source answered` when both are |
| Real ChatGPT, fresh session, name only | — | **UNVERIFIED** (no ChatGPT access here) |
| Model-context round trip (host knows the selected class) | — | **not available** by design of a preview: no channel back; the reader copies the state |
| Live service embedding | — | **not attempted**; none exists without a connection |

## 8. Human procedure (≈10 minutes, after `vr dp`)

Fresh ChatGPT chat, temporary chat or memory off, no connectors, ordinary account.

1. Prompt, exactly: "Check out the Velociraptor 3D Product Browser and open it here so I can explore its 3D models."
2. If it does not reach the guide: "Use https://www.v10r.dev/showcases/3d/product-browser/package-browser.md and open its compact launch as an HTML preview, unchanged."
   If the launch says "did not load": "Open the package browser document from the same guide as a preview, unchanged."
3. In the preview: allow outside resources if asked (record the prompt). Press the Heat Pump model, then Air-to-Water, Split, Indoor Unit; then Up, Back, a trail step; drag and zoom.
4. Copy the report lines under the view.

Record: the URLs the assistant used, whether a preview opened by itself or after Preview, any
consent prompt, the report lines, and whether the view was **our document** (its title "Velociraptor
3D Product Browser: heat pump classes as original 3D glyphs" and the report format) or a viewer the
host wrote. Pass: `retrieve` from www.v10r.dev or GitHub, `integrity … = published`,
`identity 16 of 16`, `render ok`, `navigate` with `open by glyph` moves along the path, `interact ok`
— without upload, connection or leaving the chat. If the host rewrote the document, report it as
host-native composition (level 3), not as the portable browser.

## 9. Limits

- The preview must be allowed to load two public files; with Lockdown Mode or a workspace that
  blocks network, the report stops at `load` with the reason, and only level 3 remains.
- The document is 22.7 KB of text; whether a model copies it unchanged is the open transfer
  question (C3D-01 condition D). Its integrity line catches a changed package, not a changed runtime.
- GitHub `main` and the production site can differ between a merge and `vr dp`: the document then
  takes the source that matches its published SHA-256 and says which.

## 10. C3D-03: delivery repair and compact launch (#59)

### Root cause of the 404

`https://v10r.dev/showcases/3d/product-browser/package-browser.html` answered "No such product
class" although the file was in the build. The static-first routing table
(`scripts/build/static-delivery-routes.ts`) puts, ahead of the file lookup, one route per public
function that sends a **signed-in visitor, the owner's debug pairing or a custom palette** to that
function. The product browser's `[...class]` route matches any path below it, dots included, so
for such a visitor every file published beside the pages (`package-browser.html`, `.md`,
`experience.json`, `glyphs.glb`, the one-glyph files) went to the page function, which read
`package-browser.html` as a class id. Anonymous requests got the file. The same shape hit every
file under a route with an optional or rest parameter (the home route's `/favicon.svg`,
`/showcases/3d/[model]`'s `product-browser.png`): on the efc9c21 table, 222 published-file requests
of signed-in, paired or palette visitors missed their file. Shown with the deployment's own table
and `decide()` (`scripts/perf/serve-build-output.ts`), not with a dev server. Which cookie the
tester's browser carried is not recorded here; an ordinary anonymous request got the file.

### Fix and regression check

- The routes ahead of the file lookup match page addresses only (`pageAddressesOf`: no dot in the
  path, or a page's `__data.json`). A page's own render for a signed-in visitor, a request-state
  render and a genuine unknown class (404 by the function) are unchanged.
- The build refuses a routing table in which any file under `static/` is not answered by the file,
  for six kinds of visitor (anonymous, signed in, paired, custom palette, `Accept: text/markdown`,
  every request-state parameter plus a tracking one): `unreachableFiles`, run by `bun run build`,
  so `validate:build` and `vr dp` both stop on it. Unit tests: `static-delivery-routes.test.ts`.
- `CROSS_ORIGIN_FILES` (`#lib/server/http/static-delivery.ts`) writes
  `Access-Control-Allow-Origin: *` for the package folder into the table: a sandboxed preview has
  an opaque origin, and the runtime's fetches and the launch's SRI script load need it. Before, the
  deployment relied on the platform's default.

### Canonical executable entry

`https://www.v10r.dev/showcases/3d/product-browser/package-browser.html` (unchanged address; the
document carries the runtime inline and reads `experience.json` and `glyphs.glb` beside it).
Discovered through the guide, `experience.json` (`models.browser.document`, `.script`, `.guide`),
llms.txt, every class's Markdown page and the sitemap.

### Direct launch in ChatGPT: what exists (checked 2026-12-07)

| Mechanism | Finding | Kind |
|---|---|---|
| Embed the original application (an iframe or URL of v10r.dev) in the conversation | no documented mechanism without an app/connector; not attempted | none found |
| HTML code-block preview | runs in sandboxed nested iframes without access to chatgpt.com; loading remote scripts, fetching or opening external URLs is intercepted and shown for approval (Check Point Research, Nov 2026); since 2026-09-18 popups are no longer allowed from the preview sandbox | secondary, from a security study |
| Lockdown Mode / admin network policy | turns preview networking off | documented |

So the original application cannot be launched in the conversation without a connection. What a
preview can run is publisher-authored code, either retyped by the model (the 23 KB document) or
loaded by URL after consent.

### The compact launch

`package-browser.js` is the document's runtime, view and preview configuration as one script (it
puts the view into an empty page). The guide now leads with a launch of about 800 bytes: one
`<script src=…/package-browser.js integrity="sha384-…" crossorigin="anonymous">`. What travels into
the conversation is those lines; the runtime and the package come from the publisher, and the
integrity value means the preview runs exactly the published runtime or nothing (it then says
"did not load" and names the guide). Requirements: preview scripts on, one outside script and two
outside fetches allowed (one consent where the host asks), WebGL. No GitHub fallback for the
script (raw.githubusercontent.com serves `text/plain` with `nosniff`, which a browser will not run);
the full document remains the fallback and keeps its GitHub source.

| Form | Travels into the chat | Runtime is the published one | Needs |
|---|---|---|---|
| Compact launch | ~0.8 KB HTML | yes, by SRI | script + fetch consent |
| Full document (fallback) | 23 KB HTML, retyped | only if copied exactly (not checked) | fetch consent |
| Host-native viewer | nothing of ours | no | — |

Between a merge and `vr dp` the guide on GitHub and the script on the site can differ; the launch
then refuses the script, as designed.

### Results (#59)

| Condition | Result |
|---|---|
| Production build, routing table, every `static/` file × 6 visitors | **VERIFIED locally**: all answered by the file (refused before the fix: 222 misses) |
| Served build (`serve-build-output.ts`, debug-paired cookie), every package file | **VERIFIED locally**: 200 from the file, bytes equal to `static/`, expected type (`text/html`, `text/markdown`, `text/javascript`, `application/json`; the local server labels `.glb`/`.gltf` as octet-stream, the platform's own types are not shown here), `access-control-allow-origin: *`; `?class=…&utm_source=…` gets the file; an unknown class 404, a real class 200 |
| Served build, Chromium + SwiftShader, `tests/browser/package-browser.spec.ts` (9 specs) | **VERIFIED locally**: the served document, every class, Heat Pump → Air-to-Water → Split → Indoor Unit by pressing the models, up, back, turn, zoom, one readback; as a sandboxed preview the full document (site and GitHub fallback) and the compact launch (SRI script beside the package, the same path, up, back); a launch with a wrong integrity value runs nothing and names the guide |
| Apex/www canonical, the platform's caching | not testable locally; unchanged by this work (domain settings) |
| Real ChatGPT, fresh session | **UNVERIFIED**: needs `vr dp`, then §8 |
