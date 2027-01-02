# Velo's designed skeleton

ApeDevil's two pictures of 31 December 2026 ask for one skeleton: the skull shape of the first (short broad snout, two-lobed brow, wide grin,
made for the sunglasses) and the bone design of the second (bevelled collars, turned hinges, crisp fins, dark claws, "slightly like a hard surface
designed structure"). This folder redraws every bone that way on the finished character. ApeDevil accepted the look
on 31 December 2026, in the `warm` finish. `body/run.sh` builds the older bones first, for their joints, and `dress.py` exchanges them.

On 1 January 2027 he asked for a skull that needs no cut-outs for the glasses, for a closed split, wider shoulders and a smaller head. The eye sockets
are now whole rings of bone, the snout narrows to one ridge that carries the bridge of the glasses, and the seam is a fine line. `HEAD_SIZE` and `ARM`
in `body/plan.py` hold the proportions: head and glasses a tenth smaller, shoulder joints a tenth further apart.
Later that day he asked for smaller pits on the face, "more like texture": `PORE` and `PORE_DEEP` in `skull.py` set their size and depth.
On 2 January 2027 he asked to "smooth out the transition from eyes to the nose": `flowing()` in `skull.py` lets the ring of the eye run out into snout and cheek; `RIM_ROOM` keeps the lower rim of the sunglasses clear of the filled bone.

The rig, the sunglasses and the pointer are not touched. Joint centres, bone lengths and the balls and hollows of the joints come from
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

`body/check.py` on the same three of sixty shares of the motion, before and after:

- No joint opens, the feet stay on the ground and the pointer stays on its line, before and after.
- Spine, hips and tail no longer touch the cloth in the sampled poses; before they did by up to 0.045 units.
- Upper arm and forearm stay clear of each other up to the strongest bend of the clips (116°); `clear_of_the_bent_arm` takes the room from the forearm.
- Forearms leave the sleeve by as much as before (up to 0.22 units).
- In the throw the right shoulder overlaps by 0.08 units, before by 0.07, under the hoodie.
- The lower jaw opens to its full 48° without touching the skull.

These figures were taken before the changes of 1 January 2027. Since then no part of the sunglasses crosses skull or jaw; the frame rests on the snout.
