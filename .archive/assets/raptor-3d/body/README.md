# Velo's body, clothes and rig (program #624, goal #634)

One full figure built on the selected head (`4a61e7e016e7bd70920d8e0fa0ffcf73942f7679`, the folder above). Branch-only, like the head: the site and `logo-hero.svg` are unchanged. V7 follows the eleven boards of 31 December 2026: rounder skull with a deeper jaw and a grin, three fingers with an opposing thumb, a longer tapered tail, heavier cloth, and a new movement engine.

## Build

Same Python as the head. It needs `raptor.blend` from the head's `run.sh`, and Inter Display Bold Italic for the chest mark (`FONT` in `garments.py`).

```bash
body/run.sh "$PWD/bl/bin/python" /tmp/raptor/raptor.blend /tmp/velo        # writes velo.blend and checks it
bl/bin/python body/render.py /tmp/velo/velo.blend /tmp/velo pose-relaxed,portrait
bl/bin/python body/render.py /tmp/velo/velo.blend /tmp/velo film:1:240 --size 576 640 --samples 12 --quick
bl/bin/python body/render.py /tmp/velo/velo.blend /tmp/velo pointer:1:453 --size 960 640 --samples 12 --quick
bl/bin/python body/web.py /tmp/velo/velo.blend /tmp/velo/velo.glb           # light version for a browser
```

| File | What it holds |
|---|---|
| `plan.py` | Joints, spine and tail curves, lengths of fingers and toes. Change proportions here |
| `skeleton.py` | Every bone as a solid with a rounded end and the matching hollow, then quads |
| `cloth.py` | Hoodie and shorts as rough shapes, draped by a cloth simulation |
| `garments.py` | Folds, ribbing, seams, stitches, pouch, hood, cords, mark, pockets, tail opening |
| `wardrobe.py` | Materials of the clothes and of the body's bone |
| `rig.py` | Armature, controls, bones and clothes attached to them |
| `pointer.py` | The telescopic pointer: measures, mesh, and a solver that closes the fingers around it |
| `poses.py`, `motion.py` | Poses and the walk as numbers; the three scenes on the timeline |
| `telling.py` | How the hand draws out, swings and stores the pointer, and the line it draws |
| `acting.py` | The movement engine and all 42 clips |
| `fit.py` | Cloth settled in every pose, stored as shape keys; pouch, hood and waist kept clear |
| `check.py` | Joints, gaps, crossings, cloth and floor and pointer measured through all scenes |
| `render.py` | Stills, turntable, films |
| `web.py`, `glb.py` | Browser version: fewer triangles, baked pictures, clips, one glTF file that needs no decoder |

## Using the rig

Select `VeloRig` and enter Pose Mode. The bone collection `Controls` is what you pose; `Bones` follows and is hidden. Yellow controls are Velo's right, red the left, blue the middle.

| Control | Use |
|---|---|
| `Root`, `Hips` | Move the whole figure; shift or lower the weight with the feet planted |
| `Body`, `Neck` | Bend and turn the trunk and neck, spread over the vertebrae |
| `Head` | Turn the head. `gape` opens the jaw (0 to 48), `sparkle` runs the glint over the lenses |
| `Tail.1` to `Tail.5` | Five stretches of the tail |
| `Foot`, `Heel`, `KneeLead` | Place a foot, roll the heel up, aim the knee. `toes` bends the standing toes, `sickle` moves the claw |
| `UpperArm`, `Forearm`, `Hand` | Turn the arm directly while `ik` on `HandLead` is 0 |
| `HandLead`, `ElbowLead` | With `ik` at 1 the arm follows the hand. `curl_I` to `curl_III`, `spread_I`, `spread_III` move the fingers, `curl_T`, `spread_T` the thumb |
| `HandLead` `grip_I` to `grip_III` | Close a finger around the pointer |
| `Pointer` | `pocketed` 1 keeps it in the pouch, 0 puts it into the left hand; `extend` slides the sections out, `light` brightens the tip |
| `Drawstring` | Swings a cord |

`Root` also carries `Relaxed`, `Hold`, `Point`, `Explaining`, `Walk.0` to `Walk.3`, `Carry`, `Question`, `Touch`, `Lunge`, `Inspect`, `Flick`, `Present`, `Resolve`, `Load`, `Throw` and `Balance`. They blend in the cloth settled for that pose; a new pose works at 0 and can borrow the nearest one.

Actions: `Pointer` (stored, retrieve, hold, point, draw, lower, store; markers on the timeline), `Performance` (a look round, walk on the spot, explaining) and `RigTest` (each control in turn). The collection `Clothes` hides or removes everything worn; the skeleton underneath is complete. `Sunglasses` comes off the same way.

For a comic version, `plan.py`, the controls and the three actions carry over; bone shapes and materials can be replaced one object at a time.

## The pointer

Held in the pouch it points backwards along the arm, so the hand draws it out and lets it swing forward while the sections slide out. `SWING` in `telling.py` lists the angle, the lift off the palm and every finger for that swing; it was laid out so that no finger cuts into the grip on the way. To put the light on a place in space, `Clips.at_tip` solves the wrist from the place and the direction; the arm follows.

## Acting

A clip in `acting.py` is a row of keys: a second, a stance from `poses.py`, and how to get there. Four rules turn the keys into movement:

- The parts of the body read the row one after the other (`LATE`): eyes and hips lead, hands and head follow, so nothing starts or stops together.
- Hands travel on arcs around the trunk, never on straight lines. `gather` slows a key down before a burst, `burst` snaps out of it.
- A foot that changes place lifts by itself, one at a time, and leaves a beat `step_l` or `step_r`. `in_reach` lowers the hips when a leg would be too short.
- Trunk, neck, the five tail controls and the cords run on damped springs (`SPRING`, `after`), and come to rest where the next clip begins.

`Acting.at_glasses` puts finger and thumb on the frame wherever the head is, with either hand; `Acting.struck` puts the light of the pointer on a place in the room.

After a change of a stance let only its cloth settle again: `fit.py ... --keep --again=Touch,Resolve`. `check.py ... Acting` measures these clips alone. `web.py ... --keep --only=flick` writes one clip without baking.

## Browser version

`web.py` writes one `velo.glb`: 0.21965 of a unit per model unit (`SIZE`), so the top of the head is at 1.73, Y up, facing +Z, 24 frames a second. `--light` writes half the triangles for phones. Joints are named in snake_case (`hand_L`, `spine_01`); `+Y` runs along a bone. The pointer is not skinned: `pointer` with `pointer_section_1` to `_4` and `pointer_tip` sits under `hand_L`, `pointer_stored` in the pouch. Show one of the two; `extras.pointer` of each clip says which. `extras` of the root node lists arm lengths, travel of a section and the reach. The hoodie and shorts carry morphs (`MORPHS`), which the clips drive. Soft shadow is a separate `occlusionTexture`. The chest mark is a mesh of its own, `embroidery`, without pictures. To speak, turn the node `jaw` further about its own -Y: 0 is closed, 8 to 14 degrees read as speech, 30 is the limit.

| Clips | Begin and end |
|---|---|
| `idle`, `look_l`, `look_r`, `rethink`, `contemplate`, `discover`, `satisfied` | relaxed, hands in the pouch (`rethink` begins in `question`) |
| `carry_build`, `carry`, `carry_totter`, `carry_drop`, `question`, `skeptic` | under a load, then open arms, then relaxed |
| `pointer_retrieve`, `pointer_hold`, `pointer_point`, `pointer_draw`, `pointer_lower`, `pointer_store` | the pointer in the left hand |
| `draw_lunge`, `lunge_hold`, `lunge_out`, `conduct`, `press`, `flick`, `flick_back` | from hold to hold |
| `call_in`, `inspect_in`, `inspect`, `inspect_out`, `throw` | something on the right palm; `throw` ends in hold |
| `present_in`, `present`, `present_out`, `explain_open_palm` | open palms |
| `balance_in`, `balance`, `balance_nudge`, `balance_out` | something on the right fingertip |
| `resolve_in`, `resolve`, `walk` | leaning with crossed legs; walking on the spot |

`extras.loop` marks the ones that repeat, `extras.beats` gives the seconds of what happens in a clip, such as `release`, `land_3` or `step_l`. `palm_socket_L`, `palm_socket_R`, `fingertip_socket_R` and the moving `carry_socket` hold what he carries; `+Y` points away from the palm.

## Evidence

| Source | Used for | Terms |
|---|---|---|
| Norell & Makovicky 1999, [Important features of the dromaeosaurid skeleton II](https://digitallibrary.amnh.org/items/a9517044-2fa5-4419-a0e6-877167453d42/full) | Wishbone and breastbone present (abstract only; the paper itself could not be opened here) | No licence stated. Nothing copied |
| Bindellini et al. 2025, [*Velociraptor*, 100 years after its discovery](https://doi.org/10.3301/IJG.2025.22) | Ten neck vertebrae, about 25 tail vertebrae, three fingers, four toes, raised second toe with sickle claw, pubis pointing backwards, tail stiffened by long bony rods | Read, nothing copied |
| Private V4 concept pack | Posture, silhouette, clothes, digits | Art direction, not stored here |

No existing 3D model, scan or photograph is part of the body or the clothes. Bones were shaped from general knowledge of theropod skeletons and were **not** measured from a fossil, unlike the skull.

### After the animal

Ten neck vertebrae with their spines, 26 in the tail with chevrons, S-shaped neck, half-moon wrist, wishbone, breastbone, ribs, hip plate with backward pubis, separate shin bones, long upright midfoot, two standing toes and the raised sickle claw.

### Changed for the character

- Upright trunk on long, nearly straight legs with a low hip; the animal carried its back level.
- Tail bends along its whole length. In the animal, bony rods kept most of it stiff.
- Hand with a thumb opposite three fingers of nearly equal length and a broad palm. The animal had three unequal fingers and no thumb. Claws are shortened so that a grip closes.
- Skull rounded behind the glasses, snout shortened and raised, jaw deepened, teeth evened out, tooth line bent into a grin.
- Pubis and ischium shortened to fit into shorts, shoulders broad enough to carry a hoodie, palm able to turn up.
- The small first toe, belly ribs and the struts on the ribs are left out.
- Thick, rounded bones and joints, as on the concept sheets.

### Inferred

Thirteen trunk vertebrae, exact lengths of single bones, joint ranges, colour and wear.

## Limits

- `check.py` counts a joint as clean below 0.035 units of overlap, on a figure 8 units tall. Bones that are grown together at rest are listed and only their change counts.
- It samples every sixth frame of `Performance` and `RigTest` and every third or twelfth of `Pointer` and every fifth of the acting clips, not every pose the controls allow. Extreme poses can push bones through the cloth.
- Its line `bone out of its clothes` also counts the deep fold of a sharply bent elbow, where no bone is to be seen; look at the frames it names.
- With the hood on, the jaw is clear up to 28 degrees with a level head and 32 when `Head` looks up by 6; `explaining` uses 8. Wider than that it touches the hood.
- The pouch opens for a hand only in the stances that were settled with one inside. The upper halves of the forearm bones and the upper arm bones are masked while he wears the hoodie (modifier `Sleeved`). Cloth is settled per pose and blended, not simulated while he moves.
- Bones that clothes always cover (ribs, shoulder girdle, most of the back) are left out of the browser version.
- The walk is on the spot. To travel, move `Root` forwards by 2.07 units per cycle of 32 frames.
