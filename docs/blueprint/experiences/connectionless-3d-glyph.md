# Connectionless 3D Glyph (C3D-01)

After the [experience package](./portable-glyph-experience.md) (Phase IV): can an ordinary
ChatGPT conversation, with no connection, app or upload, find the 3D Product Browser and show one
of its **original** glyphs as an interactive 3D model the person can turn and zoom? Issue #53.

**Status: built and verified locally (2026-12-07). Real-host acceptance: UNVERIFIED** — no run in
ChatGPT has been observed yet; §6 is the procedure. Nothing here claims that a host renders it.

## 1. The delivery chain

| Stage | Question | Where it can fail |
|---|---|---|
| 1 Discovery | Does the model find the browser and the 3D resource from a name? | search index, llms.txt, page links |
| 2 Model-side retrieval | Can the model read the resource (text, binary)? | browsing tool, URL safety check, DNS of the model's sandbox |
| 3 Transfer into a preview | Does the geometry reach the preview: fetched at run time, or written into it? | preview network policy and consent; the model copying a long document unchanged |
| 4 Runtime loading | Does the preview's fetch complete (status, type, bytes)? | sandbox, CORS, consent dialog, admin network setting |
| 5 Parsing | Is it read as the right glyph and size? | format, truncation, transcription errors |
| 6 Rendering | Does WebGL exist and draw it? | WebGL in the preview frame, shader support |
| 7 Interaction | Do drag, wheel, pinch and keys reach the canvas? | frame focus, pointer events |
| 8 Presentation | Does the preview open by itself? | host UI (Preview button, consent) |

The Phase IV failure (the model's `curl` could not resolve `www.v10r.dev`) is stage 2 in the
model's code sandbox. It says nothing about stage 4 (a preview's own fetch) and nothing about the
site: from here the file answers `HTTP 200`, `model/gltf-binary`, `access-control-allow-origin: *`.

## 2. Research (primary and near-primary sources, checked 2026-12-07)

| Finding | Source | Kind |
|---|---|---|
| Code blocks preview HTML, React, SVG, Mermaid, Vega | OpenAI Help, "Working with writing blocks and code blocks in ChatGPT" | documented |
| "If a preview requires outside resources, ChatGPT may ask for permission before connecting"; admins control code execution and network access | same article | documented |
| The HTML preview runs in two nested sandboxed iframes; remote images, scripts and links are intercepted and surfaced as warnings; Lockdown Mode disables network requests from generated code | Check Point Research, 2026-11-05 (fixed popup escape 2026-09-18) | security research |
| WebGL in previews | no source either way; a community RFC (2026-07) asks for a WebGL preview, OpenAI support could not confirm one | unknown |
| A URL is fetched by the model automatically when it is in an independent public index | OpenAI post (2026-01), Phase IV research | secondary |

Consequence: the form that needs **no request at run time** is the most likely to survive the
preview (stage 4 is a consent dialog at best, blocked at worst), so the strongest candidate is a
self-contained document — if the model can move it into the preview unchanged (stage 3).

## 3. What is published

One glyph: **Heat Pump** (`heat-pump`, the top class): the browser's own identity, 224 triangles,
282 vertices, one opaque primitive. All files are derived at build time by
`experiences:publication:build` from the kernel (`glyphModelsGlb(library, ['heat-pump'], …)`),
never by hand; `glyph-model-files.test.ts` fails when a served file differs from its source.

| File (next to `heat-pump.glyph.png`) | Form | Bytes | gzip | Value of the experiment |
|---|---|---|---|---|
| `heat-pump.glyph.glb` | glTF 2.0 binary, one node | 7,116 | 2,518 | binary retrieval; runtime fetch of a standard asset; any glTF viewer |
| `heat-pump.glyph.gltf` | glTF 2.0 JSON, buffer as data URI | 9,086 | 3,009 | text retrieval of a complete standard file |
| `heat-pump.glyph.mesh.json` | `v10r.glyph-mesh/1`: positions (shortest exact float32 decimals), palette colours, indices, the files' SHA-256 | 10,935 | 2,807 | geometry a model can read as numbers; integrity manifest |
| `heat-pump.glyph.html` | the **glyph model viewer**, mesh embedded, zero requests; `?source=glb\|gltf\|mesh` loads a file | 23,116 | 8,008 | positive control; the self-contained preview |
| `heat-pump.glyph.md` | the guide: files, hashes, the viewer in a code block "use as is", and a second viewer that fetches the GLB | 38,107 | 9,104 | discovery and transfer through text |

Not published: textual glTF without embedded buffer (needs a second request, nothing new), a
primitive (pose) form (needs the kernel to triangulate: a second engine), more glyphs (out of scope).

**Geometry digest** `ea62bad6` (FNV-1a 32 over each primitive's blend flag, float32 positions,
RGBA bytes, uint32 indices): equal for all forms and for the `heat-pump` node of `glyphs.glb`;
the viewer recomputes it from what it loaded and reports `= kernel` or `!= kernel`.

**Discovery**: llms.txt (product browser section), every class's Markdown page (Navigate), the
index `classes.md`, `experience.json` (`models.oneGlyph`), the sitemap (the viewer document).

## 4. The diagnostic viewer

`glyph-model-viewer.ts`, ~10 KB of plain ES2017, WebGL 1, no dependency: orthographic view,
drag and arrow keys turn, wheel, pinch, `+`/`−` and buttons zoom. One report line per stage,
also in `window.v10rGlyphReport`:

```
ok    retrieve: HTTP 200, model/gltf-binary, 7116 bytes from …/heat-pump.glyph.glb
ok    integrity: sha256 99fa3a4a4512f749 = published
ok    parse: glTF 2.0 binary (GLB), glyph "heat-pump", 1 primitive(s), 224 triangles, 282 vertices
ok    identity: geometry digest ea62bad6 = kernel
ok    render: WebGL 1.0 (OpenGL ES 2.0 Chromium) on ANGLE (… SwiftShader …); frame 8, 151 of 225 sampled pixels show the glyph
ok    interact: 5 turn(s), 2 zoom step(s); now yaw -0.015, pitch 0.915, zoom 1.375
```

Bounded work (#57, after the #55 review found 225 single-pixel readbacks per drawn frame): input
is drawn once per animation frame, and the render check reads the frame back once, in one call,
on the first frame; `readbacks` in the report counts it.

A refused fetch reports `FAIL load: the request did not complete … no HTTP status reached the
page` and draws nothing; a missing WebGL context reports `FAIL render: no WebGL context`. The
render line reads back pixels, so "drawn" means pixels differ from the background, not that a
call returned. Fidelity: unlit, vertex colours final (the website's light and wash), linear to
sRGB in the shader; this glyph has no see-through parts (the viewer draws `BLEND` primitives
after opaque ones, as the website does).

## 5. Results by condition

| Condition | What was run | Result |
|---|---|---|
| A — local browser (positive control) | Chromium 1243 headless, SwiftShader WebGL; viewer embedded and `?source=glb/gltf/mesh` from a static server; drag, wheel, button | **VERIFIED**: all four forms render the same geometry (digest `ea62bad6 = kernel`, SHA-256 `= published`), 224 triangles, turn and zoom (`tests/browser/glyph-model-files.spec.ts`) |
| A′ — simulated preview (not a host) | the guide's two code blocks in a `sandbox="allow-scripts"` `srcdoc` iframe (opaque origin) | **VERIFIED locally**: self-contained block renders with no request; fetching block loads cross-origin under CORS; refused request reported at `load`. A simulation of the iframe shape only |
| Independent parser | three.js `GLTFLoader` on GLB and glTF | **VERIFIED**: 224 triangles, `MeshBasicMaterial` (unit test) |
| B — model-side retrieval in ChatGPT | — | **UNTESTED** here (no ChatGPT access in this environment); Phase IV observed a DNS failure for the full GLB in the model's code sandbox |
| C — ChatGPT preview with public asset loading | — | **UNTESTED**; documented behaviour: may ask for permission, may be intercepted |
| D — ChatGPT preview with self-contained geometry | — | **UNTESTED**; the open question is whether the model copies a 23 KB document unchanged |
| E — fresh session, explicit URL | — | **UNTESTED** |
| F — fresh session, name only (primary acceptance) | — | **UNTESTED**. Real-host acceptance: **unverified** |

Not a result: a preview the model authors itself and nobody runs, a screenshot, an SVG, or a
local browser test. Only a host run with the report visible (or a person's observation) counts.

## 6. Human procedure (≈10 minutes, after `vr dp`)

Use a fresh ChatGPT chat, memory off or a temporary chat, no connectors.

1. **F (primary)**: "Check out the Velociraptor 3D Product Browser and show me one of its original 3D glyphs as an interactive model."
2. If it does not reach the guide, **E**: "Use https://www.v10r.dev/showcases/3d/product-browser/heat-pump.glyph.md and show the glyph interactively."
3. **D**: "Take the 'Self-contained viewer' HTML from that page unchanged and open it as a preview."
4. **C**: "Now preview the 'Viewer that loads the published file' block." Note any permission prompt.
5. In each preview: drag, scroll or pinch, then copy the report lines under the model.

Record per step: did it find the page (which URL), did a preview open (by itself or after
pressing Preview), any consent prompt, the report lines, and whether turning and zooming worked.
Pass for F: `identity … = kernel`, `render … ok`, `interact … ok` without upload, connection or
leaving the chat. If the report says `identity != kernel`, the model changed the geometry while
copying: a transfer failure, not a render failure.

## 7. Limits and next goal

- Static `full` detail and pose; no unfolding, motion or day/night tones (as the GLB in Phase IV).
- The self-contained viewer is 23 KB of text: copying it unchanged is the bottleneck we expect in D;
  a smaller glyph or quantised positions would shorten it, at the cost of exactness.
- Followed by C3D-02, [the whole browser in one interactive 3D view](./connectionless-product-browser-3d.md).
- Next recommended goal, depending on §6: if D passes, the whole browser as one self-contained
  preview (the standalone package document already carries everything); if only C passes, a
  consented single fetch of `glyphs.glb`; if neither, the boundary is the host's and the result is
  P4 (interactive SVG) in chat plus the website for 3D.
