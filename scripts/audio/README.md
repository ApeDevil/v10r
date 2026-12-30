# Audio tools

A voice, a private speaker and a transcriber for a cloud session, so an agent can test sound by itself.
They are development tools: nothing here ships with the site, and nothing here is part of `bun run validate`.

```bash
bun run audio setup                                   # install, or confirm that everything is there
bun run audio say en "The door is open." door.wav     # text to clip
bun run audio hear en door.wav                        # clip to text
bun run audio check en door.wav "The door is open."   # score a clip; exit 1 above the limit
bun run audio selftest                                # do the tools still tell good clips from bad ones?
bun run audio room -- <command>                       # run a command with a private speaker and speech service
bun run test:audio                                    # unit tests of the scoring, no installation needed
```

Outside a cloud session `setup` changes nothing unless it is called with `--here`.

## What it installs

About 1.1 GB in `~/.cache/v10r-audio` (or `V10R_AUDIO_HOME`): 418 MB of Python packages and 645 MB of models,
plus five Ubuntu packages. In a cloud session on 2026-12-30 the first run took 17 s and a repeated run 4 s,
most of it spent checking the SHA-256 of every model file.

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
