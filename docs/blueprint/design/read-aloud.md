# Read aloud

On-demand narration of substantial prose with the browser's own speech synthesis: a quiet control
in the corner of a text reads that text, and only it, with a voice the device has on board. The
pattern record is `read-aloud` (`pattern-library/registry.json`); the pilot is `/code-garden`.

## Intent

A reader who would rather listen than read, or wants to do both, starts a reading where the text
is. The page sends nothing anywhere to make that happen: no speech endpoint, no key, no upload, no
recorded audio, no SDK, no model download. Where the device cannot speak the text, the page says
so and reads exactly as before.

## When to use it, and when not

Use it for substantial prose a reader might want to hear: an introduction, a section that argues
or explains. Do not attach it to every paragraph, label, link, table or code block, and do not
roll it out site-wide: a page opts in with an explicit inventory of its reading targets.

Not for: content that must sound the same everywhere (a recorded narration fits), a reading that
must start by itself (this never autoplays), text the device has no voice for (it stays silent and
says so), or an app that must read on every device (a cloud voice would, at the price of sending
the text away, which this pattern refuses).

## How it works

| Part | Where | What it does |
|---|---|---|
| Control | `src/lib/components/composites/read-aloud/ReadAloud.svelte` | A ghost `Button` with an icon and the words "Read aloud" where there is room. With children (the heading) it draws heading and control on one row, the control in the corner. Starts `hidden`; carries its three localized accessible names as data |
| Labels | `src/lib/read-aloud/labels.ts` | The words for one control, resolved in `+page.server.ts` for the page's locale; each name names the section ("Read aloud: Cultivation") |
| Attach | `src/lib/read-aloud/attach.ts` | Reveals the controls once script runs, listens for activation on one root, loads the narration on the first activation, stops on `pagehide` and when detached |
| Narration | `src/lib/read-aloud/narration.ts` | One reading at a time: collects the target's prose, finds an on-device voice per language, speaks block by block, and keeps the control's state true through Stop, switching, completion and failure |
| Text | `src/lib/read-aloud/readable-text.ts` | The rendered prose blocks of a target in reading order, each with the language the page declares for it (`closest('[lang]')`) |
| Voice | `src/lib/read-aloud/local-voice.ts` | The best voice with `localService: true` for a language; null when there is none |
| State | `src/lib/read-aloud/control-state.ts` | `idle`, `reading`, `unavailable` on `data-read-aloud-state`, with the matching accessible name |

A control names its targets by element id (`data-read-aloud="garden-intro garden-credo"`), so the
reading is scoped to exactly those elements and read in that order. What is read: headings,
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

Nothing at startup on any other page. On the page that uses it: the attach code in the page chunk,
and the narration chunk fetched from the same origin on the first activation. The control styles
load with the page; controls drawn in the build share them because the page also places one
directly. Measured on the pilot (production build, gzip, against main 3d33a30): `baseline_js_kb`
99.270 → 99.286 (+16 B, no new icon or utility in the root stylesheet), `total_client_js_kb`
2,685.4 → 2,687.8 (+2.35 KB: the narration chunk 1.27 KB, the shared control state 0.24 KB, the
rest in the page chunk), `/code-garden` HTML 20.5 → 23.4 KB (the eight hidden controls and their
localized names); every ceiling unchanged.

## Invariants

| Key | Invariant | Checked by |
|---|---|---|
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
check (see the issue's acceptance) and stays unverified until someone records it.

## Adopting it on another page

1. Inventory the reading targets (`code-garden/reading-targets.ts` is the example): an id per
   substantial prose section, none for short or code-led ones.
2. Give each target section its id, and wrap its heading in `ReadAloud` with `target` and labels
   from `readAloudLabels(heading, locale)` resolved where the page is written.
3. Mark inline parts that should not be read with `data-read-aloud-skip`; set `lang` where a block
   is in another language than the page.
4. Call `attachReadAloud(root)` in an effect and return its cleanup; call `stopReadAloud()` when
   the view changes without a route change.
5. Place at least one `ReadAloud` directly in the page's Svelte markup, so its styles load.
