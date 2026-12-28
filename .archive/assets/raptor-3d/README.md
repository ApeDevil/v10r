# Raptor skull in 3D (program #624, goal #633)

Branch-only character study. Nothing here is used by the site, and `logo-hero.svg` is unchanged.

The model is sculpted in code as solid shapes, converted to an even quad mesh and assembled in Blender. No existing 3D model, scan, photograph or picture is part of it.

## Build

```bash
python3 -m venv bl && bl/bin/pip install bpy==5.3.1 numpy scipy scikit-image matplotlib   # Python 3.13
./run.sh "$PWD/bl/bin/python" /tmp/raptor          # about 5 minutes, writes raptor.blend and checks it
bl/bin/python render.py /tmp/raptor/raptor.blend /tmp/raptor logo-glasses-open
```

| File | What it holds |
|---|---|
| `anatomy.py` | Skull and lower jaw: profiles, openings, ridges, sutures, tooth positions, jaw joint |
| `parts.py` | Teeth and the sunglasses, which are cut to the skull's own surface so that they fit |
| `solid.py` | The modelling kit: distance fields, blends, struts, noise |
| `shape.py`, `quads.py`, `build.py` | Raw surfaces, quad meshes, Blender file |
| `surface.py` | Procedural bone, enamel, frame and lens materials |
| `check.py` | Clipping through the jaw's range, loose parts, fit of the glasses |
| `render.py` | Studio light, stills, turntable, jaw test |

In the Blender file: `Head` has a `gape` property (0 to 48 degrees) that turns `JawHinge`. Hide the `Sunglasses` collection to take the glasses off. `Cranium` and `Mandible` are all-quad meshes with two sculptable Multiresolution levels. Every tooth is its own object.

## Evidence

| Source | Used for | Terms |
|---|---|---|
| Barsbold & Osmólska 1999, [The skull of *Velociraptor*](https://www.app.pan.pl/archive/published/app44/app44-189.pdf) | Proportions, openings, bone relations, 4 and 11 upper teeth, lower jaw sitting between the upper ones | No licence statement found. Read as text for facts; no figure copied |
| [Wikipedia, *Velociraptor*](https://en.wikipedia.org/wiki/Velociraptor) | Skull length up to 23 cm, 14 to 15 lower teeth | Facts only |
| [Dromaeosaurid skull and bite study, 2024](https://link.springer.com/article/10.1186/s12862-024-02222-5) | Skull length 221 mm for IGM 100/25 | Facts only |
| `logo-hero.svg` and study A on draft #628 | View, open mouth, oversized glasses | Own project |

**The paper's figures could not be opened here**, only its text. Outlines are drawn from the written description, not measured from a plate.

**Reusable models:** none suitable was found. The [unfeathered *Velociraptor*](https://www.sketchfab.com/3d-models/velociraptor-mongoliensis-unfeathered-0a221f0209fb4132bbde028a6236c177) and [this animated one](https://sketchfab.com/3d-models/velociraptor-2081ed3aa8ea425baf6d5b2e4a541153) on Sketchfab are whole bodies marked NoAI, without an open licence. The skulls on CGTrader and TurboSquid are marketplace prints and were not opened.

## Follows the fossil

- Snout about 60 % of the length, dished top line, narrow roof over the snout, skull roof widest across the temples.
- Large oval nostril; long shallow hollow in front of the eye with a slit, a small teardrop opening and a large rounded one.
- Nearly round eye socket; tall opening behind it that leans back; round openings in the roof.
- 4 + 11 upper and 14 lower teeth per side, bladed and curved back. The last upper tooth sits below the large snout opening.
- Lower jaw shallow in front, deeper behind, with a side window and a short process behind the joint. It closes inside the upper teeth.

## Exaggerated for the mascot

- Teeth longer than in the fossil (longest crown 22 mm on a 22 cm skull).
- Snout and lower jaw somewhat deeper.
- The jaw opens to 48 degrees. No source gives a gape for the animal.

## Inferred

- Palate, braincase, back of the skull and inner face of the lower jaw are simplified.
- Sutures follow the described contacts, but their course is free. Colour, pores and wear are invented.
- The ring of bones inside the eye is left out: it would sit behind the glasses.
