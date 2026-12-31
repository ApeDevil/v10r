# Hologram talks

Velo explains a pattern by drawing it in the air. This directory holds the explanation as plain
data and pure functions: no Three.js, no Svelte, no clock.

| Part | Where |
|---|---|
| What a talk is: holograms, gestures, beats, shots, acts | `hologram-talk.ts` |
| Everything on stage at one moment, and where the pointer's light must be | `talk-timeline.ts` (`talkFrame`) |
| Parts any talk can place: glass bodies, labels, icons, construction lines, strokes, ripples, light trails | `hologram-parts.ts`, `hologram-paths.ts`, `slab-lines.ts` |
| Where a hologram stands, also while it hangs on another or rides on a hand | `hologram-placement.ts` |
| How a movement starts and settles | `pace.ts` |
| Velo's movements by name, how long they take and when their moments come | `velo-acts.ts` |
| What is heard and when, read from what happens | `talk-score.ts` (`scoreOf`) |
| When a device can't keep up | `stage-quality.ts` |
| Drawing, light, the figure and the player | `#lib/components/3d/holograms/` |
| The talks themselves and their words | `#lib/showcases/3d/velo/` |

## Why it is built this way

- **A frame is a pure function of the moment.** Playing, scrubbing, filming and the stills for
  reduced motion are the same call with another number.
- **The talk leads the hand, not the other way round.** A line that is drawn by hand has one
  growing end; the renderer cuts the line there and the presenter's arm is solved so that the
  pointer's light is at the same point. No animation clip has to match a drawing.
- **The figure knows no pattern, and a talk knows no figure.** They meet in `PresenterCue`: the
  movements playing now, a target and how strictly it binds. A guide on another page can send its own cues.
- **Three tones carry three meanings.** Cyan is the thing itself, gold is the measure and
  structure around it, light is what the speaker adds: arrows, circles, underlines, remarks.
- **A talk is staged like a film.** A `Shot` places the camera and Velo and says what is sharp;
  an `Act` is one movement of his. Between two shots everything may jump, within one nothing does.
- **Things weigh on him.** A hologram can `ride` on a joint of the figure (`carry_socket`,
  `palm_socket_R`), so a stack totters with the arms that carry it.
- **A talk costs four draws.** Glass (its back, then its front), lines and labels are one buffer each; the state
  of every hologram is one row of a small float texture, so a frame uploads a few hundred numbers.
- **Sound is made, not downloaded.** Clicks, traces and landings follow from the gestures; a talk
  adds a `sound` only where nothing on stage tells it. `talk-sounds.ts` builds each from oscillators
  and noise, so the same code plays in the browser and mixes the film.
- **The voice leads nothing.** It is one recording along the whole talk. `talk-audio.ts` keeps it
  beside the clock, its loudness opens the jaw, and a talk without it is complete.
- **Two moments can share the picture.** `Shot.beside` plays an earlier beat again next to the
  present one. It is the same drawing with another number, so a comparison needs no second scene.
- **Nothing heavy arrives before Play.** Three.js, the stage and the figure sit behind
  `open-stage.ts`. Where there is no WebGL, the captions are the explanation.

## Adding a talk

1. Write its words beside the others (`velo-words.*.json`, all languages) and its beats and
   gestures as a function of words and composition (`pattern-ontology-talk.ts` is the short example).
2. Place whatever Velo touches or draws by hand within about 1.2 units of his left shoulder, as he
   stands in that shot. Draw
   far things without the hand, or draw them near and move them.
3. Add it to `velo-talks.ts`. The tests there check the words, that every gesture finds its
   hologram, that lines grow at the pointer's light, that every movement exists in the figure and is long
   enough, that only the ending stays on stage, and that every line is spoken within its beat.

## The picture

`stage-finish.ts` draws into a multisampled target, darkens where surfaces close in on each other,
blurs by real distance and adds glow and a vignette; `stage-floor.ts` is the room, the floor that
mirrors, and the light that holograms throw on it. The two nearest holograms also light the figure.
Where `stage-quality.ts` finds the pictures late, the stage first drops the costly passes, then
draws in a single go; the talk stays the same.

## The voice

`velo-voice.<language>.mp3` was made with Qwen3-TTS 1.7B (Apache-2.0): a voice designed from a
description, then used for all three languages. `velo-voice.<language>.json` says when each line
starts and how loud he is, 25 times a second. A changed beat or caption needs a new recording; the
tests find lines that no longer fit.

## Changing the figure

`velo-presenter.ts` looks up joints, pointer parts and movements by name and refuses a file that lacks
one. Velo's own movements carry him between touches; while he touches something, the left arm is
solved, his right hand stays where the pocket is, and the head turns by where it already looks.
`velo-for-phones.glb` is the same figure with half the triangles and smaller pictures; the narrow
composition loads it, and the tests check both files. The pictures inside the file load as image elements, so a page needs `blob:` for images only.

`/velo` shows the talks on the development server. The route does not exist in production.
