# Velo's body, clothes and rig (program #624, goal #634)

One full figure built on the selected head (`4a61e7e016e7bd70920d8e0fa0ffcf73942f7679`, the folder above). Branch-only, like the head: the site and `logo-hero.svg` are unchanged. The skull, teeth and bones are then exchanged for the designed ones in [`restyle/`](../restyle/README.md), on the same rig; the sunglasses keep their shape. The proportions follow the V5 modelling notes of 30 December 2026.

## Build

Same Python as the head. It needs `raptor.blend` from the head's `run.sh`, and Inter Display Bold Italic for the chest mark (`mark_shape` in `trims.py`).

```bash
body/run.sh "$PWD/bl/bin/python" /tmp/raptor/raptor.blend /tmp/velo        # writes velo.blend, sims/ and velo.glb, and checks them
bl/bin/python body/render.py /tmp/velo/velo.blend /tmp/velo/sims /tmp/velo pose-relaxed,portrait
bl/bin/python body/render.py /tmp/velo/velo.blend /tmp/velo/sims /tmp/velo clip:discover:0:43 --size 576 640 --samples 12 --quick
```

A new pose or clip needs `inner.py` and `wear.py` again, a new cut of the cloth only `wear.py`. Everything after that reads the stored frames.

To make the review film:

```bash
bl/bin/python body/performing.py /tmp/velo/velo-rigged.blend /tmp/velo/inner.npz /tmp/velo/acts
bl/bin/python body/performance_cloth.py /tmp/velo/inner.npz /tmp/velo/sims /tmp/velo/acts walk /tmp/velo/worn/walk.npy
SP=2 LESS=1 bl/bin/python body/film.py /tmp/velo/velo-rigged.blend /tmp/velo/acts /tmp/velo/worn /tmp/velo/sims/mark.npz /tmp/velo/film all
```

| File | What it holds |
|---|---|
| `plan.py` | Joints, spine and tail curves, lengths of fingers and toes. Change proportions here |
| `skeleton.py` | Every bone as a solid with a rounded end and the matching hollow, then quads |
| `figure.py` | Widths of the padded body the clothes are cut for |
| `tailor.py` | The sewing pattern: flat pieces, how they are sewn, grain, ease, weight and stiffness of each cloth |
| `weave.py` | The cloth solver (position based, compiled with numba): stretch by grain, bending, friction, layers, cloth against itself |
| `inner.py` | The hidden body: a grid of distances for every moving part, and its place in every frame |
| `wear.py` | Puts the outfit on once, then lets it live through every clip; one `.npy` of points per clip |
| `proof.py` | Stretch, bones in the cloth, trembling and the seams of the loops, for every clip |
| `trims.py` | Thickness, seams, stitches, print, eyelets, cords and metal tips, tied to places on the pattern |
| `closet.py` | The finished clothes as Blender meshes, moved by reading a frame |
| `woven.py` | The same clothes as a light mesh with shapes that all clips share, for the browser |
| `wardrobe.py` | Materials of the clothes and of the body's bone |
| `rig.py` | Armature, controls, and the bones attached to them |
| `pointer.py` | The telescopic pointer: measures, mesh, and a solver that closes the fingers around it |
| `poses.py`, `motion.py` | Poses and the walk as numbers; the three scenes on the timeline |
| `telling.py` | Everything Velo does with the pointer, as short clips that chain, and the line he draws |
| `acting.py` | The clips of an explanation: overload, question, lunge, inspect, strike, present, rest, with the moves between them |
| `performing.py` | Seven long acts for the review film at 60 pictures a second, with breath, unrest, speech and a real walk through the room |
| `performance_cloth.py` | The clothes through one of these acts |
| `hologram.py` | What he draws, lifts, throws and lights with the pointer in these acts |
| `shots.py`, `film.py` | Camera shots, and the film picture by picture in front of a plain dark studio |
| `check.py` | Joints, gaps, crossings, floor and pointer measured through all scenes |
| `render.py` | Stills, turntable, films |
| `web.py`, `glb.py` | Browser version: fewer triangles, baked pictures, clips, one glTF file that needs no decoder |

## Using the rig

Select `VeloRig` and enter Pose Mode. The bone collection `Controls` is what you pose; `Bones` follows and is hidden. Yellow controls are Velo's right, red the left, blue the middle.

| Control | Use |
|---|---|
| `Root`, `Hips` | Move the whole figure; shift or lower the weight with the feet planted |
| `Body`, `Neck` | Bend and turn the trunk and neck, spread over the vertebrae |
| `Head` | Turn the head. `gape` opens the jaw (0 to 48), `sparkle` runs the glint over the lenses |
| `Tail.1` to `Tail.4` | Four stretches of the tail |
| `Foot`, `Heel`, `KneeLead` | Place a foot, roll the heel up, aim the knee. `toes` bends the standing toes, `sickle` moves the claw |
| `UpperArm`, `Forearm`, `Hand` | Turn the arm directly while `ik` on `HandLead` is 0 |
| `HandLead`, `ElbowLead` | With `ik` at 1 the arm follows the hand. `curl_I` to `curl_III` and `spread_I`, `spread_III` move the fingers |
| `HandLead` `grip_I` to `grip_III` | Close a finger around the pointer |
| `Pointer` | `pocketed` 1 keeps it in the pouch, 0 puts it into the left hand; `extend` slides the sections out, `light` brightens the tip |

Actions: `Pointer` (stored, retrieve, hold, point, draw, lower, store; markers on the timeline), `Performance` (a look round, walk on the spot, explaining) and `RigTest` (each control in turn). The clothes are not skinned: they follow stored frames, so a pose set by hand moves only the skeleton. The collection `Clothes` hides or removes everything worn; the skeleton underneath is complete. `Sunglasses` comes off the same way.

For a comic version, `plan.py`, the controls and the three actions carry over; bone shapes and materials can be replaced one object at a time.

## The clothes

Hoodie and shorts are flat pieces with real edges, sewn point to point. The pieces are larger than the body, so every fold comes from the cloth having to go somewhere. All of it is one system of points: the pouch lies on the front, the hands push it from inside, the hood hangs open from the neckline, the two cords carry weights at their ends, the pocket flaps hang free.

- **Order of work.** `wear.py ... dress` closes the seams around the resting figure. `clips` first settles the clothes in the 36 stances where clips begin and end, each reached from a neighbour by motion, and then records every clip from there. Clips that repeat run until the end meets the beginning.
- **Layers.** `layers` in `wear.py` keeps the pieces that lie on one another in order. A face counts only while it looks outwards; a face that has turned over in a fold would push the wrong way.
- **Feel.** `CLOTH` in `tailor.py` holds weight, stretch along and across the grain, give on the bias, bending and friction. Fleece is heavy and soft, ribbing is short and springy, ripstop is light and holds sharper folds.
- **Reuse.** The rest of the outfit does not know the skeleton: another body with the same joints needs only `inner.py` and a new simulation.

## The pointer

Held in the pouch it points backwards along the arm, so the hand draws it out and lets it swing forward while the sections slide out. `SWING` in `telling.py` lists the angle, the lift off the palm and every finger for that swing; it was laid out so that no finger cuts into the grip on the way. To put the light on a place in space, `Clips.at_tip` solves the wrist from the place and the direction; the arm follows.

## Acting

A clip in `acting.py` is a row of keys: a second, a stance from `poses.py`, and how to get there. The parts of the body read the row one after the other, hips first and head last; a foot that changes place lifts by itself; tail and neck follow the trunk on springs and come to rest where the next clip begins. `Acting.at_glasses` puts finger and thumb on the frame wherever the head is, `Acting.struck` puts the light of the pointer on a place in the room.

`check.py ... Acting` measures these clips alone.

## Browser version

`web.py` writes one `velo.glb`: metres-like units with the top of the head at 1.7, Y up, facing +Z, 24 frames a second. Joints are named in snake_case (`hand_L`, `spine_01`); `+Y` runs along a bone. The pointer is not skinned: `pointer` with `pointer_section_1` to `_4` and `pointer_tip` sits under `hand_L`, `pointer_stored` in the pouch. Show one of the two; `extras.pointer` of each clip says which. `extras` of the root node lists arm lengths, travel of a section and the reach. The hoodie, shorts, cords, tips and print carry the shared morphs `fold_00` to `fold_27` (18 in the light version), which every clip drives; they have no meaning one by one. Each lens carries a picture from 0 to 1 as seen from the front.

Clips: `idle`, `pointer_retrieve`, `pointer_hold`, `pointer_point`, `pointer_draw`, `pointer_lower`, `pointer_store`, `explain_open_palm`, `walk`. The last frame of one is the first of the next in the order idle, retrieve, hold, point, draw, lower, store, idle.

The explanation adds `carry_build`, `carry`, `carry_drop`, `question`, `rethink` (to idle); `draw_lunge`, `lunge_hold`, `lunge_out`, `inspect_in`, `inspect`, `inspect_out`, `flick`, `flick_back` (from hold to hold); `present_in`, `present`, `present_out`, `resolve_in`, `resolve` (from idle). `extras.loop` marks the ones that repeat, `extras.beats` gives the seconds of what happens in a clip, such as `strike` or `land_3`. `palm_socket_L`, `palm_socket_R` and the moving `carry_socket` hold what he carries; `+Y` points away from the palm.

## Evidence

| Source | Used for | Terms |
|---|---|---|
| Norell & Makovicky 1999, [Important features of the dromaeosaurid skeleton II](https://digitallibrary.amnh.org/items/a9517044-2fa5-4419-a0e6-877167453d42/full) | Wishbone and breastbone present (abstract only; the paper itself could not be opened here) | No licence stated. Nothing copied |
| Bindellini et al. 2025, [*Velociraptor*, 100 years after its discovery](https://doi.org/10.3301/IJG.2025.22) | Ten neck vertebrae, about 25 tail vertebrae, three fingers, four toes, raised second toe with sickle claw, pubis pointing backwards, tail stiffened by long bony rods | Read, nothing copied |
| Private V4 concept pack | Posture, silhouette, clothes, digits | Art direction, not stored here |

No existing 3D model, scan or photograph is part of the body or the clothes. The bones were shaped from general knowledge of theropod skeletons and were **not** measured from a fossil, unlike the skull.

### After the animal

Ten neck vertebrae with their spines, 26 in the tail with chevrons, S-shaped neck, three clawed fingers with two, three and four free bones, half-moon wrist, wishbone, breastbone, ribs, hip plate with backward pubis, separate shin bones, long upright midfoot, two standing toes and the raised sickle claw.

### Changed for the character

- Upright trunk on long, nearly straight legs with a low hip; the animal carried its back level.
- Tail bends along its whole length. In the animal, bony rods kept most of it stiff.
- Pubis and ischium shortened to fit into shorts, shoulders broad enough to carry a hoodie, palm able to turn up.
- The small first toe, belly ribs and the struts on the ribs are left out.
- Thick, rounded bones and joints, as on the concept sheets.

### Inferred

Thirteen trunk vertebrae, exact lengths of single bones, joint ranges, colour and wear.

## Limits

- `check.py` counts a joint as clean below 0.035 units of overlap, on a figure 8 units tall. Bones that are grown together at rest are listed and only their change counts.
- It samples every sixth frame of `Performance` and `RigTest` and every third or twelfth of `Pointer` and every fifth of the acting clips, not every pose the controls allow. Extreme poses can push bones through the cloth.
- With the old hood the jaw was clear up to 28 degrees; the new hood is soft and lies open behind the neck, so the jaw no longer meets it in the clips. Poses beyond the clips were not measured.
- The clothes exist only for the simulated clips. A new clip takes about a minute of simulation per 2 seconds on 4 processors, and the browser file has to be written again.
- A hand has to pass `beside_pouch` on its way in or out. A straight line from the far side leads through the front of the pouch, which shows only in pictures.
- A hoodie cord that swings back over the neckline is led forward again by `free_cords` in `wear.py`; on its own it would stay in the hood. In the clips this happens only in `throw`.
- The upper halves of the forearm bones and the upper arm bones are masked while he wears the hoodie (modifier `Sleeved`).
- The browser version replays shared shapes instead of simulating, so folds are slightly rounder than in the renders and the finest ones are carried by the pictures of the surface.
- Bones that clothes always cover (ribs, shoulder girdle, most of the back) are left out of the browser version.
- The walk is on the spot. To travel, move `Root` forwards by 2.07 units per cycle of 32 frames.
