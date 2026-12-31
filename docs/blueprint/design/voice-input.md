---
description: "A microphone button turns speech into editable text, on the device where the browser can."
---

# Voice input

A person presses a microphone button, speaks, sees the words in the text field, edits them and sends
them. The pattern record is `voice-input`; its sibling is [Read aloud](./read-aloud.md). They are two
patterns with [shared rules](#shared-audio-rules), not one audio engine. See it in the
[Voice Input showcase](/showcases/voice-input) and under every chat message field.

## When to use it, and when not

Use it where people write sentences: a chat, a note, a comment, a long search.

Not for commands or a hands-free conversation (it only fills a text field), recorded files, long
recordings, or text that must be exact without a second look. If every browser must be able to
dictate, the first two paths are not enough, and the third has limits of its own.

## The three paths

| Path | Where the voice goes | Starts | Costs the site |
|---|---|---|---|
| `on-device` | nowhere: `SpeechRecognition` with `processLocally = true` | on the press, once the browser has the language | nothing |
| `browser-service` | to the browser's maker, for example Google or Apple | after the person agreed to a notice that says so | nothing |
| `site-service`, optional | through this site to Cloudflare Workers AI, at most one minute | after a notice that names Cloudflare; signed in only; absent until configured | one function run and at most 46.63 free neurons a recording |

`pathWithoutAsking` decides what a press may start: the path the person chose before, otherwise only
one that keeps the voice on the device. Anything else opens the offers. No path starts because
another failed.

## Shared audio rules

Read aloud and voice input both follow these. They are written here only.

1. **The person starts it.** Nothing about audio loads, asks for permission or plays before a press.
2. **The page says where the voice or text goes before it goes there.** The way never changes silently,
   and a refusal leaves reading and typing as they were.
3. **One audio activity at a time.** Whoever starts calls `claimAudio` (`src/lib/audio-activity.ts`),
   which stops the other.
4. **It always ends in a true state.** A stop, an error or an answer that never comes brings the control
   back, and a late answer changes nothing.
5. **Audio and transcripts are neither stored nor logged.** What the browser keeps is the person's choice.

They differ in one point: Read aloud has no online way at all, voice input may offer one.

## Invariants

| Key | Promise |
|---|---|
| `person-starts-and-sends` | The microphone opens only on a press; the text waits in the field, joined to what was typed, and is never sent by itself |
| `no-silent-path-change` | Audio leaves the device only on a path the person agreed to; a failed path starts no other |
| `agreement-stays-here` | The agreement and the language are kept in this browser only; after a withdrawal the next press asks again |
| `one-audio-activity` | Starting the microphone stops a reading, and the reverse |
| `microphone-released` | Typing, cancelling or minimizing closes the microphone, later results change nothing, and a stop always ends |
| `typing-without-it` | No recognition, a refused permission or a used-up limit is said in plain words, and typing goes on |
| `server-free-core` | The first two paths need no server, key, package or framework |
| `site-path-bounded` | Length, size, rate, use per person and use of the site are bounded and counted before the call; what cannot be counted is refused, and nothing is retried |
| `audio-not-kept` | The site path holds a recording for one call and neither stores nor logs audio, transcript or token |

## What browsers can do

From MDN's compatibility data 8.1.14 (17 December 2026), read on 29 December 2026. None of it was tried
on a real device for this page.

| Browser | On the device | Its online service |
|---|---|---|
| Chrome, Edge on a computer | from 139 | yes |
| Firefox on a computer | from 160 | none known |
| Safari on Mac, iPhone, iPad | no | from 14.1 and 14.5, prefixed |
| Chrome and Samsung Internet on Android | no | yes |
| Firefox on Android | no | no |

- Ask `available()` for each language. It answers `downloadable` until this site has called `install()`
  once, even if the device has the language.
- Chrome's explainer lists `en-US`, `de-DE` and `ru-RU`. German and Russian in Firefox are unconfirmed.
- Chrome for Android ignores `continuous` and repeats earlier words, so the online path ends at a pause.
- An app on the iPhone's Home Screen has the constructor but no recognition
  ([WebKit bug 225298](https://bugs.webkit.org/show_bug.cgi?id=225298)). The offer then points to the
  microphone key of the keyboard.

## Adopting it

### The server-free core

Everything here is plain TypeScript without a package. `server-free-core.test.ts` holds that.

1. Copy from `src/lib/voice-input/`: `voice-input.ts`, `path-choice.ts`, `transcription-path.ts`,
   `browser-recognition.ts`, `dictation-language.ts`, `dictation-text.ts`, `voice-input-preference.ts`; and
   `src/lib/audio-activity.ts`. Bring their tests and `fake-recognition.ts`.
2. Remove `site-service` from `TranscriptionPathId` and from the stored path ids. Set your languages and your
   storage key.
3. Allow the microphone for your own origin: `Permissions-Policy: microphone=(self)`, in every place
   that sends the header, static files included.
4. Build the button and the offers. [`VoiceInput.svelte`](../../../src/lib/components/composites/chatbot/VoiceInput.svelte)
   is one for Svelte; pass only `browserTranscriptionPaths(window)`. Load it on the first press.
5. Call `createVoiceInput` with your paths, storage and `claimAudio`. Let everything on the page that plays
   sound call `claimAudio` too.
6. Write the words for every state, failure and notice, and name the browser's maker as recipient.
7. Describe both paths and the stored choice in your privacy policy. Have the legal basis checked.
8. Try it with a real voice in each browser you promise.

Stop here if that serves your readers.

### The free-tier path

Add it only where people use browsers without recognition, and only behind a sign-in.

1. Add `site-service.ts` and `recording-limits.ts`, and append `siteServicePath` to the paths.
2. Adapt `src/lib/server/transcription/` and `POST /api/transcription`. It needs a shared counter (here
   Redis). [Its README](../../../src/lib/server/transcription/README.md) owns the provider's terms with
   dates, the bounds, the cost questions and the setup steps.
3. Keep the account on a plan that refuses past its allowance. On one that bills, only your own count
   stands between a recording and an invoice.
4. Keep the bounds and their gate: 60 seconds, 4 a minute and 20 a day for a person, 100 a day for the
   site, which is under half of the free allowance.
5. Name the provider in the notice and the privacy policy, and offer the path only when it is configured.

## What was tested, and what was not

| Level | What |
|---|---|
| Unit tests | Path choice, language, stopping, stored choice, joining text, every bound and refusal of the site path |
| Chromium with **pretend recognition** | The chat and the showcase: offers, agreement, withdrawal, typing during a dictation, a refused microphone |
| Chromium with its **test tone** | Recording, decoding and resampling are real; the account and the endpoint's answer are pretend |
| Chromium with a **synthetic voice** as microphone ([audio self-test](../testing/audio-self-test.md)) | Four spoken sentences each in English, German and Russian go through the chat's button, the recorder and the real endpoint of a production build, and arrive beside the typed text. Cloudflare is replaced by a smaller Whisper model on the same machine |

The words arrived as completely as from the clean clip. That shows nothing is lost on the way through the
`site-service` path. It does not show how well Cloudflare's model hears.

**Not tested:** a person's voice, noise or an accent, the browser's own recognition on the device or online and its
language download, Firefox, Safari, any phone, and a real answer of Cloudflare. The
[list for a person](../testing/audio-self-test.md#what-only-a-person-can-judge) covers these.
