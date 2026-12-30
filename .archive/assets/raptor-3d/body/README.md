# Velo's body, clothes and rig (program #624, goal #634)

One full figure built on the selected head (`4a61e7e016e7bd70920d8e0fa0ffcf73942f7679`, the folder above). Branch-only, like the head: the site and `logo-hero.svg` are unchanged. The head, its teeth and its sunglasses are used as they are.

## Build

Same Python as the head. It needs `raptor.blend` from the head's `run.sh`, and Inter Display Bold Italic for the chest mark (`FONT` in `garments.py`).

```bash
body/run.sh "$PWD/bl/bin/python" /tmp/raptor/raptor.blend /tmp/velo        # writes velo.blend and checks it
bl/bin/python body/render.py /tmp/velo/velo.blend /tmp/velo pose-relaxed,portrait
bl/bin/python body/render.py /tmp/velo/velo.blend /tmp/velo film:1:301 --size 576 640 --samples 12 --quick
```

| File | What it holds |
|---|---|
| `plan.py` | Joints, spine and tail curves, lengths of fingers and toes. Change proportions here |
| `skeleton.py` | Every bone as a solid with a rounded end and the matching hollow, then quads |
| `cloth.py` | Hoodie and shorts as rough shapes, draped by a cloth simulation |
| `garments.py` | Folds, ribbing, seams, stitches, pouch, hood, cords, mark, pockets, tail opening |
| `wardrobe.py` | Materials of the clothes and of the body's bone |
| `rig.py` | Armature, controls, bones and clothes attached to them |
| `poses.py`, `motion.py` | Poses and the walk as numbers; the two scenes on the timeline |
| `fit.py` | Cloth settled in every pose, stored as shape keys; pouch, hood and waist kept clear |
| `check.py` | Joints, gaps, crossings, cloth and floor measured through both scenes |
| `render.py` | Stills, turntable, films |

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
| `Drawstring` | Swings a cord |

`Root` also carries `Relaxed`, `Explaining` and `Walk.0` to `Walk.3`. They blend in the cloth settled for that pose; a new pose works at 0 and can borrow the nearest one.

Actions: `Performance` (neutral, relaxed, walk on the spot, explaining; markers on the timeline) and `RigTest` (each control in turn). The collection `Clothes` hides or removes everything worn; the skeleton underneath is complete. `Sunglasses` comes off the same way.

For a comic version, `plan.py`, the controls and the two actions carry over; bone shapes and materials can be replaced one object at a time.

## Evidence

| Source | Used for | Terms |
|---|---|---|
| Norell & Makovicky 1999, [Important features of the dromaeosaurid skeleton II](https://digitallibrary.amnh.org/items/a9517044-2fa5-4419-a0e6-877167453d42/full) | Wishbone and breastbone present (abstract only; the paper itself could not be opened here) | No licence stated. Nothing copied |
| Bindellini et al. 2025, [*Velociraptor*, 100 years after its discovery](https://doi.org/10.3301/IJG.2025.22) | Ten neck vertebrae, about 25 tail vertebrae, three fingers, four toes, raised second toe with sickle claw, pubis pointing backwards, tail stiffened by long bony rods | Read, nothing copied |
| Private V4 concept pack | Posture, silhouette, clothes, digits | Art direction, not stored here |

No existing 3D model, scan or photograph is part of the body or the clothes. Bones were shaped from general knowledge of theropod skeletons and were **not** measured from a fossil, unlike the skull.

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
- It samples every sixth frame of the two scenes, not every pose the controls allow. Extreme poses can push bones through the cloth.
- With the hood on, the jaw is clear up to 40 degrees in the relaxed stance. At 48 it touches the hood unless `Head` looks up by about 8.
- The hands open the pouch only in `Relaxed`.
- The walk is on the spot. To travel, move `Root` forwards by 2.07 units per cycle of 32 frames.
