# Hologram talks

Velo explains a pattern by drawing it in the air. This directory holds the explanation as plain
data and pure functions: no Three.js, no Svelte, no clock.

| Part | Where |
|---|---|
| What a talk is: holograms, gestures, beats | `hologram-talk.ts` |
| Everything on stage at one moment, and where the pointer's light must be | `talk-timeline.ts` (`talkFrame`) |
| Parts any talk can place: rack, window, module, label, construction lines, strokes | `hologram-parts.ts`, `hologram-paths.ts`, `slab-lines.ts` |
| When a device can't keep up | `stage-quality.ts` |
| Drawing, light, the figure and the player | `#lib/components/3d/holograms/` |
| The talks themselves and their words | `#lib/showcases/3d/velo/` |

## Why it is built this way

- **A frame is a pure function of the moment.** Playing, scrubbing, filming and the stills for
  reduced motion are the same call with another number.
- **The talk leads the hand, not the other way round.** A line that is drawn by hand has one
  growing end; the renderer cuts the line there and the presenter's arm is solved so that the
  pointer's light is at the same point. No animation clip has to match a drawing.
- **The figure knows no pattern, and a talk knows no figure.** They meet in `PresenterCue`: a
  stance, a target and how strictly it binds. A guide on another page can send its own cues.
- **Three tones carry three meanings.** Cyan is the thing itself, gold is the measure and
  structure around it, light is what the speaker adds: arrows, circles, underlines, remarks.
- **A talk costs three draws.** All glass, all lines and all labels are one buffer each; the state
  of every hologram is one row of a small float texture, so a frame uploads a few hundred numbers.
- **Nothing heavy arrives before Play.** Three.js, the stage and the figure sit behind
  `open-stage.ts`. Where there is no WebGL, the captions are the explanation.

## Adding a talk

1. Write its words beside the others (`velo-words.*.json`, all languages) and its beats and
   gestures as a function of words and composition (`pattern-ontology-talk.ts` is the short example).
2. Place whatever Velo touches or draws by hand within about 1.2 units of his left shoulder. Draw
   far things without the hand, or draw them near and move them.
3. Add it to `velo-talks.ts`. The tests there check the words, that every gesture finds its
   hologram, that lines grow at the pointer's light, and that the stage is empty at the end.

## Changing the figure

`velo-presenter.ts` looks up joints, pointer parts and movements by name and refuses a file that lacks
one. Velo's own movements carry him between touches; while he touches something, the left arm is
solved, his right hand stays where the pocket is, and the head turns by where it already looks.
The pictures inside the file load as image elements, so a page needs `blob:` for images only.

`/velo` shows the talks on the development server. The route does not exist in production.
