# Velo's designed skeleton (study)

ApeDevil's two pictures of 31 December 2026 ask for one skeleton: the skull shape of the first (short broad snout, two-lobed brow, wide grin,
made for the sunglasses) and the bone design of the second (bevelled collars, turned hinges, crisp fins, dark claws, "slightly like a hard surface
designed structure"). This folder redraws every bone that way on the finished character. It is a study: `body/` is unchanged and stays the source
of the character until ApeDevil accepts the look.

The rig, the clothes, the sunglasses and the pointer are not touched. Joint centres, bone lengths and the balls and hollows of the joints come from
`body/skeleton.py`, so poses and clothes keep fitting; only the meshes are exchanged.

| File | Does |
|---|---|
| `forms.py` | The kit of designed forms: bevelled profiles, fins, blades, sweeps, and the surface with its worn and shaded edges |
| `skull.py` | Skull, lower jaw and teeth |
| `bones.py` | The other 108 bones |
| `dress.py` | Puts them onto a copy of the character, in a `warm` or an `ash` finish |
| `shots.py` | Pictures of the study |

```sh
python restyle/skull.py work 0.5
python restyle/bones.py work 0.85
python restyle/dress.py velo.blend work study.blend warm
python restyle/shots.py study.blend pictures head-close,bones-quarter
python body/check.py study.blend 13/60
```

## Compared with the character before

`body/check.py` on the same four of sixty shares of the motion, before and after:

- No joint opens, the feet stay on the ground and the pointer stays on its line, before and after.
- Spine, hips and tail no longer touch the cloth in the sampled poses; before they did by up to 0.045 units.
- New: at strongly bent elbows upper arm and radius overlap by up to 0.06 units, inside the sleeve.
- Forearms leave the sleeve by about as much as before (up to 0.18 units, before 0.22).
- The lower jaw opens to 27° without touching the skull; from about 40° it grazes it by a few triangles.

The mask that hides the parts of the arm bones deep inside the sleeves (`Sleeved`, made in `body/fit.py`) is not carried over, so the measured
forearms include points that the character before hid. The browser model (`body/web.py`) has not been rebuilt from this skeleton, and the meshes are far heavier than the browser version may be.
