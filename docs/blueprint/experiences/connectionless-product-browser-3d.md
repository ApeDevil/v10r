# Connectionless Interactive 3D Product Browser (C3D-02)

After [one original glyph in 3D](./connectionless-3d-glyph.md) (C3D-01): can a fresh ChatGPT
conversation, with no connection, app or upload, open the **whole** 3D Product Browser as one
interactive view — original 3D models, selected by pressing them, unfolding into their kinds,
up and back, turned and zoomed? Issue #57.

**Status: engineering verified locally (2026-12-07). Real-host acceptance: UNVERIFIED** — no run
in ChatGPT has been observed for this browser; §7 is the procedure. Nothing here claims that a host
runs it.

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
2. If it does not reach the guide: "Use https://www.v10r.dev/showcases/3d/product-browser/package-browser.md and open the package browser document as a preview, unchanged."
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
