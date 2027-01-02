---
title: "Voice input"
description: "Turns speech into text that people check before sending, on the device where the browser can."
category: "UI Components & Design System"
---

# Voice input

> Generated from `pattern-library/registry.json` — change it there and run `bun run patterns:build`.

**Kind:** pattern — build it in the target project

**Category:** UI Components & Design System · **Tier:** deep · **Maturity (derived):** demonstrated (health: 1 incomplete · 1 not-run) · 0/9 invariants verified, 8 partial, 1 FAILING · **Risk:** medium: a voice is personal data. The two browser paths cost nothing and send the site no audio. The free-tier path adds a provider in the USA and a shared daily cap that one busy day can use up. No real voice, phone or provider has been tried here yet.

A microphone button turns speech into editable text in a field. The browser recognizes speech on the device where it can. Its own online service, and an optional path through the site to a free-tier speech model with hard daily caps, start only after the person agreed to a notice that names the recipient. No path stands in for another, and the text is never sent by itself.

**When to use:** Use when people write sentences into a field, such as a chat, a note or a comment, and speaking would help them. The first two paths need no server, key or package. Add the free-tier path only for signed-in people whose browsers have no recognition.

**Capabilities:** voice input · dictation · on-device speech recognition · speech path choice · agreement before audio leaves the device · capped free-tier transcription · one audio activity at a time

[Explore its composition, dependencies, evidence and adoption plan](/ontology/voice-input)

**Needs:** conditional external-api (when the free-tier path is adopted: a speech model on a plan that refuses past its allowance), key-value-store (when the free-tier path is adopted: its use is counted across all instances before each call)

## Avoid when

- Every browser must be able to dictate: recognition is missing on some, and the free-tier path is capped
- People expect a hands-free conversation, voice commands or the transcription of recorded files
- The text must be exact without anyone reading it again

## Alternatives

- **Leave it to the microphone key of the device's keyboard** — prefer when most people write on phones, whose keyboards already dictate
- **A paid speech-to-text service behind an endpoint** — prefer when every browser must work the same and sending the voice away is accepted and paid for
- **A speech model that runs inside the page** — prefer when nothing may leave the device on any browser and a download of many megabytes is acceptable

## Docs

- [docs/blueprint/design/voice-input.md](/docs/blueprint/design/voice-input) — The three paths, the shared audio rules, browser limits with dates, cost, adoption in two steps, and what was not tested ([GitHub](https://github.com/ApeDevil/v10r/blob/main/docs/blueprint/design/voice-input.md) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/docs/blueprint/design/voice-input.md))
- [docs/blueprint/testing/audio-self-test.md](/docs/blueprint/testing/audio-self-test) — The check with real sound: when to run it, how to read its result, what only a person can judge, adoption ([GitHub](https://github.com/ApeDevil/v10r/blob/main/docs/blueprint/testing/audio-self-test.md) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/docs/blueprint/testing/audio-self-test.md))

## Code

- `src/lib/voice-input/voice-input.ts` — createVoiceInput: the states from press to text ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/voice-input/voice-input.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/voice-input/voice-input.ts))
- `src/lib/voice-input/path-choice.ts` — What the paths offer, and which may start without asking ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/voice-input/path-choice.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/voice-input/path-choice.ts))
- `src/lib/voice-input/transcription-path.ts` — The contract a path fulfils ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/voice-input/transcription-path.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/voice-input/transcription-path.ts))
- `src/lib/voice-input/browser-recognition.ts` — The two paths of the browser ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/voice-input/browser-recognition.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/voice-input/browser-recognition.ts))
- `src/lib/voice-input/dictation-text.ts` — Joins heard words to typed ones at the cursor ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/voice-input/dictation-text.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/voice-input/dictation-text.ts))
- `src/lib/voice-input/dictation-language.ts` ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/voice-input/dictation-language.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/voice-input/dictation-language.ts))
- `src/lib/voice-input/voice-input-preference.ts` — The agreement and the language, kept in this browser ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/voice-input/voice-input-preference.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/voice-input/voice-input-preference.ts))
- `src/lib/audio-activity.ts` — claimAudio: one audio activity per page ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/audio-activity.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/audio-activity.ts))
- `src/lib/components/composites/chatbot/VoiceInput.svelte` — The notices, offers and states; loaded on the first press ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/components/composites/chatbot/VoiceInput.svelte) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/components/composites/chatbot/VoiceInput.svelte))
- `src/lib/voice-input/site-service.ts` — Optional: records at most a minute and sends it to the site ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/voice-input/site-service.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/voice-input/site-service.ts))
- `src/lib/voice-input/recording-limits.ts` — Optional: uncompressed, so size proves length ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/voice-input/recording-limits.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/voice-input/recording-limits.ts))
- `src/lib/server/transcription/README.md` — Optional: the provider's terms with dates, why it cannot bill, setup ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/transcription/README.md) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/transcription/README.md))
- `src/lib/server/transcription/transcription-service.ts` — Optional: count first, call once, never retry ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/transcription/transcription-service.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/transcription/transcription-service.ts))
- `src/lib/server/transcription/bounds.ts` — Optional: every bound in one place ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/transcription/bounds.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/transcription/bounds.ts))
- `src/routes/api/transcription/+server.ts` — Optional: signed in only ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/routes/api/transcription/+server.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/routes/api/transcription/+server.ts))
- `src/routes/[[locale=locale]]/(public)/showcases/voice-input/+page.svelte` — The showcase ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/routes/[[locale=locale]]/(public)/showcases/voice-input/+page.svelte) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/routes/[[locale=locale]]/(public)/showcases/voice-input/+page.svelte))

## Evidence

_What each check covers and its current result (generated ledger)._

- unit-test `src/lib/voice-input/voice-input.test.ts` — partially verifies (passed, current) · covers no-silent-path-change (partly), agreement-stays-here (partly), one-audio-activity (partly), microphone-released (partly), typing-without-it (partly) ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/voice-input/voice-input.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/voice-input/voice-input.test.ts))
- unit-test `src/lib/voice-input/voice-input-preference.test.ts` — partially verifies (passed, current) · covers agreement-stays-here (partly) ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/voice-input/voice-input-preference.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/voice-input/voice-input-preference.test.ts))
- unit-test `src/lib/voice-input/dictation-text.test.ts` — partially verifies (passed, current) · covers person-starts-and-sends (partly) ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/voice-input/dictation-text.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/voice-input/dictation-text.test.ts))
- unit-test `src/lib/voice-input/server-free-core.test.ts` — partially verifies (passed, current) · covers server-free-core (partly) ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/voice-input/server-free-core.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/voice-input/server-free-core.test.ts))
- unit-test `src/lib/voice-input/site-service.test.ts` — partially verifies (passed, current) · covers no-silent-path-change (partly), site-path-bounded (partly), microphone-released (partly), typing-without-it (partly) ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/voice-input/site-service.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/voice-input/site-service.test.ts))
- unit-test `src/lib/server/transcription/transcription-bounds.gate.test.ts` — passed, scope not established (counts for nothing) · covers site-path-bounded (partly) ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/transcription/transcription-bounds.gate.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/transcription/transcription-bounds.gate.test.ts))
- unit-test `src/lib/server/transcription/transcription-service.test.ts` — partially verifies (passed, current) · covers site-path-bounded (partly), audio-not-kept (partly) ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/transcription/transcription-service.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/transcription/transcription-service.test.ts))
- unit-test `src/routes/api/transcription/server.test.ts` — FAILED: run incomplete · covers site-path-bounded (partly) ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/routes/api/transcription/server.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/routes/api/transcription/server.test.ts))
- browser-test `tests/browser/voice-input.spec.ts` — partially verifies (passed, current) · covers person-starts-and-sends (partly), no-silent-path-change (partly), agreement-stays-here (partly), microphone-released (partly), typing-without-it (partly) · claims: In Chromium with pretend recognition, no voice code loads before the first press of the chat's microphone, and a signed-out visitor meets the same gate as for typing. A real voice is not verified. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/tests/browser/voice-input.spec.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/tests/browser/voice-input.spec.ts))
- browser-test `tests/browser/site-transcription.spec.ts` — partially verifies (passed, current) · covers person-starts-and-sends (partly), typing-without-it (partly) · claims: Chromium really records its own test tone, decodes and resamples it; the account and the endpoint's answer are pretend. No real provider was asked. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/tests/browser/site-transcription.spec.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/tests/browser/site-transcription.spec.ts))
- workflow-run `scripts/audio/speak-to-chat.ts` — not executed · covers person-starts-and-sends (partly), typing-without-it (partly), site-path-bounded (partly) · claims: On a production build, speech that enters Chromium's microphone passes the recorder and the real endpoint and arrives in the chat as completely as the clean clip, and a recording at a wrong rate fails the same check. Cloudflare is replaced by a smaller Whisper model on the same machine; a person's voice, noise, the browser's own recognition, phones and other browsers are not verified. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/scripts/audio/speak-to-chat.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/scripts/audio/speak-to-chat.ts))
- browser-test `tests/browser/chat-read-aloud.spec.ts` (1 selected test group) — partially verifies (passed, current) · covers one-audio-activity (partly) ([GitHub](https://github.com/ApeDevil/v10r/blob/main/tests/browser/chat-read-aloud.spec.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/tests/browser/chat-read-aloud.spec.ts))
- browser-test `tests/browser/voice-input-showcase.spec.ts` — partially verifies (passed, current) · covers no-silent-path-change (partly), person-starts-and-sends (partly) · claims: In Chromium with pretend recognition, the showcase names where the voice goes on each path, reports what the browser answers per language without starting anything, and dictates into its field. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/tests/browser/voice-input-showcase.spec.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/tests/browser/voice-input-showcase.spec.ts))

## Proof

- [`/showcases/voice-input`](/showcases/voice-input) — See which paths this browser offers, where the voice goes, and dictate

## Invariants

- `person-starts-and-sends` [partially verified] The microphone opens only on a person's press. Heard words join the typed ones in the field, stay editable and are never sent by themselves.
- `no-silent-path-change` [partially verified] Audio leaves the device only on a path whose notice, naming the recipient, the person agreed to. A path that fails or is missing never starts another.
- `agreement-stays-here` [partially verified] The agreement and the spoken language are kept in this browser only, and after a withdrawal the next press asks again.
- `one-audio-activity` [partially verified] One audio activity runs at a time: starting the microphone stops a reading, and starting a reading stops the microphone.
- `microphone-released` [partially verified] Typing, cancelling or minimizing closes the microphone. Results that arrive later change nothing, and a stop ends even when the browser never confirms it.
- `typing-without-it` [partially verified] Missing recognition, a refused permission or a used-up limit is said in plain words, and typing goes on as before.
- `server-free-core` [partially verified] The two paths of the browser need no server, key, package or framework, and work without the files of the free-tier path.
- `site-path-bounded` [FAILING] On the free-tier path, length, size, rate, use per person and use of the whole site are bounded and counted before the provider is called. A full day stays under half of the free allowance, what cannot be counted is refused, and nothing is retried.
- `audio-not-kept` [partially verified] The site holds a recording for the one call only. Audio, transcript and credentials are neither stored nor logged.

## Emulation notes

- Take the two browser paths first and ship them alone; the free-tier path is a second decision with a server, a counter and a provider.
- Put a path behind one small contract, so that another one does not change the field.
- Ask available() per language and offer install() as its own button. It says downloadable until your site has installed once.
- Send Permissions-Policy: microphone=(self) wherever headers are set, static files included; without it every path fails as refused.
- Send uncompressed samples, so that the size of an upload proves its length before anything is paid.
- Count before the call and refuse when counting fails. A plan that ends in an error protects better than any count of your own.
- Load the voice code on the first press and draw the button's icon inline, so no page pays for it at startup.
- Try each promised browser with a real voice. Pretend recognition proves the flow, not the hearing.

## Relationships

**References (context only, never a step)**

- [Read aloud](/docs/pattern-library/read-aloud) — The sibling that speaks instead of listening. Both follow the same audio rules, and each stops the other.
- [Rate limiting](/docs/pattern-library/rate-limiting) — The caps per person and for the site on the free-tier path; here they refuse when they cannot count.
- [Resource-consumption contract](/docs/pattern-library/resource-consumption-contract) — The free-tier path's bounds are declared beside the code and held by a gate.
- [Consented remote run](/docs/pattern-library/consented-remote-run) — The same choice between device and service for work on documents, where every run asks again.

**Applies (principles to review the work against)**

- [Design philosophy & three-tier theming](/docs/pattern-library/design-philosophy) — Visual design decisions and new tokens in these records follow its content-first, accessibility-driven principles and the three-tier token layering.

**Assumes (platform conventions in scope)**

- [Multi-client core](/docs/pattern-library/multi-client-core) — Server-side records put their logic in a framework-free domain module behind thin adapters (UI, AI tools, REST, jobs).
- [Component-first UI system](/docs/pattern-library/component-system) — UI records are built from the layered component system (component-first).

**Referenced by**

- [Read aloud](/docs/pattern-library/read-aloud)
- [Local world](/docs/pattern-library/local-world)


---

_Machine-readable record: `voice-input` in `pattern-library/registry.json`._
