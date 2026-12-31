---
name: audio-self-test
description: Test sound in a cloud session with a real voice and a real recording - speak to the chat's microphone button and listen to what Read aloud plays. Use after changing voice input, dictation, transcription or read aloud code (src/lib/voice-input, src/lib/read-aloud, src/lib/audio-activity.ts, src/lib/server/transcription, src/lib/server/narration, /api/transcription, their components), after changing scripts/audio, or when asked whether the site hears or speaks correctly.
---

# Audio self-test

The browser specs use pretend speech. These two checks use real sound. They are not part of
`bun run validate`, so nobody runs them unless you do.

1. **Set up** (cloud session only, under a minute): `bun run audio setup`. Without `node_modules`, run
   `bash scripts/cloud/session-start.sh` first: a session that opened outside the repository has not
   run it, and the checks of the site need it.
2. **Run the check of the side you changed.** Run both after a change to what they share: audio
   activity, the chat composer, `scripts/audio`, or if you are unsure.
   - Voice input: `bun run audio chat`. It builds the site itself when the code changed, in a copy of
     its own, so running both checks takes two builds of about 3 minutes each.
   - Read aloud: `bun run audio:read-aloud`. It plays the build that is there and does **not** notice
     an old one, so build first, every time the code changed:
     `(set -a; . ./.env.placeholder; set +a; NODE_ENV=production BOT_DETECTION_MODE=live bun run build)`
   Run them one after the other, with no gate or other build beside them: on a busy machine the local
   transcriber answers too late and `audio chat` fails for that reason alone. It leaves its site and
   databases running for the next run; `bun run world:stop` removes them when you are done.
3. **Read the result.** `ok` means the case went as intended, also for the controls that must fail.
   For a `BAD` line follow "Reading the result" in `docs/blueprint/testing/audio-self-test.md`
   before you blame the site or run it again.
4. **Report** what ran, on which commit, the word errors beside the clean clip's, what was replaced
   (each check prints it), and what still needs a person. Never write "audio works".

**It does not show:** phones, Safari, Firefox, the browser's own speech recognition, the voices of
Google, Apple or Microsoft, Cloudflare's real answers, or how natural a voice sounds. Never raise a
limit or drop a control to get a pass.
