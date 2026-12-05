# Portable Glyph Experience (Phase IV)

Phase IV of [portable interactive experiences](./portable-experiences.md), after the
[connectionless product browser](./connectionless-product-browser.md): the experience should
travel, not necessarily the application. A reader with no connection gets the whole product
browser — hierarchy, original glyphs, moves, 3D geometry — in one or two requests, in the
richest form it can use.

**Status: experimental (2026-12-05).** Branch `claude/cloud/portable-glyph-experience`. Host
behaviour is expected, not verified, until the acceptance tests run in ChatGPT.

## 1. Research (what changed since Phase III)

| Question | Finding | Kind |
|---|---|---|
| ChatGPT canvas | Removed on 2026-05-28 for current models; its role went to **code blocks with Preview** (HTML, React, SVG, Mermaid, Vega) and to "Intelligent UI" inline widgets (since 2026-10-07) | secondary sources quoting OpenAI release notes |
| Network in previews | Previews run in a sandbox; "if a preview needs outside resources, ChatGPT may ask before it connects"; admins can turn network off | secondary sources; not documented in detail |
| WebGL / three.js in previews | No source either way | unknown |
| Why single glyph PNGs failed where composites worked | OpenAI's URL safety check: a URL is fetched automatically when that exact URL is in an independent public web index; otherwise it may need explicit user action. Composite pictures are named in page HTML (`og:image`) and the sitemap; glyph PNGs were new and only linked from Markdown | OpenAI post (2026-01-28) as reported by TechWyse; consistent with the Phase III observations |
| Headers | Static files are served `access-control-allow-origin: *`, no CORP, no CSP: a preview may load them with `fetch` or `<img>` | verified with curl on www.v10r.dev |
| Site tools (WebMCP) | Only in the ChatGPT desktop app's built-in browser (Phase III) | OpenAI docs |

Consequences: fewer, stable, indexed URLs beat many small ones; the same information must work
as text (a fetch the model reads), as an image (one picture it can show) and as code input (a
preview it can build); and the richest form must not depend on further requests.

## 2. Decisions

1. **One experience package, four files**, all static, derived at build time
   (`bun run experiences:publication:build`), tested byte for byte against the canonical sources
   (`product-browser-package.test.ts`). No route, no runtime rendering, no new dependency.
2. **Package description** `experience.json` (38 KB, 5 KB gzip): format
   `v10r.experience-package/1`; the contract's identity, caveat and actions; every class with id,
   label, path, parent, children, depiction, note, glyph, what the glyph shows, page, Markdown,
   glyph picture, **plate region**, model node and its **stage picture with click regions** (the
   website's own stage boxes in pixels: trail steps and shown kinds); address templates;
   presentation levels P0–P6 and a semantic interface description (view, select = `open`,
   back = `up`, continue = page). A host builds a browser from this file alone.
3. **Package document**, two forms of one function (`packageDocument`): every state as a
   section with its trail, its original glyph, its kinds as glyph cards and Up / Continue links.
   Navigation is anchors plus `:target`, so it works **without scripts**; a reader that only
   extracts text gets the whole hierarchy.
   - **Served** `experience.html` (28 KB, 3.8 KB gzip): shows each class's glyph picture by
     `<img>` (so those PNG addresses now appear in an indexed page), and loads `experience.js`
     (2.4 KB gzip), whose "Turn in 3D" fetches `glyphs.glb` once and renders it with a 60-line
     WebGL view (drag or arrow keys).
   - **Standalone** (435 KB, 93 KB gzip, written on request with
     `bun run experiences:publication:build -- --standalone <file>`): inline SVG glyphs (one
     `<symbol>` per glyph, drawn by the kernel), the script and the GLB embedded; **zero
     requests** (verified: no network request when opened from `file://`, 3D turn works). It is a
     file to hand to a host (upload), not served: the site's `doc_html_kb` ratchet (5 KB gzip per
     served HTML file) is not raised for it.
4. **Glyph plate** `glyph-plate.png` (1200×1184) and `glyph-plate.svg`: every class on one
   picture, same-named classes captioned by parent; the SVG links each glyph to its page. One URL
   to show all original glyphs; regions in the description allow cropping or image maps. A plate
   per level was not built: the existing stage pictures already are per-level composites, and
   their regions are now published.
5. **Glyph models** `glyphs.glb` (220 KB, 48 KB gzip): glTF 2.0, one node per glyph (16), the
   kernel's own triangles (`glyphVertices`, 8,228 in total) with final colours as vertex colours
   (linear), unlit material, see-through faces in a `BLEND` primitive. Verified with three.js
   `GLTFLoader` (16 nodes, 8,228 triangles, `MeshBasicMaterial`).
6. **Discovery**: llms.txt, the index and every Markdown page link the package; the index shows
   the plate inline; the sitemap lists `experience.html` (unlocalised) with the plate and adds the
   plate to the entry page's images.

## 3. Presentation levels

| Level | What | Resource | Requests | Original? | Needs from the host |
|---|---|---|---|---|---|
| P0 | semantic information | `experience.json` or `experience.html` | 1 | yes | fetch |
| P1 | static glyph images | `*.glyph.png` | 1 per glyph | yes | image display |
| P2 | composite images | `glyph-plate.png`, stage `*.png` | 1 | yes | image display |
| P3 | image-based browser | stage pictures + regions, or plate + regions | 1 per level, or 1 | yes | interactive UI with images |
| P4 | interactive SVG | `glyph-plate.svg`; the standalone document | 1, or 0 | yes | SVG or HTML preview |
| P5 | interactive 3D | `glyphs.glb`; the package document (served: fetches the GLB; standalone: embedded) | 1, or 0 | yes (kernel triangles) | WebGL |
| P6 | the application | the website | — | yes | a browser (no in-chat embedding without a connection) |

What travels as data: geometry (triangles), colours (baked light, wash, opacity), composition,
hierarchy, moves, depiction. What still needs the original engine: detail by size (the models are
`full` detail), animated unfolding between states, functional motion, and day/night tones (light
theme only).

## 4. Size and requests

| Resource | Bytes | gzip | Requests for the whole browser |
|---|---|---|---|
| Markdown pages (21) + glyph PNGs (19) + stage PNGs (20) | ~1.3 MB | — | 40+ |
| `experience.json` | 37,946 | 5,054 | 1 (+ images it names) |
| `experience.html` (served) + `experience.js` | 28,427 + 4,839 | 3,764 + 2,359 | 2 (+ pictures it shows, + GLB on 3D) |
| standalone package document (not served) | 434,906 | 92,784 | 0 (a file) |
| `glyph-plate.png` | 166,825 | — | 1 |
| `glyph-plate.svg` | 138,997 | 16,224 | 1 |
| `glyphs.glb` | 220,176 | 48,227 | 1 |

Build: the whole publication including the package takes about 1.5 s (40 pictures, 21 Markdown
pages, 5 package files). Client JS of the site is unchanged (no route, no component).

## 5. Limits

- 3D turn shows the kernel's static pose; transparency order is the website's for the default
  view and approximate when turned; no motion.
- A host still decides whether to fetch, show or run anything; nothing here bypasses that.
- The package document is too large for a model to retype into a preview; a preview should
  load the package files (`experience.json`, the GLB, the plate) by URL, or the person uploads
  the standalone document.
- The Portable Experiences laboratory route was not extended: a route change costs every page
  (no headroom on the ceilings); the package files are the independently testable publications,
  compared in §4.
