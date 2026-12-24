# The minimum viable public page

What four public pages load, next to documents derived from the same build that show the same
screen with less, and which part of the difference is removable. EE-01 (#398) of Engineering
Extremes (#397), for the record `critical-rendering-path`. No live route was changed.

**Result.** A static page needs 83 KB and 4 requests for the pixels it now shows with 337 KB and
129 requests. 60 KB of the 83 are one font file and the footer logo; the document with every style
it uses is 12 KB, within one initial TCP window. The page's own part of the live client JavaScript
is 1.6 to 11.5 KB of 217 to 225.

## Method

`minimum-page-probe.ts` builds every comparison document from the live one, so the
content cannot drift:

| Variant | Derived how |
|---|---|
| live | the built file as served |
| live-unpreloaded | live without its `modulepreload` links; it hydrates as before |
| unhydrated | without the start script, page data, preloads and hydration comments: what `csr = false` leaves |
| inline-used | unhydrated, with one inline sheet holding only the rules that match an element, in both themes, at every width and in every interaction state |
| content-only | inline-used without sidebar, feedback band and footer |
| plain-script | toast page: inline-used plus 50 lines of plain JavaScript for the page's own interaction |
| svelte-island | toast page: inline-used plus the live page component and toast region, mounted without SvelteKit and the shell |

The probe fails unless each derived page has the live document's text and links, and every pixel of
its first screen at 1440x900 and 390x844 in light and dark (content-only is excepted: it is a
different page). The two interactive variants must also give the live page's transcript: raise three
kinds, dismiss in either place, hold under the pointer, expire after five seconds, show five of six
raised, admit the sixth; and the same pixels with toasts on screen. All checks pass.

The styles are pruned from the text of the built sheets, because the browser's own serialization drops
some shorthands. A selector the browser cannot test counts as used. A font file is kept when the page
fetched it, a local fallback face when a kept rule names it, so text is spaced the same before the font arrives.

Sizes are gzip bodies in KB (1,024 bytes), estimated as `budgets.json` does; headers are not
counted. Timings: headless Chromium, 390x844, 1.6 Mbit/s with 150 ms latency, CPU slowed 4x,
HTTP/2 on this machine, 5 interleaved runs, median (range). Base: main 650afef, production build.

```bash
bun run build
node --experimental-strip-types scripts/perf/serve-build-output.ts --port 4180 &
node --experimental-strip-types scripts/perf/minimum-page-probe.ts --runs 5 [--paths /impressum] [--write <dir>]
```

## Bytes and requests

| Page | Variant | Requests | Total | HTML | CSS | JS | Fonts | Logo |
|---|---|--:|--:|--:|--:|--:|--:|--:|
| `/impressum` | live | 129 | 336.9 | 7.6 | 40.6 | 217.0 | 47.1 | 22.4 |
| | unhydrated | 15 | 116.4 | 5.6 | 39.2 | 0 | 47.1 | 22.4 |
| | **inline-used** | **4** | **83.4** | 11.8 | in HTML | 0 | 47.1 | 22.4 |
| | content-only | 3 | 54.8 | 5.7 | in HTML | 0 | 47.1 | 0 |
| `/docs/foundation/principles` | live | 136 | 346.7 | 12.4 | 43.1 | 219.6 | 47.1 | 22.4 |
| | **inline-used** | **4** | **87.8** | 16.2 | in HTML | 0 | 47.1 | 22.4 |
| `/` | live | 131 | 443.8 | 63.1 | 45.0 | 224.6 | 86.6 | 22.4 |
| | **inline-used** | **5** | **177.3** | 66.3 | in HTML | 0 | 86.6 | 22.4 |
| `/showcases/shell/toasts` | live | 140 | 343.2 | 7.8 | 41.8 | 222.1 | 47.1 | 22.4 |
| | **plain-script** | **5** | **85.8** | 13.4 | in HTML | 0.8 | 47.1 | 22.4 |
| | svelte-island | 5 | 134.6 | 13.0 | in HTML | 50.0 | 47.1 | 22.4 |

Every page also loads a 2 KB tab icon. None of the four fetches data after loading: page data sits in
the document. The font is fixed to the default style; a first visit draws one at random.

Client JavaScript of `/impressum` by the layer that first needs it:

| Layer | Files | KB | Executed at rest |
|---|--:|--:|--:|
| Svelte and SvelteKit runtime | 11 | 44.3 | 36 % |
| route table (`app.js`) | 3 | 22.7 | 45 % |
| root and locale layouts | 39 | 58.6 | 28 % |
| public layout: the site shell | 46 | 74.9 | 40 % |
| the page | 5 | 3.7 | 88 % |
| loaded after start (command palette, locale memory) | 8 | 12.8 | 24 % |

The page's share is 11.5 KB on `/`, 6.1 on the docs page and 1.6 on the toast page. After `load`, a
first visit also installs the service worker: 9 more requests and 221 KB, 176 KB of it icons.

## Time

First contentful paint in ms; the largest contentful paint is the same or within 20 ms.

| Page | live | live-unpreloaded | unhydrated | inline-used |
|---|--:|--:|--:|--:|
| `/impressum` | 2,608 (2,416–2,888) | 764 (752–816) | 756 (728–780) | 344 (256–368) |
| `/docs/foundation/principles` | 2,812 (2,572–2,920) | 880 (840–1,020) | 1,020 (804–1,116) | 400 (352–444) |
| `/` | 2,860 (2,648–3,084) | 908 (892–1,056) | 864 (848–1,028) | 352 (288–448) |
| `/showcases/shell/toasts` | 2,776 (2,444–2,812) | 784 (764–836) | 788 (772–816) | 360 (256–428) |

Main-thread time until one second after `load` falls from 981–1,598 ms (live) to 248–650 ms
(inline-used).

**The preloads trade paint for interaction.** Without them the same page paints about 2 s earlier,
because some 110 scripts no longer share the slow link with the stylesheets. The toast page then
first answers a press at 4.2 s instead of 3.7 s. The plain script answers at 0.5 s, the island at 1.2 s:

| Toast page | First answered press, ms |
|---|--:|
| live | 3,727 (3,398–3,796) |
| live-unpreloaded | 4,192 (3,955–4,437) |
| svelte-island | 1,201 (1,159–1,219) |
| plain-script | 492 (443–499) |

The local HTTP/2 server ignores request priorities. An edge that honours them would send stylesheets
ahead of scripts and should show a smaller gap, so this needs a check on the platform before a change.

## Removable work

Ranked by what a first visit saves. "Keeps everything" means no feature is lost.

| Work | Saves | Keeps everything | Evidence |
|---|--:|---|---|
| Icons precached at worker install; the worker itself uses only `icon-192.png` | 161 KB, 4 requests | yes, if the platform fetches install icons itself (to confirm) | worker install requests |
| Script preloads ahead of render-blocking CSS | about 2 s to first paint here | yes; interaction 0.5 s later | live-unpreloaded |
| Rules no element uses: 34 of 41 KB. The root sheet carries every Lucide icon of the app: 14.4 KB gzip, 178 KB decoded | up to 34 KB | yes, if other pages load theirs | inline-used, pixel-identical |
| The worker script lists every hashed file of the build to check a few offline ones: 41 KB | most of 41 KB | yes | worker install requests |
| Footer logo, a CSS mask fetched on every page though it is below the first screen | 22 KB on a visit that never scrolls down | yes | content-only |
| Showcase descriptions, in three languages, that the navigation imports with the titles (`nav.ts` → `catalog/registry.ts`) | about 7.7 KB | yes | chunk with strings over 70 characters emptied: 18.6 → 11.0 KB |
| Page data repeating the rendered text: 7.1 KB on `/`, 2.2 on the docs page | 2–7 KB | yes, if the page does not need it again | document without its start script |
| Hydration as a whole on a page without interaction | 217 KB, 112 requests | **no** | unhydrated |

The last row loses client-side navigation, search, theme and style switching, the phone menu, the
consent banner, analytics, read-aloud and update prompts. That is why it is a bound, not a plan. The
svelte-island row shows the way between: its 50 KB is mostly Svelte plus bits-ui and floating-ui, which
the toast's close button brings in through the tooltip of `IconButton`.

**Also seen.** Hydration adds the "Read whole page" button to the docs header; the description then
wraps and the article moves down 29 px at 1440 px. 14 % of the first screen changes.

## Decision

- **Keep the live routes as they are in this piece.** Shell features depend on hydration, and the bound
  gives them up. The lower bound for a page of this design is one document of 12 to 16 KB (66 on `/`,
  whose inlined logo alone is about 42), the fonts it uses and, for its own interaction, about 1 KB of script.
- **First candidates** are the rows that keep everything: preload order for #410, worker icons, icon
  styles and the logo for #415. Each needs its own before/after with this probe.
- **Read later numbers against inline-used**, not against zero.

## Limits

One machine, one browser, no field data. The CSS bound holds for what these pages contain and reach by
theme, width and pointer; content that scripts add later, except the toasts, would need its rules too.
Pixels are compared on the first screen only. "Executed" is V8 block coverage until 2.5 s after load.

## Sources

- [SvelteKit page options, `csr`](https://github.com/sveltejs/kit/blob/main/documentation/docs/20-core-concepts/40-page-options.md):
  what a page loses with `csr = false`; it defines the unhydrated variant.
- [web.dev, Extract critical CSS](https://web.dev/articles/extract-critical-css): about 14 KB fit the first
  round trip, the measure for the document.
- [web.dev, Fetch Priority](https://web.dev/articles/fetch-priority): a preload can be marked
  `fetchpriority="low"`, a milder option than removing the script preloads (not measured here).
