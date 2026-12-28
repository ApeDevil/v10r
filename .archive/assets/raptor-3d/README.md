# Raptor skull in 3D (program #624, goal #633)

Branch-only character study. Nothing here is used by the site, and `logo-hero.svg` is unchanged.

The model is sculpted in code as solid shapes, converted to an even quad mesh and assembled in Blender. Its outlines are measured from published drawings of the fossil. No existing 3D model, scan, photograph or picture is part of it.

## Build

```bash
python3 -m venv bl && bl/bin/pip install bpy==5.3.1 numpy scipy scikit-image matplotlib   # Python 3.13
./run.sh "$PWD/bl/bin/python" /tmp/raptor          # about 5 minutes on 4 CPUs, writes raptor.blend and checks it
bl/bin/python render.py /tmp/raptor/raptor.blend /tmp/raptor logo-wayfarer-open,front-navigator-closed
```

| File | What it holds |
|---|---|
| `anatomy.py` | Skull and lower jaw: profiles, openings, palate, braincase, sockets, jaw joint, left and right differences |
| `dentition.py` | Every tooth: position, size, curve, serrated rear edge, wear, teeth still growing in |
| `eyewear.py` | Three pairs of sunglasses, each seated on the skull's own surface |
| `solid.py` | The modelling kit: distance fields, blends, struts, noise |
| `shape.py`, `quads.py`, `build.py` | Raw surfaces, quad meshes, Blender file |
| `surface.py` | Procedural bone, enamel, acetate, titanium and lens materials |
| `check.py` | Clipping through the jaw's range, loose parts, fit of all three pairs |
| `render.py` | Studio light, stills, turntable, jaw test |

In the Blender file:

- `Head` has two properties. `gape` (0 to 48 degrees) turns `JawHinge`. `sparkle` (0 to 1) runs a glint across the lenses. Each pair also has empties, `<pair>.Sparkle.R` and `.L`, where a star can be attached.
- `Sunglasses` holds the collections `Wayfarer`, `Rectangle` and `Navigator`. Show one, or none.
- `Cranium` and `Mandible` are all-quad meshes with sculptable Multiresolution levels. Every tooth is its own object.

## Evidence

| Source | Used for | Terms |
|---|---|---|
| Barsbold & Osmólska 1999, [The skull of *Velociraptor*](https://www.app.pan.pl/archive/published/app44/app44-189.pdf) | Outlines and openings measured from Figs. 2, 4, 5 and 8, dimensions from Table 1 | No licence statement found. Measured from; no figure copied into this repository |
| [Photographs of MPC-D 100/25](https://commons.wikimedia.org/wiki/File:Velociraptor_MPC-D_100_25_skull.png) | Bone thickness, lower jaw, wear | CC BY 4.0. Looked at; not stored here |
| `logo-hero.svg` and study A on draft #628 | View, open mouth, oversized glasses | Own project |

**Reusable models:** no openly licensed *Velociraptor* skull mesh was found. The [unfeathered *Velociraptor*](https://www.sketchfab.com/3d-models/velociraptor-mongoliensis-unfeathered-0a221f0209fb4132bbde028a6236c177) and [this animated one](https://sketchfab.com/3d-models/velociraptor-2081ed3aa8ea425baf6d5b2e4a541153) on Sketchfab are whole bodies marked NoAI, without an open licence.

## Follows the fossil

- Outline from the side and from above, and the position of every opening: drawn over Fig. 4 at the same scale, they coincide closely.
- Skull 224 mm long and 78 mm wide across the cheek bars (Table 1: 230 and 77), 69 mm deep with a slightly higher roof (66).
- Thin bar between the large snout opening and the eye socket, curved palate bone visible through it, openings behind the eye.
- Tooth positions and sizes along the row, 4 + 11 upper and 14 lower per side, with gaps where teeth are growing in.
- Back of the skull after Fig. 5: opening for the spinal cord, joint knob, side wings, quadrates that carry the jaw.

## Exaggerated for the mascot

- Teeth about a quarter longer than drawn in Fig. 4.
- Snout wider than the fossil, which is pressed together from the sides.
- Oversized sunglasses.
- The jaw opens to 48 degrees. No source gives a gape for the animal.

## Inferred

- The lower jaw follows the photographs, where its rear end is broken.
- Joints between palate bones are simplified. The ring of bones inside the eye is left out.
- Colour, wear, small nerve openings and the differences between left and right are invented.
