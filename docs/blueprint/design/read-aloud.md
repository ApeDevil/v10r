# Read aloud

On-demand narration of substantial prose with the browser's own speech synthesis: a quiet control
in the corner of a text reads that text, and only it, with a voice the device has on board. The
pattern record is `read-aloud` (`pattern-library/registry.json`).

It is **Adaptive Content Narration**: where content is rendered by the shared content
architecture, the control is offered automatically on every section whose prose is substantial,
decided once in the build by one policy. A new document, or a new section in one, inherits it
without anyone placing a button. Only the availability of the control is automatic; a reading
always starts with a reader.

## Intent

A reader who would rather listen than read, or wants to do both, starts a reading where the text
is. The page sends nothing anywhere to make that happen: no speech endpoint, no key, no upload, no
recorded audio, no SDK, no model download. Where the device cannot speak the text, the page says
so and reads exactly as before.

## When to use it, and when not

Use it for substantial prose a reader might want to hear: an introduction, a section that argues
or explains. Not on every paragraph, label, link, table or code block: the policy below decides
which sections qualify, and a page's own inventory does the same where the page is composed by
hand.

Not for: content that must sound the same everywhere (a recorded narration fits), a reading that
must start by itself (this never autoplays), text the device has no voice for (it stays silent and
says so), or an app that must read on every device (a cloud voice would, at the price of sending
the text away, which this pattern refuses).

## Adaptive Content Narration

### Semantic ownership

The owner of a text decides whether it is offered narration, at the stage where that is cheapest:

| Content family | Owner | How it is narrated |
|---|---|---|
| Docs: foundation, blueprint, stack, pattern library, the two root docs (`/docs/**`) | the markdown pipeline (`src/lib/server/blog/rehype-narration.ts`), called by `#lib/server/docs/loader.ts` | automatically, per section, in English on every locale (`#lib/docs/language.ts`) |
| Workflow tutorials (`/workflows/[slug]`) | the same pipeline, called by `#lib/server/workflows/tutorial.ts` | automatically, in the tutorial's own language (the reader's, or English where it has no translation) |
| Blog posts (`/blog/[slug]`) | the same pipeline, called when a revision is rendered (`content:push`, the editor) | automatically, in the post's language; stored with the revision |
| Code Garden (`/code-garden`) | the page's inventory (`code-garden/reading-targets.ts`) | hand-composed sections drawn with `ReadAloud`; equivalent to `always` on each listed section |

Everything else is out by default, with the reason: the landing page, hubs, showcases, Studio,
Ontology Atlas and `/ced` are made of cards, controls, diagrams and short descriptions, where a
section rarely holds two paragraphs (a page that grows real prose adopts it as below); the legal
pages (`/privacy`, `/impressum`) are hydrated per-locale components, not pipeline content, and are
a candidate for a page inventory; the desk preview and the blog editor preview render without
narration on purpose (the editor's preview is not the published page).

### Sections

A section follows the document outline: a heading of the document's top section rank (h2, or the
highest rank present below the stripped title) with everything up to the next heading of that
rank or higher. Subsections are read with their section, heading and prose in order, so there is
one control per meaningful section and no two controls ever overlap. The lead before the first
heading has no heading to sit beside and is not narrated.

The control's target is the heading's id. `readable-text.ts` reads a heading target as its section
(`sectionOf`), so a section needs no wrapper element and the document's markup, spacing and anchors
stay as they were. The text spoken is the rendered text; nothing is copied.

### Eligibility

One pure policy, `src/lib/read-aloud/eligibility.ts`, decides every section:

- It counts the prose a reader would hear, with the same vocabulary the narration reads
  (`src/lib/read-aloud/prose.ts`): headings, paragraphs, list items, quotes, definitions,
  captions. Code listings, tables, drawings, controls, hidden and skipped parts count for nothing,
  so a section of code and a caption has no control. A block that is nothing but one link (a list
  of links) is read but not counted.
- Words are counted as the block's own language segments them (`Intl.Segmenter`) and weighed
  against English: measured on the site's translated content (three workflow tutorials and the
  blog post, 3,246 English words), German has 0.99 and Russian 0.82 words per English word.
- A section qualifies at **60 English-equivalent words**: about two paragraphs, half a minute of
  listening. The starting hypothesis (about 60 words or 400 characters) held: on the site's
  content it offers controls on 1,532 of 3,118 sections, with every workflow tutorial and the blog
  post narrated in all three languages. A section on the boundary can fall on different sides in
  two translations (one of 75 workflow sections, 63 English words against 59 German).

| Family | Pages | Pages with a control | Sections | Controls |
|---|---|---|---|---|
| docs/blueprint | 191 | 179 | 1,662 | 906 |
| docs/pattern-library | 184 | 145 | 1,079 | 438 |
| docs/stack | 37 | 26 | 185 | 64 |
| docs/foundation | 11 | 9 | 89 | 47 |
| root docs | 2 | 2 | 22 | 18 |
| workflow tutorials (en, de, ru) | 9 | 9 | 75 | 56 |
| blog (en, de, ru) | 3 | 3 | 6 | 3 |

Measured on 2026-12-10 by rendering every source through the pipeline; the pipeline reports each
decision with its reason (`RenderResult.narration`).

### Overrides

An author overrides the policy with a comment, invisible on every other surface the markdown
reaches (GitHub, the `.md` alternates):

```markdown
<!-- narration: never -->      before the first heading: the whole document
## A section
<!-- narration: always -->     directly under a heading: that section
```

`never` always wins. `always` offers a control on a short section, but never on one with nothing
to read. `auto` is the default and returns a section to the policy. An unknown value is ignored.
An override cannot make the narration read what it never reads: code, tables, hidden or skipped
parts stay unspoken whatever the override.

### Placement and markup

Each eligible section's heading shares a `.read-aloud-head` row (the row `ReadAloud.svelte` draws
for a heading of its own) with the control's place: a hidden, empty button that names only its
target, the heading's id. The control itself is `ReadAloud.svelte`, rendered once per document as a
`<template data-read-aloud-template>` with the words of the document's language and `{section}`
where its names say which section it reads. When script runs, `attachReadAloud` dresses each place
from the template, puts its own heading's text into the names, and reveals it: one component draws
every control on the site, and a document with twenty sections carries the words and the
`Button`'s classes once, not twenty times (on the largest docs page that saves about 1.5 KB gzip of
HTML, twice: the page carries its HTML again as data).

It is the pipeline's own markup, added after sanitizing; the sanitizer drops every raw node of the
author's before it (`rehype-narration.test.ts` holds that), and the template's content is never
read aloud. `MarkdownProse` wires the controls the HTML carries, and only when it carries one: no
page scan, no observer. A client navigation to another document re-runs it, which stops the
previous reading.

Content in another language than the page declares it: the docs viewer sets `lang="en"` on the
article on `/de` and `/ru`, the workflow page the tutorial's language, the blog the post's. A
document's controls speak its language, as the docs viewer's own chrome does.

## How it works

| Part | Where | What it does |
|---|---|---|
| Control | `src/lib/components/composites/read-aloud/ReadAloud.svelte`, `read-aloud.css` | A ghost `Button` with an icon and the words "Read aloud" where there is room. With children (the heading) it draws heading and control on one row, the control in the corner. Starts `hidden`; carries its three localized accessible names as data, the matching one set as it appears. The styles are one shared sheet, loaded by the component and by `MarkdownProse` |
| Policy | `src/lib/read-aloud/eligibility.ts`, `prose.ts` | Whether a section is offered a control: counted prose, language-weighed, overrides; and the one vocabulary of what is prose |
| Pipeline | `src/lib/server/blog/rehype-narration.ts` | Applies the policy to each section of a rendered document and places the control beside its heading |
| Labels | `src/lib/read-aloud/labels.ts` | The words for one control, resolved where the page or the document is rendered, for its language; each name names the section ("Read aloud: Cultivation") |
| Attach | `src/lib/read-aloud/attach.ts` | Dresses the pipeline's controls from their document's template, reveals the controls once script runs, listens for activation on one root, loads the narration on the first activation, stops on `pagehide` and when detached. Called by `MarkdownProse` and by a hand-composed page |
| Narration | `src/lib/read-aloud/narration.ts` | One reading at a time: collects the target's prose, finds an on-device voice per language, speaks block by block, and keeps the control's state true through Stop, switching, completion and failure |
| Text | `src/lib/read-aloud/readable-text.ts` | The rendered prose blocks of a target in reading order, each with the language the page declares for it (`closest('[lang]')`); a heading target stands for its section |
| Voice | `src/lib/read-aloud/local-voice.ts` | The best voice with `localService: true` for a language; null when there is none |
| State | `src/lib/read-aloud/control-state.ts` | `idle`, `reading`, `unavailable` on `data-read-aloud-state`, with the matching accessible name |

A control names its targets by element id (`data-read-aloud="garden-intro garden-credo"`), so the
reading is scoped to exactly those elements and read in that order; a heading's id stands for its
section. What is read: headings,
paragraphs, list items, quotes and definition terms. What is not: navigation, controls, tables,
drawings (`svg`), code listings (`pre`), anything hidden or `aria-hidden`, and anything marked
`data-read-aloud-skip` (a tag, an inline path, a note for sighted readers).

### On-device voices only

The voice is chosen from `speechSynthesis.getVoices()` among those whose
[`localService`](https://webaudio.github.io/web-speech-api/#dom-speechsynthesisvoice-localservice)
is true. A browser that lists only network voices for a language gets no reading of text in that
language: the control turns to "No voice" (`aria-disabled`, still focusable so its name explains
why) and the text stays as it was. No network voice is ever used as a fallback. When the browser
lists voices later (`voiceschanged`), the control becomes available again; a first activation waits
up to 1.5 s for a browser that lists its voices only on demand.

`localService` is what the browser reports; the pattern relies on it and cannot verify it.

### Language

Every block is spoken in the language the page declares for it. On `/de/code-garden` the headings
are German and the doctrine excerpts English (`lang="en"`): each is spoken with a voice of its own
language. A target needs a voice for every language it contains, or it is unavailable as a whole;
reading German with an English voice would be worse than not reading.

### Interaction

- Starts only on activation (click, Enter, Space); nothing autoplays.
- The same control stops it ("Stop", name "Stop reading: …"). Starting another control stops the
  first: one reading at a time.
- Changing the perspective, navigating away and `pagehide` stop it.
- An utterance error, the end of the text, or a cancelled reading all return the control to idle.
- Without script the controls stay hidden; prerendered text, fragment navigation and `:target`
  views are untouched.
- Without `speechSynthesis` the controls show as unavailable.

### Layout

The control sits at the end of the heading row (`.read-aloud-head`, a size container). Where the
row is narrower than 26rem it shows the icon alone; the accessible name stays section-specific. On
a coarse pointer it is at least 44 px square. It uses the shared `Button` (ghost, small), its focus
ring, and icons already in the root stylesheet (`i-lucide-play`, `i-lucide-square`).

### Cost

Nothing at startup on any page without a control, and nothing speech-related before a reader
activates one: no `speechSynthesis` call, no voice list, no narration code. On a page with
controls: the attach code with the page (it reveals and dresses the controls, a loop over the
controls the content carries), the shared control stylesheet, and the narration chunk fetched from
the same origin on the first activation. Eligibility costs nothing in the browser: it was decided
in the build, so a reader's device never measures text to find out whether to show a control.

Adaptive Content Narration, measured (production build, gzip, against main 77518e3, three-decimal
snapshot): every ceiling unchanged and every gate passing.

| Metric | main | branch | ceiling |
|---|---|---|---|
| `baseline_js_kb` | 99.290 | 99.332 | 99.3 (the gate rounds to 0.1) |
| `total_client_js_kb` | 2,688.86 | 2,689.45 | 2,690 |
| `median_route_js_kb` | 246.206 | 246.317 | 252 |
| `route_js_kb` | 531.449 | 532.883 | 546 |
| `doc_html_kb` (largest page, `/ru/docs/blueprint/3d/product-browser`) | 95.814 | 96.829 | 99 |

HTML, gzip, every prerendered page against main: the 1,288 docs pages grow by a median of 425 B
(3.5 %; 90 % of them by at most 792 B), the nine workflow tutorials by a median of 458 B (3.4 %);
the other 839 pages do not grow (median −97 B, the record pages of `read-aloud` on `/ontology` by
1.6 KB, the record itself having grown). The page that grows most is this pattern's own document
(`/docs/blueprint/design/read-aloud`, +4.2 KB), whose text grew with this change; among documents
whose text did not change, the most is `/docs/blueprint/name-check` (+1.5 KB, 8 %, ten controls). `/code-garden` shrinks by 98 B:
its controls no longer carry an `aria-label` in the HTML, set from their data as they appear.
`total_client_js_kb` grows by 0.59 KB (the attach code now in a chunk shared with `MarkdownProse`,
the dressing of controls, the heading-section reading in the lazy narration chunk).

The baseline grows by the narration's shared stylesheet and the attach chunk named in the route
table of the pages that show pipeline content; the root stylesheet is unchanged (no new icon or
utility). The trade-off is HTML on documents with many substantial sections: bytes every visitor
of that page downloads, for a control a minority will use. The template keeps it to the place of
each control and its target. Measured on the pilot (production build, gzip, against main 3d33a30): `baseline_js_kb`
99.270 → 99.286 (+16 B, no new icon or utility in the root stylesheet), `total_client_js_kb`
2,685.4 → 2,687.8 (+2.35 KB: the narration chunk 1.27 KB, the shared control state 0.24 KB, the
rest in the page chunk), `/code-garden` HTML 20.5 → 23.4 KB (the eight hidden controls and their
localized names); every ceiling unchanged.

## Invariants

| Key | Invariant | Checked by |
|---|---|---|
| `section-eligibility` | Where content renders through the shared pipeline, each section whose counted prose reaches the policy's threshold in its language, or that its author marks `always`, gets exactly one control beside its heading; shorter sections, the lead, subsections and sections marked `never` get none, and no two controls overlap | `eligibility.test.ts`, `rehype-narration.test.ts`, `tests/browser/read-aloud.spec.ts` |
| `reader-starts-reading` | Narration starts only on a reader's activation of a control and never by itself; the same control, another control, a change of view or route, and page hide stop it, and only one reading is active | `tests/browser/read-aloud.spec.ts` |
| `on-device-voice-only` | Only voices the browser reports as on-device are used; without one for every language of the target, nothing is spoken and the control says it is unavailable | `local-voice.test.ts`, `tests/browser/read-aloud.spec.ts` |
| `rendered-prose-only` | The text spoken is the rendered prose of the control's own targets in reading order, in each block's declared language; navigation, controls, tables, drawings, code listings, hidden and skipped parts are not | `tests/browser/read-aloud.spec.ts` |
| `nothing-leaves-the-device` | Reading sends no request except the page's own narration script: no endpoint, upload, storage or network voice | `tests/browser/read-aloud.spec.ts` |
| `reading-without-it` | Without script or speech synthesis the page reads and navigates exactly as before; the controls are hidden or marked unavailable | `reading-targets.test.ts`, `tests/browser/read-aloud.spec.ts` |
| `state-never-stuck` | Completion, failure, cancellation and late voice lists always leave each control in a true state with a matching accessible name | `tests/browser/read-aloud.spec.ts` |

## Evidence and its limits

The browser specs replace `speechSynthesis` with a recorder: they prove what would be spoken, in
which language, with which voice, and how the controls behave. They do not prove sound. Headless
Chromium lists no voices at all. Actual spoken output on a real device and browser is a manual
check and stays unverified until someone records it:

1. Desktop (Chrome or Edge with an installed system voice; Safari on macOS): open
   `/docs/foundation/cost-efficient-design`, press "Read aloud" beside "The model". Expect the
   heading, then the list and paragraphs, no table and no code; press "Stop". Then
   `/de/workflows/ai-project-folder` with a German voice installed.
2. Phone (iOS Safari, Android Chrome): the same pages; the control shows the icon alone, is easy to
   hit, and leaving the page stops the voice.
3. A browser with only network voices (some Chrome builds list "Google …" voices with
   `localService: false`): the control says "No voice", and nothing is spoken.

The coverage figures come from rendering every source through the pipeline in a test run, not from
the deployed site; blog posts are stored rendered, so a post published before this change shows its
controls once its next revision is rendered (`content:push` re-renders a post whose file changed;
the database was not touched here).

## Adopting it

**Content that renders through the markdown pipeline needs nothing.** A new document under `docs/`,
a new workflow tutorial or a new blog post inherits narration; so does a new section in any of
them. Write ordinary sections under ordinary headings; use `<!-- narration: never -->` where a
section should not be read (a changelog, a list of commands), `always` where a short section is
worth it. A new page that shows pipeline HTML does it through `MarkdownProse` (with `lang` where
the content's language differs from the page's) and passes `narration: { lang }` to
`renderBlogPost`.

**A hand-composed page** (Svelte sections, not pipeline content) adopts it with an inventory, as
`/code-garden` does, deciding which of its sections are substantial prose:

1. Inventory the reading targets (`code-garden/reading-targets.ts` is the example): an id per
   substantial prose section, none for short or code-led ones.
2. Give each target section its id, and wrap its heading in `ReadAloud` with `target` and labels
   from `readAloudLabels(heading, locale)` resolved where the page is written.
3. Mark inline parts that should not be read with `data-read-aloud-skip`; set `lang` where a block
   is in another language than the page.
4. Call `attachReadAloud(root)` in an effect and return its cleanup; call `stopReadAloud()` when
   the view changes without a route change.

## Related doctrine

- [Cost-Efficient Design](../../foundation/cost-efficient-design.md), through its lenses data
  computation (eligibility is computed once, in the build, where the text is rendered, never by
  every browser) and data movement (no text leaves the device; the bytes a control adds to a page
  are counted against the HTML ceiling).
- [Self-expressive project](../../foundation/self-expressive-project.md): one owner per policy
  (`eligibility.ts` is the only place that decides), one vocabulary of what is prose shared by the
  build and the browser (`prose.ts`), and a name for the concept (`docs/naming.md`).
