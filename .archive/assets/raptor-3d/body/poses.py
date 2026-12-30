"""Velo's poses and motion as plain numbers for the controls in rig.py.

Turns are degrees about the control's x, y, z. For the trunk +x leans back, +y turns to Velo's left, +z tilts to the left.
For the head +x looks up, +z turns left, +y tilts right. For arms and legs +x swings forwards.
A hand given as `place` is put where it says, with the arm following: position, direction of the hand, direction of the palm.
"""
import math
import bpy
from mathutils import Euler, Matrix, Vector
from plan import unit

POCKET = dict(curl_I=14, curl_II=12, curl_III=12, spread_I=-6, spread_III=-8)
EASY = dict(curl_I=10, curl_II=12, curl_III=14)

NEUTRAL = {}
RELAXED = {
    "Root": dict(Relaxed=1),
    "Hips": dict(move=(0, -0.07, -0.05), turn=(0, -4, 3)),
    "Body": dict(turn=(2, 5, -5)),
    "Neck": dict(turn=(-4, -6, 2)),
    "Head": dict(turn=(-3, 5, -14), gape=0),
    "HandLead.R": dict(ik=1, place=((-0.76, 0.80, 4.56), (-0.10, -0.72, -0.69), (0.97, -0.20, 0.0)), **POCKET),
    "HandLead.L": dict(ik=1, place=((-0.76, -0.80, 4.56), (-0.10, 0.72, -0.69), (0.97, 0.20, 0.0)), **POCKET),
    "ElbowLead.R": dict(move=(0, 0.9, 0.1)),
    "ElbowLead.L": dict(move=(0, -0.9, 0.1)),
    "Foot.R": dict(move=(-0.50, 0.12, 0), turn=(0, 0, -16)),
    "Heel.R": dict(turn=(-22, 0, 0)),
    "Foot.L": dict(move=(0.04, -0.02, 0), turn=(0, 0, 8)),
    "KneeLead.R": dict(move=(0, 0.35, 0)),
    "Tail.1": dict(turn=(0, 0, -24)), "Tail.2": dict(turn=(2, 0, -30)), "Tail.3": dict(turn=(-14, 0, -16)), "Tail.4": dict(turn=(-30, 0, -4)),
}
EXPLAINING = {
    "Root": dict(Explaining=1),
    "Hips": dict(move=(0, -0.05, -0.04), turn=(0, 3, 3)),
    "Body": dict(turn=(3, -6, -4)),
    "Neck": dict(turn=(2, 8, 0)),
    "Head": dict(turn=(1, 6, 24), gape=16),
    "HandLead.R": dict(ik=1, place=((-0.72, 1.62, 5.35), (-0.30, 0.90, 0.22), (-0.72, -0.10, 0.68)), curl_I=-4, curl_II=2, curl_III=6, spread_I=-8, spread_III=6),
    "HandLead.L": dict(ik=1, place=((-0.40, -1.22, 3.98), (-0.42, 0.10, -0.90), (0.35, 0.94, 0.0)), curl_I=8, curl_II=10, curl_III=12),
    "ElbowLead.R": dict(move=(-0.2, 0.7, -1.0)),
    "ElbowLead.L": dict(move=(0, -1.6, 0.2)),
    "Foot.R": dict(move=(-0.38, 0.12, 0), turn=(0, 0, -14)),
    "Heel.R": dict(turn=(-10, 0, 0)),
    "Foot.L": dict(move=(0.03, -0.03, 0), turn=(0, 0, 10)),
    "KneeLead.R": dict(move=(0, 0.3, 0)),
    "Tail.1": dict(turn=(2, 0, -22)), "Tail.2": dict(turn=(2, 0, -30)), "Tail.3": dict(turn=(-16, 0, -18)), "Tail.4": dict(turn=(-34, 0, -6)),
}
STRIDE, STAND = 1.20, 0.58


def step(phase):
    """One foot of the walk. Phase 0: heel comes down in front; the foot stands for STAND of the cycle and then swings."""
    t = phase % 1
    if t < STAND:
        k = t / STAND
        roll = max(0, (k - 0.55) / 0.45)
        return -STRIDE / 2 + STRIDE * k, 0.0, 0.0, -8 + 22 * roll ** 1.4 + 4 * k, 0.0
    k = (t - STAND) / (1 - STAND)
    e = k * k * (3 - 2 * k)
    lift = math.sin(math.pi * k)
    return STRIDE / 2 - STRIDE * e, 0.24 * lift, 4 * math.sin(math.pi * k) * (1 - 0.7 * k), 18 * (1 - e) - 8 * e - 13 * lift, -20 * lift


def walking(phase):
    """The walk at a phase between 0 and 1; one cycle is two steps. Phase 0: the left foot lands in front."""
    w = 2 * math.pi * phase
    near = [max(0.0, 1 - abs((phase * 4 - k + 2) % 4 - 2)) for k in range(4)]
    out = {
        "Root": {f"Walk.{k}": v for k, v in enumerate(near)},
        "Hips": dict(move=(0.02, 0.05 * -math.sin(w), -0.23 + 0.03 * math.cos(2 * w + 0.6)), turn=(-3, -7 * math.cos(w), 2.0 * math.sin(w))),
        "Body": dict(turn=(-6, 12 * math.cos(w), -3 * math.sin(w))),
        "Neck": dict(turn=(-7 + 1.5 * math.cos(2 * w), -5 * math.cos(w), 0)),
        "Head": dict(turn=(8 - 1.5 * math.cos(2 * w), 0, -2 * math.cos(w)), gape=0),
        "Tail.1": dict(turn=(5 + 2 * math.cos(2 * w), 0, 7 * math.sin(w - 0.4))),
        "Tail.2": dict(turn=(3 * math.cos(2 * w - 0.7), 0, 8 * math.sin(w - 1.1))),
        "Tail.3": dict(turn=(4 + 3 * math.cos(2 * w - 1.4), 0, 9 * math.sin(w - 1.8))),
        "Tail.4": dict(turn=(6 + 4 * math.cos(2 * w - 2.1), 0, 10 * math.sin(w - 2.5))),
    }
    for side, s, at in (("L", -1, phase), ("R", 1, phase + 0.5)):
        x, z, pitch, heel, toes = step(at)
        out[f"Foot.{side}"] = dict(move=(x - 0.02, -s * 0.16, z), turn=(-pitch, 0, 0), toes=toes)
        out[f"Heel.{side}"] = dict(turn=(-heel, 0, 0))
        swing = -math.cos(2 * math.pi * at)
        out[f"UpperArm.{side}"] = dict(turn=(4 + 30 * swing, 0, s * 13))
        out[f"Forearm.{side}"] = dict(turn=(24 + 14 * swing, 0, 0))
        out[f"Hand.{side}"] = dict(turn=(0, 0, 0))
        out[f"HandLead.{side}"] = dict(ik=0, **EASY)
        out[f"Drawstring.{side}"] = dict(turn=(-6 + 3 * math.cos(2 * w - 1), 0, 0))
    return out


POSES = {"neutral": NEUTRAL, "relaxed": RELAXED, "walking": walking(0.02), "explaining": EXPLAINING}


def resolved(rig, pose):
    """Turns a pose into plain channel values: bone -> (location, rotation as quaternion, properties)."""
    out = {}
    for p in rig.pose.bones:
        spec = pose.get(p.name, {})
        rest = p.bone.matrix_local.to_3x3()
        move, spin = Vector((0, 0, 0)), Euler([math.radians(a) for a in spec.get("turn", (0, 0, 0))], "XYZ").to_quaternion()
        if "move" in spec:
            move = rest.inverted() @ Vector(spec["move"])
        if "place" in spec:
            at, way, palm = spec["place"]
            y = Vector(unit(way))
            z = Vector(palm)
            z = (z - y * z.dot(y)).normalized()
            goal = Matrix((y.cross(z), y, z)).transposed()
            move, spin = rest.inverted() @ (Vector(at) - p.bone.head_local), (rest.inverted() @ goal).to_quaternion()
        props = {k: float(spec.get(k, 0.0)) for k in p.keys() if isinstance(p[k], float)}
        if move.length or abs(spin.angle) > 1e-6 or props or spec:
            out[p.name] = move, spin, props
    return out


def blend(a, b, t):
    """Between two resolved poses."""
    out = {}
    for n in set(a) | set(b):
        ma, qa, pa = a.get(n, (Vector((0, 0, 0)), Euler((0, 0, 0)).to_quaternion(), {}))
        mb, qb, pb = b.get(n, (Vector((0, 0, 0)), Euler((0, 0, 0)).to_quaternion(), {}))
        out[n] = ma.lerp(mb, t), qa.slerp(qb, t), {k: pa.get(k, 0) * (1 - t) + pb.get(k, 0) * t for k in set(pa) | set(pb)}
    return out


def apply(rig, state):
    for p in rig.pose.bones:
        if p.name not in state:
            if p.rotation_euler[:] != (0, 0, 0) and not p.name.startswith(("Finger", "Toe")):
                p.rotation_euler = (0, 0, 0)
            p.location = (0, 0, 0)
            continue
        move, spin, props = state[p.name]
        p.location = move
        p.rotation_euler = spin.to_euler("XYZ")
        for k, v in props.items():
            p[k] = v
    rig.update_tag()
    head = bpy.data.objects["Head"]
    head.update_tag()
    bpy.context.view_layer.update()


def key(rig, state, frame):
    """Writes a resolved pose into the timeline."""
    apply(rig, state)
    for p in rig.pose.bones:
        spec = state.get(p.name)
        if spec is None:
            continue
        p.keyframe_insert("location", frame=frame)
        p.keyframe_insert("rotation_euler", frame=frame)
        for k in spec[2]:
            p.keyframe_insert(f'["{k}"]', frame=frame)
