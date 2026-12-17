# Read aloud

On-demand narration of substantial prose with the browser's own speech synthesis: a quiet control
in the corner of a text reads that text, and only it, with a voice the device has on board. The
pattern record is `read-aloud` (`pattern-library/registry.json`).

It is **Adaptive Content Narration**: wherever content is rendered in the build, the control is
offered automatically on every section whose prose is substantial, decided once by one policy from
the rendered content itself, whether it came from markdown or from a page's own components. A
document also offers one control that reads it whole. A new document, a new section in one, or a
new section a page draws, inherits it without anyone placing a button. Only the availability of the
control is automatic; a reading always starts with a reader.

## Intent

A reader who would rather listen than read, or wants to do both, starts a reading where the text
is. The page sends nothing anywhere to make that happen: no speech endpoint, no key, no upload, no
recorded audio, no SDK, and no model download unless the reader asks for one and agrees to its
offer (The downloaded voice, below). Where the device cannot speak the text, the page reads
exactly as before and the control turns into Voice setup, which says what the browser reports and
how to install a voice (Voice Assistance, below). Any page can be read, not only those with
controls of their own (Reading any page, below).

## When to use it, and when not

Use it for substantial prose a reader might want to hear: an introduction, a section that argues
or explains. Not on every paragraph, label, link, table or code block: the policy below decides
which sections qualify, and a page's own inventory does the same where the page is composed by
hand.

Not for: content that must sound the same everywhere (a recorded narration fits), a reading that
must start by itself (this never autoplays), text the device has no voice for (it stays silent and
says so), or an app that must read on every device (a cloud voice would, at the price of sending
the text away, which this pattern refuses).

### Native first, and when to add a provisioned voice

The pattern has two layers, and only the first is required:

| Layer | What it needs | What it costs the site | Adopt |
|---|---|---|---|
| **Installed voices** (native narration) | the browser's `speechSynthesis` and an on-device voice per language | the narration script on first activation; nothing at startup; no third party | always, wherever the pattern is adopted |
| **A provisioned voice** (optional, the downloaded voice) | a voice with verified rights and lineage for a language readers lack; files that can be pinned by SHA-256 and fetched by the browser from their source; a reviewed browser-local runtime | a hosted runtime (about 3 MB on the wire per browser and version), a `connect-src` widening, an edge rule as cutoff, a release stage, and the legal readings its public release needs | only where readers of a language you serve commonly have no installed voice, and every row of the list below holds |

Native narration works without the second layer: nothing in it depends on the runtime, the
release stage or a third party, and a site that never adopts a provisioned voice keeps every
invariant but `verified-provisioning`, which then has nothing to hold. The decision for the second
layer, in order:

1. **Is there a gap?** Voice Assistance's condition says which languages a browser lists no
   on-device voice for. Setup steps come first: a reader who can install a system voice gets a voice
   every site and app can use.
2. **Is there a voice whose rights are verified?** Its license, the license of its training data
   and its lineage (a voice fine-tuned from another inherits that one's terms), from primary
   sources, dated. Here one voice qualified: Thorsten CC0 for German
   ([decision](read-aloud-provisioned-voice.md#decision-engine-and-voice)).
3. **Can the browser fetch it from its source, and can you pin it?** Fixed revision, byte cap,
   SHA-256 per file, CORS from the source, no proxy through your site.
4. **Can you bound the runtime you host?** A static file is not bounded by the application: an edge
   rule that denies it (free when it denies) and a project budget are the bounds
   ([Protecting the hosted runtime](read-aloud-provisioned-voice.md#protecting-the-hosted-runtime)).
5. **Are the release decisions taken?** Corresponding source of copyleft binaries, the privacy
   reading of the request data the sources receive, storage consent, and synthetic-audio
   transparency. Until they are, the capability stays behind a stage that opens it only to testers
   ([Before the public release](read-aloud-provisioned-voice.md#before-the-public-release)).

Avoid a provisioned voice where any answer is no: keep installed voices and Voice setup. Never
replace it with a cloud voice: that sends the text away, which neither layer allows.

## Adaptive Content Narration

### Content-origin independence

Whether a text is narrated is decided by what it says, not by where it came from. There is one
server-side narration (`src/lib/server/narration/`): it walks a rendered hast tree, finds sections,
applies the policy and places the controls. Two producers hand it a tree:

- the **markdown pipeline** (`src/lib/server/blog/rehype-narration.ts`), for docs, workflow
  tutorials and blog posts;
- **markup a page drew in the build** with `svelte/server` (`narrateHtml`), for composed pages whose
  sections are components. `html-fragment.ts` reads that markup into the same tree. It reads only
  what Svelte itself wrote in the same build (well formed, every attribute quoted, every `<` and
  `&` escaped), never an author's or a visitor's HTML, and writes every node it read back exactly
  as it was, so the only change to the page is what narration adds.

A section drawn in a `<section>` of its own is found like a markdown section: where a parent holds
no heading of its own, narration looks into its children. So a page that passes its drawn markup
through `narrateHtml` needs no inventory: a new substantial section it draws gets a control, a new
caption does not (`narrate-html.test.ts` holds that).

### Semantic ownership

The owner of a text decides whether it is offered narration, at the stage where that is cheapest:

| Content family | Owner | How it is narrated |
|---|---|---|
| Docs: foundation, blueprint, stack, pattern library, the two root docs (`/docs/**`) | the markdown pipeline, called by `#lib/server/docs/loader.ts` | automatically, per section, and one whole-document reading, in English on every locale (`#lib/docs/language.ts`) |
| Workflow tutorials (`/workflows/[slug]`) | the same pipeline, called by `#lib/server/workflows/tutorial.ts` | automatically, per section and whole, in the tutorial's own language (the reader's, or English where it has no translation) |
| Blog posts (`/blog/[slug]`) | the same pipeline, called when a revision is rendered (`content:push`, the editor) | automatically, per section, in the post's language; stored with the revision (no whole reading: the post page has no title block target) |
| Cost Efficiency (`/ced`) | the page's server load (`ced/+page.server.ts`) passes each drawn perspective through `narrateHtml` | automatically, per section, and one reading per perspective, named by it; the page places one template |
| Software Assurance (`/assurance`) | the page's server load (`assurance/+page.server.ts`) passes each drawn perspective through `narrateHtml` | automatically, per section, and one reading per perspective, named by it; the page places one template. Tables, the invariant formula and the record list are not read; the policy offers 16 section controls and 5 perspective readings (en, de and ru alike) |
| Architecture Studio overview (`/studio/architecture`) | the page's server load (`studio/architecture/+page.server.ts`) draws Principles, Cost at scale, Fit at scale and Evidence labs and passes each through `narrateHtml` | automatically, per section, in the page's language with the registry's English text marked `lang="en"`; the page places one template |
| Landing page (`/`) | the page's one reading (`_sections/home-reading.ts`), drawn on the server | the Instantiate section's heading, line and explanation: about 50 words, an `always` reading (below) |
| Code Garden (`/code-garden`) | the page's inventory (`code-garden/reading-targets.ts`) | hand-composed sections drawn with `ReadAloud`; equivalent to `always` on each listed section |

Code Garden keeps its inventory for now. Its perspectives are drawn in the build like `/ced`'s and
could move to `narrateHtml` (their HTML would also shrink, one template instead of eight drawn
controls); that would let the policy choose its sections where its inventory chose eight by hand,
which its tests pin (`reading-targets.test.ts`). Changing which sections it offers is its own
decision, not a side effect of this one.

The Studio overview inherits narration the way `/ced` does: its sections hold no control of their
own, and the policy, run over the drawn text, decides (`page.test.ts` holds that). Measured en/de/ru
(2026-12-11): Principles 131/129/134 words, Cost at scale 307/297/336, Fit at scale 680/678/806,
Evidence labs 289/287/305; each gets one control beside its heading. Cost at scale marks its closed
per-decision price lists and its assumptions `data-read-aloud-skip`: numbers and sources, not
explanation. The lead and the three roles above the first heading, the modes' cards and the
decision records have none (the lead has no heading and the page no whole reading; the rest below).
A new substantial section the server load draws gets a control with no other change.

The rest, family by family, measured on the built site by running the same policy over each page's
drawn markup (2026-12-10, en/de/ru):

| Family | What the policy finds | Why it has no control |
|---|---|---|
| Ontology Atlas record pages (`/ontology/[id]`, 552 pages) | 433 "eligible" sections on 263 pages, all relation lists ("Holds 7", "Implemented in 5"): a linked record and its one-line why per item | Structured relations, not explanation; each record's prose is its documentation page, which is narrated whole and per section |
| Ontology hub (`/ontology`) | one list, "Every record, as filed" | A catalogue of links |
| Showcases (`/showcases/**`, 126 pages) | 4 sections, all "Patterns shown here" lists | Lists of records beside a working demo; the demos' prose is a caption or two |
| Studio decision records (`/studio/architecture`, "Decision records") | 7 records of 495 to 1,129 words each (5,071 in all), every one a closed `<details>`: alternatives, benefit and drawback lists, rules written as conditions | A catalogue of closed records, like the Atlas record pages; one control would read about five thousand words of text nobody opened. The catalogue stays in the page's script because the Studio's modes read it in the browser; drawing it in the build would carry its markup twice (page and data) for the same text |
| Studio modes (`/studio/architecture/explore`, `design`, `engineer`) | not measured: their results are computed in the browser from the visitor's own workload or draft | Controls and live results, not text in the build; build-time narration cannot reach them |
| Credits (`/credits`) | Typefaces, Visualization & 3D, Models & Photos (60–176 words) | Attribution lists: names, licenses, links |
| Hubs (`/docs`, `/workflows`, `/showcases`, `/studio`) | none | Cards and links |
| Legal (`/privacy`, `/impressum`) | not measured: served per request, not as files | Rendered per request (their `X-Robots-Tag` needs a real response), so build-time narration does not reach them; narrating per request would put the policy on the request path. Hydrated per-locale components: the candidate is a reading drawn by their own load |

The desk preview and the blog editor preview render without narration on purpose (the editor's
preview is not the published page).

### Two reading modes

- **Section**: one control beside a section's heading reads that section.
- **Whole**: one control before a document's text ("Listen to document") reads it from its title
  block to its last section, lead and short sections included, without the reader starting each
  one. A composed page's region is read whole the same way (each `/ced` perspective, named by the
  perspective: "Read aloud: System flow").

The whole reading encloses the sections' text, but it is one more reading, not a second engine:
starting it stops any other, starting a section stops it, and each block is spoken once in it (a
block that repeats the one before word for word, such as a description the lead opens with, is
heard once). It never moves on to another document. Its targets are `DOCUMENT_TARGETS`
(`#lib/read-aloud/prose.ts`): `DocPage` wraps the title block in `#reading-head` (with the
document's language) and gives the article `#reading-body`.

A document is offered a whole reading when its counted prose reaches the same threshold as a
section, so a document of short sections has one; a document of tables or code does not (of the
1,288 docs pages, 1,285 have one: `pattern-ontology-engineering/enforcement` and
`edge-classification` are tables with a sentence each, and the pattern explorer is an app).

### Sections

A section follows the document outline: a heading of the document's top section rank (h2, or the
highest rank present below the stripped title) with everything up to the next heading of that
rank or higher, among its siblings. Where a parent holds no heading (a page that draws each section
in a `<section>`), its children are looked into. Subsections are read with their section, heading
and prose in order, so there is one control per meaningful section and no two section controls ever
overlap. The lead before the first heading has no heading to sit beside: it is read by the whole
reading, not by a section control.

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
  listening. Reconsidered for composed, structured content on `/ced` (2026-12-10): its drawn
  sections fall in two groups with nothing between them, explanation at 77 to 421 words and
  captions of tables or drawings at 0 to 40 (German and Russian the same within a few words). The
  threshold separates them, so it stays one number for every family; a short explanation that
  matters gets an `always`, not a lower threshold. The starting hypothesis (about 60 words or 400 characters) held: on the site's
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

In markdown, an author overrides the policy with a comment, invisible on every other surface the
markdown reaches (GitHub, the `.md` alternates); a page's own markup says it on the heading
(`<h2 data-narration="always">`) or leaves a part out of every reading with `data-read-aloud-skip`:

```markdown
<!-- narration: never -->      before the first heading: the whole document
## A section
<!-- narration: always -->     directly under a heading: that section
```

`never` always wins, and is a word about the text, not only its control: the whole reading leaves
that section out too (narration marks it `data-read-aloud-skip`). `always` offers a control on a
short section, but never on one with nothing to read. `auto` is the default and returns a section to the policy. An unknown value is ignored.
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

A whole reading's place is a row of its own before the text (`.read-aloud-whole`), its words shown
at every width, dressed from the template's second model (`data-read-aloud-whole`), with the words
"Listen to document" and names that say so ("Listen to the whole document: …"). A region's place
names what it reads with `data-read-aloud-section`; otherwise a control is named by its first
target's heading, or the first heading inside it (the document's title).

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
| Narration | `src/lib/server/narration/` | The one server-side narration: sections and whole readings over a hast tree (`sections.ts`), `narrateHtml` for markup a page drew in the build, with its reader (`html-fragment.ts`) |
| Pipeline | `src/lib/server/blog/rehype-narration.ts` | Reads the authors' comments and hands the rendered document to the narration, with a whole reading for docs and tutorials |
| Labels | `src/lib/read-aloud/labels.ts` | The words for one control, resolved where the page or the document is rendered, for its language; each name names the section ("Read aloud: Cultivation") |
| Attach | `src/lib/read-aloud/attach.ts` | Dresses the pipeline's controls from their document's template, reveals the controls once script runs, listens for activation on one root, loads the narration on the first activation, stops on `pagehide` and when detached. Called by `MarkdownProse` and by a hand-composed page |
| Narration | `src/lib/read-aloud/narration.ts` | One reading at a time: collects the target's prose, finds an on-device voice per language, speaks block by block, and keeps the control's state true through Stop, switching, completion and failure |
| Text | `src/lib/read-aloud/readable-text.ts` | The rendered prose blocks of a target in reading order, each with the language the page declares for it (`closest('[lang]')`); a heading target stands for its section |
| Voice | `src/lib/read-aloud/local-voice.ts` | The best voice with `localService: true` for a language; null when there is none |
| State | `src/lib/read-aloud/control-state.ts` | `idle`, `reading`, `unavailable` (shown as Voice setup) on `data-read-aloud-state`, with the matching accessible name |
| Voice Assistance | `src/lib/read-aloud/voice-assistance.ts`, `voice-condition.ts`, `voice-choice.ts`; `src/lib/components/composites/read-aloud/VoiceAssistance.svelte`, `voice-assistance.css`; `src/lib/server/narration/voice-assistance.ts`; `src/routes/api/voice-assistance/[locale]/+server.ts` | The one dialog for a reading that cannot start: the condition the browser reports, setup steps per platform, Check voices again, and a per-language voice choice kept in the browser (below) |
| Reading controls | `src/lib/components/composites/read-aloud/ReadAloudPlayer.svelte`, `src/lib/read-aloud/reading-rate.ts` | Pause/Resume and Speed while a reading plays, drawn once per page in the build as `<template data-read-aloud-player>` (`readingControlsTemplate`, `readingControlsHtml`); the narration places a copy beside the control that reads. `READING_RATES`: the speeds, normal first |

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
language: the control turns into "Voice setup" (still a working button, never `aria-disabled`) and
opens Voice Assistance, and the text stays as it was. No network voice is ever used as a fallback,
not for a chosen voice and not for a preview. When the browser lists voices later
(`voiceschanged`), every control whose languages are all served returns to Read aloud; a first
activation waits up to 1.5 s for a browser that lists its voices only on demand.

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
- While it reads, Pause/Resume and Speed appear beside it ("Pause, resume and speed" below) and
  leave with the reading.
- Changing the perspective, navigating away and `pagehide` stop it.
- An utterance error, the end of the text, or a cancelled reading all return the control to idle.
- Without script the controls stay hidden; prerendered text, fragment navigation and `:target`
  views are untouched.
- Without `speechSynthesis` the controls offer Voice setup, which opens Voice Assistance.
- An activation that cannot read opens Voice Assistance; nothing opens it on load.

### Pause, resume and speed

While a reading plays, a small group of reading controls appears on its own line under the control
that reads, at its end: **Pause** (which turns into **Resume**) and **Speed**, which steps through
1×, 1.25×, 1.5×, 0.75× and back to 1× (`READING_RATES`, `#lib/read-aloud/reading-rate.ts`). The control itself
keeps offering **Stop**. When nothing is read, the page shows only its quiet Read aloud controls; the
group is never in the page before a reading starts and leaves with it. Normal speed is the default;
a chosen speed stays for the next reading on the same page and is never stored.

The platform's own `speechSynthesis.pause()` and `resume()` are not used. Their support differs by
engine ([compatibility data](https://caniuse.com/mdn-api_speechsynthesis_resume), with notes on
engines where they do not work as specified; open engine bugs such as
[Firefox 1751633](https://bugzilla.mozilla.org/show_bug.cgi?id=1751633)), a paused queue is engine
state the page cannot inspect, and an utterance's `rate` is read when it starts speaking, so a new
speed cannot reach the block already being spoken. Narration does instead the one thing every engine
does the same way: it cancels the block being spoken and speaks it again from a known place. The
real behaviour of each engine with this design is unverified here (no voices in headless Chromium):
it is a manual check below.

- **Pause** cancels the current block and remembers the last word the voice reported reaching
  (`boundary` events, `charIndex`). **Resume** speaks the rest of that block from that word, then
  goes on block by block. A word in progress when the reader paused is heard again from its start;
  nothing is skipped.
- **Speed** applies at once: the current block is cancelled and spoken again from the word reached,
  at the new rate. While paused, a new speed speaks nothing; it applies on resume.
- **A voice that reports no word boundaries** (some engines and voices) resumes, and changes speed,
  from the start of the block it was in: that block's beginning is heard again. This is the one
  repeat the design allows, and it is bounded by one block (a paragraph, a list item, a heading).
- Stop, another control, a change of view, a client navigation and page hide end a paused reading
  exactly as a playing one. A reading that ends while the focus is on Pause or Speed returns the
  focus to the control that read.
- Without a reading-controls template on the page (a blog post stored before this change, until its
  next revision is rendered) a reading plays as before, without the group.

The group is `ReadAloudPlayer.svelte`, drawn once per page in the build as
`<template data-read-aloud-player>` in the content's language (`readingControlsTemplate`); its two
buttons are the same ghost `Button` and `.read-aloud` look as the control, with the icons already in
the root stylesheet (`i-lucide-pause`, `i-lucide-play`). Its names are its words ("Pause", "Resume",
"Speed 1.25×"; the group is "Reading controls"), so on a narrow row, where only the icons and the
speed show, the accessible names stay whole. The narration shows the true part of each pair with
`hidden`; it carries no words.

### Voice Assistance

A reader whose device has no suitable voice gets a way to fix it instead of a dead control, and a
reader whose device has several gets to choose. One dialog serves both, the same on every narrated
page.

**When it opens.** Only on a reader's action, never on load:

- an activation that cannot read: no speech synthesis, no on-device voice for a language of the
  target after the usual 1.5 s wait, or an utterance that fails while reading;
- a control already showing **Voice setup** (the state a control takes after such an activation,
  or from the start without speech synthesis): each activation opens the dialog again, it does not
  retry the reading;
- **Change voice**, the button that sits with Pause and Speed while a reading plays (an icon) and in
  the page's reading bar. It pauses the reading first; the reading resumes only when the reader
  presses Resume, with the voice chosen meanwhile. There is no settings button on every section:
  the dialog is reachable from the reading controls, the reading bar and Voice setup;
- **I hear nothing**, in the reading bar: it opens the checks below even when the browser reports
  that speech plays, because a reading the browser calls successful can still be silent (muted
  output, a wrong device, a voice that speaks nothing).

**What it says.** A status line names one condition, read only from what the browser exposes
(`speechSynthesis`, `getVoices()`, `localService`), in this order:

| Condition | What the browser shows |
|---|---|
| unsupported | no Web Speech synthesis at all |
| pending | Check voices again is waiting for a list (up to 1.5 s) |
| empty | a speech API but no voice at all |
| remote | voices, none of them on-device: Read aloud never uses them |
| missing | on-device voices, but none for one or more languages of the text, named in the page's language ("Deutsch und Englisch" for a mixed text) |
| error | the last reading stopped with a speech error, with the browser's code (`synthesis-failed`, `audio-busy`, …) |
| ready | an on-device voice for every language of the text |

Four views, native disclosures, one open at a time: **Status** (the facts behind the line:
speech synthesis available or not, on-device and online voice counts, the languages of the text and
those without a voice), **Setup** (steps per platform), **Voices** (the choice, and the optional
downloaded voice) and **I hear nothing** (volume and mute, the output device, the voice list, the
system's own speech, another browser, then a test sample with Stop). The dialog
opens on Setup when something is missing and on Voices when everything is ready. It never claims
what the system has installed: an empty list can mean no engine, an engine the browser cannot reach,
or a browser that does not use it, and the dialog says only what the browser reported.

**Check voices again** asks the browser for its list again, waiting the same bounded 1.5 s for a
late `voiceschanged`; the dialog also listens for `voiceschanged` while it is open and stops when it
closes. Once every language of the text has an on-device voice, the control returns to Read aloud
and **Back to reading** closes the dialog with the focus on it. Nothing starts on its own.

**Setup.** Static steps, drawn in the build in the page's language, for the platform the browser's
user agent names (Linux, Windows, macOS, Android, iPhone and iPad; anything else gets general
steps); the reader can open any other platform's steps. The commands are for the reader to run;
the page installs nothing and never suggests that an installation guarantees the browser will list
the voice. Sources, checked on 2026-12-12:

| Platform | What the steps say | Source |
|---|---|---|
| Linux | Check that the system can speak (`spd-say "Hello"`). Install Speech Dispatcher with the eSpeak NG module: `sudo apt install speech-dispatcher speech-dispatcher-espeak-ng` on Debian and Ubuntu 22.04 or later (the module package is in Ubuntu jammy and noble, 0.12.0~rc2 in noble), `sudo dnf install speech-dispatcher speech-dispatcher-utils` on Fedora, the distribution's packages elsewhere. Firefox uses Speech Dispatcher directly (Snap and Flatpak builds need a recent one). Chrome and Chromium use it only when started with `--enable-speech-dispatcher`: without the switch they list only Google's online voices, which Read aloud refuses, so a Linux desktop with working system speech can still show "remote" in Chrome. Restart the browser, then check again | [Mozilla: Speech Dispatcher required](https://support.mozilla.org/kb/speechd-setup); Chromium source, `content/public/common/content_switches.cc` (`kEnableSpeechDispatcher`, "Because it's buggy, the user must explicitly enable it") and `content/browser/speech/tts_linux.cc` with `speech_synthesis_impl.cc` (Speech Dispatcher's voices are not marked remote, so the page sees them as `localService`); [Ubuntu package](https://packages.ubuntu.com/noble/speech-dispatcher-espeak-ng); [Speech Dispatcher](https://github.com/brailcom/speechd); [eSpeak NG](https://github.com/espeak-ng/espeak-ng) |
| Linux, optional | Piper, a local neural engine (GPL-3.0), can be added to Speech Dispatcher with a module from the Piper project; it is not bundled, not required, and the browser shows a Piper voice only if Speech Dispatcher lists it | [Piper](https://github.com/OHF-Voice/piper1-gpl), [voice samples](https://rhasspy.github.io/piper-samples/) |
| Windows | Settings, Time & language, Language & region: add the language or open its options and install Text-to-speech. Edge also lists "Online (Natural)" voices, which Read aloud does not use | [Microsoft: download languages and voices](https://support.microsoft.com/en-us/education/download-languages-and-voices-for-immersive-reader-read-mode-and-read-aloud) |
| macOS | System Settings, Accessibility, Read & Speak (Spoken Content before): System voice, add a voice | [Apple: change the voice your Mac uses](https://support.apple.com/guide/mac-help/mchlp2290) |
| iPhone, iPad | Settings, Accessibility, Spoken Content, Voices: download a voice for the language | [Apple: voices for VoiceOver and Speak Screen](https://support.apple.com/111798) |
| Android | Settings, Accessibility, Text-to-speech output: the engine's settings, install voice data. Whether a browser reports those voices as on-device depends on browser and engine | [Google: Text-to-speech output](https://support.google.com/accessibility/android/answer/6006983) |
| Other | Install a voice in the system's speech or accessibility settings; otherwise try another browser or the system's own reading tools (a screen reader) | — |

**Voices.** For each language of the text and each of the site's content languages (en, de, ru),
the on-device voices the browser lists, by name and tag, under "Installed on this device", with
**Automatic** first (naming the voice it would pick), the downloaded voice last once it is kept,
and beside each a **Play sample** button that speaks the same short, fixed sentence in that
language with that voice, so voices can be compared; **Stop sample** ends it. A choice is
kept per language in this browser (`localStorage`, key `v10r:read-aloud-voices`), never sent and
never synced; **Reset all to automatic** forgets it. A stored choice is a hint: it is honoured only
while that voice is still listed, on-device and of its language; a choice that is gone, foreign,
remote or unreadable, or storage that is unavailable, falls back to the automatic choice
(`localVoiceFor`, `voice-choice.ts`). A voice name is not a quality score: the list is the
browser's, in its order.

Samples and narration are one controller: a sample ends any other speech first (`preview` in
`narration.ts`), and a paused reading resumes only on Resume; each block's voice is chosen as it is
spoken, so a voice chosen while paused applies to the rest of the reading.

**Accessibility.** A native modal `<dialog>` (`showModal`): focus moves into it, the page behind is
inert, Escape closes it, and closing returns the focus to the control (or the settings button) that
opened it. It looks like the shared `Dialog` (an elevated surface, `data-elevation`, over the scrim);
the bits-ui `Dialog` component is not used because the dialog is drawn in the build and has to work
without a Svelte runtime of its own. The three views and the platforms are `<details>` with
`name`, so choosing among them needs no script; buttons are the shared `Button`, 44 px on a coarse
pointer.

**Where it lives and what it costs.** The dialog is drawn in the build, once per locale, by
`VoiceAssistance.svelte` with its words (`labels.ts`, `composites_voice_assistance_*`) and its own
stylesheet, and served as a prerendered file (`/api/voice-assistance/en`, `de`, `ru`: 3.5, 3.7 and
4.2 KB gzip). No page carries it: the client fetches it from the same origin on first need and
keeps it for the page. Its script is in the narration chunk, which already loads only on the first
activation; the stylesheet shows the part true to the condition the script sets
(`data-voice-condition`), so the script carries no words and no show/hide logic. Nothing runs before
a reader acts: no voice list, no storage read, no request.

Measured on the production build (gzip, against main 330946a):

| Ratchet | main | with Voice Assistance | Ceiling |
|---|---|---|---|
| `baseline_js_kb` | 99.531 | 99.561 | 99.6 |
| `total_client_js_kb` | 2,725.998 | 2,727.615 | 2,726 (**over**) |
| `route_js_kb` | 534.007 | 534.041 | 546 |
| `median_route_js_kb` | 247.627 | 247.656 | 252 |
| `doc_html_kb` (largest page) | 97.688 | 97.823 | 99 |
| `doc_total_kb` | 36,406.0 | 36,635.1 | 37,300 |
| `data_total_kb` | 11,947.2 | 12,044.9 | 12,230 |

The script is +1.6 KB: about 0.3 KB in the narration (voice per block with the stored choice,
failure and recovery, the settings button) and about 1.3 KB for the dialog (condition, facts, the
voice groups, recheck, Escape inside the site's global shortcut). It was +2.6 KB before the dialog
moved into the narration chunk, its conditions into the stylesheet and its perspectives into native
disclosures. The baseline +30 B is the new player button and the `Voice setup` icon in the control
template. `total_client_js_kb` ends 1.6 KB over its ceiling (main itself sits 2 B under it); the issue forbids raising it, so the
raise (narrowest fit 2,728, or ~3% headroom at 2,800) waits for ApeDevil. No cut found keeps every
required part: the largest, the Voices perspective, is about 0.4 KB.

### The downloaded voice

Where a language has no installed voice, the reader may add one: the reviewed browser-local neural
voice of the Read Aloud showcase (Piper, Thorsten, CC0, German only;
[read-aloud-provisioned-voice.md](read-aloud-provisioned-voice.md) owns its runtime, pins, storage
and limits). Voices shows it as an **optional download**, apart from the installed voices, and
nothing about it runs until the reader opens the offer: the offer names the provider, the rights,
the size, what the providers receive (IP address and ordinary request data, no text), where the
speech is computed, the safeguards (pinned SHA-256 digests, source check), the resources it uses,
offline use and how to delete it, with Download and Decline. Declining sends nothing. Downloading
shows progress and can be cancelled; the voice is kept only once every file matches its pin.

There is one copy and one runtime per browser (`src/lib/read-aloud/provisioned-voice.ts`), shared
by the showcase, Voice Assistance and the narration: a voice downloaded on any page is the same
voice everywhere, read from this browser's storage and verified again before it speaks, never
downloaded again and never updated silently. It is never used where the reader did not choose it,
except that a download for a language with no installed voice makes it that language's choice.
Delete removes it and resets the choices that named it. Its engine reports no word boundaries, so
pause and a new speed resume from the start of the block. It runs where the release stage opens it
(`PROVISIONING_STAGE`: in production only for testers); elsewhere Voices says it is not offered
here. No remote speech is used at any stage.

### Reading any page

The shell's **Read aloud** entry (sidebar, `SidebarTriggers.svelte`) opens a bar at the foot of any
page (`PageReading.svelte`, `src/lib/read-aloud/page-reading.ts`). The bar reads the page's main
region (`#main-content`) with the same narration, voices and choices as the section controls:

- **From the beginning**, the bar's own Read aloud control, which also stops;
- **Choose where to start**: a mode the reader turns on; the next click on a paragraph, item or
  heading starts there, and Escape or the button again ends it. Until it is on, clicks, links,
  selection and forms on the page behave as always;
- **From the selected text**, shown while the reader has selected text in the main region;
- **Start at a section**, a menu of the page's headings;
- **Change voice** and **I hear nothing**, opening Voice Assistance.

What is read follows the same rules as a section control, and also leaves out the page's furniture:
footer, asides, forms and their inputs, dialogs and editable regions are never read. A page with no
readable text says so. One reading at a time: the bar and a page's own controls stop each other; a
route change stops the reading and refreshes the sections, and Close returns the focus to the entry.
The bar's markup and words arrive with Voice Assistance's file for the page's language on the first
opening, so no page carries them; the entry is one sidebar button.

Coverage: every page drawn in the app shell with a `#main-content` region, the public pages, docs,
showcases, workflows and tutorials included. Exceptions: pages without the shell (none of the
public ones), text inside forms and editable fields by design, canvases and 3D views (no text to
read), and text that only appears after interaction is read as it stands when the reading reaches it.

### Layout

The control sits at the end of the heading row (`.read-aloud-head`, a size container). Where the
row is narrower than 26rem it shows the icon alone; the accessible name stays section-specific.
While it reads, the rows wrap and the reading controls take a line of their own under it, at its end
(`flex-basis: 100%`); where the control is not in a row (the landing page, Code Garden's header)
they sit inline beside it. They are icon-only on a narrow row too, and 44 px on a coarse pointer. On
a coarse pointer it is at least 44 px square. It uses the shared `Button` (ghost, small), its focus
ring, and icons already in the root stylesheet (`i-lucide-play`, `i-lucide-square`; Voice setup and
the voice settings button `i-lucide-settings-2`).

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

Content-origin independence and whole-document reading (#81), measured the same way against main
253e2b1: every ceiling unchanged and every gate passing.

| Metric | main | branch | ceiling |
|---|---|---|---|
| `baseline_js_kb` | 99.332 | 99.339 | 99.3 (the gate rounds to 0.1) |
| `total_client_js_kb` | 2,689.45 | 2,689.89 | 2,690 |
| `median_route_js_kb` | 246.317 | 246.624 | 252 |
| `route_js_kb` | 532.883 | 533.035 | 546 |
| `doc_html_kb` (largest page, `/ru/docs/blueprint/3d/product-browser`) | 96.831 | 97.089 | 99 |

HTML, gzip, every prerendered page against main: the 1,276 docs pages that exist on both grow by a
median of 174 B (1.5 %; 90 % by at most 497 B): the whole reading's place and the template's second
model. The landing page grows by 376 B (en), `/ced` by 0.9 to 1.1 KB (its eight section places, six
perspective places and one template), the other 851 pages do not grow (median −97 B). The page that
grows most is this document (+6.4 KB), whose text grew. Script: the dressing of a whole control and
its name (+83 B in the attach chunk), the wiring on `/ced` and the landing page (+91 B, +108 B), a
repeated block heard once (in the lazy narration chunk). A first attempt drew the landing page's
control with the component in its script; that split the control into a chunk of its own, cost
50 B of baseline and 0.75 KB of total script, and failed both ratchets, so the control is drawn on
the server instead. What it leaves: about 11 B of baseline and 0.1 KB of total script, which is why
Studio's principles were left for #96 (below).

Pause, resume and speed (#94), measured the same way against main 72c2e51: every ceiling unchanged
and every gate passing.

| Metric | main | branch | ceiling |
|---|---|---|---|
| `baseline_js_kb` | 99.339 | 99.341 | 99.3 (the gate rounds to 0.1) |
| `total_client_js_kb` | 2,689.888 | 2,690.025 | 2,690 (the gate rounds to 0.1) |
| `median_route_js_kb` | 246.624 | 246.626 | 252 |
| `route_js_kb` | 533.035 | 533.021 | 546 |
| `doc_html_kb` (largest page, `/ru/docs/blueprint/3d/product-browser`) | 97.088 | 97.426 | 99 |

Nothing at startup: the controls' markup is a template in the HTML (about 0.3 KB gzip per page
with narration), and their behaviour is in the lazy narration chunk. A first version cost 259 B of
total script against about 110 B of headroom; it fits by doing less in script, not by raising the
ceiling. The reading controls carry no words and no state of their own in script (the true part of
each pair is shown with `hidden`, the speeds are formatted in the build); a control's own identity
replaces reading its state back from the DOM (`readAloudStateOf` is gone); the voice wait settles
with a one-shot listener; one selector finds the blocks that enclose another; and the player's
buttons reuse the control's look (`.read-aloud`) instead of a style of their own. What is left: about
25 B of total script (the gate rounds 2,690.025 to 2,690.0), so the next change to narration's script
has to pay for itself. The largest page's HTML grows by 0.34 KB, the reading controls' template.

The Architecture Studio overview (#96), measured the same way against main fcd56b7: every ceiling
unchanged and every gate passing.

| Metric | main | branch | ceiling |
|---|---|---|---|
| `baseline_js_kb` | 99.405 | 99.404 | 99.5 |
| `total_client_js_kb` | 2,718.146 | 2,712.937 | 2,720 |
| `median_route_js_kb` | 246.768 | 246.767 | 252 |
| `route_js_kb` | 533.152 | 533.151 | 546 |
| `doc_html_kb` (largest page, unchanged) | 97.643 | 97.643 | 99 |
| `/studio/architecture` route JS | 296.216 | 290.829 | (median and heaviest above) |

It pays for itself by drawing more in the build: Principles, Cost at scale and Evidence labs moved
from the page's script to the server load beside Fit at scale, so the page no longer ships the
principles' words in three locales, the cost component or the labs; the wiring costs one effect and
the attach chunk the page already shared. Script falls by 5.2 KB. The trade-off is HTML: the drawn
sections travel in the page and again as its data, so the overview's document grows by 3.3 KB (en,
34.5 → 37.7 KB gzip), 3.4 KB (de) and 3.7 KB (ru), and its `__data.json` by 2.1 to 2.5 KB; no other
page changes.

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
| `section-eligibility` | Wherever content is narrated by the shared narration, from markdown or drawn in the build by a page's components, each section whose counted prose reaches the policy's threshold in its language, or that its author marks `always`, gets exactly one control beside its heading; shorter sections, the lead, subsections and sections marked `never` get none, and no two section controls overlap | `eligibility.test.ts`, `rehype-narration.test.ts`, `narrate-html.test.ts`, `tests/browser/read-aloud.spec.ts` |
| `whole-reading` | A document or region whose counted prose reaches the threshold, its lead and short sections included, offers exactly one whole-reading control before its text, named apart from its section controls; it reads from the first block of its targets to the last in document order, leaves out sections marked `never`, speaks no block twice in a row, and is one reading among the others | `narrate-html.test.ts`, `tests/browser/read-aloud.spec.ts` |
| `reader-starts-reading` | Narration starts only on a reader's activation of a control and never by itself; the same control, another control, a change of view or route, and page hide stop it, and only one reading is active | `tests/browser/read-aloud.spec.ts` |
| `on-device-voice-only` | Only voices that run on the device are used: those the browser reports as on-device, and the downloaded voice where the reader chose it; a chosen voice and a sample included. Without one for every language of the target, nothing is spoken and the control offers Voice setup | `local-voice.test.ts`, `tests/browser/read-aloud.spec.ts` |
| `rendered-prose-only` | The text spoken is the rendered prose of the control's own targets in reading order, in each block's declared language; navigation, controls, tables, drawings, code listings, hidden and skipped parts are not | `tests/browser/read-aloud.spec.ts` |
| `nothing-leaves-the-device` | Reading sends no request except the page's own narration script, and Voice Assistance and the reading bar only their own same-origin guidance file once needed: no endpoint, upload, server-side storage or network voice. The one exception is the downloaded voice, fetched by the browser from its pinned sources only after the reader agrees to its offer and kept only once it matches its digests; what is kept stays in that browser | `tests/browser/read-aloud.spec.ts`, `tests/browser/page-reading.spec.ts` |
| `reading-without-it` | Without script or speech synthesis the page reads and navigates exactly as before; the controls are hidden, or offer Voice setup | `reading-targets.test.ts`, `tests/browser/read-aloud.spec.ts` |
| `voice-assistance` | An activation that cannot read, a Voice setup control, Change voice and I hear nothing open one shared dialog, never on load; it reports only what the browser exposes, gives static setup steps per platform and checks for a reader who hears nothing even when the browser reports speech, rechecks with the bounded discovery, and returns the control to reading without starting it once every language has an on-device voice | `voice-condition.test.ts`, `voice-assistance.test.ts`, `tests/browser/read-aloud.spec.ts`, `tests/browser/page-reading.spec.ts` |
| `voice-choice` | A reader may choose a voice per language among the installed on-device voices and the downloaded voice once kept, play and stop the same sample with each, and reset to automatic; the choice stays in that browser and is honoured only while that voice is listed, on-device and of its language (the downloaded voice: while kept); a sample ends any other speech, and a paused reading resumes only on the reader's word | `local-voice.test.ts`, `voice-choice.test.ts`, `tests/browser/read-aloud.spec.ts`, `tests/browser/page-reading.spec.ts` |
| `reading-controls-in-place` | While a reading plays, and only then, one group of reading controls sits beside its control: pause stops the voice and resume speaks on from the last word the voice reported (from its block's start when it reports none), a new speed applies from that word at once or on resume, nothing is skipped and nothing beyond that word or block repeats; normal speed by default, kept for the page and never stored; every way a reading ends removes the group, and a focus inside it returns to the control | `tests/browser/read-aloud.spec.ts` |
| `state-never-stuck` | Completion, failure, cancellation and late voice lists always leave each control in a true state with a matching accessible name | `tests/browser/read-aloud.spec.ts` |
| `page-reading` | Any page with readable content can be read from the shell's Read aloud entry: from the beginning, a section, a picked paragraph or the selection, with the shared narration, controls and voice choices; picking is a mode the reader turns on and ends, so ordinary clicks, links, selection and forms are unaffected; navigation, inputs, hidden parts and page furniture are never read, and a route change stops the reading | `tests/browser/page-reading.spec.ts` |
| `verified-provisioning` | The provisioned voice (the downloaded voice) is an opt-in capability: nothing of it is requested before the reader agrees; after agreement the browser confirms the runtime's pinned source is still published, then fetches the voice directly from its pinned upstream source (never through this site) and the reviewed runtime from this site, each under a fixed byte cap, cancellable, without automatic retry; a file is kept only when it matches its pinned SHA-256, verified again before use and deleted on a mismatch or on request; a later start transfers none of them, and no ordinary page loads any of its files | `provisioning.test.ts`, `source-availability.test.ts`, `runtime-store.test.ts`, `opt-in-capabilities.test.ts`, `tests/browser/read-aloud-showcase.spec.ts` |

## Evidence and its limits

The record's maturity is derived from the checks that ran, never set by hand
(`pattern-library/evidence/derive-maturity.ts`); the Ontology Atlas and the Pattern MCP show the
current value. Every invariant is covered only in part: the browser checks mock speech and answer
the provisioned voice's sources with stand-ins, so none is verified on real sound, a real download or
a real device. What is measured and what is only proposed:

| | Status | Where |
|---|---|---|
| Section and whole eligibility, reading order, language per block, controls, Voice Assistance, voice choice, page reading | machine-checked: unit tests and Chromium with mocked speech | the invariants table above |
| The provisioned voice: order of requests, caps, pins, refusals, cancel, kept-file re-verification, runtime reuse at 0 B | machine-checked: unit tests with injected fetch and real SHA-256; Chromium with stand-in upstream answers | `verified-provisioning` |
| The data-flow view of the showcase: no text or audio leaves the device in any case, authorization before any third party, the current case derived from state | machine-checked: unit test and Chromium | `data-flow.test.ts`, the showcase spec |
| Runtime sizes and transfer by origin; opt-in capability counted apart from page delivery | measured on the production build (`snapshot.ts`) and held by ceilings | [resource contract](read-aloud-provisioned-voice.md#resource-contract) |
| Real runtime: German phonemized, inferred and played, cold then warm | measured once, on a dev server and a local production build, with a stand-in model | [evidence of the provisioned voice](read-aloud-provisioned-voice.md#evidence-and-its-limits) |
| The real model's bytes against the pin, the redirect host, synthesis speed and memory, other browsers | **not measured**: the sources are outside the cloud environment's network | the website test (step 9 below) |
| Rights and lineage of the voice and runtime, corresponding source, privacy roles, storage consent, Article 50 | **findings and readings, not clearance**, dated with their primary sources; the readings are the owner's | [findings](read-aloud-provisioned-voice.md#rights-privacy-and-ai-act-findings) |
| Edge rule, project budget, public stage | **proposed**, not applied: production settings and the release are the owner's | [Before the public release](read-aloud-provisioned-voice.md#before-the-public-release) |

The browser specs replace `speechSynthesis` with a recorder: they prove what would be spoken, in
which language, with which voice, and how the controls behave. They do not prove sound. Headless
Chromium lists no voices at all. Actual spoken output on a real device and browser is a manual
check and stays unverified until someone records it:

1. Desktop (Chrome or Edge with an installed system voice; Safari on macOS): open
   `/docs/foundation/cost-efficient-design`, press "Read aloud" beside "The model". Expect the
   heading, then the list and paragraphs, no table and no code; press "Stop". Press "Listen to
   document": the title, the description once, then every section to the last one without pressing
   again; press "Read aloud" on a section while it reads: the document stops. Then
   `/de/workflows/ai-project-folder` with a German voice installed.
2. The landing page (`/`, `/de`, `/ru`): "Read aloud" under Instantiate reads the heading, its line
   and the paragraph below the cards, nothing from the cards. `/ced`: "Read aloud" under Overview's
   question reads Overview only; switch to System flow while it reads: it stops.
   `/studio/architecture` (and `/de`): "Read aloud" beside Principles reads the heading, its line
   and the ten rules, and stops before Decision records; Evidence labs on `/de` speaks the German
   labels in German and the English lab text in English; opening Explore while it reads stops it.
3. Phone (iOS Safari, Android Chrome): the same pages; the control shows the icon alone, is easy to
   hit, and leaving the page stops the voice.
4. Pause, resume and speed (each desktop browser above, then a phone): start "Listen to document" on
   `/docs/foundation/cost-efficient-design`, press Pause mid-sentence, wait ten seconds, press
   Resume: the voice goes on from about the word it stopped at (or the paragraph's start, on a
   voice without word boundaries), and nothing is skipped. Press Speed three times while it reads:
   each step is heard at once (1.25×, 1.5×, 0.75×), then a fourth time back to 1×. Press Stop while
   paused: silence, and the group disappears.
5. A browser with only network voices (Chrome on Linux without `--enable-speech-dispatcher` lists
   "Google …" voices with `localService: false`): the control turns into "Voice setup", nothing is
   spoken, and Voice Assistance opens on Setup with the condition "only online voices".
6. Voice Assistance on Maki (Linux desktop), the reader's own steps, nothing installed for them: in
   a terminal `spd-say "Hello"` (sound or silence is the OS check); in the browser, open
   `/docs/foundation/cost-efficient-design`, press Read aloud and note the condition and the Status
   counts. In Chrome or Chromium, quit it fully and start it with `--enable-speech-dispatcher`;
   press Check voices again: expect on-device voices named after the Speech Dispatcher module
   (`… espeak-ng`), the control back to Read aloud, Back to reading, then real speech. In Firefox
   the same without a switch. Optional: a Piper module in Speech Dispatcher, then Voices lists it
   only if Speech Dispatcher does. Record which browser, version and engine showed what.
7. Voices on a working desktop and a phone: start a reading, press Change voice: the reading
   pauses, Voices opens; press Play sample beside two voices (the same sentence, one after the
   other, nothing else speaking), Stop sample, choose one, close, press Resume: the new voice
   continues. Reload: the choice is still marked; Reset all to automatic returns to the first voice.
8. Reading any page (desktop, then a phone): on `/privacy` (no controls of its own) press Read aloud
   in the sidebar: the bar opens; From the beginning reads the title and the policy, no menu, no
   footer. Choose where to start, then a paragraph: it starts there; Start at a section; select a
   sentence: From the selected text appears and starts there. Follow a link while it reads: silence.
   Repeat on `/docs/foundation/cost-efficient-design`, `/showcases/read-aloud`, `/de/privacy`.
   Press I hear nothing: the checks and a test sample.
9. The downloaded voice (a tester's browser, on v10r.dev only after the firewall rule and the tester
   cookie): on `/de/privacy` in a browser without a German voice, Read aloud, then Voices: the
   download is offered as optional; open the offer, read it, Decline (nothing fetched), then
   Download: progress, then kept; the German reading uses it. Reload: no second download (network
   panel). Play sample with it beside an installed voice where there is one. Delete: gone, the
   choice back to automatic. Offline (devtools): the kept voice still reads.

Not verified here, and only a real device can: actual sound, a real download of the downloaded voice
with its reuse, deletion and offline use (its hosts are unreachable from the cloud environment, so
the spec answers them with stand-ins), the Maki diagnosis (which of no
engine, no Speech Dispatcher, or Chrome without the switch it is), whether eSpeak NG or a Piper
module is listed by a given browser version, and how Android and iOS browsers report their voices'
`localService`.

The coverage figures come from rendering every source through the pipeline in a test run, not from
the deployed site; blog posts are stored rendered, so a post published before this change shows its
controls once its next revision is rendered (`content:push` re-renders a post whose file changed;
the database was not touched here).

## Adopting it

The showcase [`/showcases/read-aloud`](/showcases/read-aloud) shows both layers side by side: the
sample read with an installed voice through the shared narration, the provisioned voice's offer, its
download, kept reuse and deletion, and a data-flow view of the device as a trust boundary in each
case (installed voice, first download, kept voice, declined, unavailable or error, deleted), the
current one derived from the page's state.

**Content that renders through the markdown pipeline needs nothing.** A new document under `docs/`,
a new workflow tutorial or a new blog post inherits narration; so does a new section in any of
them. Write ordinary sections under ordinary headings; use `<!-- narration: never -->` where a
section should not be read (a changelog, a list of commands), `always` where a short section is
worth it. A new page that shows pipeline HTML does it through `MarkdownProse` (with `lang` where
the content's language differs from the page's) and passes `narration: { lang }` to
`renderBlogPost`.

**A page that draws its content in the build** (`svelte/server`, placed with `{@html}`, as `/ced`
does) needs no inventory: pass each drawn part through `narrateHtml(html, { lang, template: false })`
(with `whole` for a part that should be read whole), place `narrationTemplateHtml(lang)` once,
import `read-aloud.css`, call `attachReadAloud(root)` in an effect and `stopReadAloud()` when the
view changes. Give each section's heading an id; mark a live, interactive part
`data-read-aloud-skip`.

**A hand-composed, hydrated page** (Svelte sections with no drawn markup) adopts it with an
inventory, as `/code-garden` and the landing page do, deciding which of its sections are
substantial prose. Draw the control on the server where the page is otherwise free of it (the
landing page renders `ReadAloud` in `+page.server.ts` and places it as HTML, so neither the
component nor its words ship in its script):

1. Inventory the reading targets (`code-garden/reading-targets.ts` is the example): an id per
   substantial prose section, none for short or code-led ones.
2. Give each target section its id, and wrap its heading in `ReadAloud` with `target` and labels
   from `readAloudLabels(heading, locale)` resolved where the page is written.
3. Mark inline parts that should not be read with `data-read-aloud-skip`; set `lang` where a block
   is in another language than the page.
4. Call `attachReadAloud(root)` in an effect and return its cleanup; call `stopReadAloud()` when
   the view changes without a route change.
5. Place the reading controls' template once, drawn on the server: `readingControlsHtml(locale)`
   from `#lib/server/narration/` inside markup the page already places with `{@html}` (the landing
   page appends it to its control, Code Garden to its first perspective). Without it a reading plays
   without Pause and Speed. Pages narrated by the pipeline or `narrationTemplateHtml` have it.

**A provisioned voice** is adopted as a whole or not at all (Native first, above). Keep its parts
in one place: one instance per browser (`provisioned-voice.ts`) that every page shares; a manifest of
pinned sources, sizes and digests (`voice-manifest.ts`); provisioning that refuses anything off the
pins and keeps nothing until verified (`provisioning.ts`, `runtime-store.ts`); the source check of
the copyleft runtime (`source-availability.ts`); a build-time release stage
(`provisioning-release.ts`); and its runtime declared an opt-in capability with its own ceiling and
edge-rule path (`opt-in-capabilities.ts`). Record the voice's rights, the privacy and storage reading
and the resource contract in its own document before the release, as
[read-aloud-provisioned-voice.md](read-aloud-provisioned-voice.md) does.

## Related doctrine

- [Cost-Efficient Design](../../foundation/cost-efficient-design.md), through its lenses data
  computation (eligibility is computed once, in the build, where the text is rendered, never by
  every browser) and data movement (no text leaves the device; the bytes a control adds to a page
  are counted against the HTML ceiling).
- [Self-expressive project](../../foundation/self-expressive-project.md): one owner per policy
  (`eligibility.ts` is the only place that decides), one vocabulary of what is prose shared by the
  build and the browser (`prose.ts`), and a name for the concept (`docs/naming.md`).
