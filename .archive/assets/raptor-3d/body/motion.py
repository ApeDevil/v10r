"""Writes Velo's three scenes into the timeline: motion.py <velo.blend> <out.blend>.

`Performance` wears the clothes: a look round, a walk, an explanation. `RigTest` drives every control on its own.
`Pointer` is the demonstration of the telescopic pointer from telling.py.
Each scene is an action on the rig with a marker per part; pick it in the Action Editor.
"""
import math
import pathlib
import sys
import bpy

sys.path[:0] = [str(pathlib.Path(__file__).parents[1])]
import acting  # noqa: E402
import poses  # noqa: E402
from telling import FPS, ease  # noqa: E402

WALK_CYCLES, PASSING = 4, 14
RIG_TEST_END = 216


def performance(clips):
    """(frame, state) of the dressed scene: he looks round, walks on the spot and explains."""
    looked, walked, said = clips["look_l"][0], clips["walk"][0][:-1] * WALK_CYCLES, clips["explain_open_palm"][0]
    parts = [looked + looked[-1:] * PASSING, walked, said]
    states = parts[0]
    for part in parts[1:]:
        mixed = [poses.blend(states[f - PASSING], part[f], ease(f / PASSING)) for f in range(PASSING)]
        states = states[:-PASSING] + mixed + part[PASSING:]
    return list(enumerate(states, 1))


def bump(frame, first, last):
    t = (frame - first) / (last - first)
    return math.sin(math.pi * t) ** 2 if 0 < t < 1 else 0.0


def swing(frame, first, last, turns=1):
    t = (frame - first) / (last - first)
    return math.sin(2 * math.pi * turns * t) * bump(frame, first, last) ** 0.5 if 0 < t < 1 else 0.0


RIG_PARTS = {"head and neck": (1, 48), "jaw": (44, 72), "arms and hands": (68, 124), "crouch": (120, 156), "sickle claws": (150, 178), "tail": (172, 215)}


def rig_pose(f):
    look, nod = swing(f, 1, 34), swing(f, 20, 50)
    jaw, arms, grip = bump(f, 44, 72), bump(f, 68, 124), bump(f, 84, 112)
    low, claw, tail = bump(f, 120, 156), swing(f, 150, 178), lambda late: swing(f, 172 + late, 210 + late, 1.5)
    out = {
        "Hips": dict(move=(0.10 * low, 0, -0.62 * low), turn=(-10 * low, 0, 0)),
        "Body": dict(turn=(-4 * low + 3 * jaw, 14 * look, 0)),
        "Neck": dict(turn=(8 * nod + 6 * low, 26 * look, 0)),
        "Head": dict(turn=(12 * nod + 6 * jaw + 8 * low, 0, 24 * look), gape=44 * jaw),
        "Tail.1": dict(turn=(-8 * low, 0, 20 * tail(0))), "Tail.2": dict(turn=(0, 0, 28 * tail(2))),
        "Tail.3": dict(turn=(0, 0, 32 * tail(4))), "Tail.4": dict(turn=(0, 0, 34 * tail(6))), "Tail.5": dict(turn=(0, 0, 34 * tail(8))),
    }
    for side, s in (("R", 1), ("L", -1)):
        out[f"UpperArm.{side}"] = dict(turn=(46 * arms, 0, -s * 14 * arms))
        out[f"Forearm.{side}"] = dict(turn=(52 * arms, 0, 0))
        out[f"HandLead.{side}"] = dict(ik=0, curl_I=34 * grip - 8 * arms, curl_II=38 * grip - 8 * arms, curl_III=38 * grip - 8 * arms, spread_I=10 * arms * (1 - grip), spread_III=-10 * arms * (1 - grip))
        out[f"Foot.{side}"] = dict(sickle=30 * claw * s)
    return out


def rig_test(rig):
    for f in range(1, RIG_TEST_END + 1):
        yield f, poses.resolved(rig, rig_pose(f))


def write(rig, name, states):
    action = bpy.data.actions.new(name)
    action.use_fake_user = True
    rig.animation_data_create().action = action
    for f, s in states:
        poses.key(rig, s, f)
    return action


if __name__ == "__main__":
    blend, target = sys.argv[1:3]
    bpy.ops.wm.open_mainfile(filepath=blend)
    rig, scene = bpy.data.objects["VeloRig"], bpy.context.scene
    scene.render.fps = FPS
    write(rig, "RigTest", rig_test(rig))
    clips = acting.made(rig)
    write(rig, "Performance", performance(clips))
    states, marks = acting.story(rig, clips)
    write(rig, "Pointer", states)
    scene.frame_start, scene.frame_end = 1, states[-1][0]
    for name, f in marks:
        scene.timeline_markers.new(name, frame=f)
    scene.frame_set(1)
    bpy.ops.wm.save_as_mainfile(filepath=target, compress=True)
    print("saved", target)
