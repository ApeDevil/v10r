---
title: "Read aloud"
description: "On-demand narration of substantial prose with the browser's own speech synthesis and on-device voices only: a quiet control in the corner of an inventoried…"
category: "UI Components & Design System"
---

# Read aloud

> Generated from `pattern-library/registry.json` — do not edit by hand; change the registry and run `bun run patterns:build`.

**Kind:** pattern — build it in the target project

**Category:** UI Components & Design System · **Tier:** deep · **Maturity (derived):** demonstrated · 0/6 invariants verified, 6 partial · **Risk:** low — frontend only, public and read-only; no data leaves the device, and the page reads unchanged without it

On-demand narration of substantial prose with the browser's own speech synthesis and on-device voices only: a quiet control in the corner of an inventoried text reads that text's rendered prose in reading order, each block in its declared language, one reading at a time; without script, speech synthesis or a local voice the page reads exactly as before and the control says so.

**When to use:** Use when a page has a few substantial prose sections a reader may want to hear, and the text must not leave the device: no speech service, key, upload or recorded audio.

**Capabilities:** read aloud · on-device speech synthesis · section narration · local voice selection · per-block language · speech unavailable state

[Explore its composition, dependencies, evidence and adoption plan](/ontology/read-aloud)

## Avoid when

- Every device must be able to listen: on-device voices are missing on some browsers and languages, and this pattern refuses a cloud fallback
- The narration must sound the same everywhere or carry its own performance: a recorded narration fits
- The text is short labels, tables, code or a drawing: there is no prose to read
- Listening should start by itself: this pattern never autoplays

## Alternatives

- **A cloud text-to-speech service behind an app endpoint** — prefer when every reader must hear the text and sending it to a speech provider is acceptable and paid for
- **Prerecorded narration files** — prefer when the text changes rarely and the voice itself is part of the content
- **Leave it to the reader's screen reader or the browser's built-in read-aloud** — prefer when the page has no prose worth a control of its own

## Docs

- [docs/blueprint/design/read-aloud.md](/docs/blueprint/design/read-aloud) — The pattern: intent, when not to use it, the control, text scoping, on-device voices, language, interaction, layout, cost, invariants, the limits of the evidence, adoption ([GitHub](https://github.com/ApeDevil/v10r/blob/main/docs/blueprint/design/read-aloud.md) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/docs/blueprint/design/read-aloud.md))

## Code

- `src/lib/read-aloud/` — Framework-free: attach and lazy narration, rendered-prose extraction, on-device voice choice, control state, labels ([GitHub](https://github.com/ApeDevil/v10r/tree/main/src/lib/read-aloud) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/tree/main/src/lib/read-aloud))
- `src/lib/components/composites/read-aloud/ReadAloud.svelte` — The control: a ghost Button in the corner of its heading, hidden until script runs, its names as data ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/components/composites/read-aloud/ReadAloud.svelte) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/components/composites/read-aloud/ReadAloud.svelte))
- `src/routes/[[locale=locale]]/(public)/code-garden/reading-targets.ts` — The pilot's inventory: the introduction and seven prose sections of /code-garden, none for the code-led Expression perspective ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/routes/[[locale=locale]]/(public)/code-garden/reading-targets.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/routes/[[locale=locale]]/(public)/code-garden/reading-targets.ts))

## Evidence

_What each check covers and its current result (generated ledger; proven = every declared invariant is verified by applicable, current evidence; not mathematical proof and not a claim of universal correctness)._

- unit-test `src/lib/read-aloud/local-voice.test.ts` — partially verifies (passed, current) · covers on-device-voice-only (partly) ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/read-aloud/local-voice.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/read-aloud/local-voice.test.ts))
- unit-test `src/routes/[[locale=locale]]/(public)/code-garden/reading-targets.test.ts` — partially verifies (passed, current) · covers reading-without-it (partly) ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/routes/[[locale=locale]]/(public)/code-garden/reading-targets.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/routes/[[locale=locale]]/(public)/code-garden/reading-targets.test.ts))
- browser-test `tests/browser/read-aloud.spec.ts` — partially verifies (passed, current) · covers reader-starts-reading (partly), on-device-voice-only (partly), rendered-prose-only (partly), nothing-leaves-the-device (partly), reading-without-it (partly), state-never-stuck (partly) · claims: In Chromium, with speech synthesis mocked, /code-garden's eight controls read only their own prose with on-device voices per language, sit beside their headings at 320, 360 and 1440 px without overflow, and are 44 px on touch screens; actual audio is not verified. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/tests/browser/read-aloud.spec.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/tests/browser/read-aloud.spec.ts))

## Invariants

- `reader-starts-reading` [partially verified] Narration starts only on a reader's activation of a control and never by itself; the same control, another control, a change of view or route, and page hide stop it, and only one reading is active at a time.
- `on-device-voice-only` [partially verified] Only voices the browser reports as on-device (localService) are used; without one for every language of the target nothing is spoken, no network voice is used instead, and the control says it is unavailable.
- `rendered-prose-only` [partially verified] What is spoken is the rendered prose of the control's own targets in reading order, each block in its declared language; navigation, controls, tables, drawings, code listings, hidden and skipped parts are not.
- `nothing-leaves-the-device` [partially verified] Reading sends no request except the page's own narration script: no speech endpoint, key, upload, storage or network voice.
- `reading-without-it` [partially verified] Without script or speech synthesis the page reads and navigates exactly as before: the controls stay hidden without script and are marked unavailable without speech synthesis.
- `state-never-stuck` [partially verified] Completion, failure, cancellation and a late voice list always leave every control in a true state with the accessible name of that state.

## Emulation notes

- Inventory the reading targets per page; a control per paragraph or label is noise, and a site-wide rollout is a separate decision.
- Read the text the page already renders, scoped by element ids; never keep a second narration script beside the page.
- Filter getVoices() by localService and refuse to speak without a match; a silent cloud fallback sends the page's text away.
- Speak block by block with each block's declared lang and a voice of that language; mark mixed-language excerpts with lang in the markup.
- Ship the controls hidden and reveal them from script; load the narration code on the first activation, not at startup.
- Guard every utterance callback with a reading token so Stop, switching and a route change can never leave a control on Stop.

## Relationships

**References (context only, never a step)**

- [Static delivery](/docs/pattern-library/static-delivery) — The pilot page stays a prerendered file: the controls are in the response, hidden until script runs, and reading sends no request but the page's own narration script.

**Applies (principles to review the work against)**

- [Design philosophy & three-tier theming](/docs/pattern-library/design-philosophy) — Visual design decisions and new tokens in these records follow its content-first, accessibility-driven principles and the three-tier token layering.

**Assumes (platform conventions in scope)**

- [Component-first UI system](/docs/pattern-library/component-system) — UI records are built from the layered component system (component-first); they assume it rather than build it.


---

_Machine-readable record: `read-aloud` in `pattern-library/registry.json`._
