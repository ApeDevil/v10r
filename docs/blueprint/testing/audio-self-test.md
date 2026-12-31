---
description: "How a cloud session tests speech with real sound, and what only a person can judge."
---

# Audio self-test

A cloud session can speak to the site and listen to it. A synthetic voice talks into the chat's
microphone button, a private speaker records what Read aloud plays, and a transcriber compares the
words. This page says when to run it, how to read the result and what is left for a person. Setup,
commands, cases, voices and limits belong to the
[audio tools guide](../../../scripts/audio/README.md).

## When to run which check

| Changed | Run |
|---|---|
| Voice input: `src/lib/voice-input/`, `src/lib/server/transcription/`, `/api/transcription`, the microphone button | `bun run audio chat` |
| Read aloud: `src/lib/read-aloud/`, `src/lib/server/narration/`, its controls | a new build, then `bun run audio:read-aloud` |
| `src/lib/audio-activity.ts`, the chat composer or answers | both |
| `scripts/audio/` or its models | `bun run test:audio`, `bun run audio selftest`, then both |
| Wording, colours, layout | neither; the browser specs cover the controls |

The checks add to the unit tests and browser specs and replace none of them. Those use pretend speech,
but cover many more states, failures included: `voice-input`, `voice-input-showcase` and `site-transcription`
for speaking, `read-aloud`, `voice-assistance` and `read-aloud-showcase` for listening, `chat-read-aloud` for
both. The sound checks show that the normal way works, so an error path needs its own test.

`audio chat` builds the site again when its sources changed, in a copy of its own. `audio:read-aloud` plays whatever build is
there in the checkout, so an old build gives an old answer.

Run one at a time and nothing heavy beside it, `bun run validate` included. The site waits only a limited
time for an answer, and the transcriber needs the processor.

## Reading the result

A case is `ok` when it went as intended, which for a control means that it **failed**. The exit status is
0 only when every case is `ok`.

| You see | It means | Do |
|---|---|---|
| Word errors about as high as the clean clip's | The site lost nothing; the rest is the voice and the transcriber | Report both numbers |
| Word errors well above the clean clip's | Words were lost or changed on the way | Compare `expected` and `heard`; a gap at the start or end is usually recording, a wrong language is usually voice choice |
| The clean clip itself is above its limit | The tools are at fault, not the site | `bun run audio selftest`; no conclusion about the site |
| A control is `BAD` | The check no longer notices a fault, so its other results count for nothing | Repair the check first |
| "could not run", or a timeout | A control was not found, or the page did not get that far | Look at the page; it may be a real defect |
| A spoken case of `audio chat`, the wrong rate included, says that the service cannot be used, though the clean clips pass | The local transcriber was too slow to answer, usually because a gate or another build ran beside it (`TimeoutError` in the site log, a `service` line near 20 s) | Run it again when the machine is idle, and report both runs |
| A case that passes and fails by turns | Not known until looked at | Keep the recordings with `--keep`, listen to the words, say in the report that it was unstable |

A limit is not raised, a sentence is not swapped and a control is not removed to get a pass.

## What to report

- the commands, the commit, and how many cases were `ok`
- the word errors per language, beside the clean clip's
- what was replaced: each check prints it first
- what was not tested, from the next section

Write "the words arrived" or "the words were heard". Not "voice input works on phones", not "it sounds good".

## What only a person can judge

The self-test cannot replace these. Where a design page already has the steps, the link leads there.

**By ear**

- [ ] Does the voice sound natural enough to listen to for a whole page, in English, German and Russian?
- [ ] Are names, abbreviations and numbers pronounced acceptably? The transcriber cannot tell.
- [ ] Are the pauses between paragraphs right? The gaps in a cloud session are longer than on a device.

**Read aloud on real devices** ([steps 1 to 8](../design/read-aloud.md#evidence-and-its-limits))

- [ ] iPhone with Safari and Android with Chrome: it reads, stops when the page is left, and offers voices of the device
- [ ] Safari on a Mac, Firefox, Chrome or Edge on a computer
- [ ] Pause in the middle of a sentence and resume: it goes on at about the same word
- [ ] A device without a German or Russian voice: the page offers Voice setup and does not go silent

**Voice input on real devices**

- [ ] Your own voice in English, German and Russian, in a quiet room and in a noisy one
- [ ] Chrome on a computer: the on-device path, with its language download
- [ ] The browser's online service in Safari, on an iPhone and in Chrome on Android
- [ ] The Cloudflare path on v10r.dev, once it is configured: one short recording per language. It spends free allowance
- [ ] An unplugged or refused microphone, and a Bluetooth headset

Write down device, browser, version, language and what happened. Until then these stay unverified in the
records of [voice input](../design/voice-input.md) and [read aloud](../design/read-aloud.md).

## Adopting it in another project

**Take as it is** from `scripts/audio/`: `toolkit.ts`, `sources.json`, `requirements.in` and
`requirements.lock`, `speech.py`, `speech.ts`, `sound-room.ts`, `sound-measures.ts`, `word-errors.ts`,
`verdict.ts`, `sentences.json`, their tests, and from `run.ts` every command except `chat`. Then
`setup`, `say`, `hear`, `check`, `selftest` and `room` work without a site.

**Write your own** in place of `speak-to-chat.ts` and `read-aloud/`: how to open your page, press your
control and read the text that arrives. Keep three things from them: the clean clip scored beside the
site, controls that must fail, and a first line that names what was replaced.

**It needs**

- Debian or Ubuntu with the right to install packages, `uv`, Bun, Node and a Chromium
- about 1.1 GB of disk, and access to the hosts listed in `sources.json`
- for your languages: a Piper voice whose license you checked, and limits you measured with `selftest`
- for a service that costs money: a local stand-in, and a test that production cannot reach it

Voices and models are development tools with licenses of their own, listed in `sources.json`. Name the
credit when you publish a clip, and do not ship them with the site.
