# Audio tools

A voice, a private speaker and a transcriber for a cloud session, so an agent can test sound by itself.
They are development tools: nothing here ships with the site, and nothing here is part of `bun run validate`.

```bash
bun run audio setup                                   # install, or confirm that everything is there
bun run audio say en "The door is open." door.wav     # text to clip
bun run audio hear en door.wav                        # clip to text
bun run audio check en door.wav "The door is open."   # score a clip; exit 1 above the limit
bun run audio selftest                                # do the tools still tell good clips from bad ones?
bun run audio chat [--keep <folder>]                  # speak to the chat of the site and score what arrives
bun run audio room -- <command>                       # run a command with a private speaker and speech service
bun run audio:read-aloud                              # listen to the site reading aloud, on a production build
bun run test:audio                                    # unit tests of the scoring, no installation needed
```

Outside a cloud session `setup` changes nothing unless it is called with `--here`.

## Speaking to the chat

`bun run audio chat` starts the production build in the [local world](../local-world/README.md), opens a page as a
signed-in person, types a few words, agrees to the Cloudflare notice, speaks a clip into the microphone button and
reads the composer. It takes about 2 minutes, and about 3 more when the site has to be built first.

The clips are spoken one after the other, because each one starts a transcriber of its own. On 2026-12-31 the longest
answer came after about 6 s that way, against the 20 s the site waits. With all four at once it took about 19 s on an
idle machine, and one run in two failed. The clean clips are heard before the chat, because the first transcription after a
start also reads the model from disk: two at once took 28 s then, and 8 s the next time. Each `service` line says how long
the site waited.

`--keep <folder>` keeps the clips that were spoken and, as `received-<number>.wav`, what the service was sent, in the order
of the cases. After a run the local world stays up, so the next one starts at once; `bun run world:stop` removes it. The
list of refused connections may name `redirector.gvt1.com`: Chromium asks for it, not the site, and the check does not need it.

| Case | Must happen |
|---|---|
| en, de and ru, four sentences each | the words arrive within the limit; the clean clip is scored beside them |
| en, recorded at 48 kHz but sent as 16 kHz | the same check fails |
| a silent microphone | "No speech was heard", and the service is not asked |
| a failing service, a used-up allowance | the message of each; the next person is refused without asking the service |

In every case the typed text stays and nothing is sent by itself. On 2026-12-30 the chat heard exactly as well as the
clean clip: en 0.0 %, de 6.0 %, ru 3.1 % wrong words. The wrong rate gave 104 %.

**Real:** the production build, Chromium's recorder, `/api/transcription`, the sign-in check, the agreement and the
counters. **Replaced:** Cloudflare Workers AI by [`stand-in-workers-ai.ts`](stand-in-workers-ai.ts), which answers in the
documented shape with Whisper small instead of large-v3-turbo; the microphone by the clip; Neon and Upstash by local
servers; the way through a sign-in provider by a session written to the database. The day's count of the site in the
local Redis is cleared before and after.

No setting of the site can name another address than Cloudflare's: the calls are redirected by `loopback-only.ts`, which
only the local world loads into its processes. `workers-ai-address.test.ts` beside it holds that.

The browser's own recognition cannot be tested here. Tried once on 2026-12-30: the download of the language did not
finish, and the online service ended with `not-allowed`.

## What it installs

About 1.1 GB in `~/.cache/v10r-audio` (or `V10R_AUDIO_HOME`): 418 MB of Python packages and 645 MB of models,
plus five Ubuntu packages. In cloud sessions on 2026-12-30 and 2026-12-31 the first run took 17 s and 9 s,
a repeated run 4 s and 1 s, most of it spent checking the SHA-256 of every model file. It needs no `node_modules`; `chat` and
`audio:read-aloud` do, and `bash scripts/cloud/session-start.sh` installs them.

`sources.json` is the one record of where each file comes from: repository, pinned revision, size, SHA-256,
license and credit, and the versions of the Ubuntu packages it was tested with. `requirements.lock` pins the Python packages with their
hashes; after editing `requirements.in`, rebuild it with:

```bash
uv pip compile --python-version 3.12 --python-platform x86_64-manylinux_2_28 --generate-hashes --no-header scripts/audio/requirements.in -o scripts/audio/requirements.lock
```

The session must be allowed to reach the four Hugging Face hosts listed in `sources.json`. A blocked host or a file
with another SHA-256 ends the setup with the address and the hosts to allow.

**Transcriber.** Whisper small in the format of faster-whisper (MIT), from the repository of that library's publisher.
All 395 weight tensors were compared with OpenAI's own `openai/whisper-small` on 2026-12-30: after rounding to half
precision they are bit for bit the same.

**Voices.** Piper voices, spoken by `piper-tts` (GPL-3.0-or-later, run as a separate program, never linked or shipped).
In a `room` they are also the voices of the speech service, so Chromium lists them as on-device voices when it is
started with `--enable-speech-dispatcher` and without Playwright's `--mute-audio`. There they speak without random
variation, always at normal speed: the service passes no rate on.

## How the voices were chosen

Fourteen voices with a known license that allows any use each spoke eight sentences, and the transcriber wrote them down.
Share of wrong words in one pass:

| Language | Chosen | Others |
|---|---|---|
| en | `cori` 0.0 % | `kristin` 1.9, `ljspeech` high 1.9, `libritts_r` 2.9, `joe` 3.8, `john` 3.8 |
| de | `thorsten_cc0` 4.4 % (three passes) | `thorsten` high 2.0 (4.0 in three passes), `mls` 4.0, `thorsten` medium 4.0, `kerstin` 6.1 |
| ru | `natasha` 1.4 % | `denis` 2.9, `dmitri` 11.4 |

`ljspeech` medium and `norman` were downloaded but not measured. Over three passes `cori` made 0.6 % and `natasha` 1.4 %.
`thorsten_cc0` is as good as `thorsten` high within the spread of the passes, and is the one trained only on CC0 recordings;
`thorsten` high grew out of a voice whose own license is unclear. `irina` (license unknown) and `ruslan` (non-commercial)
were left out before measuring.

## Limits

A clip passes when at most 5 % (en) or 10 % (de, ru) of the expected words are wrong. Case, punctuation, `ё`/`е` and
`ß`/`ss` do not count. The self-test on `sentences.json`, about 50 words per language (32 for ru):

| Clip | en | de | ru |
|---|---|---|---|
| Clean | 0.0 % | 6.0 % | 3.1 % |
| One sentence of four swapped | 26.4 % | 26.0 % | 31.3 % |
| Every second quarter of a second muted | 13.2 % | 44.0 % | 71.9 % |
| Silence | 100 % | 100 % | 100 % |
| Clean, played through the private speaker and recorded | 0.0 % | | |

- Use several sentences per clip. In a sentence of seven words a single misheard word is already 14 %.
- Write no numbers: the transcriber turns "drei" into "3", which counts as an error.
- Compare a recording with the clean clip of the same text before blaming the site.
- A pass says which words were heard. It says nothing about how natural a voice sounds, or about real phones,
  other browsers, or the speech services of Google, Apple or Cloudflare.

## Listening to the site

`bun run audio:read-aloud` presses the real Read aloud controls on a production build, records what Chromium plays
and compares the words with the page. It needs `bun run audio setup` and a build:

```bash
(set -a; . ./.env.placeholder; set +a; NODE_ENV=production BOT_DETECTION_MODE=live bun run build)
bun run audio:read-aloud                              # all cases, about two minutes
bun run audio:read-aloud --only pause --keep /tmp/pause   # some cases, and keep their recordings
```

| Case | What has to hold |
|---|---|
| `section` en, de, ru | The section "Write the instructions" of the AI project folder tutorial is heard; the words of its code and table are not |
| `answer` en, de, ru | The same for a chat answer |
| `answer de, en, de` | Each block has a voice of its language and is understood in that language |
| `pause` en, de | Silence while paused, and no sentence missing after resuming |
| `stop`, `microphone` | Sound before; silence within 0.7 s and the control idle after pressing Stop, or starting a dictation |
| `control` | A muted speaker, a speaker muted from the second passage on, a table read out and a German text with an English voice must all fail |

The expected words come from the page itself, collected without the narration's own code. A reading may have as many
word errors as a clean clip of the same text plus the limit above. A sentence counts as missing when over 40 % of its
letters are; that comparison ignores what is heard twice, because a paused passage starts again. Loudness, clipping and
the longest gap are reported and not judged. The gaps include about a second in which the voice program starts for every
passage, which no real device has.

- **Real:** the build's pages and scripts, the controls, the narration, Chromium's speech engine, the recording.
- **Replaced:** the operating system's voices, sign-in, the stored conversation, and the microphone, by Chromium's test device.
- **Not shown:** phones, other browsers and their voices. Chromium on Linux reports no word positions, so a paused passage
  resumes at its beginning here; resuming at the exact word is covered by the mocked specs only.
