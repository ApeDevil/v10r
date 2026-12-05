# Connectionless Product Browser (Phase III)

Phase III of [portable interactive experiences](./portable-experiences.md): the 3D Product
Browser for a reader with **no connection** — an ordinary ChatGPT user with no v10r knowledge, no
account, no MCP server added, no plugin. Everything that reader's assistant can use must be
reachable by an ordinary web fetch of public addresses.

**Status: experimental (2026-12-05).** Branch `claude/cloud/connectionless-product-browser`.
Nothing here is a claim about ChatGPT: every "verified" names the environment it was verified in,
and the host behaviour is only *expected* until the acceptance tests (§7) are run by a person.

## 1. Host research (what the host is documented to do)

| Question | Finding | Source |
|---|---|---|
| Who fetches for ChatGPT search | `OAI-SearchBot` indexes for ChatGPT search; `ChatGPT-User` fetches on a user's request (robots.txt "may not apply"); `GPTBot` is training only. robots.txt changes take about 24 h | OpenAI crawler docs (platform.openai.com/docs/bots) |
| Does ChatGPT show web images | Search answers "occasionally" show images with source citation; newer models add web images "when they add clarity" | OpenAI help (ChatGPT search); SEL report on GPT-5.1 answers |
| Which images render inline | Markdown images the **model itself writes** render; images returned from an MCP tool result did not (community reports, not documented) | OpenAI developer community |
| Formats, structured data, llms.txt | Not documented by OpenAI. Vendor guidance (unverified): alt text, descriptive file names, captions, `ImageObject`, `og:image`, no JS-only images | SEO vendor articles |
| Site tools (WebMCP) | Run **only** in the ChatGPT desktop app's built-in browser, for ChatGPT Work and Codex, on supported models; not in Chrome, not in Enterprise/Edu; not mentioned for chatgpt.com | learn.chatgpt.com/docs/webmcp.md; SEJ, 2026-08-27 |
| Canvas | Help article not retrievable from this environment; whether canvas can render HTML that loads external images is **unknown** | — |
| Apps (MCP Apps in ChatGPT) | Need the user to connect an app or a directory listing; excluded here (his decision: no directory app) | Phase II research |

**What blocked Phase II's connectionless tests, found in our own code:** `robots.txt` had
`Disallow: /api/` for every agent, so the state JSON and `picture.svg` were off-limits to
`OAI-SearchBot`. And the only pictures were SVG documents, which a chat client is not expected to
show inline.

## 2. Decisions

1. **Static publication, not a route.** Per state, static files next to the page (`<page>.png`,
   `<page>.glyph.png`, `<page>.md`) plus `classes.md`. No new SvelteKit route (every route costs
   every page about 170 B and the ceilings have no slack), no runtime rendering (constraint:
   no unbounded public rendering), CDN-cached, unlimited readers at zero compute.
2. **PNG.** A raster an image proxy can show; SVG stays the website's and the MCP's format.
3. **Derived, never drawn.** The build (`bun run experiences:publication:build`,
   `scripts/experiences/build-product-browser-publication.ts`) rasterises the website's own
   `pictureSvg` (stage) and the glyph turntable's `drawGlyph`/`glyphPictureSvg` (glyph) with
   sharp/librsvg, colours from the `app.css` tokens (Functional Glyph Visual Standard v1.0).
   `product-browser-publication.digest.json` records each picture's SVG hash and the markdown is
   compared byte for byte: `product-browser-publication.test.ts` fails when a file no longer
   matches the kernel. PNG output is deterministic (same bytes on rebuild).
4. **Hypermedia in Markdown.** A markdown page is the state as text: the class and its place,
   what its glyph shows (`intent` from the glyph library), its depiction status, the stage
   picture, every kind with its glyph picture and two links (text, interactive), and explicit
   Up / index / website / state JSON links. An assistant navigates by following links, and can
   show the pictures by writing the Markdown image lines it read — the one image path ChatGPT is
   known to render.
5. **Finite states only.** 20 classes plus the entry: 21 pages, 39 pictures (about 1.4 MB). No
   query-parameter state is indexable: the canonical URL drops `?round=` and every other query.
6. **No new protocol for interaction (level 4).** The declarative representation is what exists:
   the experience contract's state JSON (`/api/experiences/product-browser/state?class=…`, now
   allowed in robots) plus `classes.md`. An assistant that can build an interactive view (canvas)
   reconstructs from those; we add nothing a host would have to learn.
7. **Experiences MCP unchanged** except its server card description, which still described
   Phase I only.

## 3. Discovery

| Surface | What changed |
|---|---|
| Class page `<head>` | `meta description` (class, place, what its glyph shows), `og:title`/`og:description`, `og:image` = stage picture with `og:image:alt`, `twitter:card summary_large_image`, `<link rel="alternate" type="text/markdown">` |
| Class page body | the class name as `<h2>` in the HTML (works without JS); links "Picture (PNG)" and "Text and pictures (Markdown)" |
| JSON-LD (rounds R2+, default R4) | `primaryImageOfPage` `ImageObject` (PNG, caption); every listed kind carries its glyph picture as `image` |
| `sitemap.xml` | every product browser page, with `<image:image>` for its stage and glyph picture |
| `robots.txt` | `Allow: /api/experiences/` before `Disallow: /api/`, in the `*` and AI-agent groups |
| `llms.txt` | section "Heat pump product browser" linking the entry markdown page and the index |

Content is the existing taxonomy and glyph intents, unchanged. No hidden text, no keyword pages.

## 4. Round by address

Agents keep no cookies, so a round could not be tested connectionless. `?round=r0…r5` on any
experience page now pins the round **for that request** (`ROUND_PARAM`, `pinnedBy: 'address'`),
winning over the session cookie; the clear link drops the parameter; the canonical URL excludes
it. The cookie flow is unchanged.

## 5. Levels

| Level | Meaning | What this phase provides | Evidence so far |
|---|---|---|---|
| L0 | Assistant knows nothing / generic answer | — | — |
| L1 | Finds v10r and links it | sitemap, llms.txt, head metadata, robots | expected; needs indexing (days) |
| L2 | Shows original glyph pictures in the chat | PNGs + Markdown image lines | served and tested (Chromium/vitest); **host not yet run** |
| L3 | Navigates the hierarchy conversationally with pictures | markdown pages linking every step | served and tested; **host not yet run** |
| L4 | Interactive reconstruction inside the chat (canvas) from our data | state JSON + `classes.md` | unknown host capability; not claimed |
| L5 | The original experience embedded in the chat | needs an app connection (MCP App) | **not possible connectionless**: a restriction, not a gap |

A substitute image the assistant generates is not L2. A link to the website is not L4/L5.

## 6. Host restrictions and limitations

- ChatGPT renders images it writes itself as Markdown; whether it chooses to is the model's call.
- Indexing: robots change ~24 h; search inclusion of new pages takes longer. A test before
  indexing must give the URL (that tests L2/L3 by fetch, not L1 discovery).
- Site tools are desktop-app-browser only; ordinary chatgpt.com users never see them.
- The pictures are light theme only and still (no motion, no turn).
- English only for the markdown pages (the website stays localised).

## 7. Acceptance (by a person, in fresh ChatGPT sessions)

The prompts, URLs and pass criteria are in the acceptance package
(`/mnt/project-files/portable-experiences/phase-3/acceptance.md`); tests A (discovery), B
(original pictures), C (navigation heat pump → air-to-water → split), D (interaction in the
conversation), E (handoff to the website).

## 8. Verification in the repository

- `src/lib/experiences/product-browser-publication.test.ts`: files exist, kernel digest, markdown
  equality, links, same-named classes, caveats.
- `src/routes/sitemap.xml/publication.test.ts`: image entries; robots allow order.
- `src/lib/experiences/experiment-rounds.test.ts`: address pin wins over the cookie.
- `tests/browser/product-browser-publication.spec.ts`: no-JS head and body, PNG/markdown served,
  `?round=` without a cookie, llms.txt.
