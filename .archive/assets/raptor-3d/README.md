# Velo's head in 3D (program #624, goal #633)

Branch-only character study. Nothing here is used by the site, and `logo-hero.svg` is unchanged.

The body, clothes and rig built on this head are in [`body/`](body/README.md).

The model is sculpted in code as solid shapes, converted to an even quad mesh and assembled in Blender. The bones are drawn from published drawings of the fossil and then stretched into Velo's face. No existing 3D model, scan, photograph or picture is part of it.

## Build

```bash
python3 -m venv bl && bl/bin/pip install bpy==5.3.1 numpy scipy scikit-image matplotlib   # Python 3.13
./run.sh "$PWD/bl/bin/python" /tmp/raptor          # about 5 minutes on 4 CPUs, writes raptor.blend and checks it
bl/bin/python render.py /tmp/raptor/raptor.blend /tmp/raptor hero,front-shades-closed,logo-shades-open
```

| File | What it holds |
|---|---|
| `anatomy.py` | Skull and lower jaw: profiles, openings, palate, braincase, sockets, jaw joint, left and right differences |
| `velo.py` | The stretch from the measured animal to Velo's proportions, and the arches the teeth stand on |
| `dentition.py` | Every tooth: position, size, curve, serrated rear edge, wear, teeth still growing in |
| `eyewear.py` | The classic black sunglasses: outline, bevels, hinges, inlays, arms bent to the skull, place of the wordmark |
| `solid.py` | The modelling kit: distance fields, blends, struts, noise |
| `shape.py`, `quads.py`, `build.py` | Raw surfaces, quad meshes, Blender file |
| `surface.py` | Procedural bone, enamel, acetate and lens materials |
| `check.py` | Clipping through the jaw's range, loose parts, fit of the sunglasses |
| `render.py` | Studio light, stills, turntable, jaw test |

In the Blender file:

- `Head` has two properties. `gape` (0 to 48 degrees) turns `JawHinge`. `sparkle` (0 to 1) runs a glint across the lenses. The empties `Wayfarer.Sparkle.R` and `.L` mark where a star can be attached.
- `Sunglasses` holds the pair as its own collection, so it can be hidden or taken off.
- `Cranium` and `Mandible` are all-quad meshes with sculptable Multiresolution levels. Every tooth is its own object.

The wordmark on the arms is `WORDMARK` in `build.py`. It is set in Inter Display Bold Italic (SIL Open Font License) from `FONT`, which must exist on the machine that builds, and stored as plain mesh.

## Evidence

| Source | Used for | Terms |
|---|---|---|
| Barsbold & Osmólska 1999, [The skull of *Velociraptor*](https://www.app.pan.pl/archive/published/app44/app44-189.pdf) | Outlines and openings measured from Figs. 2, 4, 5 and 8, dimensions from Table 1 | No licence statement found. Measured from; no figure copied into this repository |
| [Photographs of MPC-D 100/25](https://commons.wikimedia.org/wiki/File:Velociraptor_MPC-D_100_25_skull.png) | Bone thickness, lower jaw, wear | CC BY 4.0. Looked at; not stored here |
| `logo-hero.svg` and study A on draft #628 | View, open mouth, oversized glasses | Own project |

**Reusable models:** no openly licensed *Velociraptor* skull mesh was found. The [unfeathered *Velociraptor*](https://www.sketchfab.com/3d-models/velociraptor-mongoliensis-unfeathered-0a221f0209fb4132bbde028a6236c177) and [this animated one](https://sketchfab.com/3d-models/velociraptor-2081ed3aa8ea425baf6d5b2e4a541153) on Sketchfab are whole bodies marked NoAI, without an open licence.

## Velo

Velo is the one character for v10r. The target is the private V4 concept pack (head, poses, turnaround, details), used as art direction and not stored here. The anatomical study that this head grew from, with three pairs of sunglasses, is the same folder at `564809d8d48de8a1083b7d95477161ef5c68ab1f`.

| Drawn millimetres | Anatomical study | Velo |
|---|---|---|
| Skull length | 224 | 184 |
| Skull width | 78 | 122 |
| Skull depth | 69 | 91 |
| Muzzle width near the front (a tenth of the length) | 25 | 55 |
| Lower jaw width there | 16 | 43 |
| Teeth, upper and lower | 30 + 28 | 22 + 22 |

### Kept from the fossil

- Every opening of the skull, in its order: nostril, the small openings in front of the large snout opening, eye socket, the openings behind the eye.
- Palate, braincase, back of the skull with spinal opening and joint knob, and the quadrates that carry the jaw.
- The jaw turns on the same round joint. Around it the stretch is equal in length and height.
- Bone sutures, nerve openings along the jaws, teeth in sockets, teeth still growing in.

### Changed for the character

- Muzzle about 30 % shorter in proportion, more than twice as wide, blunt in front. Roof of the skull raised into a dome.
- Upper and lower tooth lines rise towards the corners of the mouth. That is the grin, and it is in the bone, so it stays from every side.
- The upper tooth line also curves up around the blunt tip, the lower front teeth stand behind the upper ones and the nostrils look forwards and outwards, so the grin reads from straight ahead as well.
- Lower jaw deeper, with a rounded chin and a U shape from above instead of a narrow V.
- Fewer, broader teeth: 11 per row instead of 15 above and 14 below.
- The large openings in front of the eye, at the eye and behind it are smaller, so the cheek is broader and the back of the skull calmer.
- The bridge of the nose is narrowed to the shape of the sunglasses, which rest there without cutting the bone. The two openings in front of the eye moved forward, so that the cheek under the lenses is closed.
- A thin bony cup closes the eye socket. The fossil has none; it keeps the head from looking empty behind the glasses.
- The jaw opens to 48 degrees. No source gives a gape for the animal.

## Inferred

- The lower jaw follows the photographs, where its rear end is broken.
- Joints between palate bones are simplified. The ring of bones inside the eye is left out.
- Colour, wear, small nerve openings and the differences between left and right are invented.
