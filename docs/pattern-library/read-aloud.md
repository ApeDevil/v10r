---
title: "Read aloud"
description: "Adaptive Content Narration: on-demand narration of substantial prose with the browser's own speech synthesis and on-device voices only. One deterministic…"
category: "UI Components & Design System"
---

# Read aloud

> Generated from `pattern-library/registry.json` — do not edit by hand; change the registry and run `bun run patterns:build`.

**Kind:** pattern — build it in the target project

**Category:** UI Components & Design System · **Tier:** deep · **Maturity (derived):** demonstrated · 0/12 invariants verified, 12 partial · **Risk:** low — frontend only, public and read-only; no data leaves the device, and the page reads unchanged without it

Adaptive Content Narration: on-demand narration of substantial prose with the browser's own speech synthesis and on-device voices only. One deterministic, language-weighed policy decides in the build, from the rendered content itself and whatever produced it (a markdown pipeline or markup a page draws in the build), which sections are offered a quiet control beside their heading, and a document or region one control that reads it whole; new content inherits it without a hand-placed button. A control reads its own targets' rendered prose in reading order, each block in its declared language, one reading at a time; without script, speech synthesis or a local voice the page reads exactly as before, and the control offers Voice Assistance: what the browser reports, per-platform setup steps, a recheck, and a per-language choice of on-device voice kept only in that browser.

**When to use:** Use when content has substantial prose a reader may want to hear, rendered by a shared content pipeline (docs, tutorials, posts), drawn in the build by a page's own components, or composed by hand on a few pages, and the text must not leave the device: no speech service, key, upload or recorded audio.

**Capabilities:** read aloud · on-device speech synthesis · section narration · local voice selection · per-block language · speech unavailable state · adaptive content narration · narration eligibility policy · author narration overrides · whole-document listening · content-origin independent narration · pause and resume · reading speed · voice assistance · voice setup guidance · voice choice per language

[Explore its composition, dependencies, evidence and adoption plan](/ontology/read-aloud)

## Avoid when

- Every device must be able to listen: on-device voices are missing on some browsers and languages, and this pattern refuses a cloud fallback
- The narration must sound the same everywhere or carry its own performance: a recorded narration fits
- The text is short labels, cards, tables, code or a drawing: there is no prose to read, and the policy offers no control
- Listening should start by itself: this pattern never autoplays

## Alternatives

- **A cloud text-to-speech service behind an app endpoint** — prefer when every reader must hear the text and sending it to a speech provider is acceptable and paid for
- **Prerecorded narration files** — prefer when the text changes rarely and the voice itself is part of the content
- **Leave it to the reader's screen reader or the browser's built-in read-aloud** — prefer when the page has no prose worth a control of its own

## Docs

- [docs/blueprint/design/read-aloud.md](/docs/blueprint/design/read-aloud) — The pattern: Adaptive Content Narration (semantic ownership, sections, eligibility and its calibration, overrides, placement), the control, text scoping, on-device voices, language, interaction, layout, cost, invariants, the limits of the evidence, adoption ([GitHub](https://github.com/ApeDevil/v10r/blob/main/docs/blueprint/design/read-aloud.md) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/docs/blueprint/design/read-aloud.md))

## Code

- `src/lib/read-aloud/` — Framework-free: the eligibility policy and prose vocabulary, attach and lazy narration, rendered-prose extraction with heading sections, on-device voice choice, control state, labels ([GitHub](https://github.com/ApeDevil/v10r/tree/main/src/lib/read-aloud) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/tree/main/src/lib/read-aloud))
- `src/lib/server/narration/` — The one server-side narration: sections and whole readings over a hast tree, decided by the policy, for the markdown pipeline and for markup a page drew in the build (narrateHtml, with a reader of Svelte's own build output that writes every parsed node back unchanged) ([GitHub](https://github.com/ApeDevil/v10r/tree/main/src/lib/server/narration) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/tree/main/src/lib/server/narration))
- `src/lib/server/blog/rehype-narration.ts` — The markdown pipeline's narration step: reads authors' overrides and hands the rendered tree to the shared narration, with a whole-document reading for docs and tutorials ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/blog/rehype-narration.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/blog/rehype-narration.ts))
- `src/lib/components/composites/read-aloud/ReadAloud.svelte` — The control: a ghost Button in the corner of its heading, hidden until script runs, its names as data; drawn by pages and by the pipeline alike ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/components/composites/read-aloud/ReadAloud.svelte) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/components/composites/read-aloud/ReadAloud.svelte))
- `src/lib/components/composites/markdown/MarkdownProse.svelte` — Wires the controls in pipeline HTML, only when it carries one, so every page that shows it inherits narration ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/components/composites/markdown/MarkdownProse.svelte) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/components/composites/markdown/MarkdownProse.svelte))
- `src/routes/[[locale=locale]]/(public)/code-garden/reading-targets.ts` — A hand-composed page's inventory: the introduction and seven prose sections of /code-garden, none for the code-led Expression perspective (the landing page's one reading is `_sections/home-reading.ts`) ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/routes/[[locale=locale]]/(public)/code-garden/reading-targets.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/routes/[[locale=locale]]/(public)/code-garden/reading-targets.ts))
- `src/routes/[[locale=locale]]/(public)/ced/+page.server.ts` — Composed content narrated automatically: each perspective drawn with svelte/server is passed through narrateHtml, which places its section controls and one whole reading per perspective; the page places one template ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/routes/[[locale=locale]]/(public)/ced/+page.server.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/routes/[[locale=locale]]/(public)/ced/+page.server.ts))
- `src/lib/components/composites/read-aloud/VoiceAssistance.svelte` — Voice Assistance: the dialog drawn in the build, one per locale, with every word, the per-platform steps and its own stylesheet; served from /api/voice-assistance/[locale] and wired by src/lib/read-aloud/voice-assistance.ts on first need ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/components/composites/read-aloud/VoiceAssistance.svelte) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/components/composites/read-aloud/VoiceAssistance.svelte))
- `src/lib/components/composites/read-aloud/PageReading.svelte` — The page's reading bar: from the beginning, choose where to start, the selection, a section menu, Change voice and I hear nothing; drawn in the build with Voice Assistance and placed by src/lib/read-aloud/page-reading.ts from the shell's Read aloud entry ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/components/composites/read-aloud/PageReading.svelte) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/components/composites/read-aloud/PageReading.svelte))

## Evidence

_What each check covers and its current result (generated ledger; proven = every declared invariant is verified by applicable, current evidence; not mathematical proof and not a claim of universal correctness)._

- unit-test `src/lib/read-aloud/local-voice.test.ts` — partially verifies (passed, current) · covers on-device-voice-only (partly), voice-choice (partly) ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/read-aloud/local-voice.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/read-aloud/local-voice.test.ts))
- unit-test `src/routes/[[locale=locale]]/(public)/code-garden/reading-targets.test.ts` — partially verifies (passed, current) · covers reading-without-it (partly) ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/routes/[[locale=locale]]/(public)/code-garden/reading-targets.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/routes/[[locale=locale]]/(public)/code-garden/reading-targets.test.ts))
- unit-test `src/lib/read-aloud/eligibility.test.ts` — partially verifies (passed, current) · covers section-eligibility (partly) ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/read-aloud/eligibility.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/read-aloud/eligibility.test.ts))
- unit-test `src/lib/server/blog/rehype-narration.test.ts` — partially verifies (passed, current) · covers section-eligibility (partly), reading-without-it (partly) ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/blog/rehype-narration.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/blog/rehype-narration.test.ts))
- unit-test `src/lib/server/narration/narrate-html.test.ts` — partially verifies (passed, current) · covers section-eligibility (partly), whole-reading (partly), reading-without-it (partly) ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/narration/narrate-html.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/narration/narrate-html.test.ts))
- browser-test `tests/browser/read-aloud.spec.ts` — partially verifies (passed, current) · covers section-eligibility (partly), whole-reading (partly), reader-starts-reading (partly), on-device-voice-only (partly), rendered-prose-only (partly), nothing-leaves-the-device (partly), reading-without-it (partly), state-never-stuck (partly), reading-controls-in-place (partly), voice-assistance (partly), voice-choice (partly) · claims: In Chromium, with speech synthesis mocked, /code-garden's eight controls, the landing page's reading, /ced's perspective and section controls, and the automatically placed section and whole-document controls of docs and workflow pages read only their own prose with on-device voices per language, sit beside their headings or before their text without overflow at phone and desktop widths, and are 44 px on touch screens; actual audio is not verified. Voice Assistance opens only on a reader's need, reports the mocked browser's conditions and keeps a per-language voice choice in that browser; real voices, engines and platform setup steps are not verified. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/tests/browser/read-aloud.spec.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/tests/browser/read-aloud.spec.ts))
- browser-test `tests/browser/page-reading.spec.ts` — partially verifies (passed, current) · covers page-reading (partly), nothing-leaves-the-device (partly), voice-choice (partly), voice-assistance (partly) · claims: In Chromium, with speech synthesis mocked, the shell's Read aloud entry reads a page's main text from the beginning, a section, a picked paragraph or the selection, leaves ordinary clicks alone and stops on navigation; Change voice plays and stops one sample per voice and keeps a choice; I hear nothing opens the checks; the optional download contacts nothing before agreement and refuses a model that is not the pinned one. Actual audio, a real download, reuse and deletion of the downloaded voice are not verified. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/tests/browser/page-reading.spec.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/tests/browser/page-reading.spec.ts))
- unit-test `src/lib/read-aloud/voice-condition.test.ts` — partially verifies (passed, current) · covers voice-assistance (partly) ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/read-aloud/voice-condition.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/read-aloud/voice-condition.test.ts))
- unit-test `src/lib/read-aloud/voice-choice.test.ts` — partially verifies (passed, current) · covers voice-choice (partly) ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/read-aloud/voice-choice.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/read-aloud/voice-choice.test.ts))
- unit-test `src/lib/server/narration/voice-assistance.test.ts` — partially verifies (passed, current) · covers voice-assistance (partly) ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/narration/voice-assistance.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/narration/voice-assistance.test.ts))

## Invariants

- `section-eligibility` [partially verified] Wherever content is narrated by the shared narration, whether it rendered from markdown or was drawn in the build by a page's components, each section whose counted prose reaches the policy's threshold in its language, or that its author marks always, gets exactly one control beside its heading; shorter sections, the lead, subsections and sections marked never get none, and no two section controls overlap.
- `whole-reading` [partially verified] A document or region whose counted prose reaches the threshold, its lead and short sections included, offers exactly one whole-reading control before its text, named apart from its section controls; it reads from the first block of its targets to the last in document order, leaves out sections marked never, speaks no block twice in a row, and is one reading among the others: starting it stops any other.
- `reader-starts-reading` [partially verified] Narration starts only on a reader's activation of a control and never by itself; the same control, another control, a change of view or route, and page hide stop it, and only one reading is active at a time.
- `on-device-voice-only` [partially verified] Only voices that run on the device are used: those the browser reports as on-device (localService), and the downloaded voice where the reader chose it, computed in the browser; a reader's chosen voice and a sample included. Without one for every language of the target nothing is spoken, no network voice is used instead, and the control offers Voice setup.
- `rendered-prose-only` [partially verified] What is spoken is the rendered prose of the control's own targets in reading order, each block in its declared language; navigation, controls, tables, drawings, code listings, hidden and skipped parts are not.
- `nothing-leaves-the-device` [partially verified] Reading sends no request except the page's own narration script, and Voice Assistance and the page's reading bar only their own same-origin guidance file once it is needed: no speech endpoint, key, upload, server-side storage or network voice. The one exception is the optional downloaded voice: only after the reader agrees to its offer, which names the provider, rights, size, data exposure and limits, does the browser fetch the pinned runtime and model from their declared sources itself, and it keeps them only once they match their pinned digests. What is kept stays in that browser: the reader's voice choices and, once agreed, the downloaded voice until the reader deletes it.
- `reading-without-it` [partially verified] Without script or speech synthesis the page reads and navigates exactly as before: the controls stay hidden without script and offer Voice setup, never a reading, without speech synthesis.
- `state-never-stuck` [partially verified] Completion, failure, cancellation and a late voice list always leave every control in a true state with the accessible name of that state.
- `reading-controls-in-place` [partially verified] While a reading plays, and only then, one group of reading controls sits beside its control: pause stops the voice and resume speaks on from the last word the voice reported (from its block's start when it reports none), and a new speed applies from that word at once or on resume, so nothing is skipped and nothing repeats beyond that word or block; normal speed is the default, kept for the page and never stored; every way a reading ends removes the group, and a focus inside it returns to the control.
- `voice-assistance` [partially verified] An activation that cannot read (no speech synthesis, no on-device voice for a language of the target, or a failed utterance), a Voice setup control, Change voice and I hear nothing open one shared dialog, never on load; it reports only what the browser exposes (API support, discovery, on-device and network voice counts, the target's languages and those without an on-device voice, the last error) without claiming what the system has installed, offers static setup steps per platform and checks for a reader who hears nothing even while the browser reports speech, rechecks with the bounded discovery, and once every language has an on-device voice returns the control to reading without starting it.
- `voice-choice` [partially verified] A reader may choose a voice per language among the installed on-device voices and the downloaded voice once kept, play and stop the same short fixed sample in that language with each, and reset to automatic; the choice is kept in that browser only and honoured only while that voice is still listed, on-device and of its language (the downloaded voice: while kept), otherwise the automatic choice applies; a sample ends any other speech first, and a reading paused for the settings resumes only on the reader's word, with the chosen voice.
- `page-reading` [partially verified] Any page with readable content can be read from the shell's Read aloud entry: a bar reads the page's main region from the beginning, from a section, from a paragraph the reader picks or from the text they selected, with the shared narration, controls and voice choices; picking is a mode the reader turns on and ends, so until then clicks, links, selection and forms behave as always; navigation, inputs, hidden parts and the page's furniture are never read, and a route change stops the reading.

## Emulation notes

- Decide eligibility once, where the text is rendered (a content pipeline or a component drawn in the build), with one deterministic policy over the prose a reader would hear, whatever produced the markup; hand-compose an inventory only where a page is hydrated and has no build-drawn markup. A control per paragraph or label is noise.
- Let a heading's id stand for its section (heading to the next heading of the same or a higher rank), so the pipeline adds no wrapper and subsections are read with their section, never as overlapping controls.
- Offer one whole reading per document (title block and text) beside the section controls, named differently ("Listen to document"), so a reader can listen through short sections without starting each one; it is one more reading, never a second engine or a queue of documents.
- Read the text the page already renders, scoped by element ids; never keep a second narration script beside the page.
- Filter getVoices() by localService and refuse to speak without a match; a silent cloud fallback sends the page's text away.
- Speak block by block with each block's declared lang and a voice of that language; mark mixed-language excerpts with lang in the markup.
- Ship the controls hidden and reveal them from script; load the narration code on the first activation, not at startup.
- Guard every utterance callback with a reading token so Stop, switching and a route change can never leave a control on Stop.
- Make a missing voice recoverable, not a dead end: on the reader's failed activation open one dialog that says what the browser reports (never what the system has installed), gives static per-platform setup steps and rechecks; draw its words in the build and fetch them on first need, so no page pays for it at startup.

## Relationships

**References (context only, never a step)**

- [Static delivery](/docs/pattern-library/static-delivery) — Narrated pages stay prerendered files: the controls are in the response, decided in the build and hidden until script runs, and reading sends no request but the page's own narration script.
- [Data Computation Efficiency](/docs/pattern-library/data-computation-efficiency) — Eligibility is computed once, at the cheapest stage that knows the text: while the pipeline renders the document in the build, never by scanning the page in every browser.
- [Data Movement Efficiency](/docs/pattern-library/data-movement-efficiency) — Nothing crosses a boundary to narrate: no speech endpoint or network voice, and the bytes the controls add to each page are measured against the HTML ceilings.

**Applies (principles to review the work against)**

- [Design philosophy & three-tier theming](/docs/pattern-library/design-philosophy) — Visual design decisions and new tokens in these records follow its content-first, accessibility-driven principles and the three-tier token layering.

**Assumes (platform conventions in scope)**

- [Multi-client core](/docs/pattern-library/multi-client-core) — Server-side records put their logic in a framework-free domain module behind thin adapters (UI, AI tools, REST, jobs); they assume this layering instead of rebuilding it.
- [Component-first UI system](/docs/pattern-library/component-system) — UI records are built from the layered component system (component-first); they assume it rather than build it.


---

_Machine-readable record: `read-aloud` in `pattern-library/registry.json`._
