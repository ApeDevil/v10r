"""Writes Velo's two scenes into the timeline: motion.py <velo.blend> <out.blend>.

`Performance` wears the clothes: neutral, hands into the pouch, a walk, an explanation. `RigTest` drives every control on its own.
Each scene is an action on the rig with a marker per part; pick it in the Action Editor.
"""
import math
import pathlib
import sys
import bpy

sys.path[:0] = [str(pathlib.Path(__file__).parents[1])]
import poses  # noqa: E402

FPS = 24
STEP_TIME = 32
WALK = (104, 202)
PERFORMANCE_END = 300
RIG_TEST_END = 216


def ease(t):
    t = min(1, max(0, t))
    return t * t * (3 - 2 * t)


def merged(*parts):
    out = {}
    for part in parts:
        for bone, spec in part.items():
            out[bone] = out.get(bone, {}) | spec
    return out


def beside_the_pouch():
    """Relaxed, but with both hands drawn out sideways: the way in and out of the pouch."""
    out = {k: dict(v) for k, v in poses.RELAXED.items()}
    out["Root"] = dict(Relaxed=1)
    for side, s in (("R", 1), ("L", -1)):
        at, way, palm = poses.RELAXED[f"HandLead.{side}"]["place"]
        out[f"HandLead.{side}"]["place"] = ((at[0] - 0.20, at[1] + s * 0.72, at[2] + 0.24), way, palm)
    return out


def talking(frame, since):
    """Explaining with a jaw that talks and a hand that marks the words."""
    t = (frame - since) / FPS
    fade = ease(t / 0.5) * ease((PERFORMANCE_END - 14 - frame) / 12)
    gape = 3 + 13 * abs(math.sin(math.pi * 1.7 * t)) * (0.65 + 0.35 * math.sin(2.3 * t + 0.6))
    at, way, palm = poses.EXPLAINING["HandLead.R"]["place"]
    beat = fade * math.sin(2 * math.pi * 0.85 * t)
    return merged(poses.EXPLAINING, {
        "Head": dict(turn=(1 + 3 * beat, 6 - 2 * beat, 24 - 6 * fade * math.sin(1.7 * t)), gape=gape * fade + 16 * (1 - fade)),
        "HandLead.R": dict(place=((at[0] - 0.05 * beat, at[1] + 0.06 * beat, at[2] + 0.10 * beat), way, palm)),
        "Tail.3": dict(turn=(-16 + 5 * beat, 0, -18)),
        "Tail.4": dict(turn=(-34 + 8 * beat, 0, -6)),
    })


def looking_round(frame, since, until):
    k = math.sin(math.pi * min(1, max(0, (frame - since) / (until - since))))
    return merged(poses.RELAXED, {"Head": dict(turn=(-3 + 4 * k, 5 - 6 * k, -14 + 30 * k)), "Neck": dict(turn=(-4 + 2 * k, -6 + 10 * k, 2))})


def performance(rig):
    """(frame, state) for every frame of the dressed scene."""
    state = lambda pose: poses.resolved(rig, pose)
    neutral, out = state(poses.NEUTRAL), state(beside_the_pouch())
    walk = lambda f: state(poses.walking((f - WALK[0]) / STEP_TIME))
    for f in range(1, PERFORMANCE_END + 1):
        if f < 30:
            yield f, poses.blend(neutral, out, ease((f - 8) / 22))
        elif f < 44:
            yield f, poses.blend(out, state(poses.RELAXED), ease((f - 30) / 14))
        elif f < 84:
            yield f, state(looking_round(f, 48, 82))
        elif f < 98:
            yield f, poses.blend(state(poses.RELAXED), out, ease((f - 84) / 14))
        elif f < 116:
            yield f, poses.blend(out, walk(f), ease((f - 98) / 18))
        elif f < WALK[1] - 18:
            yield f, walk(f)
        elif f < WALK[1]:
            yield f, poses.blend(walk(f), state(talking(WALK[1], WALK[1])), ease((f - WALK[1] + 18) / 18))
        else:
            yield f, state(talking(f, WALK[1]))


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
        "Tail.3": dict(turn=(0, 0, 32 * tail(4))), "Tail.4": dict(turn=(0, 0, 36 * tail(6))),
    }
    for side, s in (("R", 1), ("L", -1)):
        out[f"UpperArm.{side}"] = dict(turn=(46 * arms, 0, -s * 14 * arms))
        out[f"Forearm.{side}"] = dict(turn=(52 * arms, 0, 0))
        out[f"HandLead.{side}"] = dict(ik=0, curl_I=34 * grip - 8 * arms, curl_II=38 * grip - 8 * arms, curl_III=38 * grip - 8 * arms, spread_I=-10 * arms * (1 - grip), spread_III=10 * arms * (1 - grip))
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
    write(rig, "Performance", performance(rig))
    scene.frame_start, scene.frame_end = 1, PERFORMANCE_END
    for f, name in ((1, "neutral"), (44, "relaxed"), (116, "walking"), (WALK[1], "explaining")):
        scene.timeline_markers.new(name, frame=f)
    scene.frame_set(1)
    bpy.ops.wm.save_as_mainfile(filepath=target, compress=True)
    print("saved", target)
