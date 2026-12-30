"""Velo's poses and motion as plain numbers for the controls in rig.py.

Turns are degrees about the control's x, y, z. For the trunk +x leans back, +y turns to Velo's left, +z tilts to the left.
For the head +x looks up, +z turns left, +y tilts right. For arms and legs +x swings forwards.
A hand given as `place` is put where it says, with the arm following: position, direction of the hand, direction of the palm.
"""
import math
import bpy
from mathutils import Euler, Matrix, Vector
import pointer
from plan import unit

EASY = dict(curl_I=10, curl_II=12, curl_III=14)
TAIL = {"Tail.1": dict(turn=(2, 0, -22)), "Tail.2": dict(turn=(2, 0, -30)), "Tail.3": dict(turn=(-14, 0, -16)), "Tail.4": dict(turn=(-30, 0, -4))}


GRIP = dict(grip_I=1, grip_II=1, grip_III=1)


def wand(at, way, palm, **more):
    """The left hand holding the pointer: wrist, direction of the pointer, direction of the palm."""
    a, u, n = math.radians(pointer.HOLD_ANGLE), Vector(unit(way)), Vector(palm)
    n = (n - u * n.dot(u)).normalized()
    return dict(ik=1, **GRIP, place=(at, tuple(math.cos(a) * u - math.sin(a) * n.cross(u)), tuple(n)), **more)


IN_POUCH = {s: ((-0.80, k * 0.64, 4.46), (-0.10, -k * 0.76, -0.62), (0.97, -k * 0.18, 0.05)) for s, k in (("R", 1), ("L", -1))}
STORED, HELD = dict(pocketed=1, extend=0), dict(pocketed=0, extend=1, light=1)

NEUTRAL = {}
STANCE = {
    "Hips": dict(move=(0, -0.20, -0.09), turn=(0, -5, 5)),
    "Foot.L": dict(move=(0.06, 0.12, 0), turn=(0, 0, 14)),
    "Foot.R": dict(move=(-0.34, -0.04, 0), turn=(0, 0, -22)),
    "Heel.R": dict(turn=(-29, 0, 0)),
    "KneeLead.R": dict(move=(0, 0.75, 0)),
    "KneeLead.L": dict(move=(0, -0.15, 0)),
    **TAIL,
}
RELAXED = {
    **STANCE,
    "Root": dict(Relaxed=1),
    "Body": dict(turn=(2, 5, -8)),
    "Neck": dict(turn=(-4, -5, 0)),
    "Head": dict(turn=(5, 9, -20), gape=0),
    "HandLead.R": dict(ik=1, **GRIP, place=IN_POUCH["R"]),
    "HandLead.L": dict(ik=1, grip_I=0.8, grip_II=0.6, grip_III=1, place=IN_POUCH["L"]),
    "ElbowLead.R": dict(move=(0, 1.1, 0.1)),
    "ElbowLead.L": dict(move=(0, -1.1, 0.1)),
}
HOLDING_PALM = (-0.62, 0.72, 0.30)
HOLDING = {
    **RELAXED,
    "Root": dict(Hold=1),
    "Head": dict(turn=(4, 7, -8), gape=0),
    "HandLead.L": wand((-0.92, -1.52, 5.28), (-0.12, -0.50, 0.86), HOLDING_PALM),
    "ElbowLead.L": dict(move=(0, -0.6, -1.2)),
    "Pointer": {**HELD, "extend": 0.75},
}
POINTING = {
    **RELAXED,
    "Root": dict(Point=1),
    "Body": dict(turn=(-2, 14, -5)),
    "Neck": dict(turn=(-4, 6, 0)),
    "Head": dict(turn=(2, 4, 16), gape=0),
    "HandLead.L": wand((-1.02, -1.42, 5.02), (-0.60, -0.80, 0.06), (0.35, 0.10, 0.93)),
    "ElbowLead.L": dict(move=(0, -0.9, -0.8)),
    "Pointer": HELD,
}
EXPLAINING = {
    "Root": dict(Explaining=1),
    "Hips": dict(move=(0, -0.16, -0.08), turn=(0, 4, 4)),
    "Body": dict(turn=(4, -6, -6)),
    "Neck": dict(turn=(4, 6, 0)),
    "Head": dict(turn=(6, 9, 26), gape=24),
    "HandLead.R": dict(ik=1, place=((-0.66, 1.72, 5.72), (-0.34, 0.92, 0.08), (-0.36, -0.10, 0.92)), curl_I=0, curl_II=4, curl_III=8, spread_I=10, spread_III=-8),
    "HandLead.L": dict(ik=1, place=((-0.52, -1.20, 4.10), (-0.46, 0.34, -0.80), (0.50, 0.86, 0.06)), curl_I=6, curl_II=8, curl_III=8, spread_I=8, spread_III=-6),
    "ElbowLead.R": dict(move=(0.2, 0.2, -1.6)),
    "ElbowLead.L": dict(move=(0.3, -1.6, 0.6)),
    "Foot.R": dict(move=(-0.40, 0.10, 0), turn=(0, 0, -24)),
    "Heel.R": dict(turn=(-18, 0, 0)),
    "Foot.L": dict(move=(0.05, 0.02, 0), turn=(0, 0, 16)),
    "KneeLead.R": dict(move=(0, 0.6, 0)),
    "KneeLead.L": dict(move=(0, -0.15, 0)),
    **TAIL,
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


POSES = {"neutral": NEUTRAL, "relaxed": RELAXED, "holding": HOLDING, "pointing": POINTING, "walking": walking(0.02), "explaining": EXPLAINING}
SHAPES = {"Relaxed": RELAXED, "Hold": HOLDING, "Point": POINTING, "Explaining": EXPLAINING, **{f"Walk.{k}": walking(k / 4) for k in range(4)}}
IN_THE_POUCH = {"Relaxed": ("R", "L", "Pointer"), "Hold": ("R",), "Point": ("R",), "Neutral": ("Pointer",), "Explaining": ("Pointer",), **{f"Walk.{k}": ("Pointer",) for k in range(4)}}


def resolved(rig, pose):
    """Turns a pose into plain channel values: bone -> (location, rotation as quaternion, properties)."""
    out = {}
    for p in rig.pose.bones:
        spec = pose.get(p.name, STORED if p.name == "Pointer" else {})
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
