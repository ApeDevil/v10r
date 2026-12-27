# Raptor study (program #624)

Branch-only artwork. Nothing here is used by the site. `./build.sh` redraws the three SVGs and writes the review PNGs to `review/` (needs `python3` and Playwright).

| File | What it is |
|---|---|
| `engrave.py` | Drawing kit: smooth outlines, tapered strokes, engraved hatching, teeth |
| `concept_a.py` → `concept-a-restoration.svg` | Same pose and proportions as the original, errors repaired |
| `concept_b.py` → `concept-b-evolution.svg` | Velociraptor proportions |
| `concept_c.py` → `concept-c-reinvention.svg` | Contemporary mascot |
| `sheets.cjs` | Comparison, small sizes and close-ups, all at one scale |

Every point was placed by hand against `../images/velociraptor-skeleton-with-sun-glasses.png`, the picture that `logo-hero.svg` was traced from. No tracing was used.

## What the original means, and what is an error

**Kept as intentional:** hatching along the tooth line and jaw edge, black openings with a lit lip, heavy lower-right edges, oversized frames, wide-open jaw, chest running out of the picture.

**Lost in tracing:** the top rim and bridge of the glasses, the lens reflections, the bone edges in light colour; specks and broken stipple were added.

**Wrong in the generated picture:**

- Eye socket and cheek opening merge around a loose spike.
- Tooth slivers and doubled teeth; the far row hangs from no bone.
- A tube runs under the cheek and up behind the skull; the jaw ends in a knob with no joint.
- The neck is a ribbed hose with separate thorns beside it.
- Ribs cross each other and start in mid-air.
- A tongue-like strap in a skeleton.

## Anatomy used

- Skull (Barsbold & Osmólska 1999, <https://www.app.pan.pl/archive/published/app44/app44-189.pdf>): snout about 60 % of skull length, long shallow snout with a dished top line, near-circular eye socket, tall back-slanting cheek opening with another opening behind it, very shallow lower jaw, joint slightly below the tooth line.
- Tooth counts per side (<https://en.wikipedia.org/wiki/Velociraptor_mongoliensis>): 4 + 11 above, 14–15 below. B follows them; A has 15 above and 10 below, C is simplified.
- About ten neck vertebrae in an S-curve, mostly two-headed ribs (<https://easyanatomylab.com/velociraptor-skeleton>, a secondary source). A and B draw the visible ones only.
- The quill crest in C is invented, not anatomy.

## Limits before animation

The hatching is generated from hand-placed edges, so A and B are about 0.5 MB each. The master in #626 needs a leaner file. In B and C the jaw is its own group that turns about the joint; in A the jaw group includes the dark mouth and must be separated first.
